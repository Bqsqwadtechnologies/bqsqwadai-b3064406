/**
 * Encrypted storage for the user's own third-party accounts used by BQ-Codron.
 * Values are AES-GCM encrypted at rest, never returned to the browser and only
 * injected into the environment of the single workspace command that needs them.
 */
import { adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";
import { encryptText, decryptText } from "@/lib/business.server";
import { findAccountService } from "@/lib/codron-accounts";

const docPath = (uid: string) => `codronAccounts/${uid}`;

type StoredService = { values: Record<string, string>; connectedAt: string };

async function readAll(uid: string): Promise<Record<string, StoredService>> {
  const row = await adminGetDoc(docPath(uid)).catch(() => null);
  const services = row?.services;
  return services && typeof services === "object"
    ? (services as Record<string, StoredService>)
    : {};
}

/** Which services are connected (never returns values). */
export async function listConnectedAccounts(
  uid: string,
): Promise<Array<{ id: string; connectedAt: string }>> {
  const all = await readAll(uid);
  return Object.entries(all)
    .filter(([id]) => findAccountService(id))
    .map(([id, s]) => ({ id, connectedAt: String(s.connectedAt ?? "") }));
}

export async function saveAccount(uid: string, serviceId: string, values: Record<string, string>) {
  const service = findAccountService(serviceId);
  if (!service) throw new Error("Unknown service.");
  const enc: Record<string, string> = {};
  for (const field of service.fields) {
    const v = String(values[field.env] ?? "").trim();
    if (v.length < 4 || v.length > 4000 || /\s/.test(v))
      throw new Error(`Enter a valid ${field.label}.`);
    enc[field.env] = await encryptText(v);
  }
  const all = await readAll(uid);
  all[serviceId] = { values: enc, connectedAt: new Date().toISOString() };
  await adminSetDoc(docPath(uid), { services: all as never, updatedAt: new Date().toISOString() });
}

export async function removeAccount(uid: string, serviceId: string) {
  const all = await readAll(uid);
  delete all[serviceId];
  await adminSetDoc(
    docPath(uid),
    { services: all as never, updatedAt: new Date().toISOString() },
    false,
  );
}

/** Decrypted env for one service, or null when not connected. Server use only. */
export async function accountEnv(
  uid: string,
  serviceId: string,
): Promise<Record<string, string> | null> {
  const service = findAccountService(serviceId);
  if (!service) return null;
  const stored = (await readAll(uid))[serviceId];
  if (!stored?.values) return null;
  const env: Record<string, string> = {};
  for (const field of service.fields) {
    const enc = stored.values[field.env];
    if (!enc) return null;
    env[field.env] = await decryptText(enc);
  }
  return env;
}

/** Remove any secret value (and its common encodings) from command output. */
export function redactSecrets(text: string, env: Record<string, string>): string {
  let out = text;
  for (const value of Object.values(env)) {
    if (!value || value.length < 4) continue;
    const variants = [value, Buffer.from(value).toString("base64"), encodeURIComponent(value)];
    for (const v of variants) out = out.split(v).join("[hidden]");
  }
  return out;
}
