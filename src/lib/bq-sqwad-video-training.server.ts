/**
 * BQ SQWAD AI
 * OWN VIDEO MODEL — TRAINING ENGINE
 *
 * Private admin training backend.
 *
 * Training flow:
 *
 * Videos
 *   ↓
 * Dataset
 *   ↓
 * Training Job
 *   ↓
 * BQ Sqwad Model Version
 *   ↓
 * Evaluation
 *   ↓
 * Approval
 *
 * No Lovable AI
 * No Veo
 * No HeyGen
 */

import {
  adminGetDoc,
  adminListDocs,
  adminSetDoc,
} from "./firebase-admin.server";

const DATASETS =
  "bqSqwadVideoTrainingDatasets";

const JOBS =
  "bqSqwadVideoTrainingJobs";

const MODELS =
  "bqSqwadVideoModels";

const ACTIVE_MODEL =
  "bqSqwadVideoActiveModel";

export type TrainingDataset = {
  id: string;
  name: string;
  description: string;
  videoIds: string[];
  videoCount: number;
  status:
    | "created"
    | "processing"
    | "ready"
    | "failed";
  createdAt: string;
  updatedAt: string;
};

export type TrainingJob = {
  id: string;
  datasetId: string;
  modelId: string;
  status:
    | "queued"
    | "preparing"
    | "training"
    | "evaluating"
    | "completed"
    | "failed"
    | "cancelled";
  progress: number;
  epoch: number;
  totalEpochs: number;
  stage: string;
  error: string;
  createdAt: string;
  updatedAt: string;
};

export type BqSqwadVideoModel = {
  id: string;
  name: string;
  version: number;
  status:
    | "training"
    | "candidate"
    | "approved"
    | "rejected";
  datasetId: string;
  trainingJobId: string;
  evaluationScore: number;
  weightsPath: string;
  createdAt: string;
  updatedAt: string;
};

function timestamp() {
  return new Date().toISOString();
}

/* =========================================================
   DATASET
   ========================================================= */

export async function createTrainingDataset(
  name: string,
  description = "",
) {
  if (!name.trim()) {
    throw new Error(
      "Dataset name is required.",
    );
  }

  const id =
    `dataset-${Date.now()}`;

  const dataset = {
    id,
    name: name.trim(),
    description:
      description.trim(),
    videoIds: [],
    videoCount: 0,
    status: "created" as const,
    createdAt: timestamp(),
    updatedAt: timestamp(),
  };

  await adminSetDoc(
    `${DATASETS}/${id}`,
    dataset,
  );

  return dataset;
}

/* =========================================================
   ADD TRAINING VIDEOS
   ========================================================= */

export async function addVideoToDataset(
  datasetId: string,
  videoId: string,
) {
  const dataset =
    await adminGetDoc(
      `${DATASETS}/${datasetId}`,
    );

  if (!dataset) {
    throw new Error(
      "Training dataset not found.",
    );
  }

  const existingIds =
    Array.isArray(
      dataset.videoIds,
    )
      ? dataset.videoIds
      : [];

  if (
    existingIds.includes(
      videoId,
    )
  ) {
    return dataset;
  }

  const videoIds = [
    ...existingIds,
    videoId,
  ];

  const updated = {
    ...dataset,
    videoIds,
    videoCount:
      videoIds.length,
    updatedAt:
      timestamp(),
  };

  await adminSetDoc(
    `${DATASETS}/${datasetId}`,
    updated,
  );

  return updated;
}

/* =========================================================
   PREPARE DATASET
   ========================================================= */

export async function prepareTrainingDataset(
  datasetId: string,
) {
  const dataset =
    await adminGetDoc(
      `${DATASETS}/${datasetId}`,
    );

  if (!dataset) {
    throw new Error(
      "Dataset not found.",
    );
  }

  if (
    !Array.isArray(
      dataset.videoIds,
    ) ||
    dataset.videoIds.length === 0
  ) {
    throw new Error(
      "Dataset contains no training videos.",
    );
  }

  await adminSetDoc(
    `${DATASETS}/${datasetId}`,
    {
      ...dataset,
      status:
        "processing",
      processingStartedAt:
        timestamp(),
      updatedAt:
        timestamp(),
    },
  );

  /*
   * The GPU preprocessing worker will
   * process the actual video files here.
   */

  return {
    success: true,
    datasetId,
    videoCount:
      dataset.videoIds.length,
    status:
      "processing",
  };
}

/* =========================================================
   CREATE TRAINING JOB
   ========================================================= */

export async function createTrainingJob(
  datasetId: string,
  totalEpochs = 10,
) {
  const dataset =
    await adminGetDoc(
      `${DATASETS}/${datasetId}`,
    );

  if (!dataset) {
    throw new Error(
      "Dataset not found.",
    );
  }

  if (
    dataset.status !==
    "ready"
  ) {
    throw new Error(
      "Dataset must be ready before training.",
    );
  }

  const modelId =
    `bq-video-${Date.now()}`;

  const jobId =
    `job-${Date.now()}`;

  const model = {
    id: modelId,

    name:
      "BQ Sqwad AI Video Model",

    version:
      Date.now(),

    status:
      "training" as const,

    datasetId,

    trainingJobId:
      jobId,

    evaluationScore:
      0,

    weightsPath:
      "",

    createdAt:
      timestamp(),

    updatedAt:
      timestamp(),
  };

  await adminSetDoc(
    `${MODELS}/${modelId}`,
    model,
  );

  const job = {
    id: jobId,

    datasetId,

    modelId,

    status:
      "queued" as const,

    progress:
      0,

    epoch:
      0,

    totalEpochs:
      Math.max(
        1,
        Math.min(
          100,
          Math.floor(
            totalEpochs,
          ),
        ),
      ),

    stage:
      "Queued for BQ Sqwad AI model training",

    error:
      "",

    createdAt:
      timestamp(),

    updatedAt:
      timestamp(),
  };

  await adminSetDoc(
    `${JOBS}/${jobId}`,
    job,
  );

  return {
    model,
    job,
  };
}

/* =========================================================
   TRAINING PROGRESS
   ========================================================= */

export async function updateTrainingProgress(
  jobId: string,
  progress: number,
  epoch: number,
  stage: string,
) {
  const job =
    await adminGetDoc(
      `${JOBS}/${jobId}`,
    );

  if (!job) {
    throw new Error(
      "Training job not found.",
    );
  }

  const safeProgress =
    Math.max(
      0,
      Math.min(
        100,
        Number(progress),
      ),
    );

  const safeEpoch =
    Math.max(
      0,
      Math.min(
        Number(job.totalEpochs),
        Number(epoch),
      ),
    );

  const updated = {
    ...job,

    status:
      safeProgress >= 100
        ? "evaluating"
        : "training",

    progress:
      safeProgress,

    epoch:
      safeEpoch,

    stage:
      stage ||
      "Training BQ Sqwad AI video model",

    updatedAt:
      timestamp(),
  };

  await adminSetDoc(
    `${JOBS}/${jobId}`,
    updated,
  );

  return updated;
}

/* =========================================================
   FINISH TRAINING
   ========================================================= */

export async function finishTraining(
  jobId: string,
  weightsPath: string,
) {
  const job =
    await adminGetDoc(
      `${JOBS}/${jobId}`,
    );

  if (!job) {
    throw new Error(
      "Training job not found.",
    );
  }

  if (!weightsPath.trim()) {
    throw new Error(
      "Trained model weights are required.",
    );
  }

  await adminSetDoc(
    `${MODELS}/${job.modelId}`,
    {
      status:
        "candidate",

      weightsPath:
        weightsPath.trim(),

      updatedAt:
        timestamp(),
    },
  );

  await adminSetDoc(
    `${JOBS}/${jobId}`,
    {
      ...job,

      status:
        "evaluating",

      progress:
        100,

      stage:
        "Training completed — evaluation required",

      updatedAt:
        timestamp(),
    },
  );

  return {
    success: true,
    modelId:
      job.modelId,
    status:
      "candidate",
  };
}

/* =========================================================
   EVALUATE MODEL
   ========================================================= */

export async function evaluateModel(
  modelId: string,
  score: number,
) {
  const model =
    await adminGetDoc(
      `${MODELS}/${modelId}`,
    );

  if (!model) {
    throw new Error(
      "Model not found.",
    );
  }

  const evaluationScore =
    Math.max(
      0,
      Math.min(
        100,
        Number(score),
      ),
    );

  const passed =
    evaluationScore >= 80;

  await adminSetDoc(
    `${MODELS}/${modelId}`,
    {
      ...model,

      evaluationScore,

      status:
        passed
          ? "candidate"
          : "rejected",

      evaluationPassed:
        passed,

      evaluatedAt:
        timestamp(),

      updatedAt:
        timestamp(),
    },
  );

  return {
    modelId,
    evaluationScore,
    passed,
  };
}

/* =========================================================
   APPROVE MODEL
   ========================================================= */

export async function approveModel(
  modelId: string,
) {
  const model =
    await adminGetDoc(
      `${MODELS}/${modelId}`,
    );

  if (!model) {
    throw new Error(
      "Model not found.",
    );
  }

  if (
    Number(
      model.evaluationScore,
    ) < 80
  ) {
    throw new Error(
      "Model cannot be approved because it failed evaluation.",
    );
  }

  if (
    !model.weightsPath
  ) {
    throw new Error(
      "Model weights are missing.",
    );
  }

  await adminSetDoc(
    `${MODELS}/${modelId}`,
    {
      ...model,

      status:
        "approved",

      approvedAt:
        timestamp(),

      updatedAt:
        timestamp(),
    },
  );

  /*
   * Only an approved model becomes
   * the active BQ Sqwad AI model.
   */

  await adminSetDoc(
    ACTIVE_MODEL,
    {
      modelId,

      activatedAt:
        timestamp(),
    },
  );

  return {
    success: true,

    activeModel:
      modelId,

    message:
      "BQ Sqwad AI video model approved and activated.",
  };
}

/* =========================================================
   GET ACTIVE MODEL
   ========================================================= */

export async function getActiveModel() {
  const active =
    await adminGetDoc(
      ACTIVE_MODEL,
    );

  if (!active?.modelId) {
    return null;
  }

  return adminGetDoc(
    `${MODELS}/${active.modelId}`,
  );
}

/* =========================================================
   LIST MODELS
   ========================================================= */

export async function listModels(
  limit = 100,
) {
  const rows =
    await adminListDocs(
      MODELS,
    ).catch(
      () =>
        [] as Array<
          Record<string, unknown>
        >,
    );

  return rows
    .sort(
      (a, b) =>
        Number(
          b.version || 0,
        ) -
        Number(
          a.version || 0,
        ),
    )
    .slice(
      0,
      limit,
    );
}

/* =========================================================
   LIST TRAINING JOBS
   ========================================================= */

export async function listTrainingJobs(
  limit = 100,
) {
  const rows =
    await adminListDocs(
      JOBS,
    ).catch(
      () =>
        [] as Array<
          Record<string, unknown>
        >,
    );

  return rows
    .sort(
      (a, b) =>
        String(
          b.createdAt || "",
        ).localeCompare(
          String(
            a.createdAt || "",
          ),
        ),
    )
    .slice(
      0,
      limit,
    );
}