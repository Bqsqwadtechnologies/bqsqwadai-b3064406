/**
 * Capability: call_contact  (Stage 1 — isolated action capability)
 *
 * This module is the ONLY bridge between a chat message and the phone's
 * calling mechanism. It is deliberately thin: recognition lives in
 * `@/lib/device/intents`, execution lives in the Device Action Engine
 * (`@/lib/device/engine`). Nothing here invents a capability.
 *
 * Contract:
 *  - The model is never handed the contact database. A name is resolved on the
 *    device (native contact lookup, or the system contact picker).
 *  - Permissions are requested by the real OS/browser prompt, only at the
 *    moment the action needs them, and the reason is explained in the reply.
 *  - The reply text is derived from the ACTUAL DeviceActionResult, so BQ Sqwad
 *    AI can never claim a call it did not place.
 *  - Ambiguous names never guess: the caller is asked to pick.
 */
import { classifyCallRequest, type DeviceIntent } from "@/lib/device/intents";
import { executeIntent } from "@/lib/device/engine";

/** Structured tool request, e.g. call_contact(contact_name="Mom"). */
export type CallContactRequest = {
  tool: "call_contact";
  contactName?: string;
  number?: string;
  intent: DeviceIntent;
};

export type CallContactDetection =
  | { kind: "none" }
  | { kind: "clarify"; question: string }
  | { kind: "request"; request: CallContactRequest };

/**
 * Recognise a call request from a COMPLETE message. Returns `none` for
 * everything else so the normal AI chat pipeline continues untouched.
 */
export function detectCallContact(
  text: string,
  options: { recentText?: string } = {},
): CallContactDetection {
  const trimmed = text.trim();
  if (!trimmed) return { kind: "none" };

  const classified = classifyCallRequest(trimmed, { recentText: options.recentText });
  if (classified.kind === "clarify") {
    return { kind: "clarify", question: classified.question };
  }
  if (classified.kind !== "call") return { kind: "none" };

  const intent = classified.intent;
  if (intent.type !== "CALL_CONTACT" && intent.type !== "CALL_NUMBER") {
    return { kind: "none" };
  }

  return {
    kind: "request",
    request: {
      tool: "call_contact",
      ...(intent.contact ? { contactName: intent.contact } : {}),
      ...(intent.number ? { number: intent.number } : {}),
      intent,
    },
  };
}

export type CallContactOutcome = {
  /** Real status reported by the device engine. */
  status:
    | "EXECUTED"
    | "OPENED_SYSTEM_INTERFACE"
    | "REQUIRES_PERMISSION"
    | "REQUIRES_CONFIRMATION"
    | "AWAITING_CONFIRMATION"
    | "NOT_SUPPORTED"
    | "FAILED"
    | "CANCELLED";
  /** Truthful, user-facing sentence about what actually happened. */
  message: string;
  /** Present when several saved contacts matched — ask, never guess. */
  choices?: Array<{ name: string; number: string }>;
};

/** Execute the capability. Never throws. */
export async function runCallContact(request: CallContactRequest): Promise<CallContactOutcome> {
  try {
    const result = await executeIntent(request.intent);
    return {
      status: result.status,
      message: result.message,
      ...(result.contactChoices?.length ? { choices: result.contactChoices } : {}),
    };
  } catch (error) {
    return {
      status: "FAILED",
      message:
        error instanceof Error
          ? `The call could not be placed: ${error.message}`
          : "The call could not be placed on this device.",
    };
  }
}

/** Dial a number the user explicitly picked from the disambiguation list. */
export async function callPickedContact(
  choice: { name: string; number: string },
): Promise<CallContactOutcome> {
  return runCallContact({
    tool: "call_contact",
    contactName: choice.name,
    number: choice.number,
    intent: { type: "CALL_NUMBER", number: choice.number },
  });
}
