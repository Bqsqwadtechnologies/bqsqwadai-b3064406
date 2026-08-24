/**
 * BQ Sqwad AI Improvement Agent (server only).
 *
 * What this actually does — and what it does NOT do:
 *  - It stores redacted, de-identified chat pairs from users who explicitly
 *    opted in, so the BQ Sqwad AI knowledge/prompt layer can be improved.
 *  - It NEVER trains or fine-tunes OpenAI/Gemini foundation models and never
 *    touches any provider API key.
 *
 * Firestore
 *  - config/aiImprovement        { enabled, updatedAt }  — admin switch, OFF by default
 *  - aiImprovementSamples/{id}   { hash, prompt, reply, createdAt } — no uid, no email
 */
import { adminGetDoc, adminListDocs, adminSetDoc } from "./firebase-admin.server";
import { getUserChatContext } from "./chat-context.server";

const CONFIG_PATH = "config/aiImprovement";
const COLLECTION = "aiImprovementSamples";

export async function getImprovementConfig(): Promise<{ enabled: boolean; updatedAt: string }> {
  const row = await adminGetDoc(CONFIG_PATH).catch(() => null);
  return {
    // OFF by default — an admin has to turn it on explicitly.
    enabled: row?.enabled === true,
    updatedAt: typeof row?.updatedAt === "string" ? row.updatedAt : "",
  };
}

export async function setImprovementEnabled(enabled: boolean): Promise<{ enabled: boolean }> {
  await adminSetDoc(CONFIG_PATH, { enabled, updatedAt: new Date().toISOString() });
  return { enabled };
}

/** Removes anything that could identify a person or leak a credential. */
export function redactForImprovement(input: string): { text: string; redactions: number } {
  let redactions = 0;
  const rules: Array<[RegExp, string]> = [
    [/[\w.+-]+@[\w-]+\.[\w.]{2,}/g, "[email]"],
    [/\b(?:\+?\d[\d\s()-]{7,}\d)\b/g, "[phone]"],
    [/\b(?:\d[ -]*?){13,19}\b/g, "[card]"],
    [/\b(?:sk|pk|sb|rk)[-_][A-Za-z0-9_-]{12,}\b/g, "[api-key]"],
    [/\bey[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{6,}\b/g, "[token]"],
    [/\bAIza[0-9A-Za-z_-]{20,}\b/g, "[api-key]"],
    [/\b(?:password|passcode|otp|pin)\b\s*[:=]?\s*\S+/gi, "[credential]"],
    [/\bBQ-[0-9A-F]{6,}\b/g, "[account-id]"],
  ];
  let text = input;
  for (const [pattern, replacement] of rules) {
    text = text.replace(pattern, () => {
      redactions += 1;
      return replacement;
    });
  }
  return { text: text.slice(0, 4000), redactions };
}

async function hashUid(uid: string): Promise<string> {
  const bytes = new TextEncoder().encode(`bq-improvement:${uid}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 24);
}

/**
 * Stores one redacted interaction. Returns `false` (and writes nothing) unless
 * the admin switch is ON *and* this user consented in Settings.
 */
export async function recordImprovementSample(input: {
  uid: string;
  prompt: string;
  reply: string;
}): Promise<boolean> {
  if (!input.uid || input.uid === "GUEST") return false;
  const config = await getImprovementConfig();
  if (!config.enabled) return false;
  const context = await getUserChatContext(input.uid).catch(() => null);
  if (!context?.improveAiEnabled) return false;

  const prompt = redactForImprovement(input.prompt);
  const reply = redactForImprovement(input.reply);
  if (!prompt.text.trim() || !reply.text.trim()) return false;

  const id = `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  await adminSetDoc(`${COLLECTION}/${id}`, {
    hash: await hashUid(input.uid),
    prompt: prompt.text,
    reply: reply.text,
    redactions: prompt.redactions + reply.redactions,
    createdAt: new Date().toISOString(),
  });
  return true;
}

export async function getAiImprovementStats() {
  const [users, samples, config] = await Promise.all([
    adminListDocs("users"),
    adminListDocs(COLLECTION).catch(() => [] as Array<Record<string, unknown>>),
    getImprovementConfig(),
  ]);

  let enabled = 0;
  let disabled = 0;
  for (const user of users) {
    if (user.improveAiEnabled === true) enabled += 1;
    else disabled += 1;
  }

  let redactions = 0;
  let bytes = 0;
  for (const sample of samples as Array<Record<string, unknown>>) {
    redactions += Number(sample.redactions) || 0;
    bytes += String(sample.prompt ?? "").length + String(sample.reply ?? "").length;
  }

  return {
    agentEnabled: config.enabled,
    updatedAt: config.updatedAt,
    usersEnabled: enabled,
    usersDisabled: disabled,
    eligibleInteractions: samples.length,
    rejectedByFilters: redactions,
    datasetSize: `${(bytes / 1024).toFixed(1)} KB`,
    processingStatus: config.enabled ? "active" : "off",
  };
}
