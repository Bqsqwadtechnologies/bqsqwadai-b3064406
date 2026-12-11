/**
 * BQ-Codron workspace pricing — client-safe defaults and margin maths.
 *
 * Every price here is a DEFAULT. Administrators edit the live values in the
 * admin dashboard (stored in Firestore `config/codronPricing`); the server
 * always reads the stored document first and falls back to these numbers.
 *
 * Margin rule (December 2026 revision): defaults were lowered from 10x to at
 * least 6x the reference cost so long agent tasks are affordable, while still
 * leaving a clear profit. Margins are measured against the LOWEST net revenue
 * we receive per credit: the cheapest public pack is 500 credits for $43
 * ($0.086/credit); after a worst-case 30% store fee that is ~$0.0602, so we
 * use $0.06 as the conservative floor. Admins can never save a price below
 * CODRON_MIN_SAVE_MARGIN (2x), so a price edit cannot create a loss.
 */

export const CODRON_NET_USD_PER_CREDIT_FLOOR = 0.06;
export const CODRON_TARGET_MARGIN = 6;
export const CODRON_MIN_SAVE_MARGIN = 2;

export type CodronPriceKey =
  | "sandbox_standard_minute"
  | "sandbox_performance_minute"
  | "sandbox_gpu_minute"
  | "workspace_create"
  | "preview_link"
  | "agent_input_token"
  | "agent_cached_input_token"
  | "agent_output_token";

export type CodronPriceItem = {
  key: CodronPriceKey;
  label: string;
  unit: string;
  /** Customer price in BQ credits per unit. */
  credits: number;
  /** Reference provider cost in USD per unit (admin-editable, used for margin). */
  providerUsd: number;
  enabled: boolean;
  note: string;
};

export type CodronPricingConfig = {
  netUsdPerCredit: number;
  items: Record<CodronPriceKey, CodronPriceItem>;
  version: number;
  updatedAt: string;
};

/** credits needed so that credits * netUsdPerCredit >= margin * providerUsd. */
export function creditsForMargin(
  providerUsd: number,
  netUsdPerCredit = CODRON_NET_USD_PER_CREDIT_FLOOR,
  margin = CODRON_TARGET_MARGIN,
) {
  if (!(providerUsd > 0) || !(netUsdPerCredit > 0)) return 0;
  return (providerUsd * margin) / netUsdPerCredit;
}

/** Achieved margin multiple for one item (Infinity when provider cost is zero). */
export function marginOf(
  item: Pick<CodronPriceItem, "credits" | "providerUsd">,
  netUsdPerCredit = CODRON_NET_USD_PER_CREDIT_FLOOR,
) {
  if (!(item.providerUsd > 0)) return Number.POSITIVE_INFINITY;
  return (item.credits * netUsdPerCredit) / item.providerUsd;
}

const item = (
  key: CodronPriceKey,
  label: string,
  unit: string,
  credits: number,
  providerUsd: number,
  enabled: boolean,
  note: string,
): CodronPriceItem => ({ key, label, unit, credits, providerUsd, enabled, note });

/**
 * Provider references (December 2026):
 * - Sandbox compute (Daytona pay-as-you-go): $0.0504/vCPU-h + $0.0162/GiB-h,
 *   first 5 GiB disk free. Standard = 1 vCPU/1 GiB ≈ $0.0666/h ≈ $0.00111/min.
 *   Performance = 2 vCPU/4 GiB ≈ $0.1656/h ≈ $0.00276/min.
 * - GPU: conservative $0.99/GPU-hour estimate ≈ $0.0165/min; disabled by default.
 * - Agent model tokens: conservative reference of $2.50 / $0.25 / $15.00 per
 *   million input / cached input / output tokens.
 */
export const DEFAULT_CODRON_PRICING: CodronPricingConfig = {
  netUsdPerCredit: CODRON_NET_USD_PER_CREDIT_FLOOR,
  version: 0,
  updatedAt: "",
  items: {
    sandbox_standard_minute: item(
      "sandbox_standard_minute",
      "Standard workspace (1 vCPU, 1 GiB)",
      "per minute",
      0.12,
      0.00111,
      true,
      "Coding, web apps, scripts and 2D games. Billed in 10-minute blocks while the workspace is running.",
    ),
    sandbox_performance_minute: item(
      "sandbox_performance_minute",
      "Performance workspace (2 vCPU, 4 GiB)",
      "per minute",
      0.3,
      0.00276,
      true,
      "Larger builds, Blender 3D, game exports and CPU model training.",
    ),
    sandbox_gpu_minute: item(
      "sandbox_gpu_minute",
      "GPU workspace",
      "per minute",
      1.8,
      0.0165,
      false,
      "GPU model training. Off until an administrator enables it.",
    ),
    workspace_create: item(
      "workspace_create",
      "New workspace setup",
      "per workspace",
      0.5,
      0.002,
      true,
      "Covers creating the workspace machine, template setup and storage.",
    ),
    preview_link: item(
      "preview_link",
      "Live preview link",
      "per link (1 hour)",
      0.25,
      0.001,
      true,
      "Shareable private preview link for an app or game running in the workspace.",
    ),
    agent_input_token: item(
      "agent_input_token",
      "BQ-Codron agent input",
      "per token",
      0.0003,
      0.0000025,
      true,
      "Fresh context tokens the agent reads each step.",
    ),
    agent_cached_input_token: item(
      "agent_cached_input_token",
      "BQ-Codron agent cached input",
      "per token",
      0.00003,
      0.00000025,
      true,
      "Repeated context the agent has already read (charged at a tenth of the input rate).",
    ),
    agent_output_token: item(
      "agent_output_token",
      "BQ-Codron agent output",
      "per token",
      0.0018,
      0.000015,
      true,
      "Code, plans and answers the agent writes, including reasoning.",
    ),
  },
};

export const CODRON_PRICE_KEYS = Object.keys(DEFAULT_CODRON_PRICING.items) as CodronPriceKey[];

export function mergeCodronPricing(stored: unknown): CodronPricingConfig {
  const base = structuredClone(DEFAULT_CODRON_PRICING);
  if (!stored || typeof stored !== "object") return base;
  const raw = stored as Record<string, unknown>;
  const net = Number(raw.netUsdPerCredit);
  if (Number.isFinite(net) && net > 0) base.netUsdPerCredit = net;
  base.version = Number(raw.version || 0);
  base.updatedAt = String(raw.updatedAt ?? "");
  const items =
    raw.items && typeof raw.items === "object"
      ? (raw.items as Record<string, Record<string, unknown>>)
      : {};
  for (const key of CODRON_PRICE_KEYS) {
    const s = items[key];
    if (!s || typeof s !== "object") continue;
    const credits = Number(s.credits);
    const providerUsd = Number(s.providerUsd);
    if (Number.isFinite(credits) && credits >= 0) base.items[key].credits = credits;
    if (Number.isFinite(providerUsd) && providerUsd >= 0) base.items[key].providerUsd = providerUsd;
    if (typeof s.enabled === "boolean") base.items[key].enabled = s.enabled;
  }
  return base;
}

export type CodronWorkspaceSize = "standard" | "performance" | "gpu";
export const SIZE_PRICE_KEY: Record<CodronWorkspaceSize, CodronPriceKey> = {
  standard: "sandbox_standard_minute",
  performance: "sandbox_performance_minute",
  gpu: "sandbox_gpu_minute",
};
/** Running time is prepaid in blocks so an idle sandbox can never run unpaid. */
export const CODRON_BILLING_BLOCK_MINUTES = 10;
/** Daytona auto-stop after inactivity, kept equal to the billing block. */
export const CODRON_AUTO_STOP_MINUTES = 10;

export type CodronTemplate = {
  id: string;
  label: string;
  description: string;
  size: CodronWorkspaceSize;
  setup: string;
};

/** Free and open-source stacks only — no paid keys needed. */
export const CODRON_TEMPLATES: CodronTemplate[] = [
  {
    id: "blank",
    label: "Blank workspace",
    description: "Empty project folder with Git, Node.js and Python.",
    size: "standard",
    setup: "git init -q 2>/dev/null; echo '# New BQ-Codron project' > README.md",
  },
  {
    id: "react-vite",
    label: "Web app",
    description: "TypeScript web app with a live preview on port 5173.",
    size: "standard",
    setup:
      "npm create vite@latest app -- --template react-ts >/dev/null 2>&1 && cd app && npm install --no-audit --no-fund >/dev/null 2>&1; echo done",
  },
  {
    id: "node-api",
    label: "API server",
    description: "JavaScript API server on port 3000.",
    size: "standard",
    setup:
      "npm init -y >/dev/null && npm install express --no-audit --no-fund >/dev/null 2>&1 && printf \"const express=require('express');const app=express();app.get('/',(q,r)=>r.json({ok:true}));app.listen(3000,'0.0.0.0');\\n\" > index.js; echo done",
  },
  {
    id: "python",
    label: "Python project",
    description: "Python environment with a test runner.",
    size: "standard",
    setup:
      "python3 -m venv .venv && . .venv/bin/activate && pip install -q pytest >/dev/null 2>&1; echo 'print(\"hello from BQ-Codron\")' > main.py; echo done",
  },
  {
    id: "phaser-game",
    label: "2D game",
    description: "2D browser game engine with live preview.",
    size: "standard",
    setup:
      "npm create vite@latest game -- --template vanilla-ts >/dev/null 2>&1 && cd game && npm install --no-audit --no-fund >/dev/null 2>&1 && npm install phaser --no-audit --no-fund >/dev/null 2>&1; echo done",
  },
  {
    id: "three-game",
    label: "3D web game",
    description: "3D browser scene, ready for GLB models.",
    size: "standard",
    setup:
      "npm create vite@latest game3d -- --template vanilla-ts >/dev/null 2>&1 && cd game3d && npm install --no-audit --no-fund >/dev/null 2>&1 && npm install three @types/three --no-audit --no-fund >/dev/null 2>&1; echo done",
  },
  {
    id: "godot",
    label: "Game engine project",
    description: "Full game engine for scenes, scripting and exports to web, desktop and mobile.",
    size: "performance",
    setup:
      "mkdir -p tools && if [ -x /opt/codron/godot/godot ]; then ln -sf /opt/codron/godot/godot tools/godot; else cd tools && curl -fsSL -o godot.zip https://github.com/godotengine/godot/releases/download/4.3-stable/Godot_v4.3-stable_linux.x86_64.zip && unzip -q godot.zip && mv Godot_v4.3-stable_linux.x86_64 godot && chmod +x godot && rm godot.zip; fi; echo done",
  },
  {
    id: "blender-3d",
    label: "3D models",
    description: "Scripted 3D modelling, rigging and GLB export.",
    size: "performance",
    setup:
      "mkdir -p tools models && if [ -x /opt/codron/blender/blender ]; then ln -sfn /opt/codron/blender tools/blender; else cd tools && curl -fsSL -o blender.tar.xz https://download.blender.org/release/Blender4.2/blender-4.2.3-linux-x64.tar.xz && tar -xf blender.tar.xz && mv blender-4.2.3-linux-x64 blender && rm blender.tar.xz; fi; pip install -q trimesh >/dev/null 2>&1; echo done",
  },
  {
    id: "ml-training",
    label: "Model training",
    description: "Machine-learning libraries for training and testing models.",
    size: "performance",
    setup:
      'if [ -x /opt/codron/ml-venv/bin/python ]; then python3 -m venv --system-site-packages .venv && echo /opt/codron/ml-venv/lib/python3*/site-packages > "$(ls -d .venv/lib/python3*/site-packages)/codron-ml.pth"; else python3 -m venv .venv && . .venv/bin/activate && pip install -q --index-url https://download.pytorch.org/whl/cpu torch >/dev/null 2>&1 && pip install -q scikit-learn pandas numpy matplotlib >/dev/null 2>&1; fi; echo done',
  },
];
