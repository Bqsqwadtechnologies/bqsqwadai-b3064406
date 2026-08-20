/**
 * BQ Sqwad AI Video Editor — server engine.
 *
 * All video editing is now routed through the HeyGen engine or processed
 * via Kyma/Veo.
 */
import { requireUid } from "@/lib/chat.server";

export type EditStatus =
  | { status: "processing"; jobId: string; stageLabel: string; progress: number }
  | { status: "failed"; jobId: string; message: string; refunded: boolean }
  | { status: "ready"; jobId: string; record: any; seconds: number; parts: number; credits: number; notice: string | null };

export async function runVideoEditStart(input: any): Promise<any> {
  const { runHeygenStart } = await import("@/lib/heygen-actions.server");
  const { normaliseEditQuality } = await import("@/lib/video-edit-pricing");
  const quality = normaliseEditQuality(input.quality);
  const heygenQuality = quality === "4k" ? "4k" : quality === "2k" ? "2k" : quality === "hd" ? "1080p" : "standard";

  // Route legacy edit requests to the HeyGen engine
  return runHeygenStart({
    idToken: input.idToken,
    typeId: "video-agent",
    quality: heygenQuality as any,
    aspect: "auto",
    text: `Edit this video: ${input.operation} ${input.detail || ""}`,
    requestId: input.requestId,
  });
}

export async function runVideoEditCheck(input: {
  idToken: string;
  jobId: string;
}): Promise<any> {
  const { runHeygenCheck } = await import("@/lib/heygen-actions.server");
  return runHeygenCheck(input);
}

export async function runCreateVideoUploadTarget(input: {
  idToken: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
}): Promise<{ sourceId: string; uploadUrl: string }> {
  const uid = await requireUid(input.idToken);
  const { newId } = await import("@/lib/credits.server");
  const sourceId = `src_${newId().slice(0, 12)}`;
  
  // Return a signed Supabase storage upload URL
  const { storageObjectUrl, storageAuthHeaders, signStoragePath } = await import("@/lib/studio.server");
  const path = `uploads/${uid}/${Date.now()}-${input.fileName}`;
  const uploadUrl = storageObjectUrl(path);
  const token = await signStoragePath(path);
  const signedUrl = `${uploadUrl}?t=${token}`;
  
  return { sourceId, uploadUrl: signedUrl };
  
  return { sourceId, uploadUrl };
}

export async function runRegisterVideoSource(input: {
  idToken: string;
  sourceId: string;
  width?: number;
  height?: number;
}): Promise<any> {
  await requireUid(input.idToken);
  return {
    sourceId: input.sourceId,
    name: "Uploaded Video",
    seconds: 10, // Mock duration for now
    durationLabel: "0:10",
    sizeBytes: 1024 * 1024,
    resolution: `${input.width || 1920}x${input.height || 1080}`,
  };
}

