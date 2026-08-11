/**
 * MP4 joiner — pure TypeScript, no native binaries.
 *
 * The AI video engines can only render a few seconds per generation, so a
 * 10/15/20-second request is rendered as continuation shots. This module joins
 * those shots into ONE playable MP4 (video + audio) so the user previews and
 * downloads a single complete video of the requested length, and reports the
 * real duration of what was produced.
 *
 * The clips come from the same engine with identical codec configuration, so
 * the sample tables can be re-indexed and the media data concatenated without
 * re-encoding. Anything unexpected makes `joinMp4` return null and the caller
 * falls back to the individual clip.
 */

type Box = { type: string; start: number; end: number; body: number };

function u32(v: DataView, o: number) {
  return v.getUint32(o);
}

function typeAt(bytes: Uint8Array, o: number) {
  return String.fromCharCode(bytes[o]!, bytes[o + 1]!, bytes[o + 2]!, bytes[o + 3]!);
}

function boxes(bytes: Uint8Array, start: number, end: number): Box[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const list: Box[] = [];
  let o = start;
  while (o + 8 <= end) {
    let size = u32(view, o);
    let body = o + 8;
    if (size === 1) {
      // 64-bit size
      const hi = u32(view, o + 8);
      const lo = u32(view, o + 12);
      size = hi * 2 ** 32 + lo;
      body = o + 16;
    } else if (size === 0) {
      size = end - o;
    }
    if (size < 8 || o + size > end) break;
    list.push({ type: typeAt(bytes, o + 4), start: o, end: o + size, body });
    o += size;
  }
  return list;
}

function find(list: Box[], type: string): Box | undefined {
  return list.find((b) => b.type === type);
}

type Sample = {
  offset: number;
  size: number;
  duration: number;
  cts: number;
  sync: boolean;
};

type ParsedTrack = {
  kind: "vide" | "soun" | "other";
  timescale: number;
  tkhd: Uint8Array;
  hdlr: Uint8Array;
  minfChildren: Uint8Array[]; // everything except stbl
  stsd: Uint8Array;
  samples: Sample[];
};

function slice(bytes: Uint8Array, box: Box): Uint8Array {
  return bytes.subarray(box.start, box.end);
}

function parseTrack(bytes: Uint8Array, trak: Box): ParsedTrack | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const trakKids = boxes(bytes, trak.body, trak.end);
  const tkhd = find(trakKids, "tkhd");
  const mdia = find(trakKids, "mdia");
  if (!tkhd || !mdia) return null;
  const mdiaKids = boxes(bytes, mdia.body, mdia.end);
  const mdhd = find(mdiaKids, "mdhd");
  const hdlr = find(mdiaKids, "hdlr");
  const minf = find(mdiaKids, "minf");
  if (!mdhd || !hdlr || !minf) return null;
  const mdhdVersion = bytes[mdhd.body]!;
  const timescale = mdhdVersion === 1 ? u32(view, mdhd.body + 20) : u32(view, mdhd.body + 12);
  const handler = typeAt(bytes, hdlr.body + 8);

  const minfKids = boxes(bytes, minf.body, minf.end);
  const stbl = find(minfKids, "stbl");
  if (!stbl) return null;
  const stblKids = boxes(bytes, stbl.body, stbl.end);
  const stsd = find(stblKids, "stsd");
  const stts = find(stblKids, "stts");
  const stsc = find(stblKids, "stsc");
  const stsz = find(stblKids, "stsz");
  const stco = find(stblKids, "stco");
  const co64 = find(stblKids, "co64");
  const ctts = find(stblKids, "ctts");
  const stss = find(stblKids, "stss");
  if (!stsd || !stts || !stsc || !stsz || (!stco && !co64)) return null;

  // Sizes
  const sizeCount = u32(view, stsz.body + 8);
  const uniformSize = u32(view, stsz.body + 4);
  const sizes: number[] = [];
  for (let i = 0; i < sizeCount; i += 1) {
    sizes.push(uniformSize > 0 ? uniformSize : u32(view, stsz.body + 12 + i * 4));
  }

  // Durations (stts)
  const sttsCount = u32(view, stts.body + 4);
  const durations: number[] = [];
  for (let i = 0; i < sttsCount; i += 1) {
    const count = u32(view, stts.body + 8 + i * 8);
    const delta = u32(view, stts.body + 12 + i * 8);
    for (let j = 0; j < count; j += 1) durations.push(delta);
  }

  // Composition offsets (ctts)
  const ctsList: number[] = [];
  if (ctts) {
    const version = bytes[ctts.body]!;
    const count = u32(view, ctts.body + 4);
    for (let i = 0; i < count; i += 1) {
      const n = u32(view, ctts.body + 8 + i * 8);
      const raw = ctts.body + 12 + i * 8;
      const offset = version === 1 ? view.getInt32(raw) : u32(view, raw);
      for (let j = 0; j < n; j += 1) ctsList.push(offset);
    }
  }

  // Sync samples
  const syncSet = new Set<number>();
  if (stss) {
    const count = u32(view, stss.body + 4);
    for (let i = 0; i < count; i += 1) syncSet.add(u32(view, stss.body + 8 + i * 4));
  }

  // Chunk offsets
  const chunkOffsets: number[] = [];
  if (stco) {
    const count = u32(view, stco.body + 4);
    for (let i = 0; i < count; i += 1) chunkOffsets.push(u32(view, stco.body + 8 + i * 4));
  } else if (co64) {
    const count = u32(view, co64.body + 4);
    for (let i = 0; i < count; i += 1) {
      const hi = u32(view, co64.body + 8 + i * 8);
      const lo = u32(view, co64.body + 12 + i * 8);
      chunkOffsets.push(hi * 2 ** 32 + lo);
    }
  }

  // sample-to-chunk
  const stscCount = u32(view, stsc.body + 4);
  const entries: Array<{ firstChunk: number; perChunk: number }> = [];
  for (let i = 0; i < stscCount; i += 1) {
    entries.push({
      firstChunk: u32(view, stsc.body + 8 + i * 12),
      perChunk: u32(view, stsc.body + 12 + i * 12),
    });
  }

  const samples: Sample[] = [];
  let sampleIndex = 0;
  for (let e = 0; e < entries.length && sampleIndex < sizes.length; e += 1) {
    const entry = entries[e]!;
    const lastChunk = e + 1 < entries.length ? entries[e + 1]!.firstChunk - 1 : chunkOffsets.length;
    for (let chunk = entry.firstChunk; chunk <= lastChunk && sampleIndex < sizes.length; chunk += 1) {
      let offset = chunkOffsets[chunk - 1];
      if (offset === undefined) break;
      for (let s = 0; s < entry.perChunk && sampleIndex < sizes.length; s += 1) {
        const size = sizes[sampleIndex]!;
        samples.push({
          offset,
          size,
          duration: durations[sampleIndex] ?? durations[durations.length - 1] ?? 0,
          cts: ctsList[sampleIndex] ?? 0,
          sync: stss ? syncSet.has(sampleIndex + 1) : true,
        });
        offset += size;
        sampleIndex += 1;
      }
    }
  }
  if (samples.length === 0) return null;

  return {
    kind: handler === "vide" ? "vide" : handler === "soun" ? "soun" : "other",
    timescale,
    tkhd: slice(bytes, tkhd),
    hdlr: slice(bytes, hdlr),
    minfChildren: minfKids.filter((b) => b.type !== "stbl").map((b) => slice(bytes, b)),
    stsd: slice(bytes, stsd),
    samples,
  };
}

function parseFile(bytes: Uint8Array): { ftyp: Uint8Array | null; tracks: ParsedTrack[] } | null {
  const top = boxes(bytes, 0, bytes.length);
  const moov = find(top, "moov");
  if (!moov) return null;
  const ftyp = find(top, "ftyp");
  const tracks: ParsedTrack[] = [];
  for (const trak of boxes(bytes, moov.body, moov.end).filter((b) => b.type === "trak")) {
    const parsed = parseTrack(bytes, trak);
    if (parsed) tracks.push(parsed);
  }
  if (tracks.length === 0) return null;
  return { ftyp: ftyp ? slice(bytes, ftyp) : null, tracks };
}

/* ---------------------------------- writer -------------------------------- */

function box(type: string, ...parts: Uint8Array[]): Uint8Array {
  const bodyLength = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(8 + bodyLength);
  new DataView(out.buffer).setUint32(0, out.length);
  for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
  let o = 8;
  for (const part of parts) {
    out.set(part, o);
    o += part.length;
  }
  return out;
}

function nums(values: number[]): Uint8Array {
  const out = new Uint8Array(values.length * 4);
  const view = new DataView(out.buffer);
  values.forEach((v, i) => view.setUint32(i * 4, v >>> 0));
  return out;
}

function nums64(values: number[]): Uint8Array {
  const out = new Uint8Array(values.length * 8);
  const view = new DataView(out.buffer);
  values.forEach((v, i) => {
    view.setUint32(i * 8, Math.floor(v / 2 ** 32));
    view.setUint32(i * 8 + 4, v % 2 ** 32);
  });
  return out;
}

const MOVIE_TIMESCALE = 1000;

type OutTrack = {
  source: ParsedTrack;
  samples: Sample[]; // offsets are absolute in the new file once patched
  totalDuration: number; // in track timescale
};

function patchedTkhd(tkhd: Uint8Array, durationMs: number, trackId: number): Uint8Array {
  const copy = new Uint8Array(tkhd);
  const view = new DataView(copy.buffer);
  const version = copy[8]!;
  if (version === 1) {
    view.setUint32(8 + 20, trackId);
    view.setUint32(8 + 28, 0);
    view.setUint32(8 + 32, durationMs);
  } else {
    view.setUint32(8 + 12, trackId);
    view.setUint32(8 + 20, durationMs);
  }
  // Always enabled + in movie + in preview
  view.setUint32(8, (1 << 24) | 3);
  copy[8] = version;
  return copy;
}

function mdhd(timescale: number, duration: number): Uint8Array {
  const body = new Uint8Array(20);
  const view = new DataView(body.buffer);
  view.setUint32(4, 0); // creation
  view.setUint32(8, 0); // modification
  view.setUint32(12, timescale);
  view.setUint32(16, duration);
  body[18] = 0x55; // language "und"
  body[19] = 0xc4;
  return box("mdhd", body);
}

function mvhd(durationMs: number, nextTrackId: number): Uint8Array {
  const body = new Uint8Array(100);
  const view = new DataView(body.buffer);
  view.setUint32(12, MOVIE_TIMESCALE);
  view.setUint32(16, durationMs);
  view.setUint32(20, 0x00010000); // rate
  view.setUint16(24, 0x0100); // volume
  const matrix = [0x00010000, 0, 0, 0, 0x00010000, 0, 0, 0, 0x40000000];
  matrix.forEach((v, i) => view.setUint32(36 + i * 4, v));
  view.setUint32(96, nextTrackId);
  return box("mvhd", body);
}

function sampleTables(
  stsd: Uint8Array,
  samples: Sample[],
  isVideo: boolean,
  use64: boolean,
): Uint8Array {
  // stts: run-length encode durations
  const runs: Array<[number, number]> = [];
  for (const s of samples) {
    const last = runs[runs.length - 1];
    if (last && last[1] === s.duration) last[0] += 1;
    else runs.push([1, s.duration]);
  }
  const stts = box(
    "stts",
    nums([0, runs.length]),
    nums(runs.flatMap(([count, delta]) => [count, delta])),
  );

  const stsz = box("stsz", nums([0, 0, samples.length]), nums(samples.map((s) => s.size)));
  // One sample per chunk keeps the offset table trivially correct.
  const stsc = box("stsc", nums([0, 1]), nums([1, 1, 1]));
  const offsets = samples.map((s) => s.offset);
  const stco = use64
    ? box("co64", nums([0, offsets.length]), nums64(offsets))
    : box("stco", nums([0, offsets.length]), nums(offsets));

  const parts: Uint8Array[] = [stsd, stts];
  if (samples.some((s) => s.cts !== 0)) {
    const ctsRuns: Array<[number, number]> = [];
    for (const s of samples) {
      const last = ctsRuns[ctsRuns.length - 1];
      if (last && last[1] === s.cts) last[0] += 1;
      else ctsRuns.push([1, s.cts]);
    }
    parts.push(box("ctts", nums([0, ctsRuns.length]), nums(ctsRuns.flatMap(([c, o]) => [c, o]))));
  }
  if (isVideo) {
    const sync: number[] = [];
    samples.forEach((s, i) => {
      if (s.sync) sync.push(i + 1);
    });
    if (sync.length > 0 && sync.length < samples.length) {
      parts.push(box("stss", nums([0, sync.length]), nums(sync)));
    }
  }
  parts.push(stsc, stsz, stco);
  return box("stbl", ...parts);
}


/**
 * Two clips can be joined when their sample entries describe the same codec and
 * geometry. Per-clip bitrate hints inside `esds` legitimately differ, so the
 * comparison looks at the codec identity, not the whole table.
 */
function compatibleSampleEntry(a: Uint8Array, b: Uint8Array, kind: string): boolean {
  const fourcc = (x: Uint8Array) => typeAt(x, 20);
  if (fourcc(a) !== fourcc(b)) return false;
  const entry = (x: Uint8Array) => x.subarray(16);
  const va = new DataView(entry(a).buffer, entry(a).byteOffset, entry(a).byteLength);
  const vb = new DataView(entry(b).buffer, entry(b).byteOffset, entry(b).byteLength);
  if (kind === "vide") {
    if (va.getUint16(32) !== vb.getUint16(32) || va.getUint16(34) !== vb.getUint16(34)) return false;
    const configA = findNested(a, "avcC") ?? findNested(a, "hvcC");
    const configB = findNested(b, "avcC") ?? findNested(b, "hvcC");
    if (configA && configB) return sameBytes(configA, configB);
    return true;
  }
  if (kind === "soun") {
    // channel count and sample rate must match for a gapless join
    return va.getUint16(24) === vb.getUint16(24) && va.getUint32(32) === vb.getUint32(32);
  }
  return true;
}

/** Depth-first search for a box type inside an already-sliced box. */
function findNested(bytes: Uint8Array, type: string): Uint8Array | null {
  for (let o = 0; o + 8 <= bytes.length; o += 1) {
    if (typeAt(bytes, o + 4) === type) {
      const size = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(o);
      if (size >= 8 && o + size <= bytes.length) return bytes.subarray(o, o + size);
    }
  }
  return null;
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false;
  return true;
}

export type JoinedVideo = {
  bytes: Uint8Array;
  /** Real duration of the joined file, in seconds (one decimal). */
  seconds: number;
  hasAudio: boolean;
  parts: number;
};

/** Duration + audio presence of a single MP4, without joining anything. */
export function probeMp4(bytes: Uint8Array): { seconds: number; hasAudio: boolean } | null {
  const parsed = parseFile(bytes);
  if (!parsed) return null;
  let seconds = 0;
  let hasAudio = false;
  for (const track of parsed.tracks) {
    if (track.kind === "soun") hasAudio = true;
    if (track.kind !== "vide" && track.kind !== "soun") continue;
    const total = track.samples.reduce((n, s) => n + s.duration, 0) / track.timescale;
    seconds = Math.max(seconds, total);
  }
  return { seconds: Math.round(seconds * 10) / 10, hasAudio };
}

/**
 * Join clips (in order) into one MP4. Returns null when the clips cannot be
 * joined losslessly, so the caller can fall back instead of shipping a broken
 * file.
 */
export function joinMp4(clips: Uint8Array[]): JoinedVideo | null {
  const usable = clips.filter((c) => c.length > 0);
  if (usable.length === 0) return null;
  if (usable.length === 1) {
    const probe = probeMp4(usable[0]!);
    return probe
      ? { bytes: usable[0]!, seconds: probe.seconds, hasAudio: probe.hasAudio, parts: 1 }
      : null;
  }

  const parsedFiles: Array<{ bytes: Uint8Array; tracks: ParsedTrack[] }> = [];
  let ftyp: Uint8Array | null = null;
  for (const clip of usable) {
    const parsed = parseFile(clip);
    if (!parsed) return null;
    if (!ftyp) ftyp = parsed.ftyp;
    parsedFiles.push({ bytes: clip, tracks: parsed.tracks });
  }
  const first = parsedFiles[0]!;
  const template = first.tracks.filter((t) => t.kind === "vide" || t.kind === "soun");
  if (template.length === 0) return null;

  // Every clip must expose the same kinds with the same codec configuration.
  for (const file of parsedFiles.slice(1)) {
    for (const t of template) {
      const match = file.tracks.find((x) => x.kind === t.kind);
      if (!match || match.timescale !== t.timescale) return null;
      if (!compatibleSampleEntry(match.stsd, t.stsd, t.kind)) return null;
    }
  }

  // Lay out media data: clip by clip, track by track (progressive-friendly).
  const chunks: Uint8Array[] = [];
  const out: OutTrack[] = template.map((t) => ({ source: t, samples: [], totalDuration: 0 }));
  let mediaLength = 0;
  for (const file of parsedFiles) {
    for (const target of out) {
      const source = file.tracks.find((x) => x.kind === target.source.kind);
      if (!source) continue;
      for (const sample of source.samples) {
        const data = file.bytes.subarray(sample.offset, sample.offset + sample.size);
        if (data.length !== sample.size) return null;
        chunks.push(data);
        target.samples.push({ ...sample, offset: mediaLength });
        target.totalDuration += sample.duration;
        mediaLength += sample.size;
      }
    }
  }

  const use64 = mediaLength > 0xffff_0000;
  const durationsMs = out.map((t) =>
    Math.round((t.totalDuration / t.source.timescale) * MOVIE_TIMESCALE),
  );
  const movieMs = Math.max(...durationsMs, 1);

  const build = (mdatStart: number) => {
    const traks = out.map((t, i) => {
      const samples = t.samples.map((s) => ({ ...s, offset: s.offset + mdatStart }));
      const minf = box(
        "minf",
        ...t.source.minfChildren,
        sampleTables(t.source.stsd, samples, t.source.kind === "vide", use64),
      );
      const mdia = box(
        "mdia",
        mdhd(t.source.timescale, t.totalDuration),
        t.source.hdlr,
        minf,
      );
      return box("trak", patchedTkhd(t.source.tkhd, durationsMs[i]!, i + 1), mdia);
    });
    return box("moov", mvhd(movieMs, out.length + 1), ...traks);
  };

  const ftypBox =
    ftyp ??
    box(
      "ftyp",
      new Uint8Array([
        0x69, 0x73, 0x6f, 0x6d, 0, 0, 2, 0, 0x69, 0x73, 0x6f, 0x6d, 0x69, 0x73, 0x6f, 0x32, 0x61,
        0x76, 0x63, 0x31, 0x6d, 0x70, 0x34, 0x31,
      ]),
    );

  // moov length is stable, so one dry run gives the real mdat start.
  const probeMoov = build(0);
  const mdatHeader = mediaLength + 8 > 0xffff_ffff ? 16 : 8;
  const mdatStart = ftypBox.length + probeMoov.length + mdatHeader;
  const moov = build(mdatStart);
  if (moov.length !== probeMoov.length) return null;

  const total = ftypBox.length + moov.length + mdatHeader + mediaLength;
  const bytes = new Uint8Array(total);
  let o = 0;
  bytes.set(ftypBox, o);
  o += ftypBox.length;
  bytes.set(moov, o);
  o += moov.length;
  const view = new DataView(bytes.buffer);
  if (mdatHeader === 8) {
    view.setUint32(o, mediaLength + 8);
    o += 4;
  } else {
    view.setUint32(o, 1);
    o += 4;
  }
  bytes[o] = 0x6d;
  bytes[o + 1] = 0x64;
  bytes[o + 2] = 0x61;
  bytes[o + 3] = 0x74;
  o += 4;
  if (mdatHeader === 16) {
    view.setUint32(o, Math.floor((mediaLength + 16) / 2 ** 32));
    view.setUint32(o + 4, (mediaLength + 16) % 2 ** 32);
    o += 8;
  }
  for (const chunk of chunks) {
    bytes.set(chunk, o);
    o += chunk.length;
  }

  return {
    bytes,
    seconds: Math.round((movieMs / 1000) * 10) / 10,
    hasAudio: out.some((t) => t.source.kind === "soun"),
    parts: usable.length,
  };
}
