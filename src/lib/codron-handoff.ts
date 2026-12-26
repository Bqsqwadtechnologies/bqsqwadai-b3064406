/**
 * Hand-off from Main Chat (BQ-Codron model) to the BQ-Codron Workspace.
 *
 * Choosing the BQ-Codron model in Main Chat means "talk to my workspace": each
 * message is handed straight to the workspace agent (auto hand-off). The first
 * message of a chat starts a new workspace (its price is shown under the chat
 * box before sending); later messages in the same chat go to that workspace.
 */

const KEY = "bq-codron-handoff";
const MAX_AGE_MS = 30 * 60 * 1000;

export type CodronHandoff = {
  prompt: string;
  template: string;
  name: string;
  at: number;
  /** Start working right away (the user chose the BQ-Codron model and sent the message). */
  auto?: boolean;
  /** Workspace to continue in, when this chat already has one. */
  workspaceId?: string;
  /** Main Chat conversation the request came from. */
  chatId?: string;
};

const BUILD_VERB =
  /\b(build|create|make|develop|code|program|write|generate|scaffold|set ?up|start|design|implement|deploy|train|model|rig|export|clone|fix|debug|refactor|add|port)\b/i;
const PROJECT_NOUN =
  /\b(app|apps|application|website|web ?site|web ?app|landing page|page|dashboard|game|games|api|backend|server|bot|chatbot|script|tool|cli|extension|plugin|project|repo|repository|program|software|saas|platform|store|shop|portal|3d|model|neural|dataset|godot|unity|blender|phaser|three\.?js|react|next\.?js|vue|svelte|node|express|python|flask|django|fastapi|android|ios|mobile)\b/i;

/** True when a message reads like "build / make / code me a … project". */
export function looksLikeProjectRequest(text: string): boolean {
  const t = text.trim();
  if (t.length < 12) return false;
  if (
    /^(what|why|how does|explain|define|who|when|is|are|can you explain)\b/i.test(t) &&
    !/\b(build|create|make)\b/i.test(t)
  )
    return false;
  return BUILD_VERB.test(t) && PROJECT_NOUN.test(t);
}

export function guessTemplate(text: string): string {
  const t = text.toLowerCase();
  if (/\bgodot\b/.test(t)) return "godot";
  if (/\bblender\b|\brig(ging)?\b|\b3d model\b|\bmesh\b/.test(t)) return "blender-3d";
  if (/\b(train|fine[- ]?tune|neural|pytorch|dataset|machine learning|ml model)\b/.test(t))
    return "ml-training";
  if (/\b(3d game|three\.?js|webgl|first[- ]person)\b/.test(t)) return "three-game";
  if (/\b(game|platformer|arcade|phaser|2d)\b/.test(t)) return "phaser-game";
  if (
    /\b(api|backend|server|express|webhook)\b/.test(t) &&
    !/\b(website|app|page|dashboard)\b/.test(t)
  )
    return "node-api";
  if (/\b(python|flask|django|fastapi|scraper|bot|script|automation)\b/.test(t)) return "python";
  if (/\bvue\b/.test(t)) return "vue-vite";
  if (/\bsvelte\b/.test(t)) return "svelte-vite";
  if (/\b(full[- ]?stack|front ?end and back ?end|with (an )?api)\b/.test(t)) return "fullstack";
  if (/\b(mobile|android|ios|phone|pwa)\b/.test(t)) return "mobile-pwa";
  if (/\b(static site|plain html|html css|simple static)\b/.test(t)) return "static-site";
  return "react-vite";
}

export function suggestName(text: string): string {
  const words = text
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/\s+/)
    .filter(
      (w) =>
        w.length > 2 &&
        !/^(please|can|could|you|build|create|make|for|with|the|and|that|this|want|need|help|develop|write|code)$/i.test(
          w,
        ),
    )
    .slice(0, 4)
    .join(" ");
  const name = words || "My project";
  return name.charAt(0).toUpperCase() + name.slice(1, 60);
}

export function saveHandoff(
  prompt: string,
  opts: { auto?: boolean; workspaceId?: string | null; chatId?: string } = {},
): void {
  const h: CodronHandoff = {
    prompt: prompt.slice(0, 8000),
    template: guessTemplate(prompt),
    name: suggestName(prompt),
    at: Date.now(),
    ...(opts.auto ? { auto: true } : {}),
    ...(opts.workspaceId ? { workspaceId: opts.workspaceId } : {}),
    ...(opts.chatId ? { chatId: opts.chatId } : {}),
  };
  try {
    sessionStorage.setItem(KEY, JSON.stringify(h));
  } catch {
    /* private mode: the workspace page simply opens without the request */
  }
}

/** Reads and clears a pending hand-off (one use). */
export function takeHandoff(): CodronHandoff | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    if (!raw) return null;
    const h = JSON.parse(raw) as CodronHandoff;
    if (!h?.prompt || Date.now() - h.at > MAX_AGE_MS) return null;
    return h;
  } catch {
    return null;
  }
}

const CHAT_WS_KEY = "bq-codron-chat-ws";

/** Workspace that a Main Chat conversation is linked to (this browser). */
export function chatWorkspace(chatId: string | undefined): string | null {
  if (!chatId) return null;
  try {
    const map = JSON.parse(localStorage.getItem(CHAT_WS_KEY) || "{}") as Record<string, string>;
    return typeof map[chatId] === "string" ? map[chatId]! : null;
  } catch {
    return null;
  }
}

export function rememberChatWorkspace(chatId: string | undefined, workspaceId: string): void {
  if (!chatId || !workspaceId) return;
  try {
    const map = JSON.parse(localStorage.getItem(CHAT_WS_KEY) || "{}") as Record<string, string>;
    map[chatId] = workspaceId;
    const keys = Object.keys(map);
    for (const k of keys.slice(0, Math.max(0, keys.length - 100))) delete map[k];
    localStorage.setItem(CHAT_WS_KEY, JSON.stringify(map));
  } catch {
    /* storage unavailable: each message simply starts in a new workspace */
  }
}

/* A22: "Open in BQ-Codron" and "Publish" on Main Chat code answers. */

export type CodeBlock = { lang: string; code: string; file?: string };

/** Fenced code blocks of a chat answer (``` or ~~~), with a file name when the fence or line above names one. */
export function codeBlocks(markdown: string): CodeBlock[] {
  const out: CodeBlock[] = [];
  const re = /(?:^|\n)([^\n]*)\n?(```|~~~)([^\n]*)\n([\s\S]*?)\n\2/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(markdown))) {
    const info = m[3]!.trim();
    const [lang = "", ...rest] = info.split(/\s+/);
    const fileFromInfo =
      rest.find((x) => /\.[A-Za-z0-9]{1,6}$/.test(x)) ??
      (/\.[A-Za-z0-9]{1,6}$/.test(lang) ? lang : undefined);
    const above = m[1]!.match(/[`*]*([\w./-]+\.[A-Za-z0-9]{1,6})[`*:]*\s*$/)?.[1];
    const code = m[4]!;
    if (code.trim().split("\n").length < 3 && code.length < 80) continue; // one-liners are not a project
    out.push({
      lang: fileFromInfo === lang ? "" : lang.toLowerCase(),
      code,
      file: fileFromInfo ?? above,
    });
  }
  return out;
}

/** True when an answer has enough code to be worth opening as a project. */
export function hasProjectCode(markdown: string): boolean {
  return codeBlocks(markdown).length > 0;
}

/** The request handed to BQ-Codron: set up (and optionally publish) the code from the answer. */
export function codeHandoffPrompt(
  answer: string,
  opts: { publish?: boolean; question?: string } = {},
): string {
  const blocks = codeBlocks(answer);
  const intro = opts.publish
    ? "Set up this code from my chat as a project, make sure it runs, then publish it as a website and give me the link."
    : "Set up this code from my chat as a project, install what it needs and run it so I can see it in the preview.";
  const ask = opts.question?.trim()
    ? `\n\nWhat I originally asked: ${opts.question.trim().slice(0, 600)}`
    : "";
  let body = "";
  for (const b of blocks) {
    const chunk = `\n\n${b.file ? `File ${b.file}:\n` : ""}\`\`\`${b.lang}\n${b.code}\n\`\`\``;
    if (body.length + chunk.length > 7000) {
      body += "\n\n(More code was in the chat answer; ask me if you need it.)";
      break;
    }
    body += chunk;
  }
  return (intro + ask + body).slice(0, 8000);
}
