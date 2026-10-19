/**
 * Privacy & Consent Center (server side).
 *
 * Firestore layout
 *  - config/consent                     { version, privacy, improvement, cookies, updatedAt, updatedBy }
 *  - config/consentVersions/{version}   immutable snapshot of every published wording change
 *  - users/{uid}.consent                { privacyVersion, privacyAcceptedAt, aiImprovement, cookies }
 *  - consentEvents/{id}                 append-only audit trail (uid, action, version, at)
 *
 * Optional AI improvement is NEVER enabled implicitly: the stored value stays
 * `null` until the user explicitly presses Accept or Reject.
 */

const CONFIG_PATH = "config/consent";

export type ConsentCopy = {
  version: number;
  privacyTitle: string;
  privacyBody: string;
  improvementTitle: string;
  improvementBody: string;
  cookieTitle: string;
  cookieBody: string;
  updatedAt?: string;
};

export type ConsentChoice = "accepted" | "rejected" | null;

export type UserConsent = {
  privacyVersion: number;
  privacyAcceptedAt: string | null;
  aiImprovement: ConsentChoice;
  aiImprovementAt: string | null;
  cookies: { essential: true; analytics: boolean; preferences: boolean };
  cookiesChoiceAt: string | null;
};

export const DEFAULT_CONSENT_COPY: ConsentCopy = {
  version: 1,
  privacyTitle: "BQ Sqwad AI Privacy Policy",
  privacyBody:
    "To create and use a BQ Sqwad AI account you must read and accept our Privacy Policy and Terms. We process your account details, your conversations and the files you send so the assistant can answer you, keep your history and secure your account. We never sell your data. This acceptance is required — the app cannot be used without it.",
  improvementTitle: "Help improve BQ Sqwad AI (optional)",
  improvementBody:
    "You can optionally allow eligible interactions with BQ Sqwad AI Chat, AI Live Voice, AI Live Camera/Video, image generation and other AI features to be used to improve the BQ Sqwad AI agent (its prompts, routing and quality checks). Private account information, passwords, authentication tokens, payment details and API keys are excluded and redacted before anything is stored. This does not train the underlying third-party models. This is optional and OFF unless you accept — you can change it any time in Settings → Privacy.",
  cookieTitle: "Cookies",
  cookieBody:
    "Essential cookies keep you signed in and protect your account, so they cannot be switched off. Optional cookies remember your preferences and give us anonymous analytics about how the app is used. Choose Accept all or Essential only — you can change this any time in Settings → Privacy.",
};

function coerceCopy(row: Record<string, unknown> | null): ConsentCopy {
  if (!row) return DEFAULT_CONSENT_COPY;
  const pick = (key: keyof ConsentCopy) =>
    typeof row[key] === "string" && (row[key] as string).trim()
      ? (row[key] as string)
      : (DEFAULT_CONSENT_COPY[key] as string);
  return {
    version: Number(row.version) > 0 ? Number(row.version) : DEFAULT_CONSENT_COPY.version,
    privacyTitle: pick("privacyTitle"),
    privacyBody: pick("privacyBody"),
    improvementTitle: pick("improvementTitle"),
    improvementBody: pick("improvementBody"),
    cookieTitle: pick("cookieTitle"),
    cookieBody: pick("cookieBody"),
    ...(typeof row.updatedAt === "string" ? { updatedAt: row.updatedAt } : {}),
  };
}

export async function getConsentCopy(): Promise<ConsentCopy> {
  const admin = await import("./firebase-admin.server");
  const row = await admin.adminGetDoc(CONFIG_PATH);
  return coerceCopy((row as Record<string, unknown> | null) ?? null);
}

/** Publishes new wording: bumps the version and snapshots the previous copy. */
export async function updateConsentCopy(
  patch: Partial<Omit<ConsentCopy, "version" | "updatedAt">>,
  updatedBy: string,
): Promise<ConsentCopy> {
  const admin = await import("./firebase-admin.server");
  const current = await getConsentCopy();
  const changed = Object.entries(patch).some(([key, value]) =>
    typeof value === "string" && value.trim().length > 0 && value !== current[key as keyof ConsentCopy]);
  if (!changed) return current;
  const now = new Date().toISOString();
  const next: ConsentCopy = {
    ...current,
    ...Object.fromEntries(
      Object.entries(patch).filter(([, v]) => typeof v === "string" && v.trim().length > 0),
    ),
    version: current.version + 1,
    updatedAt: now,
  } as ConsentCopy;

  // Immutable history first, so a published version can always be audited.
  await admin.adminSetDoc(`config/consentVersions/${current.version}`, { ...current, archivedAt: now }, false);
  await admin.adminSetDoc(CONFIG_PATH, { ...next, updatedBy }, false);
  await admin.adminSetDoc(
    `consentEvents/admin_${Date.now()}`,
    { action: "copy_published", version: next.version, by: updatedBy, at: now },
    false,
  );
  return next;
}

function coerceUserConsent(row: Record<string, unknown> | null | undefined): UserConsent {
  const c = (row ?? {}) as Record<string, unknown>;
  const cookies = (c.cookies ?? {}) as Record<string, unknown>;
  const choice = c.aiImprovement;
  return {
    privacyVersion: Number(c.privacyVersion) > 0 ? Number(c.privacyVersion) : 0,
    privacyAcceptedAt: typeof c.privacyAcceptedAt === "string" ? c.privacyAcceptedAt : null,
    aiImprovement: choice === "accepted" || choice === "rejected" ? choice : null,
    aiImprovementAt: typeof c.aiImprovementAt === "string" ? c.aiImprovementAt : null,
    cookies: {
      essential: true,
      analytics: cookies.analytics === true,
      preferences: cookies.preferences === true,
    },
    cookiesChoiceAt: typeof c.cookiesChoiceAt === "string" ? c.cookiesChoiceAt : null,
  };
}

export async function getUserConsent(uid: string): Promise<UserConsent> {
  const admin = await import("./firebase-admin.server");
  const profile = await admin.adminGetDoc(`users/${uid}`);
  if (!profile) throw new Error("Account not found.");
  const consent = coerceUserConsent(
    (profile as Record<string, unknown> | null)?.consent as Record<string, unknown> | undefined,
  );
  // Legacy accounts that already toggled the Settings switch keep their choice.
  if (consent.aiImprovement === null && (profile as any)?.improveAiEnabled === true) {
    return { ...consent, aiImprovement: "accepted" };
  }
  return consent;
}

export type ConsentUpdate = {
  privacyAccepted?: boolean;
  aiImprovement?: "accepted" | "rejected";
  cookies?: { analytics: boolean; preferences: boolean };
};

/** Records an explicit user choice. Never downgrades or invents a choice. */
export async function recordUserConsent(uid: string, update: ConsentUpdate): Promise<UserConsent> {
  const admin = await import("./firebase-admin.server");
  const copy = await getConsentCopy();
  const now = new Date().toISOString();

  const next = await admin.adminUpdateAtomic(`users/${uid}`, (profile) => {
    if (!profile) throw new Error("Account not found.");
    const current = coerceUserConsent(profile.consent);
    const next: UserConsent = {
    ...current,
    ...(update.privacyAccepted === true
      ? { privacyVersion: copy.version, privacyAcceptedAt: now }
      : {}),
    ...(update.aiImprovement
      ? { aiImprovement: update.aiImprovement, aiImprovementAt: now }
      : {}),
    ...(update.cookies
      ? {
          cookies: {
            essential: true,
            analytics: update.cookies.analytics === true,
            preferences: update.cookies.preferences === true,
          },
          cookiesChoiceAt: now,
        }
      : {}),
  };

  const patch: Record<string, unknown> = { consent: next, updatedAt: new Date() };
  // Keeps the existing improvement pipeline flag in sync with the explicit choice.
  if (update.aiImprovement) patch.improveAiEnabled = update.aiImprovement === "accepted";

    return { patch, result: next };
  });
  await admin.adminSetDoc(
    `consentEvents/${uid}_${Date.now()}`,
    {
      uid,
      at: now,
      policyVersion: copy.version,
      ...(update.privacyAccepted === true ? { privacyAccepted: true } : {}),
      ...(update.aiImprovement ? { aiImprovement: update.aiImprovement } : {}),
      ...(update.cookies ? { cookies: next.cookies } : {}),
    },
    false,
  );
  return next;
}
