/**
 * Client-side secret chat encryption (Prompt H Part 6).
 *
 * Derive a key from the password with PBKDF2-HMAC-SHA256 (600,000 iterations),
 * encrypt each secret chat with AES-256-GCM. Server stores only ciphertext.
 * The server and admins never see plaintext.
 */

const PBKDF2_ITERATIONS = 600_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const KEY_BITS = 256;
const MAX_CIPHERTEXT_BYTES = 675_000; // Fits the Worker’s 900,000-character Base64 field limit.
const MAX_PASSWORD_CHARS = 1024;

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!);
  return btoa(binary);
}

function fromBase64(b64: string, maxBytes: number): Uint8Array {
  if (
    typeof b64 !== "string" ||
    b64.length > Math.ceil(maxBytes / 3) * 4 + 4 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(b64)
  ) {
    throw new Error("Encrypted secret chat is malformed.");
  }
  const binary = atob(b64);
  if (binary.length > maxBytes) throw new Error("Encrypted secret chat is too large.");
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function deriveKey(
  password: string,
  salt: Uint8Array,
): Promise<CryptoKey> {
  if (password.length < 8 || password.length > MAX_PASSWORD_CHARS) {
    throw new Error("Secret password must contain 8 to 1024 characters.");
  }
  if (salt.length !== SALT_BYTES) throw new Error("Invalid secret-chat salt.");
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: KEY_BITS },
    false,
    ["encrypt", "decrypt"],
  );
}

export type EncryptedBlob = {
  salt: string;
  iv: string;
  ciphertext: string;
};

export async function encryptSecret(
  password: string,
  plaintext: string,
): Promise<EncryptedBlob> {
  const enc = new TextEncoder();
  const plainBytes = enc.encode(plaintext);
  if (plainBytes.length > MAX_CIPHERTEXT_BYTES - 16) {
    throw new Error("Secret chat is too large to encrypt.");
  }
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveKey(password, salt);
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    plainBytes,
  );
  return {
    salt: toBase64(salt.buffer),
    iv: toBase64(iv.buffer),
    ciphertext: toBase64(cipher),
  };
}

export async function decryptSecret(
  password: string,
  blob: EncryptedBlob,
): Promise<string> {
  const salt = fromBase64(blob.salt, SALT_BYTES);
  const iv = fromBase64(blob.iv, IV_BYTES);
  const ciphertext = fromBase64(blob.ciphertext, MAX_CIPHERTEXT_BYTES);
  if (salt.length !== SALT_BYTES || iv.length !== IV_BYTES || ciphertext.length < 16) {
    throw new Error("Encrypted secret chat is malformed.");
  }
  const key = await deriveKey(password, salt);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    key,
    ciphertext as BufferSource,
  );
  return new TextDecoder().decode(plain);
}

/** Generate a one-time recovery code (shown once at folder creation). */
export function generateRecoveryCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}
