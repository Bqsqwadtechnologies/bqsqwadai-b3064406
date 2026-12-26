/**
 * BQ-Codron workspace pricing — exact credit prices.
 *
 * Every price is an exact number of BQ credits per unit. There is no
 * multiplier, margin target or derived price: what is listed here (or what an
 * administrator saves in `config/codronPricing`) is exactly what is charged.
 *
 * December 2026 price list (exact-v2). Reference provider costs, for the
 * admin's information only: Daytona standard ≈ $0.00111/min, performance
 * ≈ $0.00276/min, GPU ≈ $0.0165/min; gpt-5.6-luna ≈ $0.20 / $0.02 / $1.20 per
 * 1M input / cached / output tokens. Lowest net revenue per credit ≈ $0.042
 * (Week 1,000 plan after a 30% store fee).
 *
 * Prices saved under earlier schemes (multiplier era and exact-v1) are ignored.
 */

/** Stored documents from this scheme onwards are trusted as exact prices. */
export const CODRON_PRICING_SCHEME = "exact-v2";

export type CodronPriceKey =
  | "sandbox_standard_minute"
  | "sandbox_performance_minute"
  | "sandbox_gpu_minute"
  | "workspace_create"
  | "preview_link"
  | "publish_site"
  | "screenshot_preview"
  | "agent_input_token"
  | "agent_cached_input_token"
  | "agent_output_token";

export type CodronPriceItem = {
  key: CodronPriceKey;
  label: string;
  unit: string;
  /** Customer price in BQ credits per unit. */
  credits: number;
  enabled: boolean;
  note: string;
};

export type CodronPricingConfig = {
  scheme: string;
  items: Record<CodronPriceKey, CodronPriceItem>;
  version: number;
  updatedAt: string;
};

const item = (
  key: CodronPriceKey,
  label: string,
  unit: string,
  credits: number,
  enabled: boolean,
  note: string,
): CodronPriceItem => ({ key, label, unit, credits, enabled, note });

export const DEFAULT_CODRON_PRICING: CodronPricingConfig = {
  scheme: CODRON_PRICING_SCHEME,
  version: 0,
  updatedAt: "",
  items: {
    sandbox_standard_minute: item(
      "sandbox_standard_minute",
      "Standard workspace (1 vCPU, 1 GiB)",
      "per minute",
      0.3,
      true,
      "Coding, web apps, scripts and 2D games. Billed in 10-minute blocks while the workspace is running.",
    ),
    sandbox_performance_minute: item(
      "sandbox_performance_minute",
      "Performance workspace (2 vCPU, 4 GiB)",
      "per minute",
      0.75,
      true,
      "Larger builds, Blender 3D, game exports and CPU model training.",
    ),
    sandbox_gpu_minute: item(
      "sandbox_gpu_minute",
      "GPU workspace",
      "per minute",
      4,
      false,
      "GPU model training. Off until an administrator enables it.",
    ),
    workspace_create: item(
      "workspace_create",
      "New workspace setup",
      "per workspace",
      1.5,
      true,
      "Covers creating the workspace machine, template setup and storage.",
    ),
    preview_link: item(
      "preview_link",
      "Live preview link",
      "per link (1 hour)",
      0.75,
      true,
      "Shareable private preview link for an app or game running in the workspace.",
    ),
    publish_site: item(
      "publish_site",
      "Publish to the web",
      "per published version",
      2,
      true,
      "Builds the project and puts it live at a public BQ-Codron web address. Republishing creates a new version.",
    ),
    screenshot_preview: item(
      "screenshot_preview",
      "Device preview snapshot",
      "per snapshot",
      0.1,
      true,
      "A phone, tablet, laptop or desktop picture of the running app, with any page errors.",
    ),
    agent_input_token: item(
      "agent_input_token",
      "BQ-Codron agent input",
      "per token",
      0.000025,
      true,
      "Fresh context tokens the agent reads each step.",
    ),
    agent_cached_input_token: item(
      "agent_cached_input_token",
      "BQ-Codron agent cached input",
      "per token",
      0.0000025,
      true,
      "Repeated context the agent has already read (charged at a tenth of the input rate).",
    ),
    agent_output_token: item(
      "agent_output_token",
      "BQ-Codron agent output",
      "per token",
      0.00015,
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
  // Documents saved under the old multiplier scheme are not exact prices: ignore them.
  if (raw.scheme !== CODRON_PRICING_SCHEME) return base;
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
    if (Number.isFinite(credits) && credits >= 0) base.items[key].credits = credits;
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
    id: "static-site",
    label: "Website (HTML, CSS, JS)",
    description: "Fast static website with no build step — publish it to the web in one tap.",
    size: "standard",
    setup:
      "mkdir -p site && cd site && printf '<!doctype html>\\n<html lang=\"en\">\\n<head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>My website</title><link rel=\"stylesheet\" href=\"style.css\"></head>\\n<body><main><h1>Built with BQ-Codron</h1><p>Edit index.html to get started.</p></main><script src=\"main.js\"></script></body>\\n</html>\\n' > index.html && printf 'body{font-family:system-ui,sans-serif;margin:0;display:grid;place-items:center;min-height:100vh;background:#0b0b12;color:#f5f5f7}\\n' > style.css && echo \"console.log('ready')\" > main.js; echo done",
  },
  {
    id: "vue-vite",
    label: "Vue web app",
    description: "Vue 3 + TypeScript app with live preview on port 5173.",
    size: "standard",
    setup:
      "npm create vite@latest app -- --template vue-ts >/dev/null 2>&1 && cd app && npm install --no-audit --no-fund >/dev/null 2>&1; echo done",
  },
  {
    id: "svelte-vite",
    label: "Svelte web app",
    description: "Svelte + TypeScript app with live preview on port 5173.",
    size: "standard",
    setup:
      "npm create vite@latest app -- --template svelte-ts >/dev/null 2>&1 && cd app && npm install --no-audit --no-fund >/dev/null 2>&1; echo done",
  },
  {
    id: "mobile-pwa",
    label: "Mobile app (installable)",
    description: "Mobile-first React app that installs on phones and is ready to wrap for Android and iOS.",
    size: "standard",
    setup:
      "npm create vite@latest app -- --template react-ts >/dev/null 2>&1 && cd app && npm install --no-audit --no-fund >/dev/null 2>&1 && npm install @capacitor/core @capacitor/cli --no-audit --no-fund >/dev/null 2>&1 && printf '{\"name\":\"My App\",\"short_name\":\"App\",\"start_url\":\".\",\"display\":\"standalone\",\"background_color\":\"#0b0b12\",\"theme_color\":\"#7c3aed\"}\\n' > public/manifest.webmanifest; echo done",
  },
  {
    id: "fullstack",
    label: "Full-stack app",
    description: "React front end plus a JavaScript API server, in one project.",
    size: "standard",
    setup:
      "npm create vite@latest web -- --template react-ts >/dev/null 2>&1 && (cd web && npm install --no-audit --no-fund >/dev/null 2>&1); mkdir -p api && cd api && npm init -y >/dev/null && npm install express cors --no-audit --no-fund >/dev/null 2>&1 && printf \"const express=require('express');const cors=require('cors');const app=express();app.use(cors());app.use(express.json());app.get('/api/health',(q,r)=>r.json({ok:true}));app.listen(3000,'0.0.0.0');\\n\" > index.js; echo done",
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
