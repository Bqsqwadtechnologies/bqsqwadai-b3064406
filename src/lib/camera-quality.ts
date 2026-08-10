/**
 * Client-safe Smart Camera quality policy and assessment maths.
 *
 * The Live Camera assistant continuously measures how usable the current frame
 * is (clarity, brightness, motion, capture resolution). When detail is being
 * lost it ASKS the user for permission before moving to a higher capture
 * quality, because higher quality costs more credits per second.
 *
 * Everything here is pure and shared: the browser uses it to measure frames and
 * to phrase the question, the server uses the exact same rules to decide what
 * is allowed and what it costs — the browser never decides a price.
 */
import { QUALITY_LABEL, type QualityLevel } from "@/lib/quality-pricing";

/** Capture height that each quality tier is expected to deliver. */
export const QUALITY_MIN_HEIGHT: Record<QualityLevel, number> = {
  standard: 700,
  hd: 1000,
  "2k": 1380,
  "4k": 2000,
};

export const QUALITY_ORDER: QualityLevel[] = ["standard", "hd", "2k", "4k"];

export type CameraQualityPolicy = {
  /** Master switch for the whole adaptive-quality behaviour. */
  smartEnabled: boolean;
  /** Ask for permission before switching (always true in production). */
  askBeforeUpgrade: boolean;
  defaultQuality: QualityLevel;
  maxQuality: QualityLevel;
  /** Mean gradient (0..1) below which the frame is considered soft/blurry. */
  sharpnessFloor: number;
  /** Mean luma (0..1) bounds outside which lighting is considered poor. */
  darkFloor: number;
  brightCeiling: number;
  /** Seconds of camera time the user must still afford at the higher rate. */
  minSecondsAffordable: number;
  /** Minimum gap between two suggestions, in seconds. */
  cooldownSeconds: number;
};

export const DEFAULT_CAMERA_QUALITY_POLICY: CameraQualityPolicy = {
  smartEnabled: true,
  askBeforeUpgrade: true,
  defaultQuality: "standard",
  maxQuality: "4k",
  sharpnessFloor: 0.055,
  darkFloor: 0.18,
  brightCeiling: 0.9,
  minSecondsAffordable: 45,
  cooldownSeconds: 40,
};

export function normalisePolicy(
  value: Partial<CameraQualityPolicy> | undefined | null,
): CameraQualityPolicy {
  const p = { ...DEFAULT_CAMERA_QUALITY_POLICY, ...(value ?? {}) };
  return {
    smartEnabled: p.smartEnabled !== false,
    askBeforeUpgrade: p.askBeforeUpgrade !== false,
    defaultQuality: QUALITY_ORDER.includes(p.defaultQuality) ? p.defaultQuality : "standard",
    maxQuality: QUALITY_ORDER.includes(p.maxQuality) ? p.maxQuality : "4k",
    sharpnessFloor: clamp(Number(p.sharpnessFloor) || 0.055, 0.005, 0.5),
    darkFloor: clamp(Number(p.darkFloor) || 0.18, 0.01, 0.6),
    brightCeiling: clamp(Number(p.brightCeiling) || 0.9, 0.5, 0.995),
    minSecondsAffordable: clamp(Math.round(Number(p.minSecondsAffordable) || 45), 5, 600),
    cooldownSeconds: clamp(Math.round(Number(p.cooldownSeconds) || 40), 5, 600),
  };
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/** Objective measurements of the live frame, taken in the browser. */
export type FrameMetrics = {
  /** Mean absolute gradient, 0..1 — a blur/clarity proxy. */
  sharpness: number;
  /** Mean luma, 0..1. */
  brightness: number;
  /** Frame-to-frame change, 0..1 (camera moving / subject moving). */
  motion: number;
  /** Actual capture size reported by the video track. */
  width: number;
  height: number;
  /** Highest capture size this device's camera reports it can do. */
  maxWidth: number;
  maxHeight: number;
};

/** The quality this capture size actually corresponds to. */
export function qualityFromHeight(height: number): QualityLevel {
  if (height >= QUALITY_MIN_HEIGHT["4k"]) return "4k";
  if (height >= QUALITY_MIN_HEIGHT["2k"]) return "2k";
  if (height >= QUALITY_MIN_HEIGHT.hd) return "hd";
  return "standard";
}

/** Highest tier this device can actually deliver, capped by the admin policy. */
export function deviceCeiling(metrics: FrameMetrics, policy: CameraQualityPolicy): QualityLevel {
  const byDevice = qualityFromHeight(Math.max(metrics.maxHeight, metrics.height));
  const limit = policy.maxQuality;
  return QUALITY_ORDER.indexOf(byDevice) < QUALITY_ORDER.indexOf(limit) ? byDevice : limit;
}

export function nextQualityUp(current: QualityLevel, ceiling: QualityLevel): QualityLevel | null {
  const from = QUALITY_ORDER.indexOf(current);
  const max = QUALITY_ORDER.indexOf(ceiling);
  if (from < 0 || max <= from) return null;
  return QUALITY_ORDER[from + 1] ?? null;
}

/** Words in the user's question that mean "I need fine detail". */
const DETAIL_HINTS = [
  "read",
  "text",
  "writing",
  "written",
  "label",
  "sign",
  "number",
  "code",
  "serial",
  "expiry",
  "expiration",
  "price",
  "tag",
  "small print",
  "fine print",
  "zoom",
  "closer",
  "clearer",
  "sharper",
  "blurry",
  "blurred",
  "can't see",
  "cannot see",
  "hard to see",
  "identify",
  "which model",
  "ingredient",
  "instructions",
  "dosage",
  "prescription",
];

/** Assistant phrasings that mean "the frame was not good enough". */
const STRUGGLE_HINTS = [
  "too blurry",
  "blurry",
  "hard to read",
  "cannot read",
  "can't read",
  "difficult to read",
  "not clear",
  "unclear",
  "too small",
  "cannot make out",
  "can't make out",
  "hard to tell",
  "low resolution",
  "too dark",
  "poorly lit",
];

function hits(text: string, list: string[]): boolean {
  const lower = text.toLowerCase();
  return list.some((needle) => lower.includes(needle));
}

export type QualityAssessment = {
  /** Why an upgrade would help (spoken to the user, plain language). */
  reasons: string[];
  /** True when the frame is good enough as it is. */
  sufficient: boolean;
  /** How badly detail is being lost, 0..1. */
  severity: number;
};

/**
 * Judges the current frame against the policy. Pure maths on measurements plus
 * light-weight intent detection on what was actually asked and answered.
 */
export function assessFrame(input: {
  metrics: FrameMetrics;
  policy: CameraQualityPolicy;
  question?: string;
  answer?: string;
}): QualityAssessment {
  const { metrics, policy } = input;
  const reasons: string[] = [];
  let severity = 0;

  const detailWanted = input.question ? hits(input.question, DETAIL_HINTS) : false;
  const struggled = input.answer ? hits(input.answer, STRUGGLE_HINTS) : false;

  if (metrics.sharpness < policy.sharpnessFloor) {
    reasons.push("the picture is coming through soft, so fine detail is being lost");
    severity += metrics.sharpness < policy.sharpnessFloor * 0.6 ? 0.5 : 0.3;
  }
  if (metrics.brightness < policy.darkFloor) {
    reasons.push("the light is quite low");
    severity += 0.25;
  } else if (metrics.brightness > policy.brightCeiling) {
    reasons.push("the view is washed out by bright light");
    severity += 0.15;
  }
  if (metrics.motion > 0.14) {
    reasons.push("the camera is moving a lot");
    severity += 0.1;
  }
  if (detailWanted) {
    reasons.push("you asked about small detail");
    severity += 0.3;
  }
  if (struggled) {
    reasons.push("I could not make that out at this resolution");
    severity += 0.4;
  }

  return { reasons, sufficient: severity < 0.45, severity: Math.min(1, severity) };
}

/** The exact sentence the assistant says when it wants permission. */
export function upgradeQuestion(
  target: QualityLevel,
  perSecond: number,
  reasons: string[],
): string {
  const because = reasons.length ? reasons.slice(0, 2).join(" and ") : "detail is being lost";
  const rate = perSecond.toFixed(2).replace(/\.?0+$/, "");
  return `I can see better if I switch to ${QUALITY_LABEL[target]} — ${because}. That costs ${rate} credits per second instead of the current rate. Would you like me to switch to ${QUALITY_LABEL[target]}?`;
}

const YES = [
  "yes",
  "yeah",
  "yep",
  "yup",
  "sure",
  "ok",
  "okay",
  "please do",
  "go ahead",
  "do it",
  "switch",
  "upgrade",
  "affirmative",
  "of course",
  "sounds good",
  "why not",
  "absolutely",
  "fine",
];
const NO = [
  "no",
  "nope",
  "nah",
  "don't",
  "do not",
  "keep it",
  "stay",
  "leave it",
  "not now",
  "later",
  "cancel",
  "negative",
  "too expensive",
  "save credits",
];

/** Understands a spoken yes / no reply to the upgrade question. */
export function readConsent(text: string): "yes" | "no" | "unclear" {
  const lower = ` ${text.toLowerCase().replace(/[^a-z\s']/g, " ").replace(/\s+/g, " ")} `;
  const saidNo = NO.some((w) => lower.includes(` ${w} `) || lower.includes(` ${w}`));
  const saidYes = YES.some((w) => lower.includes(` ${w} `) || lower.includes(` ${w}`));
  if (saidNo && !saidYes) return "no";
  if (saidYes && !saidNo) return "yes";
  return "unclear";
}

/** Capture constraints for a quality tier. */
export const QUALITY_CAPTURE: Record<QualityLevel, { width: number; height: number }> = {
  standard: { width: 1280, height: 720 },
  hd: { width: 1920, height: 1080 },
  "2k": { width: 2560, height: 1440 },
  "4k": { width: 3840, height: 2160 },
};
