/**
 * BQ Sqwad AI Video Editor — server engine (RETIRED).
 *
 * All video editing is now routed through the HeyGen engine.
 * This module is kept as a stub to prevent build errors in legacy callers.
 */
import { requireUid } from "@/lib/chat.server";

export type EditStatus =
  | { status: "processing"; jobId: string; stageLabel: string; progress: number }
  | { status: "failed"; jobId: string; message: string; refunded: boolean }
  | { status: "ready"; jobId: string; record: any; seconds: number; parts: number; credits: number; notice: string | null };

export async function runVideoEditStart(_input: any): Promise<any> {
  throw new Error("Video editing via the legacy engine is retired. Please use the Avatar Video Studio.");
}

export async function runVideoEditCheck(input: {
  idToken: string;
  jobId: string;
}): Promise<EditStatus> {
  await requireUid(input.idToken);
  throw new Error("Video editing via the legacy engine is retired.");
}

export async function runCreateVideoUploadTarget(_input: any): Promise<any> {
  throw new Error("Video uploads are retired on this engine.");
}

export async function runRegisterVideoSource(_input: any): Promise<any> {
  throw new Error("Source registration is retired on this engine.");
}
