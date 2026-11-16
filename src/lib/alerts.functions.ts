import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const tokenOnly = z.object({ idToken: z.string().min(20) });

async function adminGate(idToken: string) {
  const access = await import("./admin-access.server");
  const guard = await import("./learning-guard.server");
  return access.requirePermission(idToken, "system.manage", await guard.callerIp());
}

/** Public web-push (VAPID) key — public by design, read from the saved secret. */
export const getPushPublicKey = createServerFn({ method: "POST" }).handler(async () => {
  const key = [
    process.env["web_push_key"],
    process.env["WEB_PUSH_KEY"],
    process.env["FIREBASE_VAPID_KEY"],
    process.env["VITE_WEB_PUSH_KEY"],
    process.env["VITE_FIREBASE_VAPID_KEY"],
  ].find((candidate) => typeof candidate === "string" && candidate.trim().length > 20)?.trim() ?? "";
  return { key: key.length > 20 ? key : null };
});

/** Called right after sign-in; alerts the user when the device is new. */
export const reportSignIn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: z.string().min(20), ua: z.string().max(400) }).parse(d))
  .handler(async ({ data }) => {
    const { verifyIdToken } = await import("./firebase-admin.server");
    const guard = await import("./learning-guard.server");
    const u = await verifyIdToken(data.idToken);
    const a = await import("./alerts.server");
    return a.recordSignIn(u.uid, await guard.callerIp(), data.ua, u.isAdmin || u.isSuperAdmin);
  });

export const adminGetAlertConfig = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => tokenOnly.parse(d))
  .handler(async ({ data }) => {
    await adminGate(data.idToken);
    return (await import("./alerts.server")).getAlertConfig();
  });

const types = z.object({ signin: z.boolean(), low_credits: z.boolean(), low_payg: z.boolean(), announcement: z.boolean(), plan_expiry: z.boolean(), daily_usage: z.boolean() });

export const adminSaveAlertConfig = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({
    idToken: z.string().min(20),
    enabled: types,
    lowCreditThreshold: z.number().min(0).max(1_000_000),
    lowPaygMinutes: z.number().min(0).max(10_000),
    expiryWarnDays: z.number().int().min(0).max(60),
    repeatHours: z.number().min(0).max(720),
  }).parse(d))
  .handler(async ({ data }) => {
    const who = await adminGate(data.idToken);
    const { idToken: _t, ...cfg } = data;
    const a = await import("./alerts.server");
    const before = await a.getAlertConfig();
    await a.saveAlertConfig(cfg);
    const access = await import("./admin-access.server");
    await access.auditLog({ actorUid: who.uid, actorEmail: who.email, role: who.role, action: "alerts.config.saved", target: "config/alerts", summary: "Updated notification alert settings", before, after: cfg });
    return { ok: true as const };
  });

/** Sends a test alert to the admin's own devices. */
export const adminSendTestAlert = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => tokenOnly.parse(d))
  .handler(async ({ data }) => {
    const who = await adminGate(data.idToken);
    const a = await import("./alerts.server");
    return a.sendAlert({ uid: who.uid, type: "announcement", key: `test_${Date.now()}`, force: true, title: "Test notification", body: "Push notifications are working on this device.", link: "/admin" });
  });

/* ---------------- Sign-in / sign-up screen media (admin-managed) ---------------- */

export type AuthMedia = {
  enabled: boolean;
  videoUrl: string;
  posterUrl: string;
  showOnSignIn: boolean;
  showOnSignUp: boolean;
  headline: string;
  subline: string;
  overlay: number;
  updatedAt: string;
};

const EMPTY: AuthMedia = { enabled: false, videoUrl: "", posterUrl: "", showOnSignIn: true, showOnSignUp: true, headline: "", subline: "", overlay: 55, updatedAt: "" };

export const getAuthMedia = createServerFn({ method: "GET" }).handler(async (): Promise<AuthMedia> => {
  const { adminGetDoc } = await import("./firebase-admin.server");
  const d = await adminGetDoc("config/authMedia").catch(() => null);
  return { ...EMPTY, ...((d ?? {}) as Partial<AuthMedia>) };
});

const mediaSchema = z.object({
  enabled: z.boolean(),
  videoUrl: z.string().max(2000),
  posterUrl: z.string().max(2000),
  showOnSignIn: z.boolean(),
  showOnSignUp: z.boolean(),
  headline: z.string().max(120),
  subline: z.string().max(240),
  overlay: z.number().min(0).max(90),
});

export const adminSaveAuthMedia = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => mediaSchema.extend({ idToken: z.string().min(20) }).parse(d))
  .handler(async ({ data }) => {
    const who = await adminGate(data.idToken);
    const { idToken: _t, ...m } = data;
    const ok = (u: string) => !u || u.startsWith("/api/file/") || u.startsWith("https://");
    if (!ok(m.videoUrl) || !ok(m.posterUrl)) throw new Error("Media links must be uploaded files or https:// links.");
    const fb = await import("./firebase-admin.server");
    const updatedAt = new Date().toISOString();
    const before = await fb.adminGetDoc("config/authMedia").catch(() => null);

    // Keep the website's richer auth-media settings and the Android app's
    // existing publicAppConfig contract in sync in one Firestore commit.
    // Android consumes an absolute HTTPS URL, so resolve same-origin file
    // proxy links before publishing them to the Worker-facing config.
    const publicVideoUrl = m.videoUrl
      ? (m.videoUrl.startsWith("/") ? `https://bqsqwadai.com${m.videoUrl}` : m.videoUrl)
      : null;
    await fb.adminAtomicDocuments(
      ["config/authMedia", "publicAppConfig/app"],
      () => ({
        patches: {
          "config/authMedia": { ...m, updatedAt },
          "publicAppConfig/app": {
            authBackgroundVideoEnabled: m.enabled && !!publicVideoUrl,
            authBackgroundVideoUrl: m.enabled ? publicVideoUrl : null,
            authBackgroundVideoUpdatedAt: updatedAt,
          },
        },
        result: undefined,
      }),
    );
    const access = await import("./admin-access.server");
    await access.auditLog({ actorUid: who.uid, actorEmail: who.email, role: who.role, action: "branding.auth_media.saved", target: "config/authMedia", summary: "Updated sign-in / sign-up screen media", before, after: m });
    return { ok: true as const };
  });

/** Admin-only signed upload slot for the shared website / Android logo. */
export const adminBrandingLogoUpload = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({
    idToken: z.string().min(20),
    contentType: z.enum(["image/png", "image/jpeg", "image/webp"]),
    size: z.number().int().positive().max(5 * 1024 * 1024),
  }).parse(d))
  .handler(async ({ data }) => {
    const who = await adminGate(data.idToken);
    const extension = data.contentType === "image/jpeg" ? "jpg" : data.contentType.split("/")[1];
    const path = `supabase/photo/users/${who.uid}/images/branding-notification/${Date.now()}-${crypto.randomUUID()}.${extension}`;
    const up = await import("./storage-upload.server");
    const studio = await import("./studio.server");
    const relativeUrl = await studio.fileLink(path, `bq-sqwad-ai-logo.${extension}`);
    return {
      uploadUrl: await up.createSignedUploadUrl(path),
      fileUrl: new URL(relativeUrl, "https://bqsqwadai.com").toString(),
    };
  });

/** Signed upload slot for a sign-in screen video or poster image. */
export const adminAuthMediaUpload = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({
    idToken: z.string().min(20),
    kind: z.enum(["video", "poster"]),
    contentType: z.string().regex(/^(video\/(mp4|webm|quicktime)|image\/(jpeg|png|webp))$/),
    size: z.number().int().positive().max(200 * 1024 * 1024),
  }).parse(d))
  .handler(async ({ data }) => {
    await adminGate(data.idToken);
    const ext = data.contentType.split("/")[1].replace("quicktime", "mov").replace("jpeg", "jpg");
    const bucket = data.kind === "poster" ? "photo" : "files";
    const folder = data.kind === "poster" ? "images" : "files";
    const path = `supabase/${bucket}/users/${(await adminGate(data.idToken)).uid}/${folder}/branding-auth/${data.kind}-${Date.now()}.${ext}`;
    const up = await import("./storage-upload.server");
    const studio = await import("./studio.server");
    return { uploadUrl: await up.createSignedUploadUrl(path), fileUrl: await studio.fileLink(path, `auth-${data.kind}.${ext}`) };
  });
