/**
/**
 * Intermediate Privacy Filter for AI Improvement.
 * 
 * Before any conversation is considered for AI improvement:
 * 1. Remove or redact sensitive/private information.
 * 2. Anonymize the data (remove UIDs, emails, etc.).
 */

const PII_PATTERNS = {
  email: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
  phone: /(\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g,
  uid: /BQ-[A-Z0-9]{12}|[a-zA-Z0-9]{28}/g, // Firebase UIDs and BQ User IDs
  ipv4: /\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/g,
  creditCard: /\b\d{4}[- ]?\d{4}[- ]?\d{4}[- ]?\d{4}\b/g,
};

/**
 * Redacts PII from a string.
 */
export function redactPii(text: string): string {
  let redacted = text;
  
  redacted = redacted.replace(PII_PATTERNS.email, "[EMAIL]");
  redacted = redacted.replace(PII_PATTERNS.phone, "[PHONE]");
  redacted = redacted.replace(PII_PATTERNS.uid, "[UID]");
  redacted = redacted.replace(PII_PATTERNS.ipv4, "[IP]");
  redacted = redacted.replace(PII_PATTERNS.creditCard, "[PAYMENT]");
  
  return redacted;
}

/**
 * Processes a chat turn for the improvement dataset.
 */
export async function processForAiImprovement(uid: string, userMessage: string, aiResponse: string) {
  // Intermediate pipeline enforcement:
  // 1. Consent Check (Done in caller)
  // 2. Privacy Filter
  const redactedUser = redactPii(userMessage);
  const redactedAi = redactPii(aiResponse);
  
  // 3. Anonymization (No UIDs or PII in the final dataset)
  const entry = {
    content: `User: ${redactedUser}\nAI: ${redactedAi}`,
    timestamp: new Date(),
    status: "anonymized",
    quality: "pending",
  };

  // 4. Save to intermediate improvement collection
  const admin = await import("./firebase-admin.server");
  // We use a separate collection to ensure raw private chats are NEVER public.
  // The document ID is random to prevent reverse lookup by original UID.
  const entryId = crypto.randomUUID();
  await admin.adminSetDoc(`ai_improvement_data/${entryId}`, entry, false);
}
