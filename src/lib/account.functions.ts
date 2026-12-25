import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { DEFAULT_VOICE_ID, voiceById } from "./voices";
import { verifyCredits } from "./credits.server";

const tokenOnly = z.object({ idToken: z.string().min(20) });

const profileInput = z.object({
  idToken: z.string().min(20),
  fullName: z.string().trim().max(80).optional(),
  username: z.string().trim().max(40).optional(),
  country: z.string().trim().max(60).optional(),
  photoURL: z.string().trim().url().max(2000).optional(),
  memoryEnabled: z.boolean().optional(),
  /** Selected AI voice id from the shared voice catalogue. */
  voiceId: z.string().trim().max(40).optional(),
  improveAiEnabled: z.boolean().optional(),
  /** User-authored profile context shared with the assistant across devices. */
  personalInformation: z.object({
    aboutMe: z.string().trim().max(2000).optional(),
    interests: z.string().trim().max(1200).optional(),
    goals: z.string().trim().max(1200).optional(),
    preferences: z.string().trim().max(1200).optional(),
    instructions: z.string().trim().max(1200).optional(),
    responseStyle: z.enum(["Balanced", "Friendly", "Concise", "Professional", "Creative", "Tutor"]).optional(),
  }).optional(),
  /** Voice engine preferences, shared by Live Voice, Live Camera and Settings. */
  voiceLanguage: z.string().trim().max(20).optional(),
  voiceStyle: z.enum(["concise", "balanced", "detailed", "friendly", "professional"]).optional(),
  voiceSpeed: z.enum(["slow", "normal", "fast"]).optional(),
  voiceCaptions: z.boolean().optional(),
  voiceBackground: z.boolean().optional(),
  /** Fast Response Mode and the opt-in floating assistant. */
  voiceFastMode: z.boolean().optional(),
  voiceFloating: z.boolean().optional(),
  theme: z.object({
    id: z.string().optional(),
    background: z.string().optional(),
    primary: z.string().optional(),
    secondary: z.string().optional(),
    bubble: z.string().optional(),
    userBubble: z.string().optional(),
    aiBubble: z.string().optional(),
    button: z.string().optional(),
    wallpaper: z.string().nullable().optional(),
    opacity: z.number().optional(),
    brightness: z.number().optional(),
    blur: z.number().optional(),
    overlay: z.number().optional(),
  }).optional(),
});

function slugUsername(email: string, uid: string) {
  const base =
    email
      .split("@")[0]
      ?.replace(/[^a-z0-9._-]/gi, "")
      .toLowerCase() || "user";
  return `${base}${uid.slice(0, 4).toLowerCase()}`;
}

/**
 * Permanent, cryptographically unique public User ID (never changes, even when
 * the user renames their account or changes email).
 */
function newUserId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `BQ-${hex.slice(0, 12).toUpperCase()}`;
}

/**
 * Verifies the caller's Firebase ID token, creates the Firestore user document
 * on first sign-in and refreshes lastLogin / onlineStatus on every sign-in.
 */
export const syncUserProfile = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => profileInput.parse(data))
  .handler(async ({ data }) => {
    const admin = await import("./firebase-admin.server");
    const user = await admin.verifyIdToken(data.idToken);
    const path = `users/${user.uid}`;
    const existing = await admin.adminGetDoc(path);
    const now = new Date();

    if (!existing) {
      const profile = {
        uid: user.uid,
        userId: newUserId(),
        fullName: data.fullName || user.name || "",
        username: data.username || slugUsername(user.email ?? "", user.uid),
        email: user.email ?? "",
        emailVerified: user.emailVerified,
        profilePhoto: data.photoURL || user.picture || "",
        createdAt: now,
        lastLogin: now,
        country: data.country || "",
        subscriptionPlan: "free",
        onlineStatus: true,
        role: user.isSuperAdmin ? "super_admin" : (user.isAdmin ? "platform_admin" : "user"),
        credits: 0,
        memoryEnabled: false,
        improveAiEnabled: false,
        voiceId: DEFAULT_VOICE_ID,
      };
      await admin.adminSetDoc(path, profile, false);
      const createdAt = await admin.getAuthAccountCreatedAt(data.idToken);
      const creditService = await import("./credits.server");
      await creditService.ensureSignupBonus({ uid: user.uid, email: user.email, createdAt });
      const seeded = await admin.adminGetDoc(path);
      return {
        ...profile,
        ...seeded,
        createdAt: now.toISOString(),
        lastLogin: now.toISOString(),
      };
    }

    const patch: Record<string, unknown> = {
      lastLogin: now,
      onlineStatus: true,
      emailVerified: user.emailVerified,
      email: user.email ?? existing.email ?? "",
      role: user.isSuperAdmin ? "super_admin" : (user.isAdmin ? "platform_admin" : (existing.role ?? "user")),
    };
    // Backfill a permanent User ID for accounts created before this system.
    if (!existing.userId) patch.userId = newUserId();
    if (data.fullName) patch.fullName = data.fullName;
    if (data.username) patch.username = data.username;
    if (data.country) patch.country = data.country;
    if (data.photoURL) patch.profilePhoto = data.photoURL;
    await admin.adminSetDoc(path, patch);
    const createdAt = await admin.getAuthAccountCreatedAt(data.idToken);
    const creditService = await import("./credits.server");
    await creditService.ensureSignupBonus({ uid: user.uid, email: user.email, createdAt });
    const refreshed = await admin.adminGetDoc(path);
    return { ...existing, ...patch, ...refreshed, lastLogin: now.toISOString() };
  });

export const getMyProfile = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const admin = await import("./firebase-admin.server");
    const user = await admin.verifyIdToken(data.idToken);
    const profile = await admin.adminGetDoc(`users/${user.uid}`);
    return profile ? { ...profile, isAdmin: user.isAdmin } : null;
  });

export const updateMyProfile = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => profileInput.parse(data))
  .handler(async ({ data }) => {
    const admin = await import("./firebase-admin.server");
    const user = await admin.verifyIdToken(data.idToken);
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (data.fullName !== undefined) patch.fullName = data.fullName;
    if (data.username !== undefined) patch.username = data.username;
    if (data.country !== undefined) patch.country = data.country;
    if (data.photoURL !== undefined) patch.profilePhoto = data.photoURL;
    if (data.memoryEnabled !== undefined) patch.memoryEnabled = data.memoryEnabled;
    if (data.improveAiEnabled !== undefined) patch.improveAiEnabled = data.improveAiEnabled;
    if (data.personalInformation !== undefined) {
      patch.personalInformation = {
        aboutMe: data.personalInformation.aboutMe ?? "",
        interests: data.personalInformation.interests ?? "",
        goals: data.personalInformation.goals ?? "",
        preferences: data.personalInformation.preferences ?? "",
        instructions: data.personalInformation.instructions ?? "",
        responseStyle: data.personalInformation.responseStyle ?? "Balanced",
      };
    }
    // Only accept a voice that exists in the catalogue.
    if (data.voiceId !== undefined && voiceById(data.voiceId)) patch.voiceId = data.voiceId;
    if (data.voiceLanguage !== undefined) patch.voiceLanguage = data.voiceLanguage;
    if (data.voiceStyle !== undefined) patch.voiceStyle = data.voiceStyle;
    if (data.voiceSpeed !== undefined) patch.voiceSpeed = data.voiceSpeed;
    if (data.voiceCaptions !== undefined) patch.voiceCaptions = data.voiceCaptions;
    if (data.voiceBackground !== undefined) patch.voiceBackground = data.voiceBackground;
    if (data.voiceFastMode !== undefined) patch.voiceFastMode = data.voiceFastMode;
    if (data.voiceFloating !== undefined) patch.voiceFloating = data.voiceFloating;
    if (data.theme !== undefined) patch.theme = data.theme;

    await admin.adminSetDoc(`users/${user.uid}`, patch);
    // Apply the account-wide memory switch immediately to every chat request
    // served by this isolate; do not leave a stale enabled cache after opt-out.
    if (data.memoryEnabled !== undefined) {
      const { invalidateChatContext } = await import("./chat-context.server");
      invalidateChatContext(user.uid);
    }

    return { ok: true };
  });

const chatBackgroundInput = z.object({
  idToken: z.string().min(20),
  uploadId: z.string().regex(/^[A-Za-z0-9_-]{8,100}$/),
  url: z.string().url().max(4000),
  brightness: z.number().min(0.1).max(2).default(1),
});

/**
 * Charge and persist a user-uploaded Main Chat wallpaper on the same Firebase
 * profile used by the Android app.
 */
export const saveChatBackgroundToAccount = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => chatBackgroundInput.parse(data))
  .handler(async ({ data }) => {
    const admin = await import("./firebase-admin.server");
    const user = await admin.verifyIdToken(data.idToken);
    const parsed = new URL(data.url);
    if (parsed.protocol !== "https:" ||
        !["firebasestorage.googleapis.com", "storage.googleapis.com"].includes(parsed.hostname)) {
      throw new Error("Choose a valid BQ account wallpaper upload.");
    }
    let objectPath = "";
    try { objectPath = decodeURIComponent(parsed.pathname); } catch { objectPath = parsed.pathname; }
    if (!objectPath.includes(`/avatars/${user.uid}/wallpapers/`)) {
      throw new Error("This wallpaper does not belong to your account.");
    }
    const { featurePrice } = await import("./feature-pricing.server");
    const { spendCredits } = await import("./credits.server");
    let price = 2;
    try {
      const configured = await featurePrice("chat_background_upload");
      if (Number.isFinite(configured) && configured >= 0) price = configured;
    } catch { /* keep the safe default price */ }
    try {
      // The upload id makes this charge idempotent: retries never double-charge.
      await spendCredits({
        uid: user.uid,
        feature: "chat_background_upload",
        credits: price,
        note: "Chat background upload",
        requestId: data.uploadId,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      throw new Error(/not enough credits|insufficient/i.test(message)
        ? "You need more credits to change your chat background."
        : "Could not save the chat background. Please try again.");
    }
    const profile = await admin.adminGetDoc(`users/${user.uid}`);
    const currentTheme = profile?.theme && typeof profile.theme === "object" && !Array.isArray(profile.theme)
      ? profile.theme as Record<string, unknown>
      : {};
    await admin.adminSetDoc(`users/${user.uid}`, {
      theme: { ...currentTheme, wallpaper: parsed.href, brightness: data.brightness },
      updatedAt: new Date().toISOString(),
    } as never);
    return {
      ok: true,
      creditsCharged: price,
      url: parsed.href,
    };
  });

export const markOffline = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    const admin = await import("./firebase-admin.server");
    const user = await admin.verifyIdToken(data.idToken);
    await admin.adminSetDoc(`users/${user.uid}`, { onlineStatus: false, lastSeen: new Date() });
    return { ok: true };
  });
