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
