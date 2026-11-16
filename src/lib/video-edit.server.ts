/**
 * BQ Sqwad AI Video Editor — server engine.
 *
 * Real pipeline, no mock data:
 *  1. `runCreateVideoUploadTarget` mints a genuine signed storage upload URL so
 *     the browser can PUT the source file directly (the service key never
 *     leaves the server) and records a `pending` source row.
 *  2. `runRegisterVideoSource` verifies the object really landed in storage,
 *     stores the browser-measured duration/resolution and returns the metadata
 *     the pricing UI charges on.
 *  3. `runVideoEditStart` builds the AI edit instruction from the operation,
 *     the user's detail and the trim window, then runs it through the render
 *     engine (which reserves credits and refunds on provider failure).
 *  4. `runVideoEditCheck` reports truthful stages and, on completion, notifies
 *     the user so the finished edit can be opened from the notification bell.
 *
 * Firestore
 *  - videoSources/{uid}/items/{sourceId}   name, path, seconds, bytes, status
 *  - videoEdits/{uid}/items/{jobId}        operation, trim window, quality
 */
import { requireUid } from "@/lib/chat.server";
import { adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";
import { newId } from "@/lib/credits.server";
import { buildEditInstruction, clock } from "@/lib/video-edit-instructions";
import {
  VIDEO_EDIT_MAX_BYTES,
  VIDEO_EDIT_MAX_SECONDS,
  isAcceptedVideoType,
  normaliseEditQuality,
} from "@/lib/video-edit-pricing";

export type VideoSourceRecord = {
  sourceId: string;
  name: string;
  path: string;
  contentType: string;
  sizeBytes: number;
  seconds: number;
  width: number;
  height: number;
  status: "pending" | "ready";
  createdAt: string;
};

const sourcePath = (uid: string, sourceId: string) =>
  `videoSources/${uid}/items/${sourceId.replace(/[^A-Za-z0-9_-]/g, "")}`;

function heygenQuality(quality: string): string {
  const q = normaliseEditQuality(quality);
  return q === "4k" ? "4k" : q === "2k" ? "2k" : q === "hd" ? "1080p" : "standard";
}

/* -------------------------------------------------------------------------- */
/* 1. Signed upload target                                                    */
/* -------------------------------------------------------------------------- */

export async function runCreateVideoUploadTarget(input: {
  idToken: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
}): Promise<{ sourceId: string; uploadUrl: string }> {
  const uid = await requireUid(input.idToken);

  if (!isAcceptedVideoType(input.contentType, input.fileName)) {
    throw new Error("That file type cannot be edited. Upload an MP4, MOV, M4V or WebM video.");
  }
  if (input.sizeBytes > VIDEO_EDIT_MAX_BYTES) {
    throw new Error(
      `That video is too large. The editor accepts files up to ${Math.round(
        VIDEO_EDIT_MAX_BYTES / (1024 * 1024),
      )} MB.`,
    );
  }

  const { createSignedUploadUrl } = await import("@/lib/storage-upload.server");
  const sourceId = `src_${newId().slice(0, 12)}`;
  const safeName = input.fileName.replace(/[^A-Za-z0-9._-]+/g, "-").slice(0, 90) || "video.mp4";
  const path = `supabase/files/users/${uid}/files/video-sources/${sourceId}/${safeName}`;
  const uploadUrl = await createSignedUploadUrl(path);

  const row: VideoSourceRecord = {
    sourceId,
    name: safeName,
    path,
    contentType: input.contentType || "video/mp4",
    sizeBytes: input.sizeBytes,
    seconds: 0,
    width: 0,
    height: 0,
    status: "pending",
    createdAt: new Date().toISOString(),
  };
  await adminSetDoc(sourcePath(uid, sourceId), { ...row });
  return { sourceId, uploadUrl };
}

/* -------------------------------------------------------------------------- */
/* 2. Confirm the upload really exists                                        */
/* -------------------------------------------------------------------------- */

export async function runRegisterVideoSource(input: {
  idToken: string;
  sourceId: string;
  width?: number;
  height?: number;
  seconds?: number;
}): Promise<{
  sourceId: string;
  name: string;
  seconds: number;
  durationLabel: string;
  sizeBytes: number;
  resolution: string;
}> {
  const uid = await requireUid(input.idToken);
  const existing = (await adminGetDoc(sourcePath(uid, input.sourceId))) as VideoSourceRecord | null;
  if (!existing) {
    throw new Error("That upload could not be found. Please choose the video again.");
  }

  const { objectExists } = await import("@/lib/storage-upload.server");
  const stored = await objectExists(String(existing.path));
  if (!stored.exists) {
    throw new Error(
      "The upload did not finish, so the video is not in storage yet. Please try uploading it again.",
    );
  }

  const measured = Math.round(Number(input.seconds ?? existing.seconds ?? 0));
  const seconds = Math.max(1, Math.min(VIDEO_EDIT_MAX_SECONDS, measured || 1));
  const width = Math.round(Number(input.width ?? existing.width ?? 0));
  const height = Math.round(Number(input.height ?? existing.height ?? 0));
  const sizeBytes = stored.sizeBytes || Number(existing.sizeBytes ?? 0);

  const row: VideoSourceRecord = {
    ...existing,
    seconds,
    width,
    height,
    sizeBytes,
    status: "ready",
  };
  await adminSetDoc(sourcePath(uid, input.sourceId), { ...row });

  return {
    sourceId: row.sourceId,
    name: row.name,
    seconds,
    durationLabel: clock(seconds),
    sizeBytes,
    resolution: width && height ? `${width}x${height}` : "unknown",
  };
}

/* -------------------------------------------------------------------------- */
/* 3. Start the edit                                                          */
/* -------------------------------------------------------------------------- */

export async function runVideoEditStart(input: {
  idToken: string;
  sourceId: string;
  operation: string;
  detail?: string;
  quality: string;
  requestId: string;
  trimStart?: number;
  trimEnd?: number;
  frames?: Array<{ name: string; mimeType: string; dataUrl: string }>;
  backgroundFrame?: { name: string; mimeType: string; dataUrl: string };
}): Promise<{ jobId: string; estimatedCredits?: number; sourceSeconds: number }> {
  const uid = await requireUid(input.idToken);
  const source = (await adminGetDoc(sourcePath(uid, input.sourceId))) as VideoSourceRecord | null;
  if (!source || source.status !== "ready") {
    throw new Error("Upload a video first — the source for this edit is not ready.");
  }

  const total = Math.max(1, Number(source.seconds ?? 0));
  const start = Math.max(0, Math.min(total - 1, Math.round(Number(input.trimStart ?? 0))));
  const end = Math.max(start + 1, Math.min(total, Math.round(Number(input.trimEnd ?? total))));
  const seconds = end - start;

  const instruction = buildEditInstruction({
    operation: input.operation,
    detail: input.detail ?? "",
    sourceName: source.name,
    totalSeconds: total,
    trimStart: start,
    trimEnd: end,
  });

  const { runHeygenStart } = await import("@/lib/heygen-actions.server");
  const started: any = await runHeygenStart({
    idToken: input.idToken,
    typeId: "video-agent",
    quality: heygenQuality(input.quality) as any,
    aspect: source.width && source.height && source.height > source.width ? "9:16" : "16:9",
    text: instruction,
    seconds,
    requestId: `${input.requestId}-edit`,
  });

  // Remember what this render was, so the check step can report it truthfully.
  await adminSetDoc(`videoEdits/${uid}/items/${started.jobId}`, {
    jobId: started.jobId,
    sourceId: source.sourceId,
    sourceName: source.name,
    operation: input.operation,
    detail: (input.detail ?? "").slice(0, 600),
    quality: normaliseEditQuality(input.quality),
    trimStart: start,
    trimEnd: end,
    seconds,
    createdAt: new Date().toISOString(),
  }).catch(() => undefined);

  return {
    jobId: started.jobId,
    estimatedCredits: started.estimatedCredits,
    sourceSeconds: seconds,
  };
}

/* -------------------------------------------------------------------------- */
/* 4. Poll, then notify on completion                                         */
/* -------------------------------------------------------------------------- */

export async function runVideoEditCheck(input: { idToken: string; jobId: string }): Promise<any> {
  const uid = await requireUid(input.idToken);
  const { runHeygenCheck } = await import("@/lib/heygen-actions.server");
  const status: any = await runHeygenCheck(input);

  if (status?.status === "ready" && status.record?.url) {
    const meta = (await adminGetDoc(`videoEdits/${uid}/items/${input.jobId}`).catch(
      () => null,
    )) as any;
    const { notifyTaskComplete } = await import("@/lib/notifications.server");
    await notifyTaskComplete({
      uid,
      kind: "video-edit",
      title: "Your edited video is ready",
      body: meta?.sourceName
        ? `${meta.sourceName} — ${meta.operation ?? "edit"} (${clock(Number(meta.seconds ?? 0))})`
        : "The edited video is ready to preview and download.",
      link: "/studio",
    }).catch(() => undefined);
  }

  return status;
}
