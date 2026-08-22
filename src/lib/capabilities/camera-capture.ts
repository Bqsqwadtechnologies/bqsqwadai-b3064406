/**
 * Capability: camera_capture  (Stage 2 — isolated action capability)
 *
 * Opens the device camera ONLY as a direct result of the user asking for it,
 * takes ONE photo, and hands the file back to the caller. The camera is never
 * held open, never started in the background, and never started silently:
 * the OS camera surface is what actually captures, so the user always sees it.
 *
 * If nothing is captured (cancelled) or the device has no camera, the outcome
 * says so — BQ Sqwad AI never claims a photo it does not hold.
 */

export type CameraCaptureRequest = {
  tool: "camera_capture";
  facing: "environment" | "user";
};

export type CameraCaptureDetection =
  | { kind: "none" }
  | { kind: "request"; request: CameraCaptureRequest };

const SELFIE = /\b(selfie|front camera|of me|my face)\b/i;

const CAPTURE_PATTERNS = [
  /^(?:hey |ok |okay )?(?:bq[\s,]+)?(?:please\s+)?(?:can you\s+|could you\s+|would you\s+|i want you to\s+|i need you to\s+)?(?:take|snap|shoot|capture)\s+(?:a|an|one|my|another)?\s*(?:quick\s+)?(?:picture|photo|photograph|snapshot|selfie|shot|image)\b/i,
  /^(?:hey |ok |okay )?(?:bq[\s,]+)?(?:please\s+)?(?:open|start|launch|turn on)\s+(?:the\s+|my\s+)?camera\b/i,
  /^(?:hey |ok |okay )?(?:bq[\s,]+)?(?:please\s+)?(?:take|use)\s+(?:the\s+|my\s+)?camera\b/i,
];

/** Recognise an explicit camera request. Everything else returns `none`. */
export function detectCameraCapture(text: string): CameraCaptureDetection {
  const trimmed = text.trim();
  if (!trimmed) return { kind: "none" };
  if (!CAPTURE_PATTERNS.some((pattern) => pattern.test(trimmed))) return { kind: "none" };
  return {
    kind: "request",
    request: {
      tool: "camera_capture",
      facing: SELFIE.test(trimmed) ? "user" : "environment",
    },
  };
}

export type CameraCaptureOutcome = {
  status: "EXECUTED" | "CANCELLED" | "NOT_SUPPORTED" | "REQUIRES_PERMISSION" | "FAILED";
  message: string;
  /** The real captured photo — present only when status is EXECUTED. */
  file?: File;
};

function cameraAvailable(): boolean {
  if (typeof document === "undefined") return false;
  const input = document.createElement("input");
  // `capture` only exists on platforms that can hand the app a camera.
  return "capture" in input;
}

/**
 * Ask the OS for exactly one photo. Resolves when the user either returns a
 * photo or dismisses the camera.
 */
export async function runCameraCapture(
  request: CameraCaptureRequest,
): Promise<CameraCaptureOutcome> {
  if (typeof document === "undefined") {
    return { status: "NOT_SUPPORTED", message: "The camera is only available in the app." };
  }
  if (!cameraAvailable()) {
    return {
      status: "NOT_SUPPORTED",
      message:
        "This device doesn't give the app a camera to open. On a phone I can take the photo; here you can attach an existing image instead.",
    };
  }

  return new Promise<CameraCaptureOutcome>((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.capture = request.facing;
    input.style.display = "none";
    let settled = false;

    const finish = (outcome: CameraCaptureOutcome) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(outcome);
    };

    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (!file) {
        finish({ status: "CANCELLED", message: "No photo was taken, so I have nothing to show." });
        return;
      }
      finish({
        status: "EXECUTED",
        message: "I took the photo and attached it here. Tell me what you want me to do with it.",
        file,
      });
    });

    // Supported on modern browsers when the picker/camera is dismissed.
    input.addEventListener("cancel", () => {
      finish({
        status: "CANCELLED",
        message: "You closed the camera, so no photo was taken.",
      });
    });

    document.body.appendChild(input);
    try {
      input.click();
    } catch {
      finish({
        status: "FAILED",
        message: "The camera could not be opened on this device.",
      });
    }
  });
}
