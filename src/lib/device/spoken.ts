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

/** Words that make a phone action plausible enough to spend one Gemini call. */
const DEVICE_HINT =
  /\b(torch|flash ?light|flash|brightness|volume|call|dial|ring|phone|message|text|map|maps|direction|nearby|camera|settings|open|share|alarm|timer|wifi|wi-fi|power off|shut ?down|location)\b/i;

/**
 * Gemini is the device-command receiver: when the instant local parser does not
 * recognise the wording, the sentence is interpreted into one of the SAME
 * declared intents before anything is executed.
 */
async function resolveIntents(text: string): Promise<DeviceIntent[]> {
  const local = parseDeviceSequence(text);
  if (local.length > 0) return local;
  if (!DEVICE_HINT.test(text)) return [];
  try {
    const { intent } = await interpretDeviceCommand({ data: { text } });
    return intent ? [intent] : [];
  } catch {
    return [];
  }
}

export async function handleSpokenDeviceCommand(text: string): Promise<SpokenDeviceOutcome | null> {
  const intents = await resolveIntents(text);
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
