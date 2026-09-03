/**
 * BQ SQWAD AI — OWN VIDEO MODEL LAB
 *
 * Private admin training infrastructure.
 *
 * This system:
 * - stores video training datasets
 * - creates training jobs
 * - creates model versions
 * - evaluates candidate versions
 * - approves a version only when evaluation passes
 * - protects the currently approved model
 * - supports rollback
 *
 * It does NOT use Lovable, Veo, HeyGen, or another
 * third-party AI model as the BQ Sqwad model.
 *
 * IMPORTANT:
 * This is the model-management/training backend.
 * Actual neural-network training requires a GPU/model
 * runtime connected to the training worker.
 */

import {
  adminGetDoc,
  adminListDocs,
  adminSetDoc,
} from "./firebase-admin.server";

const DATASETS = "bqSqwadVideoDatasets";
const JOBS = "bqSqwadVideoTrainingJobs";
const MODELS = "bqSqwadVideoModels";
const CONFIG = "bqSqwadVideoModelConfig";

const MIN_EVALUATION_SCORE = 80;

type DatasetStatus =
  | "uploaded"
  | "processing"
  | "ready"
  | "failed";

type TrainingStatus =
  | "queued"
  | "training"
  | "evaluating"
  | "completed"
  | "failed"
  | "cancelled";

type ModelStatus =
  | "candidate"
  | "approved"
  | "rejected"
  | "rolled_back";

export type VideoDataset = {
  id: string;
  name: string;
  description: string;
  videoCount: number;
  status: DatasetStatus;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type VideoTrainingJob = {
  id: string;
  datasetId: string;
  baseModelId: string;
  candidateModelId: string;
  status: TrainingStatus;
  progress: number;
  stage: string;
  error: string;
  createdAt: string;
  updatedAt: string;
};

export type VideoModel = {
  id: string;
  name: string;
  version: number;
  status: ModelStatus;
  datasetId: string;
  trainingJobId: string;
  evaluationScore: number;
  modelPath: string;
  createdAt: string;
  updatedAt: string;
};

function now() {
  return new Date().toISOString();
}

async function write(
  collection: string,
  id: string,
  values: Record<string, unknown>,
) {
  await adminSetDoc(
    `${collection}/${id}`,
    {
      ...values,
      updatedAt: now(),
    },
  );

  return {
    id,
    ...values,
  };
}

/* =========================================================
   DATASETS
   ========================================================= */

export async function createVideoDataset(
  name: string,
  description = "",
) {
  const cleanName = name.trim();

  if (!cleanName) {
    throw new Error(
      "Dataset name is required.",
    );
  }

  const id =
    `dataset-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}`;

  return write(
    DATASETS,
    id,
    {
      id,
      name: cleanName.slice(0, 200),
      description:
        description.trim().slice(0, 2000),
      videoCount: 0,
      status: "uploaded",
      version: 1,
      createdAt: now(),
    },
  );
}

export async function updateDataset(
  datasetId: string,
  values: {
    name?: string;
    description?: string;
    videoCount?: number;
    status?: DatasetStatus;
  },
) {
  const existing =
    await adminGetDoc(
      `${DATASETS}/${datasetId}`,
    );

  if (!existing) {
    throw new Error(
      "Dataset not found.",
    );
  }

  return write(
    DATASETS,
    datasetId,
    {
      ...existing,
      ...values,
    },
  );
}

export async function listVideoDatasets(
  limit = 100,
): Promise<VideoDataset[]> {
  const rows =
    await adminListDocs(
      DATASETS,
    ).catch(
      () =>
        [] as Array<
          Record<string, unknown>
        >,
    );

  return rows
    .map(
      (row) =>
        row as unknown as VideoDataset,
    )
    .sort(
      (a, b) =>
        String(b.createdAt).localeCompare(
          String(a.createdAt),
        ),
    )
    .slice(0, limit);
}

/* =========================================================
   MODEL CONFIGURATION
   ========================================================= */

export async function getActiveVideoModel() {
  const config =
    await adminGetDoc(
      `${CONFIG}/active`,
    ).catch(() => null);

  if (!config) {
    return null;
  }

  return config;
}

/**
 * Only the approved model becomes active.
 */
export async function activateApprovedModel(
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
    String(model.status) !==
    "approved"
  ) {
    throw new Error(
      "Only an approved model can be activated.",
    );
  }

  await adminSetDoc(
    `${CONFIG}/active`,
    {
      modelId,
      version:
        Number(model.version) || 1,
      activatedAt: now(),
    },
  );

  return model;
}

/* =========================================================
   TRAINING
   ========================================================= */

export async function createVideoTrainingJob(
  datasetId: string,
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

  if (
    String(dataset.status) !==
    "ready"
  ) {
    throw new Error(
      "Dataset must be ready before training.",
    );
  }

  const active =
    await getActiveVideoModel();

  const baseModelId =
    active?.modelId
      ? String(active.modelId)
      : "bq-sqwad-video-base";

  const jobId =
    `training-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}`;

  const candidateId =
    `bq-video-model-${Date.now()}`;

  await write(
    MODELS,
    candidateId,
    {
      id: candidateId,
      name:
        "BQ Sqwad AI Video Model",
      version:
        Date.now(),
      status:
        "candidate",
      datasetId,
      trainingJobId:
        jobId,
      evaluationScore:
        0,
      modelPath:
        "",
      createdAt:
        now(),
    },
  );

  return write(
    JOBS,
    jobId,
    {
      id: jobId,
      datasetId,
      baseModelId,
      candidateModelId:
        candidateId,
      status:
        "queued",
      progress:
        0,
      stage:
        "Queued for BQ Sqwad model training",
      error:
        "",
      createdAt:
        now(),
    },
  );
}

/**
 * Training worker calls this as training progresses.
 */
export async function updateTrainingJob(
  jobId: string,
  values: {
    status?: TrainingStatus;
    progress?: number;
    stage?: string;
    error?: string;
  },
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

  return write(
    JOBS,
    jobId,
    {
      ...job,
      ...values,
      progress: Math.max(
        0,
        Math.min(
          100,
          Number(
            values.progress ??
              job.progress ??
              0,
          ),
        ),
      ),
    },
  );
}

/* =========================================================
   EVALUATION
   ========================================================= */

export async function evaluateVideoModel(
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
    evaluationScore >=
    MIN_EVALUATION_SCORE;

  return write(
    MODELS,
    modelId,
    {
      ...model,

      evaluationScore,

      status:
        passed
          ? "candidate"
          : "rejected",

      evaluatedAt:
        now(),

      evaluationPassed:
        passed,
    },
  );
}

/* =========================================================
   APPROVAL
   ========================================================= */

/**
 * Approve only a candidate that passed evaluation.
 *
 * The currently active model is never overwritten
 * until this succeeds.
 */
export async function approveVideoModel(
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

  const score =
    Number(
      model.evaluationScore,
    ) || 0;

  if (
    score <
    MIN_EVALUATION_SCORE
  ) {
    throw new Error(
      `Model rejected. Evaluation score ${score}% is below the required ${MIN_EVALUATION_SCORE}%.`,
    );
  }

  if (
    String(model.status) ===
    "rejected"
  ) {
    throw new Error(
      "Rejected models cannot be approved without a new successful evaluation.",
    );
  }

  /*
   * Find current active model.
   */
  const current =
    await getActiveVideoModel();

  if (current?.modelId) {
    const currentModel =
      await adminGetDoc(
        `${MODELS}/${current.modelId}`,
      );

    if (currentModel) {
      await adminSetDoc(
        `${MODELS}/${current.modelId}`,
        {
          ...currentModel,
          status:
            "approved",
          updatedAt:
            now(),
        },
      );
    }
  }

  /*
   * Approve candidate.
   */
  await adminSetDoc(
    `${MODELS}/${modelId}`,
    {
      ...model,
      status:
        "approved",
      approvedAt:
        now(),
      updatedAt:
        now(),
    },
  );

  /*
   * Activate ONLY after approval.
   */
  await activateApprovedModel(
    modelId,
  );

  return {
    success: true,
    modelId,
    evaluationScore:
      score,
    message:
      "BQ Sqwad AI video model approved and activated.",
  };
}

/* =========================================================
   ROLLBACK
   ========================================================= */

export async function rollbackVideoModel(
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

  const previous =
    await adminListDocs(
      MODELS,
    ).catch(
      () =>
        [] as Array<
          Record<string, unknown>
        >,
    );

  const candidates =
    previous
      .filter(
        (item) =>
          String(item.id) !==
            modelId &&
          Number(
            item.evaluationScore,
          ) >=
            MIN_EVALUATION_SCORE,
      )
      .sort(
        (a, b) =>
          Number(b.version || 0) -
          Number(a.version || 0),
      );

  const previousModel =
    candidates[0];

  if (!previousModel) {
    throw new Error(
      "No previous evaluated model is available for rollback.",
    );
  }

  await adminSetDoc(
    `${MODELS}/${modelId}`,
    {
      ...model,
      status:
        "rolled_back",
      rolledBackAt:
        now(),
      updatedAt:
        now(),
    },
  );

  await activateApprovedModel(
    String(
      previousModel.id,
    ),
  );

  return {
    success: true,
    rolledBackFrom:
      modelId,
    activated:
      String(
        previousModel.id,
      ),
  };
}

/* =========================================================
   MODEL LIST
   ========================================================= */

export async function listVideoModels(
  limit = 100,
): Promise<VideoModel[]> {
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
    .map(
      (row) =>
        row as unknown as VideoModel,
    )
    .sort(
      (a, b) =>
        Number(b.version || 0) -
        Number(a.version || 0),
    )
    .slice(0, limit);
}