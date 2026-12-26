/**
 * BQ-Codron extras shared by the website, the Android app (through the native
 * API) and the agent: plan mode, publish intent, project secrets, project
 * settings, device preview presets, follow-up suggestions and the preview
 * screenshot script. Pure functions only, so they are unit tested.
 */

/** Tools that change files or the outside world; blocked while Plan mode is on. */
export const CODRON_PLAN_BLOCKED_TOOLS = [
  "write_file",
  "edit_file",
  "install_package",
  "start_background",
  "publish_site",
  "github_push",
  "checkpoint_restore",
  "lint_and_fix",
  "generate_asset",
  "use_account",
] as const;

export const CODRON_PLAN_MODE_NOTE = `PLAN MODE IS ON for this message.
- Do not create, edit or delete files, install packages or start servers. Reading files, listing files and searching are fine.
- Inspect the project, then call update_plan with a clear numbered to-do list.
- Then explain the plan to the user in plain, friendly words (what they will get, in what order, and any choices they may want to change). No code.
- End by telling them to press Build when they are happy with the plan.`;

/** The text the Build button sends after a plan was approved. */
export const CODRON_BUILD_APPROVED =
  "The plan looks good. Build it now, step by step, and verify it works.";

/** Only an explicit request from the user may publish; the agent never publishes on its own. */
export function isPublishIntent(text: string): boolean {
  const t = text.toLowerCase();
  if (/\b(don'?t|do not|never|no need to|without)\s+(publish|deploy|go live|put .* live)/.test(t))
    return false;
  return /\b(publish|deploy|go live|put (it|this|the (site|app|game)) (live|online)|make it live|launch (it|the site|the app))\b/.test(
    t,
  );
}

// ---------------------------------------------------------------------------
// Project secrets (environment variables): names are public, values never leave the server.

export const SECRET_NAME_RE = /^[A-Z][A-Z0-9_]{1,63}$/;
const RESERVED = new Set(["PATH", "HOME", "SHELL", "USER", "PWD", "LANG", "TERM", "HOSTNAME"]);
export const MAX_SECRETS = 40;

export function normalizeSecretName(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, "_")
    .replace(/^_+/, "")
    .slice(0, 64);
}

export function validateSecret(name: string, value: string): string | null {
  if (!SECRET_NAME_RE.test(name))
    return "Use capital letters, numbers and underscores, starting with a letter (for example API_KEY).";
  if (RESERVED.has(name)) return "That name is used by the workspace itself. Choose another name.";
  if (!value || value.length > 8000) return "Enter a value (up to 8,000 characters).";
  return null;
}

// ---------------------------------------------------------------------------
// Project settings.

export type CodronProjectSettings = {
  folder: string;
  devCommand: string;
  buildCommand: string;
  outputFolder: string;
  port: number;
  instructions: string;
};

export const DEFAULT_PROJECT_SETTINGS: CodronProjectSettings = {
  folder: "",
  devCommand: "",
  buildCommand: "",
  outputFolder: "",
  port: 5173,
  instructions: "",
};

const clip = (v: unknown, n: number) =>
  String(v ?? "")
    .replace(/[\r\0]/g, "")
    .slice(0, n)
    .trim();
/** A relative folder inside the project: no leading slash, no "." or ".." parts. */
const relFolder = (v: unknown) =>
  clip(v, 200)
    .replace(/\\/g, "/")
    .split("/")
    .filter((p) => p && p !== "." && p !== "..")
    .join("/");

export function cleanProjectSettings(raw: unknown): CodronProjectSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const port = Math.trunc(Number(r.port));
  return {
    folder: relFolder(r.folder),
    devCommand: clip(r.devCommand, 400),
    buildCommand: clip(r.buildCommand, 400),
    outputFolder: relFolder(r.outputFolder),
    port: port >= 1024 && port <= 65535 ? port : DEFAULT_PROJECT_SETTINGS.port,
    instructions: clip(r.instructions, 4000),
  };
}

/** Extra system context so the agent follows the user's own project settings. */
export function settingsPrompt(s: CodronProjectSettings, secretNames: string[]): string {
  const lines: string[] = [];
  if (s.folder) lines.push(`- Main project folder: ${s.folder}`);
  if (s.devCommand) lines.push(`- Dev server command: ${s.devCommand}`);
  if (s.buildCommand) lines.push(`- Build command: ${s.buildCommand}`);
  if (s.outputFolder) lines.push(`- Build output folder: ${s.outputFolder}`);
  if (s.port !== DEFAULT_PROJECT_SETTINGS.port) lines.push(`- Preview port: ${s.port}`);
  if (secretNames.length)
    lines.push(
      `- Project secrets available as environment variables in run_command and start_background: ${secretNames.join(", ")}. Read them from the environment (process.env / os.environ); never print, log, commit or hard-code their values. Ask for a missing one with request_secret.`,
    );
  if (s.instructions)
    lines.push(`- The user's standing instructions for this project:\n${s.instructions}`);
  return lines.length ? `\n\nPROJECT SETTINGS\n${lines.join("\n")}` : "";
}

// ---------------------------------------------------------------------------
// Device preview presets (website frames; the agent screenshot tool uses the same sizes).

export type DevicePreset = {
  id: string;
  label: string;
  width: number;
  height: number;
  mobile: boolean;
};

export const DEVICE_PRESETS: DevicePreset[] = [
  { id: "desktop", label: "Desktop", width: 1440, height: 900, mobile: false },
  { id: "laptop", label: "Laptop", width: 1280, height: 800, mobile: false },
  { id: "tablet", label: "Tablet", width: 820, height: 1180, mobile: true },
  { id: "phone", label: "Phone", width: 390, height: 844, mobile: true },
];

export function devicePreset(id: string | undefined): DevicePreset {
  return DEVICE_PRESETS.find((d) => d.id === id) ?? DEVICE_PRESETS[0]!;
}

// ---------------------------------------------------------------------------
// Follow-up suggestions.

export function cleanSuggestions(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const s of raw) {
    const t = String(s ?? "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 140);
    if (t.length >= 4 && !out.some((o) => o.toLowerCase() === t.toLowerCase())) out.push(t);
    if (out.length >= 4) break;
  }
  return out;
}

/** Starter ideas per template, shown before the first message. */
export function starterSuggestions(template: string): string[] {
  const by: Record<string, string[]> = {
    "phaser-game": [
      "Make a colourful 2D platformer with coins, enemies and three levels",
      "Build an endless runner that works with touch on phones",
      "Create a top-down space shooter with power-ups and a high score",
    ],
    "three-game": [
      "Build a 3D racing game with a simple track and a timer",
      "Make a 3D island I can walk around in first person",
      "Create a 3D marble maze that tilts with the arrow keys",
    ],
    godot: [
      "Create a 2D platformer in the game engine and export it for the web",
      "Make a top-down RPG starter with a player, NPC and dialogue",
    ],
    "blender-3d": [
      "Create a low-poly sci-fi crate and export it as GLB",
      "Model a cartoon character, rig it and add a walk animation",
    ],
    "ml-training": [
      "Train a small image classifier on a sample dataset and report accuracy",
      "Build a sentiment model for short reviews and give me a demo page",
    ],
    "node-api": [
      "Build a to-do API with create, list, update and delete",
      "Make an API that shortens links and counts clicks",
    ],
    python: [
      "Write a script that turns a CSV into a clean summary report",
      "Build a Telegram bot that answers questions from a FAQ",
    ],
    "mobile-pwa": [
      "Build a habit tracker app that works offline on my phone",
      "Make a simple expense tracker with charts, installable on Android",
    ],
  };
  return (
    by[template] ?? [
      "Build a modern landing page for my business with a contact form",
      "Create a dashboard with charts, filters and a dark mode",
      "Make an online store page with a cart and checkout screen",
      "Build a personal portfolio with projects and a blog",
    ]
  );
}

/** Sensible next steps when the agent did not suggest any. */
export const DEFAULT_FOLLOW_UPS = [
  "Make it look more polished and professional",
  "Make it work great on phones",
  "Check everything works and fix any problems",
  "Explain what you built in simple words",
];

// ---------------------------------------------------------------------------
// Preview screenshot (headless browser inside the workspace).

export const SCREENSHOT_PATH = ".codron/screenshots/latest.png";

/**
 * Shell script that takes a full-page screenshot of a local URL inside the
 * workspace. It uses a browser that is already installed when possible and
 * installs a headless one into the workspace cache once otherwise. Prints
 * __CODRON_SHOT_OK__ and any page errors (one per line, prefixed CONSOLE:).
 */
export function screenshotScript(url: string, device: DevicePreset, out = SCREENSHOT_PATH): string {
  if (!/^http:\/\/(localhost|127\.0\.0\.1):\d{2,5}(\/[^\s'"]*)?$/.test(url))
    throw new Error("Only local preview addresses can be captured.");
  const py = `
import asyncio, sys
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--no-sandbox"])
        pg = await b.new_page(viewport={"width": ${device.width}, "height": ${device.height}}, is_mobile=${device.mobile ? "True" : "False"}, device_scale_factor=1)
        errs = []
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto(${JSON.stringify(url)}, wait_until="networkidle", timeout=30000)
        await pg.wait_for_timeout(800)
        await pg.screenshot(path=${JSON.stringify(out)}, full_page=False)
        for e in errs[:15]: print("CONSOLE:", e[:300])
        await b.close()
        print("__CODRON_SHOT_OK__")
asyncio.run(main())
`;
  return [
    "set -e",
    "mkdir -p .codron/screenshots",
    'VENV="$HOME/.cache/codron-browser"',
    'if [ ! -x "$VENV/bin/python" ]; then python3 -m venv "$VENV" >/dev/null 2>&1; "$VENV/bin/pip" install -q playwright >/dev/null 2>&1; fi',
    '"$VENV/bin/python" -m playwright install chromium >/dev/null 2>&1 || true',
    '"$VENV/bin/python" -m playwright install-deps chromium >/dev/null 2>&1 || true',
    `cat > /tmp/codron_shot.py <<'PY'\n${py}\nPY`,
    '"$VENV/bin/python" /tmp/codron_shot.py',
  ].join("\n");
}

/** Plain-language label for each agent tool, for the chat activity list. */
export const CODRON_ACTIVITY_LABEL: Record<string, string> = {
  list_files: "Looked through the project",
  read_file: "Read a file",
  write_file: "Wrote a file",
  edit_file: "Updated a file",
  run_command: "Ran a step",
  start_background: "Started the app",
  read_log: "Checked progress",
  wait: "Waited for a step to finish",
  search_code: "Searched the project",
  search_web: "Searched the web",
  fetch_url: "Read a web page",
  preview_url: "Opened a live preview",
  screenshot_preview: "Looked at the app",
  generate_asset: "Created an image",
  publish_site: "Published the site",
  checkpoint_create: "Saved a version",
  checkpoint_list: "Checked saved versions",
  checkpoint_restore: "Restored a version",
  run_tests: "Ran the tests",
  lint_and_fix: "Tidied the code",
  install_package: "Added a package",
  site_audit: "Checked site quality",
  github_import: "Imported from GitHub",
  github_push: "Pushed to GitHub",
  search_knowledge: "Checked the library",
  update_plan: "Updated the plan",
  finish_task: "Finished",
  ask_user: "Asked you a question",
  connected_accounts: "Checked your accounts",
  request_account: "Asked for an account",
  use_account: "Used your account",
  list_secrets: "Checked project secrets",
  request_secret: "Asked for a secret",
};

export function activityLabel(tool: string): string {
  return (
    CODRON_ACTIVITY_LABEL[tool] ?? tool.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())
  );
}
