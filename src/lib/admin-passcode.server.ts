/**
 * Admin dashboard password (second lock on top of the admin account + MFA).
 * Stored only as a salted PBKDF2 hash. Unlocking creates a short-lived,
 * per-admin unlock record that requirePermission() checks on every admin action.
 */
import { adminGetDoc, adminSetDoc, adminDeleteDoc } from "@/lib/firebase-admin.server";

const DOC = "config/adminPasscode";
const UNLOCK_HOURS = 12;
const MAX_FAILS = 5;
const LOCK_MINUTES = 15;

function hex(b: ArrayBuffer | Uint8Array) {
  return Array.from(new Uint8Array(b as ArrayBuffer)).map((x) => x.toString(16).padStart(2, "0")).join("");
}
async function derive(pass: string, saltHex: string) {
  const salt = new Uint8Array(saltHex.match(/../g)!.map((h) => parseInt(h, 16)));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 120_000, hash: "SHA-256" }, key, 256));
}
function safeEq(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export async function passcodeConfigured(): Promise<boolean> {
  const d = await adminGetDoc(DOC).catch(() => null);
  return !!(d && d.hash);
}

export async function isUnlocked(uid: string): Promise<boolean> {
  if (!(await passcodeConfigured())) return true;
  const u = await adminGetDoc(`adminUnlocks/${uid}`).catch(() => null);
  return !!(u && Number(u.expiresAt ?? 0) > Date.now());
}

export async function status(uid: string) {
  const configured = await passcodeConfigured();
  return { configured, unlocked: configured ? await isUnlocked(uid) : true };
}

export async function setPasscode(current: string | null, next: string) {
  if (next.length < 8) throw new Error("The dashboard password must be at least 8 characters.");
  const d = await adminGetDoc(DOC).catch(() => null);
  if (d?.hash) {
    if (!current || !safeEq(await derive(current, String(d.salt)), String(d.hash))) throw new Error("The current dashboard password is wrong.");
  }
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  await adminSetDoc(DOC, { hash: await derive(next, salt), salt, updatedAt: new Date().toISOString() } as never, false);
}

export async function removePasscode(current: string) {
  const d = await adminGetDoc(DOC).catch(() => null);
  if (!d?.hash) return;
  if (!safeEq(await derive(current, String(d.salt)), String(d.hash))) throw new Error("The current dashboard password is wrong.");
  await adminDeleteDoc(DOC);
}

export async function unlock(uid: string, pass: string) {
  const d = await adminGetDoc(DOC).catch(() => null);
  if (!d?.hash) return { ok: true };
  const failPath = `adminUnlockFails/${uid}`;
  const f = await adminGetDoc(failPath).catch(() => null);
  if (f && Number(f.lockedUntil ?? 0) > Date.now()) throw new Error(`Too many wrong attempts. Try again in ${LOCK_MINUTES} minutes.`);
  if (!safeEq(await derive(pass, String(d.salt)), String(d.hash))) {
    const n = Number(f?.count ?? 0) + 1;
    await adminSetDoc(failPath, { count: n >= MAX_FAILS ? 0 : n, lockedUntil: n >= MAX_FAILS ? Date.now() + LOCK_MINUTES * 60_000 : 0 } as never, false);
    throw new Error("Wrong dashboard password.");
  }
  await adminDeleteDoc(failPath).catch(() => undefined);
  await adminSetDoc(`adminUnlocks/${uid}`, { expiresAt: Date.now() + UNLOCK_HOURS * 3_600_000, at: new Date().toISOString() } as never, false);
  return { ok: true };
}

export async function lock(uid: string) {
  await adminDeleteDoc(`adminUnlocks/${uid}`).catch(() => undefined);
}
