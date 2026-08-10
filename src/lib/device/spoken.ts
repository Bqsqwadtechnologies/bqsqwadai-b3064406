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
import { parseDeviceIntent, type DeviceActionResult } from "./intents";

export type SpokenDeviceOutcome = {
  spoken: string;
  result: DeviceActionResult;
};

export async function handleSpokenDeviceCommand(
  text: string,
): Promise<SpokenDeviceOutcome | null> {
  const intent = parseDeviceIntent(text);
  if (!intent) return null;

  const result = await executeIntent(intent);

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
  return { spoken, result };
}
