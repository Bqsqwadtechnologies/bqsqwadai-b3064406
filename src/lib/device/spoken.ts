/**
 * Voice-side entry point into the one Device Action Engine.
 *
 * Live Voice, Live Camera, the Voice Tutor and the companion all call this with
 * the words the user actually said. If it is a device command, the action runs
 * on the device first and the sentence returned here is what the assistant
 * speaks — so the spoken reply always reflects the real outcome instead of a
 * guess from the model.
 */
import { executeIntent } from "./engine";
import { summariseIntent, type DeviceActionResult, type DeviceIntent } from "./intents";
import { parseDeviceSequence } from "@/lib/orchestrator";
import { interpretDeviceCommand } from "@/lib/device-command.functions";

export type SpokenDeviceOutcome = {
  spoken: string;
  result: DeviceActionResult;
};

/**
 * Explicit command-intent layer.
 *
 * A normal sentence that merely CONTAINS a word like "open", "call", "text",
 * "camera", "location" or "settings" is NOT a device command — "Can you open a
 * business account for me?" must go straight to BQ Sqwad AI. The remote
 * interpreter is only consulted when the whole sentence is a short, direct
 * instruction aimed at the phone itself.
 */
const QUESTION_OPENERS =
  /^(can|could|would|will|do|does|did|is|are|was|were|should|who|what|why|how|when|where|which|tell|explain|help me understand|i want to know|please explain)\b/i;

/** Things on the phone a command can actually target. */
const DEVICE_TARGET =
  /\b(torch|flash ?light|flash|brightness|screen light|volume|mute|dial|dialler|alarm|timer|wi-?fi|hotspot|bluetooth|my phone|maps?|directions?|nearby|near me|camera|phone settings|my location|where am i)\b/i;

/** Direct imperative openings, e.g. "turn on ...", "open ...", "call mum". */
const IMPERATIVE_START =
  /^(turn|switch|open|launch|start|stop|kill|enable|disable|set|increase|decrease|lower|raise|dim|brighten|mute|unmute|call|dial|ring|text|message|share|post|navigate|take me to|show me|find|get me directions|where am i|power off|shut ?down|restart)\b/i;

const INTERPRETER_TIMEOUT_MS = 4_000;

export function isLikelyDeviceCommand(text: string): boolean {
  const clean = text.trim();
  if (!clean || clean.length > 120) return false;
  // A command is short and direct; long prose and questions are conversation.
  if (clean.split(/\s+/).length > 12) return false;
  if (clean.includes("?")) return false;
  if (QUESTION_OPENERS.test(clean)) return false;
  if (!IMPERATIVE_START.test(clean)) return false;
  return DEVICE_TARGET.test(clean) || /^(call|dial|ring|text|message)\b/i.test(clean);
}

/**
 * The interpreter is the receiver of last resort: when the instant local parser
 * does not recognise clear device wording, the sentence is turned into one of
 * the SAME declared intents before anything is executed. It is bounded by a
 * timeout and can never freeze the chat — any failure falls back to normal AI.
 */
async function resolveIntents(
  text: string,
  allowRemoteInterpreter: boolean,
): Promise<DeviceIntent[]> {
  const local = parseDeviceSequence(text);
  if (local.length > 0) return local;
  // Typed chat passes `false`: no network round-trip, no timeout, no freeze.
  if (!allowRemoteInterpreter) return [];
  if (!isLikelyDeviceCommand(text)) return [];
  try {
    const result = await Promise.race([
      interpretDeviceCommand({ data: { text } }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), INTERPRETER_TIMEOUT_MS)),
    ]);
    if (!result) {
      console.warn("[device] command interpretation timed out — falling back to AI chat");
      return [];
    }
    return result.intent ? [result.intent] : [];
  } catch (error) {
    console.warn("[device] command interpretation failed — falling back to AI chat", error);
    return [];
  }
}


export async function handleSpokenDeviceCommand(
  text: string,
  options: { allowRemoteInterpreter?: boolean } = {},
): Promise<SpokenDeviceOutcome | null> {
  const intents = await resolveIntents(text, options.allowRemoteInterpreter !== false);
  if (intents.length === 0) return null;

  const spokenParts: string[] = [];
  let last: DeviceActionResult | null = null;

  // Spoken chains run in order and stop at the first step that doesn't work, so
  // the reply never claims something happened when it didn't.
  for (let index = 0; index < intents.length; index += 1) {
    const result = await executeIntent(intents[index]!);
    last = result;

    // In-app destinations (like the live camera) are safe to open directly.
    if (result.navigationUrl?.startsWith("/") && typeof window !== "undefined") {
      window.location.assign(result.navigationUrl);
    }

    let spoken = result.message;
    if (result.places && result.places.length > 1) {
      spoken += ` I also found ${result.places
        .slice(1, 3)
        .map((place) => `${place.name} at ${place.distanceKm} km`)
        .join(", ")}.`;
    }
    spokenParts.push(spoken);

    const worked = result.status === "EXECUTED" || result.status === "OPENED_SYSTEM_INTERFACE";
    if (!worked) {
      const remaining = intents.slice(index + 1);
      if (remaining.length > 0) {
        spokenParts.push(
          `So I stopped there and didn't ${remaining.map((i) => summariseIntent(i).toLowerCase()).join(" or ")}.`,
        );
      }
      break;
    }
  }

  return { spoken: spokenParts.join(" "), result: last! };
}
