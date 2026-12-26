/**
 * Server side of the BQ-Codron extras: encrypted project secrets, project
 * settings, preview screenshots and generated project images. Used by the
 * agent tools and by workspace actions (website and Android app alike).
 */
import { adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";
import {
  MAX_SECRETS,
  SCREENSHOT_PATH,
  cleanProjectSettings,
  devicePreset,
  normalizeSecretName,
  screenshotScript,
  validateSecret,
  type CodronProjectSettings,
} from "@/lib/codron-extras";

const secretsDoc = (workspaceId: string) => `codronSecrets/${workspaceId}`;
const settingsDoc = (workspaceId: string) => `codronProjectSettings/${workspaceId}`;

type StoredSecrets = { uid?: string; values?: Record<string, { v: string; at: string }> };

async function readSecrets(uid: string, workspaceId: string) {
  const ws = await import("@/lib/codron-workspace.server");
  await ws.assertOwned(uid, workspaceId);
  const row = ((await adminGetDoc(secretsDoc(workspaceId)).catch(() => null)) ??
    {}) as StoredSecrets;
  if (row.uid && row.uid !== uid) throw new Error("Workspace not found.");
  return row.values && typeof row.values === "object" ? row.values : {};
}

/** Names and dates only; values are write-only. */
export async function listSecrets(uid: string, workspaceId: string) {
  const values = await readSecrets(uid, workspaceId);
  return Object.entries(values)
    .map(([name, s]) => ({ name, updatedAt: String(s?.at ?? "") }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function saveSecret(uid: string, workspaceId: string, rawName: string, value: string) {
  const name = normalizeSecretName(rawName);
  const problem = validateSecret(name, value);
  if (problem) throw new Error(problem);
  const { encryptText } = await import("@/lib/business.server");
  const values = await readSecrets(uid, workspaceId);
  if (!values[name] && Object.keys(values).length >= MAX_SECRETS)
    throw new Error(`A project can keep up to ${MAX_SECRETS} secrets.`);
  values[name] = { v: await encryptText(value), at: new Date().toISOString() };
  await adminSetDoc(
    secretsDoc(workspaceId),
    { uid, values: values as never, updatedAt: new Date().toISOString() },
    false,
  );
  return listSecrets(uid, workspaceId);
}

export async function deleteSecret(uid: string, workspaceId: string, rawName: string) {
  const name = normalizeSecretName(rawName);
  const values = await readSecrets(uid, workspaceId);
  delete values[name];
  await adminSetDoc(
    secretsDoc(workspaceId),
    { uid, values: values as never, updatedAt: new Date().toISOString() },
    false,
  );
  return listSecrets(uid, workspaceId);
}

/** Decrypted secrets for one command's environment. Server use only. */
export async function secretEnv(uid: string, workspaceId: string): Promise<Record<string, string>> {
  const values = await readSecrets(uid, workspaceId).catch(
    () => ({}) as Record<string, { v: string; at: string }>,
  );
  const entries = Object.entries(values);
  if (!entries.length) return {};
  const { decryptText } = await import("@/lib/business.server");
  const env: Record<string, string> = {};
  for (const [name, s] of entries) {
    try {
      env[name] = await decryptText(s.v);
    } catch {
      /* unreadable value: skip it rather than fail the command */
    }
  }
  return env;
}

export async function readProjectSettings(
  uid: string,
  workspaceId: string,
): Promise<CodronProjectSettings> {
  const ws = await import("@/lib/codron-workspace.server");
  await ws.assertOwned(uid, workspaceId);
  const row = (await adminGetDoc(settingsDoc(workspaceId)).catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (row?.uid && row.uid !== uid) throw new Error("Workspace not found.");
  return cleanProjectSettings(row ?? {});
}

export async function saveProjectSettings(uid: string, workspaceId: string, raw: unknown) {
  const ws = await import("@/lib/codron-workspace.server");
  await ws.assertOwned(uid, workspaceId);
  const clean = cleanProjectSettings(raw);
  await adminSetDoc(
    settingsDoc(workspaceId),
    { ...clean, uid, updatedAt: new Date().toISOString() } as never,
    false,
  );
  return clean;
}

/**
 * Screenshot of a running app inside the workspace, as the agent or the user
 * would see it on the chosen device. Free: it only uses workspace running
 * time, which is already billed.
 */
export async function screenshotPreview(
  uid: string,
  workspaceId: string,
  opts: { port?: number; path?: string; device?: string } = {},
): Promise<{ base64: string; errors: string[]; device: string }> {
  const ws = await import("@/lib/codron-workspace.server");
  const dt = await import("@/lib/daytona.server");
  const { toolbox } = await ws.openWorkspace(uid, workspaceId);
  const port = opts.port && opts.port >= 1024 && opts.port <= 65535 ? opts.port : 5173;
  const path = (opts.path ?? "/").startsWith("/") ? (opts.path ?? "/") : `/${opts.path}`;
  const device = devicePreset(opts.device);
  const r = await dt.execCommand(
    toolbox,
    screenshotScript(`http://localhost:${port}${path}`, device),
    { timeoutSec: 420 },
  );
  if (!r.output.includes("__CODRON_SHOT_OK__")) {
    throw new Error(
      /ERR_CONNECTION_REFUSED|net::ERR/.test(r.output)
        ? `Nothing is running on port ${port}. Start the app first.`
        : "The screenshot could not be taken. Make sure the app is running and try again.",
    );
  }
  const errors = r.output
    .split("\n")
    .filter((l) => l.startsWith("CONSOLE:"))
    .map((l) => l.slice(8).trim())
    .slice(0, 15);
  const file = await dt.readFileBase64(toolbox, SCREENSHOT_PATH, 8 * 1024 * 1024);
  return { base64: file.base64, errors, device: device.label };
}

/**
 * Create an image for the project (icon, logo, illustration, game sprite) with
 * the existing image generator and save it into the workspace. Charged by the
 * image generator's own admin price; needs the caller's sign-in token.
 */
export async function generateAsset(
  uid: string,
  workspaceId: string,
  idToken: string | undefined,
  input: { prompt: string; path: string; quality?: "standard" | "hd" },
): Promise<{ path: string; bytes: number }> {
  if (!idToken)
    throw new Error("Image creation needs you to be here. Ask again while the workspace is open.");
  const dt = await import("@/lib/daytona.server");
  const ws = await import("@/lib/codron-workspace.server");
  const safe = dt.resolveWorkspacePath(input.path);
  if (!/\.(png|jpe?g|webp)$/i.test(safe)) throw new Error("Save images as .png, .jpg or .webp.");
  const { runImageGeneration } = await import("@/lib/studio-actions.server");
  const record = await runImageGeneration({
    idToken,
    prompt: input.prompt.slice(0, 2000),
    quality: input.quality ?? "standard",
    attachments: [],
  });
  const res = await fetch(record.url);
  if (!res.ok) throw new Error("The image was created but could not be saved. Try again.");
  const bytes = new Uint8Array(await res.arrayBuffer());
  const { toolbox } = await ws.openWorkspace(uid, workspaceId);
  await dt.execCommand(toolbox, `mkdir -p ${JSON.stringify(safe.replace(/\/[^/]+$/, ""))}`, {
    timeoutSec: 10,
  });
  await dt.writeFileBytes(toolbox, safe, bytes);
  return { path: input.path, bytes: bytes.byteLength };
}
