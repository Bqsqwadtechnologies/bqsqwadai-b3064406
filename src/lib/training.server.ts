/**
 * AI Training Center (server only).
 *
 * The administrator curates knowledge entries and behaviour rules in Firestore
 * at `config/training`. Enabled entries are appended to the system prompt of
 * every chat, camera and voice request.
 */
import { adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";

export type KnowledgeEntry = {
  id: string;
  title: string;
  content: string;
  enabled: boolean;
  updatedAt: string;
};

export type TrainingConfig = {
  /** Extra personality/behaviour instructions. */
  persona: string;
  /** Hard rules the AI must always follow. */
  rules: string[];
  knowledge: KnowledgeEntry[];
  updatedAt?: string;
};

export const DEFAULT_TRAINING: TrainingConfig = {
  persona: "",
  rules: [],
  knowledge: [],
};

let cache: { value: TrainingConfig; at: number } | null = null;
const TTL = 60_000;

export async function getTraining(force = false): Promise<TrainingConfig> {
  if (!force && cache && Date.now() - cache.at < TTL) return cache.value;
  let value = DEFAULT_TRAINING;
  try {
    const doc = await adminGetDoc("config/training");
    if (doc?.json && typeof doc.json === "string") {
      value = { ...DEFAULT_TRAINING, ...(JSON.parse(doc.json) as Partial<TrainingConfig>) };
    }
  } catch (error) {
    console.error("getTraining failed", error);
  }
  cache = { value, at: Date.now() };
  return value;
}

export async function saveTraining(next: TrainingConfig): Promise<TrainingConfig> {
  const value: TrainingConfig = { ...next, updatedAt: new Date().toISOString() };
  await adminSetDoc("config/training", { json: JSON.stringify(value), updatedAt: new Date() });
  cache = { value, at: Date.now() };
  return value;
}

/** Prompt fragment appended to BQ_SYSTEM_PROMPT. Empty string when unused. */
export async function trainingPrompt(): Promise<string> {
  try {
    const training = await getTraining();
    const parts: string[] = [];
    if (training.persona.trim())
      parts.push(`Additional personality guidance:\n${training.persona.trim()}`);
    if (training.rules.length) {
      parts.push(
        `Rules you must always follow:\n${training.rules.map((r) => `- ${r}`).join("\n")}`,
      );
    }
    const knowledge = training.knowledge.filter((k) => k.enabled && k.content.trim());
    if (knowledge.length) {
      parts.push(
        `Verified BQ Sqwad knowledge base (prefer this over guessing):\n${knowledge
          .map((k) => `### ${k.title}\n${k.content.trim()}`)
          .join("\n\n")}`,
      );
    }
    return parts.length ? `\n\n${parts.join("\n\n")}` : "";
  } catch {
    return "";
  }
}
