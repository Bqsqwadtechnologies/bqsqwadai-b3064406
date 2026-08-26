/**
 * Gemini device-command receiver.
 *
 * OpenAI stays the main brain of BQ Sqwad AI. Gemini is used for one narrow
 * job: turning a natural phone instruction that the fast local parser did not
 * recognise ("kill the flashlight", "ring my mum please") into the SAME
 * structured device intents the Device Action Engine already executes.
 *
 * It never executes anything and never invents a capability: the model may only
 * return one of the declared intent types, and the engine still enforces
 * permissions, confirmations and real native execution on the device.
 */
import { generateText } from "ai";
import { getGeminiApiKey, createGeminiProvider, noteGeminiQuotaExhausted } from "./ai-gateway.server";
import { aiModelConfigSync } from "./ai-models.server";
import { INTENT_SPECS, type DeviceIntent, type DeviceIntentType } from "./device/intents";

const TYPES = Object.keys(INTENT_SPECS) as DeviceIntentType[];

const SYSTEM = `You convert a phone instruction into ONE structured device intent.

Allowed types: ${TYPES.join(", ")}

Rules:
- Reply with ONLY compact JSON, no prose and no code fences.
- {"type":"<ALLOWED_TYPE>", ...optional fields} when the instruction clearly asks for a phone action.
- {"type":"NONE"} when it is normal conversation, a question, or anything you are unsure about.
- Optional fields, only when the user actually said them: level (0-100 for brightness),
  number (phone number), contact (person's name), message, place, area, app, hour, minute,
  seconds, on (true/false for wifi).
- Never guess a contact, number or place that was not said.`;

/** Whitelist the model output back into a real intent, or reject it. */
function coerce(raw: string): DeviceIntent | null {
  const text = raw.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
  const type = String(parsed.type ?? "");
  if (!TYPES.includes(type as DeviceIntentType)) return null;

  const intent: DeviceIntent = { type: type as DeviceIntentType };
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 200) : undefined);

  const level = num(parsed.level);
  if (level !== undefined) intent.level = Math.min(100, Math.max(0, Math.round(level)));
  intent.number = str(parsed.number);
  intent.contact = str(parsed.contact);
  intent.message = str(parsed.message);
  intent.place = str(parsed.place);
  intent.area = str(parsed.area);
  intent.app = str(parsed.app);
  const hour = num(parsed.hour);
  const minute = num(parsed.minute);
  const seconds = num(parsed.seconds);
  if (hour !== undefined) intent.hour = Math.min(23, Math.max(0, Math.round(hour)));
  if (minute !== undefined) intent.minute = Math.min(59, Math.max(0, Math.round(minute)));
  if (seconds !== undefined) intent.seconds = Math.min(86_400, Math.max(1, Math.round(seconds)));
  if (typeof parsed.on === "boolean") intent.on = parsed.on;

  // A call with neither a number nor a name is not executable — reject it
  // rather than letting the engine open a dialler with nothing in it.
  if ((intent.type === "CALL_NUMBER" || intent.type === "CALL_CONTACT") && !intent.number && !intent.contact) {
    return null;
  }
  return intent;
}

export type DeviceCommandInterpretation = {
  intent: DeviceIntent | null;
  /** Why nothing was returned — surfaced in admin diagnostics, never faked. */
  reason: "matched" | "not_a_command" | "unavailable" | "error";
};

export async function interpretDeviceCommandServer(
  text: string,
): Promise<DeviceCommandInterpretation> {
  const clean = text.trim().slice(0, 400);
  if (!clean) return { intent: null, reason: "not_a_command" };

  const key = getGeminiApiKey();
  if (!key) return { intent: null, reason: "unavailable" };

  try {
    const model = createGeminiProvider(key)(aiModelConfigSync().geminiChatModel);
    const { text: out } = await generateText({
      model,
      system: SYSTEM,
      prompt: clean,
    });
    const intent = coerce(out);
    return { intent, reason: intent ? "matched" : "not_a_command" };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/quota|rate.?limit|429/i.test(message)) noteGeminiQuotaExhausted();
    return { intent: null, reason: "error" };
  }
}

/** Honest availability check for the admin diagnostics panel. */
export function deviceCommandLayerStatus(): { provider: "google-gemini"; configured: boolean } {
  return { provider: "google-gemini", configured: Boolean(getGeminiApiKey()) };
}
