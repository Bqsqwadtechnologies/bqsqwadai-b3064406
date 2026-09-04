/**
 * BQ SQWAD AI — MANAGED GPU RUNTIME (server only)
 *
 * The single BQ Sqwad AI Agent runs on a real managed GPU provider. This module
 * is the only place that talks to that provider, and it never fabricates a
 * response: when no provider credential is configured every entry point reports
 * the runtime as NOT connected instead of pretending to infer or train.
 *
 * Configure with server secrets only (never `VITE_`):
 *   BQ_RUNTIME_PROVIDER   replicate | together | fireworks | runpod
 *   BQ_RUNTIME_API_KEY    provider API key
 *   BQ_RUNTIME_MODEL      base model / deployed model id used for inference
 *   BQ_RUNTIME_BASE_URL   required for runpod (your endpoint URL)
 */

export type RuntimeProvider = "replicate" | "together" | "fireworks" | "runpod";

export type RuntimeStatus = {
  connected: boolean;
  provider: RuntimeProvider | null;
  model: string;
  /** Capabilities the configured provider really exposes through its API. */
  capabilities: {
    inference: boolean;
    fineTuning: boolean;
    video: boolean;
  };
  note: string;
};

type Config = {
  provider: RuntimeProvider;
  apiKey: string;
  model: string;
  baseUrl: string;
};

const PROVIDER_BASE: Record<RuntimeProvider, string> = {
  replicate: "https://api.replicate.com/v1",
  together: "https://api.together.xyz/v1",
  fireworks: "https://api.fireworks.ai/inference/v1",
  runpod: "",
};

/** Fine-tuning APIs that are genuinely available per provider. */
const PROVIDER_FINE_TUNING: Record<RuntimeProvider, boolean> = {
  replicate: true,
  together: true,
  fireworks: true,
  // RunPod serverless endpoints are inference-only unless the operator deploys
  // their own training worker; never claim training we cannot start.
  runpod: false,
};

const PROVIDER_VIDEO: Record<RuntimeProvider, boolean> = {
  replicate: true,
  together: false,
  fireworks: false,
  runpod: true,
};

function env(name: string): string {
  const value = process.env[name];
  return typeof value === "string" ? value.trim() : "";
}

export function runtimeConfig(): Config | null {
  const provider = env("BQ_RUNTIME_PROVIDER").toLowerCase() as RuntimeProvider;
  const apiKey = env("BQ_RUNTIME_API_KEY");
  if (!apiKey) return null;
  if (!["replicate", "together", "fireworks", "runpod"].includes(provider)) return null;
  const baseUrl = env("BQ_RUNTIME_BASE_URL") || PROVIDER_BASE[provider];
  if (!baseUrl) return null;
  return {
    provider,
    apiKey,
    model: env("BQ_RUNTIME_MODEL"),
    baseUrl: baseUrl.replace(/\/+$/, ""),
  };
}

export function runtimeStatus(): RuntimeStatus {
  const config = runtimeConfig();
  if (!config) {
    return {
      connected: false,
      provider: null,
      model: "",
      capabilities: { inference: false, fineTuning: false, video: false },
      note:
        "No BQ Sqwad GPU runtime is connected. Add BQ_RUNTIME_PROVIDER, BQ_RUNTIME_API_KEY and BQ_RUNTIME_MODEL as server secrets. Until then real inference and real training are unavailable — nothing is simulated.",
    };
  }
  return {
    connected: true,
    provider: config.provider,
    model: config.model,
    capabilities: {
      inference: Boolean(config.model),
      fineTuning: PROVIDER_FINE_TUNING[config.provider],
      video: PROVIDER_VIDEO[config.provider],
    },
    note: `BQ Sqwad GPU runtime connected via ${config.provider}.`,
  };
}

function notConnected(): never {
  throw new Error(runtimeStatus().note);
}

function headers(config: Config): Record<string, string> {
  return {
    "Content-Type": "application/json",
    Authorization:
      config.provider === "replicate"
        ? `Token ${config.apiKey}`
        : `Bearer ${config.apiKey}`,
  };
}

async function readJson(response: Response): Promise<Record<string, any>> {
  const text = await response.text();
  try {
    return text ? (JSON.parse(text) as Record<string, any>) : {};
  } catch {
    return { raw: text };
  }
}

/* -------------------------------------------------------------------------- */
/* Real inference                                                             */
/* -------------------------------------------------------------------------- */

export type RuntimeMessage = { role: "system" | "user" | "assistant"; content: string };

/**
 * One real inference request against the deployed BQ Sqwad model version.
 * `modelVersion` comes from the Admin Lab (the activated approved version); when
 * omitted the configured base model is used.
 */
export async function runtimeInference(input: {
  messages: RuntimeMessage[];
  modelVersion?: string;
  maxTokens?: number;
}): Promise<{ text: string; model: string; provider: RuntimeProvider }> {
  const config = runtimeConfig();
  if (!config) notConnected();

  const model = (input.modelVersion || config.model).trim();
  if (!model) {
    throw new Error(
      "No BQ Sqwad AI model version is deployed on the GPU runtime. Approve and activate a version in the Admin Lab.",
    );
  }

  if (config.provider === "replicate") {
    const created = await fetch(`${config.baseUrl}/predictions`, {
      method: "POST",
      headers: { ...headers(config), Prefer: "wait" },
      body: JSON.stringify({
        version: model,
        input: {
          prompt: input.messages.map((m) => `${m.role}: ${m.content}`).join("\n\n"),
          max_new_tokens: input.maxTokens ?? 1024,
        },
      }),
    });
    const body = await readJson(created);
    if (!created.ok) {
      throw new Error(body.detail ?? `BQ Sqwad runtime returned HTTP ${created.status}.`);
    }
    const output = Array.isArray(body.output) ? body.output.join("") : String(body.output ?? "");
    if (!output.trim()) {
      throw new Error("The BQ Sqwad runtime returned an empty completion.");
    }
    return { text: output, model, provider: config.provider };
  }

  // together / fireworks / runpod all speak the OpenAI-compatible chat schema.
  const response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: "POST",
    headers: headers(config),
    body: JSON.stringify({
      model,
      messages: input.messages,
      max_tokens: input.maxTokens ?? 1024,
    }),
  });
  const body = await readJson(response);
  if (!response.ok) {
    throw new Error(
      body?.error?.message ?? body?.message ?? `BQ Sqwad runtime returned HTTP ${response.status}.`,
    );
  }
  const text = String(body?.choices?.[0]?.message?.content ?? "");
  if (!text.trim()) throw new Error("The BQ Sqwad runtime returned an empty completion.");
  return { text, model, provider: config.provider };
}

/* -------------------------------------------------------------------------- */
/* Real fine-tuning                                                           */
/* -------------------------------------------------------------------------- */

export type RuntimeTrainingJob = {
  id: string;
  status: "queued" | "running" | "succeeded" | "failed" | "cancelled";
  progress: number;
  modelVersion: string;
  error: string;
  logs: string;
};

function mapStatus(raw: string): RuntimeTrainingJob["status"] {
  const value = raw.toLowerCase();
  if (["succeeded", "completed", "success"].includes(value)) return "succeeded";
  if (["failed", "error", "canceled_error"].includes(value)) return "failed";
  if (["cancelled", "canceled"].includes(value)) return "cancelled";
  if (["running", "processing", "starting", "training"].includes(value)) return "running";
  return "queued";
}

/**
 * Start a REAL fine-tuning job. `trainingFileUrl` (or `trainingFileId` for the
 * OpenAI-compatible providers) must already contain the consented dataset built
 * by the existing approved-user pipeline.
 */
export async function startRuntimeTraining(input: {
  trainingFileUrl?: string;
  trainingFileId?: string;
  baseModel?: string;
  suffix?: string;
}): Promise<RuntimeTrainingJob> {
  const config = runtimeConfig();
  if (!config) notConnected();
  if (!PROVIDER_FINE_TUNING[config.provider]) {
    throw new Error(
      `Fine-tuning is not available through the ${config.provider} API for this deployment. Connect a provider that exposes a real training API.`,
    );
  }

  const baseModel = (input.baseModel || config.model).trim();
  if (!baseModel) throw new Error("No base model is configured for BQ Sqwad training.");

  if (config.provider === "replicate") {
    if (!input.trainingFileUrl) throw new Error("A dataset URL is required to start training.");
    const response = await fetch(`${config.baseUrl}/trainings`, {
      method: "POST",
      headers: headers(config),
      body: JSON.stringify({
        version: baseModel,
        input: { train_data: input.trainingFileUrl },
        destination: env("BQ_RUNTIME_TRAINING_DESTINATION") || undefined,
      }),
    });
    const body = await readJson(response);
    if (!response.ok || !body.id) {
      throw new Error(body.detail ?? `Training could not be started (HTTP ${response.status}).`);
    }
    return {
      id: String(body.id),
      status: mapStatus(String(body.status ?? "queued")),
      progress: 0,
      modelVersion: String(body.output?.version ?? ""),
      error: "",
      logs: String(body.logs ?? ""),
    };
  }

  const fileId = input.trainingFileId ?? input.trainingFileUrl;
  if (!fileId) throw new Error("A dataset file is required to start training.");
  const response = await fetch(`${config.baseUrl}/fine-tunes`, {
    method: "POST",
    headers: headers(config),
    body: JSON.stringify({
      model: baseModel,
      training_file: fileId,
      suffix: input.suffix ?? "bq-sqwad-ai-agent",
    }),
  });
  const body = await readJson(response);
  const id = body.id ?? body.job_id ?? body.name;
  if (!response.ok || !id) {
    throw new Error(
      body?.error?.message ?? body?.message ?? `Training could not be started (HTTP ${response.status}).`,
    );
  }
  return {
    id: String(id),
    status: mapStatus(String(body.status ?? "queued")),
    progress: 0,
    modelVersion: String(body.model_output_name ?? body.fine_tuned_model ?? ""),
    error: "",
    logs: "",
  };
}

/** Poll the real training job. Progress is only ever what the provider reports. */
export async function pollRuntimeTraining(id: string): Promise<RuntimeTrainingJob> {
  const config = runtimeConfig();
  if (!config) notConnected();

  const url =
    config.provider === "replicate"
      ? `${config.baseUrl}/trainings/${encodeURIComponent(id)}`
      : `${config.baseUrl}/fine-tunes/${encodeURIComponent(id)}`;

  const response = await fetch(url, { headers: headers(config) });
  const body = await readJson(response);
  if (!response.ok) {
    throw new Error(
      body?.detail ?? body?.error?.message ?? `Training status unavailable (HTTP ${response.status}).`,
    );
  }
  const status = mapStatus(String(body.status ?? "queued"));
  return {
    id,
    status,
    progress: status === "succeeded" ? 100 : Math.max(0, Math.min(99, Number(body.progress) || 0)),
    modelVersion: String(body.output?.version ?? body.fine_tuned_model ?? body.model_output_name ?? ""),
    error: String(body.error ?? body?.error?.message ?? ""),
    logs: String(body.logs ?? "").slice(-4000),
  };
}

export async function cancelRuntimeTraining(id: string): Promise<void> {
  const config = runtimeConfig();
  if (!config) notConnected();
  const url =
    config.provider === "replicate"
      ? `${config.baseUrl}/trainings/${encodeURIComponent(id)}/cancel`
      : `${config.baseUrl}/fine-tunes/${encodeURIComponent(id)}/cancel`;
  const response = await fetch(url, { method: "POST", headers: headers(config) });
  if (!response.ok) {
    const body = await readJson(response);
    throw new Error(body?.detail ?? `Training could not be cancelled (HTTP ${response.status}).`);
  }
}
