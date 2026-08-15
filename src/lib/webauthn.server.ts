import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from "@simplewebauthn/server";
import { type AdminIdentity } from "./admin-access.server";
import { adminGetDoc, adminSetDoc } from "./firebase-admin.server";

const RP_ID = "bqsqwadai.lovable.app";
const RP_NAME = "BQ Sqwad AI Admin";
const ORIGIN = `https://${RP_ID}`;

export type PasskeyRegistration = {
  credentialID: string;
  publicKey: Uint8Array;
  counter: number;
  transports?: AuthenticatorTransport[];
};

export async function getAdminPasskeys(uid: string): Promise<PasskeyRegistration[]> {
  const doc = await adminGetDoc(`adminPasskeys/${uid}`);
  if (!doc || !Array.isArray(doc.passkeys)) return [];
  return doc.passkeys.map((p: any) => ({
    credentialID: p.credentialID,
    publicKey: Buffer.from(p.publicKey, "base64"),
    counter: Number(p.counter) || 0,
    transports: p.transports,
  }));
}

export async function saveAdminPasskeys(uid: string, passkeys: PasskeyRegistration[]): Promise<void> {
  await adminSetDoc(`adminPasskeys/${uid}`, {
    uid,
    passkeys: passkeys.map((p) => ({
      ...p,
      publicKey: Buffer.from(p.publicKey).toString("base64"),
    })),
    updatedAt: new Date().toISOString(),
  });
}

export async function generatePasskeyRegistrationOptions(identity: AdminIdentity) {
  const existingPasskeys = await getAdminPasskeys(identity.uid);
  
  const options = await generateRegistrationOptions({
    rpName: RP_NAME,
    rpID: RP_ID,
    userID: identity.uid,
    userName: identity.email,
    attestationType: "none",
    excludeCredentials: existingPasskeys.map((p) => ({
      id: p.credentialID,
      type: "public-key",
      transports: p.transports,
    })),
    authenticatorSelection: {
      residentKey: "preferred",
      userVerification: "preferred",
    },
  });

  // Store challenge in temporary session-like storage or Firestore
  await adminSetDoc(`adminWebAuthnChallenges/${identity.uid}`, {
    challenge: options.challenge,
    createdAt: new Date().toISOString(),
  });

  return options;
}

export async function verifyPasskeyRegistration(identity: AdminIdentity, body: any) {
  const challengeDoc = await adminGetDoc(`adminWebAuthnChallenges/${identity.uid}`);
  if (!challengeDoc) throw new Error("Registration challenge not found or expired");

  const verification = await verifyRegistrationResponse({
    response: body,
    expectedChallenge: challengeDoc.challenge,
    expectedOrigin: ORIGIN,
    expectedRPID: RP_ID,
  });

  if (verification.verified && verification.registrationInfo) {
    const { credentialID, credentialPublicKey, counter } = verification.registrationInfo;
    const existingPasskeys = await getAdminPasskeys(identity.uid);
    
    existingPasskeys.push({
      credentialID: Buffer.from(credentialID).toString("base64url"),
      publicKey: credentialPublicKey,
      counter,
      transports: body.response.transports,
    });

    await saveAdminPasskeys(identity.uid, existingPasskeys);
    return { verified: true };
  }

  return { verified: false };
}

export async function generatePasskeyLoginOptions(uid: string) {
  const passkeys = await getAdminPasskeys(uid);
  
  const options = await generateAuthenticationOptions({
    rpID: RP_ID,
    allowCredentials: passkeys.map((p) => ({
      id: p.credentialID,
      type: "public-key",
      transports: p.transports,
    })),
    userVerification: "preferred",
  });

  await adminSetDoc(`adminWebAuthnChallenges/${uid}`, {
    challenge: options.challenge,
    createdAt: new Date().toISOString(),
  });

  return options;
}

export async function verifyPasskeyLogin(uid: string, body: any) {
  const challengeDoc = await adminGetDoc(`adminWebAuthnChallenges/${uid}`);
  if (!challengeDoc) throw new Error("Login challenge not found or expired");

  const passkeys = await getAdminPasskeys(uid);
  const passkey = passkeys.find((p) => p.credentialID === body.id);
  if (!passkey) throw new Error("Passkey not found");

  const verification = await verifyAuthenticationResponse({
    response: body,
    expectedChallenge: challengeDoc.challenge,
    expectedOrigin: ORIGIN,
    expectedRPID: RP_ID,
    authenticator: {
      credentialID: Buffer.from(passkey.credentialID, "base64url"),
      credentialPublicKey: passkey.publicKey,
      counter: passkey.counter,
    },
  });

  if (verification.verified) {
    // Update counter
    passkey.counter = verification.authenticationInfo.newCounter;
    await saveAdminPasskeys(uid, passkeys);
    return { verified: true };
  }

  return { verified: false };
}
