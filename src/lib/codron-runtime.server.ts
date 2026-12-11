/**
 * BQ-Codron fast-start images. An admin can build a prebuilt image per heavy
 * template (game engine, 3D modelling, model training) so new workspaces open
 * with the tools already installed instead of downloading them. If an image is
 * missing or failed, workspaces fall back to the normal setup automatically.
 */
import { adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";
import * as sandbox from "@/lib/daytona.server";

const DOC = "config/codronRuntime";
const BASE_IMAGE = "daytonaio/sandbox:0.11.0-slim";
const IMAGE_VERSION = "v1";

const DOCKERFILES: Record<string, { title: string; dockerfile: string; disk: number }> = {
  godot: {
    title: "Game engine project",
    disk: 10,
    dockerfile: `FROM ${BASE_IMAGE}
USER root
RUN apt-get update && apt-get install -y --no-install-recommends unzip curl ca-certificates && rm -rf /var/lib/apt/lists/* \\
 && mkdir -p /opt/codron/godot && cd /opt/codron/godot \\
 && curl -fsSL -o g.zip https://github.com/godotengine/godot/releases/download/4.3-stable/Godot_v4.3-stable_linux.x86_64.zip \\
 && unzip -q g.zip && mv Godot_v4.3-stable_linux.x86_64 godot && chmod +x godot && rm g.zip \\
 && mkdir -p /opt/codron/godot-templates && cd /tmp \\
 && curl -fsSL -o t.tpz https://github.com/godotengine/godot/releases/download/4.3-stable/Godot_v4.3-stable_export_templates.tpz \\
 && unzip -q t.tpz && mv templates /opt/codron/godot-templates/4.3.stable && rm t.tpz \\
 && chmod -R a+rX /opt/codron
USER daytona
RUN mkdir -p /home/daytona/.local/share/godot/export_templates && ln -s /opt/codron/godot-templates/4.3.stable /home/daytona/.local/share/godot/export_templates/4.3.stable
`,
  },
  "blender-3d": {
    title: "3D models",
    disk: 10,
    dockerfile: `FROM ${BASE_IMAGE}
USER root
RUN apt-get update && apt-get install -y --no-install-recommends xz-utils curl ca-certificates libxi6 libxxf86vm1 libxfixes3 libxrender1 libgl1 libxkbcommon0 libsm6 && rm -rf /var/lib/apt/lists/* \\
 && mkdir -p /opt/codron && cd /opt/codron \\
 && curl -fsSL -o b.tar.xz https://download.blender.org/release/Blender4.2/blender-4.2.3-linux-x64.tar.xz \\
 && tar -xf b.tar.xz && mv blender-4.2.3-linux-x64 blender && rm b.tar.xz && chmod -R a+rX /opt/codron
USER daytona
`,
  },
  "ml-training": {
    title: "Model training",
    disk: 10,
    dockerfile: `FROM ${BASE_IMAGE}
USER root
RUN python3 -m venv /opt/codron/ml-venv \\
 && /opt/codron/ml-venv/bin/pip install -q --index-url https://download.pytorch.org/whl/cpu torch \\
 && /opt/codron/ml-venv/bin/pip install -q scikit-learn pandas numpy matplotlib \\
 && chmod -R a+rX /opt/codron
USER daytona
`,
  },
};

export const FAST_START_TEMPLATES = Object.keys(DOCKERFILES);
const snapshotName = (template: string) => `bq-codron-${template}-${IMAGE_VERSION}`;

type RuntimeConfig = { snapshots: Record<string, { name: string; enabled: boolean }> };

async function readRuntime(): Promise<RuntimeConfig> {
  const row = await adminGetDoc(DOC).catch(() => null);
  const snapshots =
    row?.snapshots && typeof row.snapshots === "object"
      ? (row.snapshots as RuntimeConfig["snapshots"])
      : {};
  return { snapshots };
}

/** Prebuilt image name for a template, when an admin enabled one. */
export async function snapshotForTemplate(template: string): Promise<string | undefined> {
  const cfg = await readRuntime();
  const s = cfg.snapshots[template];
  return s?.enabled && s.name ? s.name : undefined;
}

export async function fastStartStatus() {
  const cfg = await readRuntime();
  return Promise.all(
    FAST_START_TEMPLATES.map(async (template) => {
      const name = snapshotName(template);
      const remote = sandbox.sandboxConfigured()
        ? await sandbox.findSnapshot(name).catch(() => null)
        : null;
      return {
        template,
        title: DOCKERFILES[template]!.title,
        state: remote?.state ?? "not built",
        error: remote?.errorReason ?? "",
        enabled: Boolean(cfg.snapshots[template]?.enabled),
      };
    }),
  );
}

/** Start building (or rebuilding) the prebuilt image for a template. */
export async function buildFastStart(template: string) {
  const def = DOCKERFILES[template];
  if (!def) throw new Error("This template has no fast-start image.");
  const name = snapshotName(template);
  const existing = await sandbox.findSnapshot(name).catch(() => null);
  if (!existing) await sandbox.createSnapshot(name, def.dockerfile, { disk: def.disk });
  return fastStartStatus();
}

/** Turn a built image on or off for new workspaces of a template. */
export async function setFastStartEnabled(template: string, enabled: boolean) {
  if (!DOCKERFILES[template]) throw new Error("This template has no fast-start image.");
  if (enabled) {
    const remote = await sandbox.findSnapshot(snapshotName(template)).catch(() => null);
    if (!remote || remote.state.toLowerCase() !== "active")
      throw new Error("The image is not ready yet. Build it and wait until it shows as active.");
  }
  const cfg = await readRuntime();
  cfg.snapshots[template] = { name: snapshotName(template), enabled };
  await adminSetDoc(DOC, {
    snapshots: cfg.snapshots as never,
    updatedAt: new Date().toISOString(),
  });
  return fastStartStatus();
}
