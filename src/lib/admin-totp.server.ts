/**
 * Authenticator-app (TOTP, RFC 6238) MFA for administrators — works with
 * Google Authenticator, Microsoft Authenticator, 1Password, Authy, etc.
 * The shared secret is encrypted at rest in adminTotp/{uid} and never
 * returned to the browser after enrolment is confirmed.
 */
import { adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";
import { decryptText, encryptText } from "@/lib/business.server";
import { setAdminMfaEnrolled } from "@/lib/admin-access.server";

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function toBase32(bytes: Uint8Array): string {
  let bits = 0, value = 0, out = "";
  for (const b of bytes) {
    value = (value << 8) | b; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
function fromBase32(s: string): Uint8Array<ArrayBuffer> {
  const clean = s.replace(/=+$/, "").toUpperCase();
  let bits = 0, value = 0; const out: number[] = [];
  for (const c of clean) {
    const i = B32.indexOf(c); if (i < 0) continue;
    value = (value << 5) | i; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  const arr = new Uint8Array(new ArrayBuffer(out.length)); arr.set(out); return arr;
}

async function hotp(secret: string, counter: number): Promise<string> {
  const key = await crypto.subtle.importKey("raw", fromBase32(secret), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const msg = new ArrayBuffer(8); const view = new DataView(msg);
  view.setUint32(0, Math.floor(counter / 2 ** 32)); view.setUint32(4, counter >>> 0);
  const h = new Uint8Array(await crypto.subtle.sign("HMAC", key, msg));
  const o = h[h.length - 1] & 15;
  const code = (((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1_000_000;
  return String(code).padStart(6, "0");
}

/** Accepts the current 30-second code and one step either side for clock drift. Returns the matched step. */
async function check(secret: string, code: string): Promise<number | null> {
  if (!/^\d{6}$/.test(code)) return null;
  const step = Math.floor(Date.now() / 30_000);
  for (const d of [0, -1, 1]) if ((await hotp(secret, step + d)) === code) return step + d;
  return null;
}

export async function totpStatus(uid: string) {
  const d = await adminGetDoc(`adminTotp/${uid}`);
  return { enabled: d?.enabled === true, enabledAt: d?.enabledAt ? String(d.enabledAt) : null };
}

export async function beginTotp(uid: string, email: string) {
  const cur = await adminGetDoc(`adminTotp/${uid}`);
  if (cur?.enabled === true) throw new Error("An authenticator app is already set up. Remove it first to set up a new one.");
  const secret = toBase32(crypto.getRandomValues(new Uint8Array(20)));
  await adminSetDoc(`adminTotp/${uid}`, { pending: await encryptText(secret), enabled: false, createdAt: new Date().toISOString() } as never, false);
  const label = encodeURIComponent(`BQ Sqwad AI Admin:${email}`);
  const uri = `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent("BQ Sqwad AI")}&algorithm=SHA1&digits=6&period=30`;
  return { secret, uri };
}

export async function confirmTotp(uid: string, code: string) {
  const d = await adminGetDoc(`adminTotp/${uid}`);
  if (!d?.pending) throw new Error("Start the set-up again — no pending authenticator found.");
  const secret = await decryptText(String(d.pending));
  const step = await check(secret, code.trim());
  if (step === null) throw new Error("That code is not correct. Check the time on your phone and try the newest code.");
  await adminSetDoc(`adminTotp/${uid}`, { secret: String(d.pending), pending: "", enabled: true, enabledAt: new Date().toISOString(), lastStep: step } as never);
  await setAdminMfaEnrolled(uid, true);
  return { enabled: true };
}

/** Verifies a code for an enrolled admin. Each code works only once. */
export async function verifyTotp(uid: string, code: string): Promise<boolean> {
  const d = await adminGetDoc(`adminTotp/${uid}`);
  if (d?.enabled !== true || !d.secret) return false;
  const step = await check(await decryptText(String(d.secret)), code.trim());
  if (step === null || step <= Number(d.lastStep ?? 0)) return false;
  await adminSetDoc(`adminTotp/${uid}`, { lastStep: step } as never);
  return true;
}

export async function removeTotp(uid: string, code: string, hasPasskey: boolean) {
  if (!(await verifyTotp(uid, code))) throw new Error("That code is not correct.");
  await adminSetDoc(`adminTotp/${uid}`, { enabled: false, secret: "", pending: "", removedAt: new Date().toISOString() } as never);
  if (!hasPasskey) await setAdminMfaEnrolled(uid, false);
  return { enabled: false };
}
