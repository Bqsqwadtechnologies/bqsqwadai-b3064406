/**
 * Admin-only server functions for the BQ Sqwad AI Agent long-video training
 * system. Every call re-verifies the administrator's permission on the server;
 * the browser never receives a storage key or a model credential.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requirePermission } from "./admin-access.server";

const withToken = z.object({ idToken: z.string() });
const withId = withToken.extend({ id: z.string().min(3).max(80) });

export const getAdminVideoTraining = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => withToken.parse(data))
  .handler(async ({ data }) => {
    await requirePermission(data.idToken, "system.manage");
    const { getVideoTrainingOverview } = await import("./video-training.server");
    return getVideoTrainingOverview();
  });

export const beginAdminVideoTraining = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    withToken
      .extend({
        title: z.string().max(160).default(""),
        fileName: z.string().min(1).max(200),
        mimeType: z.string().min(1).max(120),
        sizeBytes: z.number().int().positive(),
        seconds: z.number().min(0).max(60 * 60 * 12),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const admin = await requirePermission(data.idToken, "system.manage");
    const { beginVideoTraining } = await import("./video-training.server");
    return beginVideoTraining({ ...data, ownerUid: admin.uid });
  });

export const getAdminVideoPartUrl = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    withId.extend({ index: z.number().int().min(0).max(100_000) }).parse(data),
  )
  .handler(async ({ data }) => {
    await requirePermission(data.idToken, "system.manage");
    const { videoPartUploadUrl } = await import("./video-training.server");
    return videoPartUploadUrl(data.id, data.index);
  });

export const confirmAdminVideoPart = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    withId.extend({ index: z.number().int().min(0).max(100_000) }).parse(data),
  )
  .handler(async ({ data }) => {
    await requirePermission(data.idToken, "system.manage");
    const { confirmVideoPart } = await import("./video-training.server");
    return confirmVideoPart(data.id, data.index);
  });

export const completeAdminVideoUpload = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => withId.parse(data))
  .handler(async ({ data }) => {
    await requirePermission(data.idToken, "system.manage");
    const { completeVideoUpload } = await import("./video-training.server");
    return completeVideoUpload(data.id);
  });

/** Runs exactly one bounded pipeline step; the dashboard polls this. */
export const advanceAdminVideoTraining = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => withId.parse(data))
  .handler(async ({ data }) => {
    await requirePermission(data.idToken, "system.manage");
    const { advanceVideoTraining } = await import("./video-training.server");
    return advanceVideoTraining(data.id);
  });

export const approveAdminVideoTraining = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => withId.parse(data))
  .handler(async ({ data }) => {
    await requirePermission(data.idToken, "system.manage");
    const { approveVideoTraining } = await import("./video-training.server");
    return approveVideoTraining(data.id);
  });

export const rejectAdminVideoTraining = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => withId.parse(data))
  .handler(async ({ data }) => {
    await requirePermission(data.idToken, "system.manage");
    const { rejectVideoTraining } = await import("./video-training.server");
    return rejectVideoTraining(data.id);
  });

export const retryAdminVideoTraining = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => withId.parse(data))
  .handler(async ({ data }) => {
    await requirePermission(data.idToken, "system.manage");
    const { retryVideoTraining } = await import("./video-training.server");
    return retryVideoTraining(data.id);
  });

export const deleteAdminVideoTraining = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => withId.parse(data))
  .handler(async ({ data }) => {
    await requirePermission(data.idToken, "system.manage");
    const { deleteVideoTraining } = await import("./video-training.server");
    return deleteVideoTraining(data.id);
  });

export const getAdminVideoTrainingDetail = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => withId.parse(data))
  .handler(async ({ data }) => {
    await requirePermission(data.idToken, "system.manage");
    const { getVideoTrainingDetail } = await import("./video-training.server");
    return getVideoTrainingDetail(data.id);
  });

/** Structured auto-approval / background-processing settings (admin only). */
export const getAdminVideoTrainingSettings = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => withToken.parse(data))
  .handler(async ({ data }) => {
    await requirePermission(data.idToken, "system.manage");
    const { getVideoTrainingSettings } = await import("./video-training.server");
    return getVideoTrainingSettings();
  });

export const saveAdminVideoTrainingSettings = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    withToken
      .extend({
        autoApprove: z.boolean(),
        minTranscriptChars: z.number().int().min(0).max(500_000),
        minQaPairs: z.number().int().min(0).max(100),
        maxAutoPerRun: z.number().int().min(1).max(10),
        backgroundProcessing: z.boolean(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    await requirePermission(data.idToken, "system.manage");
    const { saveVideoTrainingSettings } = await import("./video-training.server");
    const { idToken: _idToken, ...values } = data;
    return saveVideoTrainingSettings(values);
  });

/**
 * Runs the persistent background worker once. The dashboard calls this too, but
 * the scheduled `/api/public/video-training-worker` route keeps jobs moving when
 * no administrator is signed in.
 */
export const runAdminVideoTrainingWorker = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => withToken.parse(data))
  .handler(async ({ data }) => {
    await requirePermission(data.idToken, "system.manage");
    const { runVideoTrainingWorker } = await import("./video-training.server");
    return runVideoTrainingWorker(6);
  });
