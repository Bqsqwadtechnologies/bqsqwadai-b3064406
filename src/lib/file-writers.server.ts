/**
 * Pure-JavaScript file writers used by the AI Studio generators.
 *
 * Everything here must run inside the edge/worker runtime, so there are no
 * native dependencies: PDFs, DOCX (a stored ZIP container) and WAV audio are
 * all assembled byte by byte.
 */

/* -------------------------------------------------------------------------- */
/* PDF                                                                        */
/* -------------------------------------------------------------------------- */

export type PdfBlock =
  | { kind: "title"; text: string }
  | { kind: "heading"; text: string }
  | { kind: "text"; text: string }
  | { kind: "bullet"; text: string }
  | { kind: "rule" }
  | { kind: "space" };

const PAGE_W = 595.28; // A4 points
const PAGE_H = 841.89;
const MARGIN = 56;
const LINE_GAP = 1.38;

/** Rough Helvetica advance width, good enough for wrapping. */
function textWidth(text: string, size: number): number {
  let units = 0;
  for (const ch of text) {
    if ("iIljt.,:;'|!".includes(ch)) units += 0.3;
    else if ("mMwW@".includes(ch)) units += 0.85;
    else if (ch === " ") units += 0.28;
    else units += 0.55;
  }
  return units * size;
}

function wrap(text: string, size: number, maxWidth: number): string[] {
  const out: string[] = [];
  for (const rawLine of text.split(/\n/)) {
    const words = rawLine.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      out.push("");
      continue;
    }
    let line = "";
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (textWidth(candidate, size) > maxWidth && line) {
        out.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

function pdfEscape(text: string): string {
  return (
    text
      // Base-14 fonts are single byte; drop what they cannot render.
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2013\u2014]/g, "-")
      .replace(/[\u2022]/g, "-")
      .replace(/[^\x20-\x7E]/g, "")
      .replace(/\\/g, "\\\\")
      .replace(/\(/g, "\\(")
      .replace(/\)/g, "\\)")
  );
}

/** Build a multi-page, text-only PDF from simple blocks. */
export function buildPdf(blocks: PdfBlock[]): Uint8Array {
  const maxWidth = PAGE_W - MARGIN * 2;
  const pages: string[] = [];
  let ops: string[] = [];
  let y = PAGE_H - MARGIN;

  const newPage = () => {
    pages.push(ops.join("\n"));
    ops = [];
    y = PAGE_H - MARGIN;
  };

  const draw = (text: string, size: number, bold: boolean, indent = 0) => {
    if (y - size * LINE_GAP < MARGIN) newPage();
    y -= size * LINE_GAP;
    ops.push(
      `BT /${bold ? "F2" : "F1"} ${size} Tf 1 0 0 1 ${MARGIN + indent} ${y.toFixed(2)} Tm (${pdfEscape(text)}) Tj ET`,
    );
  };

  for (const block of blocks) {
    switch (block.kind) {
      case "title": {
        for (const line of wrap(block.text, 22, maxWidth)) draw(line, 22, true);
        y -= 8;
        break;
      }
      case "heading": {
        y -= 8;
        for (const line of wrap(block.text, 14, maxWidth)) draw(line, 14, true);
        y -= 2;
        break;
      }
      case "text": {
        for (const line of wrap(block.text, 11, maxWidth)) draw(line, 11, false);
        y -= 4;
        break;
      }
      case "bullet": {
        const lines = wrap(block.text, 11, maxWidth - 14);
        lines.forEach((line, i) => draw(i === 0 ? `- ${line}` : line, 11, false, i === 0 ? 0 : 14));
        break;
      }
      case "rule": {
        if (y - 12 < MARGIN) newPage();
        y -= 10;
        ops.push(
          `0.75 w 0.6 0.6 0.6 RG ${MARGIN} ${y.toFixed(2)} m ${(PAGE_W - MARGIN).toFixed(2)} ${y.toFixed(2)} l S`,
        );
        y -= 6;
        break;
      }
      case "space": {
        y -= 12;
        break;
      }
    }
  }
  pages.push(ops.join("\n"));

  // Assemble objects: 1 catalog, 2 pages tree, 3 F1, 4 F2, then page+content pairs.
  const objects: string[] = [];
  const pageIds = pages.map((_, i) => 5 + i * 2);
  objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
  objects.push(
    `2 0 obj\n<< /Type /Pages /Count ${pages.length} /Kids [${pageIds
      .map((id) => `${id} 0 R`)
      .join(" ")}] >>\nendobj\n`,
  );
  objects.push(`3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`);
  objects.push(`4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n`);
  pages.forEach((content, i) => {
    const pageId = pageIds[i]!;
    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pageId + 1} 0 R >>\nendobj\n`,
    );
    objects.push(
      `${pageId + 1} 0 obj\n<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n`,
    );
  });

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i += 1) bytes[i] = pdf.charCodeAt(i) & 0xff;
  return bytes;
}

/** Turn light markdown into PDF blocks. */
export function markdownToBlocks(markdown: string, title?: string): PdfBlock[] {
  const blocks: PdfBlock[] = [];
  if (title) {
    blocks.push({ kind: "title", text: title }, { kind: "rule" });
  }
  for (const raw of markdown.split(/\n/)) {
    const line = raw.replace(/\*\*/g, "").replace(/`/g, "").trimEnd();
    if (!line.trim()) {
      blocks.push({ kind: "space" });
    } else if (/^#{1,6}\s/.test(line)) {
      blocks.push({ kind: "heading", text: line.replace(/^#{1,6}\s*/, "") });
    } else if (/^\s*([-*•]|\d+\.)\s+/.test(line)) {
      blocks.push({ kind: "bullet", text: line.replace(/^\s*([-*•]|\d+\.)\s+/, "") });
    } else if (/^\s*---+\s*$/.test(line)) {
      blocks.push({ kind: "rule" });
    } else {
      blocks.push({ kind: "text", text: line.trim() });
    }
  }
  return blocks;
}

/* -------------------------------------------------------------------------- */
/* ZIP + DOCX                                                                 */
/* -------------------------------------------------------------------------- */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) crc = CRC_TABLE[(crc ^ data[i]!) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Minimal store-only ZIP writer (no compression) — accepted by Word/Excel. */
export function buildZip(entries: Array<{ path: string; data: string | Uint8Array }>): Uint8Array {
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;

  const u16 = (v: number) => [v & 0xff, (v >>> 8) & 0xff];
  const u32 = (v: number) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.path);
    const data = typeof entry.data === "string" ? encoder.encode(entry.data) : entry.data;
    const crc = crc32(data);
    const local = [
      ...u32(0x04034b50),
      ...u16(20),
      ...u16(0),
      ...u16(0),
      ...u16(0),
      ...u16(0),
      ...u32(crc),
      ...u32(data.length),
      ...u32(data.length),
      ...u16(nameBytes.length),
      ...u16(0),
    ];
    const localBytes = new Uint8Array(local.length + nameBytes.length + data.length);
    localBytes.set(local, 0);
    localBytes.set(nameBytes, local.length);
    localBytes.set(data, local.length + nameBytes.length);
    locals.push(localBytes);

    const central = [
      ...u32(0x02014b50),
      ...u16(20),
      ...u16(20),
      ...u16(0),
      ...u16(0),
      ...u16(0),
      ...u16(0),
      ...u32(crc),
      ...u32(data.length),
      ...u32(data.length),
      ...u16(nameBytes.length),
      ...u16(0),
      ...u16(0),
      ...u16(0),
      ...u16(0),
      ...u32(0),
      ...u32(offset),
    ];
    const centralBytes = new Uint8Array(central.length + nameBytes.length);
    centralBytes.set(central, 0);
    centralBytes.set(nameBytes, central.length);
    centrals.push(centralBytes);
    offset += localBytes.length;
  }

  const centralSize = centrals.reduce((sum, c) => sum + c.length, 0);
  const end = new Uint8Array([
    ...u32(0x06054b50),
    ...u16(0),
    ...u16(0),
    ...u16(entries.length),
    ...u16(entries.length),
    ...u32(centralSize),
    ...u32(offset),
    ...u16(0),
  ]);

  const total = offset + centralSize + end.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const part of [...locals, ...centrals, end]) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

function xmlEscape(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Build a .docx from light markdown. */
export function buildDocx(markdown: string, title?: string): Uint8Array {
  const paragraphs: string[] = [];
  const para = (text: string, opts: { size?: number; bold?: boolean; bullet?: boolean } = {}) => {
    const size = (opts.size ?? 11) * 2;
    paragraphs.push(
      `<w:p><w:pPr>${opts.bullet ? '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' : ""}<w:spacing w:after="120"/></w:pPr>` +
        `<w:r><w:rPr>${opts.bold ? "<w:b/>" : ""}<w:sz w:val="${size}"/></w:rPr>` +
        `<w:t xml:space="preserve">${xmlEscape(text)}</w:t></w:r></w:p>`,
    );
  };

  if (title) para(title, { size: 20, bold: true });
  for (const raw of markdown.split(/\n/)) {
    const line = raw.replace(/\*\*/g, "").replace(/`/g, "").trim();
    if (!line) continue;
    if (/^#{1,6}\s/.test(line)) para(line.replace(/^#{1,6}\s*/, ""), { size: 14, bold: true });
    else if (/^([-*•]|\d+\.)\s+/.test(line))
      para(line.replace(/^([-*•]|\d+\.)\s+/, ""), { bullet: true });
    else if (/^---+$/.test(line)) continue;
    else para(line);
  }

  const document =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:body>${paragraphs.join("")}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>` +
    `<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr></w:body></w:document>`;

  const numbering =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/>` +
    `<w:lvlText w:val="&#8226;"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum>` +
    `<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;

  return buildZip([
    {
      path: "[Content_Types].xml",
      data:
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>` +
        `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
        `<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>` +
        `</Types>`,
    },
    {
      path: "_rels/.rels",
      data:
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
        `</Relationships>`,
    },
    {
      path: "word/_rels/document.xml.rels",
      data:
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>` +
        `</Relationships>`,
    },
    { path: "word/numbering.xml", data: numbering },
    { path: "word/document.xml", data: document },
  ]);
}

/* -------------------------------------------------------------------------- */
/* WAV audio                                                                  */
/* -------------------------------------------------------------------------- */

const SAMPLE_RATE = 22050;

export type MusicSpec = {
  title: string;
  tempo: number;
  /** Chord names, e.g. ["Am", "F", "C", "G"] — one per bar. */
  chords: string[];
  /** Melody: note names with beat durations, e.g. [{ note: "A4", beats: 1 }]. */
  melody: Array<{ note: string; beats: number }>;
  /** Feel of the track, used to shape the tone. */
  mood?: string;
};

const NOTE_OFFSETS: Record<string, number> = {
  C: 0,
  "C#": 1,
  Db: 1,
  D: 2,
  "D#": 3,
  Eb: 3,
  E: 4,
  F: 5,
  "F#": 6,
  Gb: 6,
  G: 7,
  "G#": 8,
  Ab: 8,
  A: 9,
  "A#": 10,
  Bb: 10,
  B: 11,
};

function noteToFreq(note: string): number | null {
  const match = /^([A-G][#b]?)(-?\d)$/.exec(note.trim());
  if (!match) return null;
  const semis = NOTE_OFFSETS[match[1]!];
  if (semis === undefined) return null;
  const octave = Number(match[2]);
  const midi = (octave + 1) * 12 + semis;
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function chordFreqs(chord: string): number[] {
  const match = /^([A-G][#b]?)(m|min|maj|M|dim|aug|sus|7|m7|maj7)?/.exec(chord.trim());
  if (!match) return [];
  const root = NOTE_OFFSETS[match[1]!];
  if (root === undefined) return [];
  const quality = match[2] ?? "";
  const minor = quality.startsWith("m") && !quality.startsWith("maj");
  const intervals = minor ? [0, 3, 7] : quality === "dim" ? [0, 3, 6] : [0, 4, 7];
  if (quality.includes("7")) intervals.push(minor ? 10 : 11);
  return intervals.map((interval) => {
    const midi = 48 + root + interval; // around C3
    return 440 * Math.pow(2, (midi - 69) / 12);
  });
}

function encodeWav(samples: Float32Array): Uint8Array {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const ascii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };
  ascii(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]!));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }
  return bytes;
}

/** Render a music spec into a WAV track (pads, bass and melody). */
export function renderMusic(spec: MusicSpec, maxSeconds = 45): Uint8Array {
  const tempo = Math.min(200, Math.max(50, spec.tempo || 96));
  const beat = 60 / tempo;
  const chords = spec.chords.length ? spec.chords : ["Am", "F", "C", "G"];
  const melody = spec.melody.length ? spec.melody : [];
  const melodyBeats = melody.reduce((sum, note) => sum + Math.max(0.25, note.beats || 1), 0);
  const totalBeats = Math.max(melodyBeats, chords.length * 4);
  const seconds = Math.min(maxSeconds, Math.max(8, totalBeats * beat));
  const length = Math.floor(seconds * SAMPLE_RATE);
  const buffer = new Float32Array(length);
  const soft = /calm|ambient|lofi|lo-fi|sleep|relax|slow|sad/i.test(spec.mood ?? "");

  const addTone = (
    freq: number,
    startSec: number,
    durSec: number,
    gain: number,
    harmonic: number,
  ) => {
    const start = Math.floor(startSec * SAMPLE_RATE);
    const dur = Math.floor(durSec * SAMPLE_RATE);
    const attack = Math.max(1, Math.floor(dur * 0.08));
    const release = Math.max(1, Math.floor(dur * 0.35));
    for (let i = 0; i < dur; i += 1) {
      const index = start + i;
      if (index >= length) break;
      const t = i / SAMPLE_RATE;
      let env = 1;
      if (i < attack) env = i / attack;
      else if (i > dur - release) env = Math.max(0, (dur - i) / release);
      const phase = 2 * Math.PI * freq * t;
      const value =
        Math.sin(phase) + harmonic * Math.sin(2 * phase) + harmonic * 0.4 * Math.sin(3 * phase);
      buffer[index]! += value * env * gain;
    }
  };

  // Chord pads + bass, one chord per bar, looping to fill the track.
  const barSec = beat * 4;
  for (let bar = 0; bar * barSec < seconds; bar += 1) {
    const chord = chords[bar % chords.length]!;
    const freqs = chordFreqs(chord);
    const start = bar * barSec;
    freqs.forEach((freq, i) =>
      addTone(freq, start, barSec * 0.98, i === 0 ? 0.1 : 0.07, soft ? 0.05 : 0.12),
    );
    if (freqs[0]) {
      addTone(freqs[0] / 2, start, beat * 0.9, 0.13, 0.02);
      addTone(freqs[0] / 2, start + beat * 2, beat * 0.9, 0.1, 0.02);
    }
  }

  // Melody line on top, repeated until the track ends.
  if (melody.length) {
    let cursor = 0;
    while (cursor < seconds) {
      for (const note of melody) {
        const dur = Math.max(0.25, note.beats || 1) * beat;
        const freq = noteToFreq(note.note);
        if (freq) addTone(freq, cursor, dur * 0.92, 0.16, soft ? 0.06 : 0.18);
        cursor += dur;
        if (cursor >= seconds) break;
      }
    }
  }

  // Normalise and soften the edges.
  let peak = 0;
  for (let i = 0; i < length; i += 1) peak = Math.max(peak, Math.abs(buffer[i]!));
  const scale = peak > 0 ? 0.86 / peak : 1;
  const fade = Math.floor(SAMPLE_RATE * 0.4);
  for (let i = 0; i < length; i += 1) {
    let gain = scale;
    if (i < fade) gain *= i / fade;
    if (i > length - fade) gain *= Math.max(0, (length - i) / fade);
    buffer[i]! *= gain;
  }
  return encodeWav(buffer);
}
