import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
  type RegistrationResponseJSON,
  type AuthenticationResponseJSON,
} from "@simplewebauthn/server";
import { type AdminIdentity } from "./admin-access.server";
import { adminGetDoc, adminSetDoc } from "./firebase-admin.server";
import { isoBase64URL } from "@simplewebauthn/server/helpers";

const RP_NAME = "BQ Sqwad AI Admin";
const FALLBACK_RP_ID = "bqsqwadai.lovable.app";

/**
 * WebAuthn is bound to the exact host the browser is on.
 *
 * The relying-party id used to be hardcoded to a single Lovable host, so a
 * passkey challenge issued to an admin on the custom domain (or on preview,
 * or on localhost) could never verify — the browser refused it outright and
 * step-up verification was impossible. It is now derived from the request.
 */
async function requestHost(): Promise<string> {
  try {
    const { getRequestHeader, getRequest } = await import("@tanstack/react-start/server");
    const origin = getRequestHeader("origin");
    if (origin) return new URL(origin).hostname;
    const host = getRequestHeader("host");
    if (host) return host.split(":")[0]!;
    const req = getRequest();
    if (req?.url) return new URL(req.url).hostname;
  } catch {
    /* fall through to the published host */
  }
  return FALLBACK_RP_ID;
}

/** Relying-party id + accepted origin for the current request. */
async function rpContext(): Promise<{ rpID: string; origins: string[] }> {
  const host = await requestHost();
  const isLocal = host === "localhost" || host === "127.0.0.1";
  return {
    rpID: host,
    origins: isLocal
      ? [`http://${host}:8080`, `http://${host}:3000`, `http://${host}`]
      : [`https://${host}`],
  };
}



// Helper to force ArrayBuffer type
function forceUint8Array(buf: any): Uint8Array {
  if (buf instanceof Uint8Array) return buf;
  if (buf.buffer && buf.buffer instanceof ArrayBuffer) return new Uint8Array(buf.buffer);
  return new Uint8Array(buf);
}

export type PasskeyRegistration = {
  credentialID: string;
  publicKey: Uint8Array;
  counter: number;
  transports?: string[];
};

export async function getAdminPasskeys(uid: string): Promise<PasskeyRegistration[]> {
  const doc = await adminGetDoc(`adminPasskeys/${uid}`);
  if (!doc || !Array.isArray(doc.passkeys)) return [];
  return doc.passkeys.map((p: any) => ({
    credentialID: p.credentialID,
    publicKey: forceUint8Array(isoBase64URL.toBuffer(p.publicKey as any)),
    counter: Number(p.counter) || 0,
    transports: p.transports,
  }));
}

export async function saveAdminPasskeys(uid: string, passkeys: PasskeyRegistration[]): Promise<void> {
  await adminSetDoc(`adminPasskeys/${uid}`, {
    uid,
    passkeys: passkeys.map((p) => ({
      credentialID: p.credentialID,
      publicKey: isoBase64URL.fromBuffer(p.publicKey as any),
      counter: p.counter,
      transports: p.transports,
    })),
    updatedAt: new Date().toISOString(),
  });
}

/** True when the admin has at least one usable passkey registered. */
export async function hasAdminPasskeys(uid: string): Promise<boolean> {
  return (await getAdminPasskeys(uid)).length > 0;
}

const CHALLENGE_TTL_MS = 5 * 60 * 1000;

async function readChallenge(uid: string) {
  const doc = await adminGetDoc(`adminWebAuthnChallenges/${uid}`);
  if (!doc?.challenge) throw new Error("Verification challenge not found. Start again.");
  const created = Date.parse(String(doc.createdAt ?? ""));
  if (Number.isFinite(created) && Date.now() - created > CHALLENGE_TTL_MS) {
    throw new Error("Verification challenge expired. Start again.");
  }
  const fallback = await rpContext();
  return {
    challenge: String(doc.challenge),
    rpID: typeof doc.rpID === "string" && doc.rpID ? doc.rpID : fallback.rpID,
    origins:
      Array.isArray(doc.origins) && doc.origins.length > 0
        ? (doc.origins as string[])
        : fallback.origins,
  };
}

export async function generatePasskeyRegistrationOptions(identity: AdminIdentity) {
  const existingPasskeys = (await getAdminPasskeys(identity.uid)) as any[];
  const ctx = await rpContext();

  const options = await generateRegistrationOptions({
    rpName: RP_NAME,
    rpID: ctx.rpID,
    userID: Buffer.from(identity.uid),
    userName: identity.email,
    attestationType: "none",
    excludeCredentials: existingPasskeys.map((p) => ({
      id: p.credentialID,
      type: "public-key",
      transports: p.transports as any,
    })),
    authenticatorSelection: {
      residentKey: "preferred",
      userVerification: "preferred",
    },
  });

  await adminSetDoc(`adminWebAuthnChallenges/${identity.uid}`, {
    challenge: options.challenge as any,
    rpID: ctx.rpID,
    origins: ctx.origins,
    createdAt: new Date().toISOString(),
  });

  return options;
}

export async function verifyPasskeyRegistration(identity: AdminIdentity, body: RegistrationResponseJSON) {
  const ctx = await readChallenge(identity.uid);

  const verification = await verifyRegistrationResponse({
    response: body,
    expectedChallenge: ctx.challenge,
    expectedOrigin: ctx.origins,
    expectedRPID: ctx.rpID,
  });

  if (verification.verified && verification.registrationInfo) {
    const { credential } = verification.registrationInfo;
    const existingPasskeys = await getAdminPasskeys(identity.uid);
    
    existingPasskeys.push({
      credentialID: isoBase64URL.fromBuffer(forceUint8Array(credential.id) as any),
      publicKey: forceUint8Array(credential.publicKey),
      counter: credential.counter,
      transports: body.response.transports as any,
    });

    await saveAdminPasskeys(identity.uid, existingPasskeys);
    return { verified: true };
  }

  return { verified: false };
}

export async function generatePasskeyLoginOptions(uid: string) {
  const passkeys = (await getAdminPasskeys(uid)) as any[];
  if (passkeys.length === 0) {
    throw new Error("No passkey is registered for this admin account. Use the email code instead.");
  }
  const ctx = await rpContext();

  const options = await generateAuthenticationOptions({
    rpID: ctx.rpID,
    allowCredentials: passkeys.map((p) => ({
      id: p.credentialID,
      type: "public-key",
      transports: p.transports as any,
    })),
    userVerification: "preferred",
  });

  await adminSetDoc(`adminWebAuthnChallenges/${uid}`, {
    challenge: options.challenge as any,
    rpID: ctx.rpID,
    origins: ctx.origins,
    createdAt: new Date().toISOString(),
  });

  return options;
}

export async function verifyPasskeyLogin(uid: string, body: AuthenticationResponseJSON) {
  const ctx = await readChallenge(uid);

  const passkeys = await getAdminPasskeys(uid);
  const passkey = passkeys.find((p) => p.credentialID === body.id);
  if (!passkey) throw new Error("This passkey is not registered for your admin account.");

  const verification = await verifyAuthenticationResponse({
    response: body,
    expectedChallenge: ctx.challenge,
    expectedOrigin: ctx.origins,
    expectedRPID: ctx.rpID,
    credential: {
      id: passkey.credentialID,
      publicKey: passkey.publicKey as any,
      counter: passkey.counter,
      transports: passkey.transports as any,
    },
  });

  if (verification.verified) {
    passkey.counter = verification.authenticationInfo.newCounter;
    await saveAdminPasskeys(uid, passkeys);
    return { verified: true };
  }

  return { verified: false };

}
