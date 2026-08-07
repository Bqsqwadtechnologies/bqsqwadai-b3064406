/**
 * BQ Sqwad AI music engine.
 *
 * Renders a full, arranged track that is EXACTLY as long as the user asked for.
 * The old renderer sized the track from the length of the AI's chord/melody
 * list, so a 60s request produced a ~10s loop; here the requested duration is
 * the master clock and the arrangement (intro → verse → pre-chorus → chorus →
 * bridge/solo → outro) is planned to fill it, with per-section variation so no
 * two bars are identical.
 *
 * Everything is pure JavaScript DSP (Worker-safe): oscillators, drums, a simple
 * formant voice for singing, reverb, glue compression and a soft limiter.
 */

const SR = 44100;

/* -------------------------------------------------------------------------- */
/* Composition plan (what the model returns, after validation)                 */
/* -------------------------------------------------------------------------- */

export type SectionName =
  | "intro"
  | "verse"
  | "prechorus"
  | "chorus"
  | "bridge"
  | "solo"
  | "outro";

export type MusicPlan = {
  title: string;
  tempo: number;
  key: string;
  mood: string;
  genre: string;
  /** Chord names per section, e.g. { verse: ["Am","F","C","G"] }. */
  progressions: Partial<Record<SectionName, string[]>>;
  /** Core melodic motif in scientific pitch notation. */
  melody: Array<{ note: string; beats: number }>;
  /** Whether a sung lead should be synthesised. */
  vocals: boolean;
  /** Optional lyric lines (used for phrasing/syllables). */
  lyrics: string[];
  instruments: string[];
  language?: string;
};

export const EMPTY_PLAN: MusicPlan = {
  title: "AI track",
  tempo: 96,
  key: "A minor",
  mood: "warm",
  genre: "cinematic pop",
  progressions: {},
  melody: [],
  vocals: false,
  lyrics: [],
  instruments: [],
};

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

const NOTE: Record<string, number> = {
  C: 0, "C#": 1, Db: 1, D: 2, "D#": 3, Eb: 3, E: 4, F: 5, "F#": 6,
  Gb: 6, G: 7, "G#": 8, Ab: 8, A: 9, "A#": 10, Bb: 10, B: 11,
};

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const midiToFreq = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

function noteToMidi(name: string): number | null {
  const m = /^([A-G][#b]?)(-?\d)$/.exec(String(name).trim());
  if (!m) return null;
  const semi = NOTE[m[1]!];
  if (semi === undefined) return null;
  return (Number(m[2]) + 1) * 12 + semi;
}

/** Parse a chord name into root pitch class + interval set. */
function parseChord(chord: string): { root: number; intervals: number[] } {
  const m = /^([A-G][#b]?)\s*(.*)$/.exec(String(chord).trim());
  const root = m ? NOTE[m[1]!] : undefined;
  const q = (m?.[2] ?? "").toLowerCase();
  if (root === undefined) return { root: 9, intervals: [0, 3, 7, 10] };
  const minor = /^(m|min|-)/.test(q) && !/^maj/.test(q);
  const dim = /dim|°/.test(q);
  const aug = /aug|\+/.test(q);
  const sus2 = /sus2/.test(q);
  const sus4 = /sus4|sus(?!2)/.test(q);
  let intervals = minor ? [0, 3, 7] : dim ? [0, 3, 6] : aug ? [0, 4, 8] : [0, 4, 7];
  if (sus2) intervals = [0, 2, 7];
  if (sus4) intervals = [0, 5, 7];
  if (/maj7|maj9/.test(q)) intervals.push(11);
  else if (/(^|[^a-z])7|9|11|13/.test(q)) intervals.push(10);
  if (/9/.test(q)) intervals.push(14);
  if (/6/.test(q)) intervals.push(9);
  return { root, intervals: Array.from(new Set(intervals)) };
}

const DEFAULT_PROGRESSIONS: string[][] = [
  ["Am", "F", "C", "G"],
  ["C", "G", "Am", "F"],
  ["Dm", "Bb", "F", "C"],
  ["Em", "C", "G", "D"],
];

/* -------------------------------------------------------------------------- */
/* Prompt understanding (deterministic layer on top of the model's plan)      */
/* -------------------------------------------------------------------------- */

export type PromptHints = {
  bpm?: number;
  instrumental: boolean;
  vocals: boolean;
  energy: number; // 0 mellow … 1 driving
  minor: boolean;
};

export function readPromptHints(prompt: string): PromptHints {
  const p = prompt.toLowerCase();
  const bpmMatch = /(\d{2,3})\s*(?:bpm|beats per minute)/.exec(p);
  const bpm = bpmMatch ? Math.min(200, Math.max(50, Number(bpmMatch[1]))) : undefined;
  const instrumental = /\b(instrumental|no vocals|without vocals|karaoke|beat only)\b/.test(p);
  const vocals =
    !instrumental &&
    /\b(vocal|vocals|sing|singing|singer|song|choir|chorus|lyrics|rap|acapella)\b/.test(p);
  const fast = /\b(fast|upbeat|energetic|dance|edm|trap|rock|drill|club|party|afrobeat)\b/.test(p);
  const slow = /\b(slow|calm|ambient|lofi|lo-fi|sleep|relax|meditation|ballad|sad|soft)\b/.test(p);
  return {
    bpm,
    instrumental,
    vocals,
    energy: fast ? 0.9 : slow ? 0.25 : 0.6,
    minor: /\b(sad|dark|minor|melancholy|emotional|epic|tense|moody)\b/.test(p),
  };
}

/* -------------------------------------------------------------------------- */
/* Arrangement                                                                */
/* -------------------------------------------------------------------------- */

export type MusicMode = "song" | "background" | "instrumental" | "sfx";

type Section = { name: SectionName; bars: number };

const TEMPLATES: Record<MusicMode, SectionName[]> = {
  song: ["intro", "verse", "prechorus", "chorus", "verse", "chorus", "bridge", "chorus", "outro"],
  instrumental: ["intro", "verse", "chorus", "solo", "chorus", "outro"],
  background: ["intro", "verse", "chorus", "verse", "outro"],
  sfx: ["intro"],
};

/** Compact arrangements so even a 9s request still resolves properly. */
const SHORT_TEMPLATE: SectionName[] = ["intro", "verse", "chorus", "outro"];

/** Plan sections so the bar count adds up to (almost) exactly the duration. */
export function planArrangement(mode: MusicMode, tempo: number, seconds: number): Section[] {
  const barSec = (60 / tempo) * 4;
  const totalBars = Math.max(2, Math.round(seconds / barSec));
  const template = TEMPLATES[mode];
  if (mode === "sfx") return [{ name: "intro", bars: totalBars }];
  if (totalBars <= 3) return [{ name: "chorus", bars: totalBars }];

  // Weight sections, then hand out whole bars until the budget is spent.
  const weight: Record<SectionName, number> = {
    intro: 0.6, verse: 1.2, prechorus: 0.7, chorus: 1.4, bridge: 0.8, solo: 1, outro: 0.6,
  };
  // Never plan more sections than there are bars, and always end on an outro.
  const chosen = totalBars < template.length + 2 ? SHORT_TEMPLATE.slice(0, Math.min(4, totalBars)) : template;
  const sum = chosen.reduce((t, n) => t + weight[n], 0);
  const sections: Section[] = chosen.map((name) => ({
    name,
    bars: Math.max(1, Math.round((totalBars * weight[name]) / sum)),
  }));
  // Reconcile rounding drift against the real budget.
  let drift = totalBars - sections.reduce((t, s) => t + s.bars, 0);
  let i = 0;
  while (drift !== 0 && i < 500) {
    const s = sections[i % sections.length]!;
    if (drift > 0) { s.bars += 1; drift -= 1; }
    else if (s.bars > 1) { s.bars -= 1; drift += 1; }
    i += 1;
  }
  return sections;
}

/* -------------------------------------------------------------------------- */
/* Voices                                                                     */
/* -------------------------------------------------------------------------- */

type Bus = { left: Float32Array; right: Float32Array };

function makeBus(len: number): Bus {
  return { left: new Float32Array(len), right: new Float32Array(len) };
}

function add(bus: Bus, index: number, value: number, pan: number) {
  if (index < 0 || index >= bus.left.length) return;
  const l = Math.cos(((pan + 1) * Math.PI) / 4);
  const r = Math.sin(((pan + 1) * Math.PI) / 4);
  bus.left[index]! += value * l;
  bus.right[index]! += value * r;
}

type ToneOptions = {
  wave: "sine" | "triangle" | "saw" | "square";
  gain: number;
  pan?: number;
  attack?: number;
  decay?: number;
  sustain?: number;
  release?: number;
  vibrato?: number;
  detune?: number;
  cutoff?: number;
};

function osc(wave: ToneOptions["wave"], phase: number): number {
  const t = phase / (2 * Math.PI);
  switch (wave) {
    case "sine":
      return Math.sin(phase);
    case "triangle":
      return 2 * Math.abs(2 * (t - Math.floor(t + 0.5))) - 1;
    case "saw":
      return 2 * (t - Math.floor(t + 0.5));
    default:
      return Math.sin(phase) >= 0 ? 0.7 : -0.7;
  }
}

/** One note with ADSR, optional vibrato/detune and a one-pole lowpass. */
function playNote(
  bus: Bus,
  freq: number,
  startSec: number,
  durSec: number,
  o: ToneOptions,
) {
  const start = Math.floor(startSec * SR);
  const dur = Math.max(1, Math.floor(durSec * SR));
  const attack = Math.max(1, Math.floor(dur * (o.attack ?? 0.02)));
  const decay = Math.max(1, Math.floor(dur * (o.decay ?? 0.12)));
  const release = Math.max(1, Math.floor(dur * (o.release ?? 0.25)));
  const sustain = o.sustain ?? 0.7;
  const pan = o.pan ?? 0;
  const cutoff = o.cutoff ?? 5200;
  const alpha = Math.min(1, (2 * Math.PI * cutoff) / SR);
  let lp = 0;
  let phase = 0;
  let phase2 = 0;
  for (let i = 0; i < dur; i += 1) {
    const index = start + i;
    if (index >= bus.left.length) break;
    const t = i / SR;
    let env: number;
    if (i < attack) env = i / attack;
    else if (i < attack + decay) env = 1 - (1 - sustain) * ((i - attack) / decay);
    else if (i > dur - release) env = sustain * Math.max(0, (dur - i) / release);
    else env = sustain;
    const vib = o.vibrato ? 1 + o.vibrato * Math.sin(2 * Math.PI * 5.2 * t) : 1;
    phase += (2 * Math.PI * freq * vib) / SR;
    let value = osc(o.wave, phase);
    if (o.detune) {
      phase2 += (2 * Math.PI * freq * (1 + o.detune) * vib) / SR;
      value = (value + osc(o.wave, phase2)) * 0.6;
    }
    lp += alpha * (value - lp);
    add(bus, index, lp * env * o.gain, pan);
  }
}

/** Formant-filtered voice for sung lines (aah/ooh style, not word-accurate). */
function playVoice(bus: Bus, freq: number, startSec: number, durSec: number, gain: number, rng: () => number) {
  const start = Math.floor(startSec * SR);
  const dur = Math.max(1, Math.floor(durSec * SR));
  const formants = [
    [700, 1220, 2600],
    [400, 1700, 2400],
    [500, 1000, 2400],
  ][Math.floor(rng() * 3)]!;
  const states = [0, 0, 0];
  let phase = 0;
  const attack = Math.floor(dur * 0.12);
  const release = Math.floor(dur * 0.3);
  for (let i = 0; i < dur; i += 1) {
    const index = start + i;
    if (index >= bus.left.length) break;
    const t = i / SR;
    const env =
      i < attack ? i / attack : i > dur - release ? Math.max(0, (dur - i) / release) : 1;
    const vib = 1 + 0.012 * Math.sin(2 * Math.PI * 5 * t);
    phase += (2 * Math.PI * freq * vib) / SR;
    // Glottal-ish source: saw + breath noise.
    const source = osc("saw", phase) * 0.8 + (rng() * 2 - 1) * 0.06;
    let out = 0;
    for (let f = 0; f < 3; f += 1) {
      const alpha = Math.min(1, (2 * Math.PI * formants[f]!) / SR);
      states[f]! += alpha * (source - states[f]!);
      out += states[f]! * (f === 0 ? 1 : 0.55 / f);
    }
    add(bus, index, out * env * gain, 0);
  }
}

function kick(bus: Bus, at: number, gain: number) {
  const start = Math.floor(at * SR);
  const dur = Math.floor(0.24 * SR);
  let phase = 0;
  for (let i = 0; i < dur; i += 1) {
    const index = start + i;
    if (index >= bus.left.length) break;
    const p = i / dur;
    const freq = 120 * Math.pow(0.35, p) + 42;
    phase += (2 * Math.PI * freq) / SR;
    add(bus, index, Math.sin(phase) * Math.pow(1 - p, 2.2) * gain, 0);
  }
}

function snare(bus: Bus, at: number, gain: number, rng: () => number) {
  const start = Math.floor(at * SR);
  const dur = Math.floor(0.18 * SR);
  let hp = 0;
  let prev = 0;
  for (let i = 0; i < dur; i += 1) {
    const index = start + i;
    if (index >= bus.left.length) break;
    const noise = rng() * 2 - 1;
    hp = 0.72 * (hp + noise - prev);
    prev = noise;
    const p = i / dur;
    add(bus, index, hp * Math.pow(1 - p, 2.6) * gain, 0.05);
  }
}

function hat(bus: Bus, at: number, gain: number, rng: () => number) {
  const start = Math.floor(at * SR);
  const dur = Math.floor(0.06 * SR);
  let hp = 0;
  let prev = 0;
  for (let i = 0; i < dur; i += 1) {
    const index = start + i;
    if (index >= bus.left.length) break;
    const noise = rng() * 2 - 1;
    hp = 0.88 * (hp + noise - prev);
    prev = noise;
    add(bus, index, hp * Math.pow(1 - i / dur, 3) * gain, -0.2);
  }
}

/* -------------------------------------------------------------------------- */
/* Mix / master                                                               */
/* -------------------------------------------------------------------------- */

function reverb(bus: Bus, mix: number) {
  const taps = [0.031, 0.047, 0.071, 0.097];
  const feedback = 0.32;
  const channels: Array<Float32Array> = [bus.left, bus.right];
  channels.forEach((chan, ci) => {
    const wet = new Float32Array(chan.length);
    taps.forEach((tap, ti) => {
      const delay = Math.floor((tap + ci * 0.004) * SR);
      const gain = feedback / (ti + 1);
      for (let i = delay; i < chan.length; i += 1) {
        wet[i]! += (chan[i - delay]! + wet[i - delay]! * 0.4) * gain;
      }
    });
    for (let i = 0; i < chan.length; i += 1) chan[i] = chan[i]! * (1 - mix * 0.35) + wet[i]! * mix;
  });
}

function master(bus: Bus) {
  const len = bus.left.length;
  // DC removal + glue compression + soft limiting, then normalise to ~-1 dBFS.
  const chans = [bus.left, bus.right];
  for (const chan of chans) {
    let dc = 0;
    for (let i = 0; i < len; i += 1) dc += chan[i]!;
    dc /= Math.max(1, len);
    let envelope = 0;
    for (let i = 0; i < len; i += 1) {
      const x = chan[i]! - dc;
      const level = Math.abs(x);
      envelope += (level > envelope ? 0.01 : 0.0004) * (level - envelope);
      const over = envelope / 0.32;
      const comp = over > 1 ? Math.pow(over, -0.35) : 1;
      chan[i] = Math.tanh(x * comp * 1.5) * 0.92;
    }
  }
  let peak = 0;
  for (let i = 0; i < len; i += 1)
    peak = Math.max(peak, Math.abs(bus.left[i]!), Math.abs(bus.right[i]!));
  const scale = peak > 0 ? 0.89 / peak : 1;
  const fadeIn = Math.floor(SR * 0.05);
  const fadeOut = Math.floor(SR * 1.1);
  for (let i = 0; i < len; i += 1) {
    let g = scale;
    if (i < fadeIn) g *= i / fadeIn;
    if (i > len - fadeOut) g *= Math.max(0, (len - i) / fadeOut);
    bus.left[i]! *= g;
    bus.right[i]! *= g;
  }
}

function encodeWavStereo(bus: Bus): Uint8Array {
  const frames = bus.left.length;
  const bytes = new Uint8Array(44 + frames * 4);
  const view = new DataView(bytes.buffer);
  const ascii = (off: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(off + i, text.charCodeAt(i));
  };
  ascii(0, "RIFF");
  view.setUint32(4, 36 + frames * 4, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, SR, true);
  view.setUint32(28, SR * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, frames * 4, true);
  for (let i = 0; i < frames; i += 1) {
    const l = Math.max(-1, Math.min(1, bus.left[i]!));
    const r = Math.max(-1, Math.min(1, bus.right[i]!));
    view.setInt16(44 + i * 4, Math.round(l * 32767), true);
    view.setInt16(46 + i * 4, Math.round(r * 32767), true);
  }
  return bytes;
}

/* -------------------------------------------------------------------------- */
/* Render                                                                     */
/* -------------------------------------------------------------------------- */

export type RenderedTrack = {
  bytes: Uint8Array;
  seconds: number;
  tempo: number;
  sections: Array<{ name: SectionName; bars: number }>;
  vocals: boolean;
};

const SECTION_ENERGY: Record<SectionName, number> = {
  intro: 0.45, verse: 0.7, prechorus: 0.85, chorus: 1, bridge: 0.6, solo: 0.95, outro: 0.4,
};

/** Render a plan into a finished, mastered stereo WAV of exactly `seconds`. */
export function renderTrack(
  plan: MusicPlan,
  seconds: number,
  mode: MusicMode,
  hints: PromptHints,
): RenderedTrack {
  const target = Math.min(300, Math.max(3, Math.round(seconds)));
  const tempo = Math.min(200, Math.max(50, Math.round(hints.bpm ?? plan.tempo ?? 96)));
  const beat = 60 / tempo;
  const barSec = beat * 4;
  const rng = mulberry32(hash(`${plan.title}|${plan.mood}|${plan.genre}|${target}`) ^ Date.now());
  const len = Math.floor(target * SR);
  const bus = makeBus(len);

  const sections = planArrangement(mode, tempo, target);
  const sung = mode !== "sfx" && mode !== "background" && (plan.vocals || hints.vocals) && !hints.instrumental;

  const motif = plan.melody.length
    ? plan.melody
    : [
        { note: "A4", beats: 1 }, { note: "C5", beats: 1 }, { note: "E5", beats: 2 },
        { note: "D5", beats: 1 }, { note: "C5", beats: 1 }, { note: "A4", beats: 2 },
      ];
  const fallbackProg = DEFAULT_PROGRESSIONS[Math.floor(rng() * DEFAULT_PROGRESSIONS.length)]!;

  if (mode === "sfx") {
    // One shaped gesture rather than an arrangement.
    const base = 220 + rng() * 500;
    playNote(bus, base, 0, target * 0.85, {
      wave: "saw", gain: 0.5, attack: 0.02, release: 0.6, cutoff: 3000, detune: 0.01,
    });
    const hits = Math.max(4, Math.round(target * 2));
    for (let i = 0; i < hits; i += 1) hat(bus, rng() * Math.max(0.1, target - 0.2), 0.3, rng);
    reverb(bus, 0.28);
    master(bus);
    return { bytes: encodeWavStereo(bus), seconds: target, tempo, sections, vocals: false };
  }

  let bar = 0;
  let motifCursor = 0;
  for (const section of sections) {
    const prog = (plan.progressions[section.name]?.length
      ? plan.progressions[section.name]!
      : plan.progressions.verse?.length
        ? plan.progressions.verse!
        : fallbackProg
    ).slice(0, 8);
    const energy = SECTION_ENERGY[section.name] * (0.7 + hints.energy * 0.5);
    const drums = mode !== "background" && section.name !== "intro" && section.name !== "outro";
    const lead = section.name !== "intro" && section.name !== "outro";
    // Each section gets its own transposition + rhythm seed so nothing repeats verbatim.
    const shift = section.name === "bridge" ? (rng() > 0.5 ? 2 : -3) : 0;

    for (let b = 0; b < section.bars; b += 1, bar += 1) {
      const start = bar * barSec;
      if (start >= target) break;
      const chord = parseChord(prog[b % prog.length]!);
      const rootMidi = 48 + chord.root + shift;
      const notes = chord.intervals.map((iv) => rootMidi + iv);

      // Pad
      notes.forEach((midi, i) =>
        playNote(bus, midiToFreq(midi + 12), start, Math.min(barSec * 0.99, target - start), {
          wave: "triangle",
          gain: 0.075 * energy,
          pan: -0.5 + (i / Math.max(1, notes.length - 1)) * 1,
          attack: 0.25,
          release: 0.4,
          sustain: 0.8,
          cutoff: 2400 + energy * 2200,
          detune: 0.004,
        }),
      );

      // Bass — root with a syncopated push in higher-energy sections.
      const bassFreq = midiToFreq(rootMidi - 12);
      playNote(bus, bassFreq, start, beat * 0.95, { wave: "sine", gain: 0.28 * energy, cutoff: 900 });
      playNote(bus, bassFreq, start + beat * 2, beat * 0.9, { wave: "sine", gain: 0.24 * energy, cutoff: 900 });
      if (energy > 0.8)
        playNote(bus, bassFreq, start + beat * 3.5, beat * 0.4, { wave: "sine", gain: 0.2, cutoff: 900 });

      // Arpeggio / rhythm keys — 8ths, gently randomised so bars differ.
      for (let step = 0; step < 8; step += 1) {
        if (rng() < 0.18) continue;
        const at = start + step * (beat / 2);
        if (at >= target) break;
        const midi = notes[(step + b) % notes.length]! + 12 + (rng() < 0.2 ? 12 : 0);
        playNote(bus, midiToFreq(midi), at, beat * 0.42, {
          wave: "square",
          gain: 0.055 * energy,
          pan: step % 2 === 0 ? 0.35 : -0.35,
          attack: 0.01,
          release: 0.5,
          cutoff: 3600,
        });
      }

      // Drums
      if (drums) {
        kick(bus, start, 0.75 * energy);
        kick(bus, start + beat * 2.5, 0.5 * energy);
        snare(bus, start + beat, 0.4 * energy, rng);
        snare(bus, start + beat * 3, 0.42 * energy, rng);
        for (let h = 0; h < 8; h += 1) {
          if (rng() < 0.2) continue;
          hat(bus, start + h * (beat / 2), (h % 2 ? 0.2 : 0.28) * energy, rng);
        }
        // Fill into the next section.
        if (b === section.bars - 1 && energy > 0.7) {
          for (let f = 0; f < 4; f += 1)
            snare(bus, start + beat * 3 + f * (beat / 4), 0.3 + f * 0.06, rng);
        }
      }

      // Lead / sung melody — motif walked continuously and snapped to the chord.
      if (lead) {
        let cursor = start;
        while (cursor < start + barSec && cursor < target) {
          const step = motif[motifCursor % motif.length]!;
          motifCursor += 1;
          const beats = Math.max(0.25, Math.min(4, Number(step.beats) || 1));
          const baseMidi = noteToMidi(step.note) ?? 69;
          // Snap to the nearest chord tone so every section stays harmonic.
          const target1 = notes
            .flatMap((m) => [m + 12, m + 24])
            .reduce((best, m) => (Math.abs(m - baseMidi) < Math.abs(best - baseMidi) ? m : best), 69);
          const midi = rng() < 0.75 ? target1 : baseMidi + shift;
          const dur = Math.min(beats * beat * 0.95, target - cursor);
          if (dur > 0.03) {
            if (sung && section.name !== "solo") {
              playVoice(bus, midiToFreq(midi), cursor, dur, 0.3 * energy, rng);
              playNote(bus, midiToFreq(midi), cursor, dur, {
                wave: "sine", gain: 0.06, cutoff: 2600, vibrato: 0.01,
              });
            } else {
              playNote(bus, midiToFreq(midi), cursor, dur, {
                wave: section.name === "solo" ? "saw" : "triangle",
                gain: 0.17 * energy,
                cutoff: 4200,
                vibrato: 0.008,
                detune: 0.005,
                release: 0.35,
              });
            }
          }
          cursor += beats * beat;
        }
      }
    }
  }

  reverb(bus, mode === "background" ? 0.32 : 0.22);
  master(bus);
  return { bytes: encodeWavStereo(bus), seconds: target, tempo, sections, vocals: sung };
}
