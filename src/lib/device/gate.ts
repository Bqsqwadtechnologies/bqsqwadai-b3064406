/**
 * The cheapest possible device-command gate.
 *
 * This module has NO imports on purpose: typing an ordinary message like
 * "Can you open a business account for me?" must not load the device engine,
 * must not call the remote interpreter and must not delay the reply by a single
 * frame. Only a short, direct instruction aimed at the phone itself gets past
 * this gate — everything else goes straight to normal BQ Sqwad AI chat.
 */

const QUESTION_OPENERS =
  /^(can|could|would|will|do|does|did|is|are|was|were|should|shall|may|who|what|whats|what's|why|how|when|where|which|tell|explain|describe|write|draft|compose|summar|translate|teach|show me how|help me understand|i want|i need|i would like|please explain|give me)\b/i;

/** Something on the phone a command can actually target. */
const DEVICE_TARGET =
  /\b(torch|flash ?light|flash|brightness|screen light|volume|mute|dial|dialler|alarm|timer|wi-?fi|hotspot|bluetooth|my phone|maps?|directions?|nearby|near me|camera|phone settings|my location|where am i|settings|whatsapp|youtube|instagram|facebook|telegram|spotify|gmail)\b/i;

/** Direct imperative openings, e.g. "turn on ...", "open maps", "call mum". */
const IMPERATIVE_START =
  /^(turn|switch|open|launch|start|stop|kill|enable|disable|set|increase|decrease|lower|raise|dim|brighten|mute|unmute|call|dial|ring|text|message|navigate|take me to|power off|shut ?down|restart)\b/i;

/**
 * True only for a clear, intentional device instruction. Questions,
 * explanations, writing requests and ordinary prose always return false.
 */
export function couldBeDeviceCommand(text: unknown): boolean {
  if (typeof text !== "string") return false;
  const clean = text.trim();
  if (!clean || clean.length > 120) return false;
  if (clean.includes("?")) return false;
  if (clean.split(/\s+/).length > 8) return false;
  if (QUESTION_OPENERS.test(clean)) return false;
  if (!IMPERATIVE_START.test(clean)) return false;
  // "call mum" / "text dad" are commands on their own; anything else must name
  // a real phone capability.
  return DEVICE_TARGET.test(clean) || /^(call|dial|ring|text|message)\s+\S+/i.test(clean);
}
