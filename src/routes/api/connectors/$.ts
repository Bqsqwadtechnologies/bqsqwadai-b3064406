import { createFileRoute } from "@tanstack/react-router";

/**
 * Connector endpoints for the website, served from bqsqwadai.com.
 * Permissions and the connected list are handled here directly. Provider
 * calls (link, status, tools) use this server's connector key when it is
 * configured; until then they are relayed server-side to the legacy backend
 * so the browser never contacts it and existing connections keep working.
 */
const ALLOWED = new Set([
  "googledrive", "googlecalendar", "gmail", "github", "one_drive", "outlook", "dropbox", "notion",
  "slack", "trello", "linear", "googledocs", "googlesheets", "googlemeet", "figma", "jira",
  "airtable", "salesforce", "servicenow",
]);
const LEGACY_BASE = "https://bq-sqwad-ai-app.isaacoshiomole0.workers.dev";
const PROVIDER = "https://backend.composio.dev/api/v3.1";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

function bearer(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  return header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
}

function providerHeaders(extra: Record<string, string> = {}): Record<string, string> | null {
  const key = String(process.env.COMPOSIO_API_KEY ?? "").trim();
  const userKey = String(process.env.COMPOSIO_USER_API_KEY ?? "").trim();
  if (key.startsWith("uak_")) return { "x-user-api-key": key, ...extra };
  if (key) return { "x-api-key": key, ...extra };
  if (userKey) return { "x-user-api-key": userKey, ...extra };
  return null;
}

async function relay(request: Request, path: string, idToken: string, body?: unknown) {
  const url = new URL(request.url);
  const response = await fetch(`${LEGACY_BASE}/connectors/${path}${url.search}`, {
    method: request.method,
    headers: {
      Authorization: `Bearer ${idToken}`,
      Accept: "application/json",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(20000),
  });
  const payload = await response.json().catch(() => ({}));
  return json(payload, response.status);
}

async function accessMode(uid: string, toolkit: string) {
  const { adminGetDoc } = await import("@/lib/firebase-admin.server");
  const saved = await adminGetDoc(`composioPermissions/${uid}__${toolkit}`).catch(() => null);
  return saved && saved.uid === uid && saved.toolkit === toolkit && saved.accessMode === "full_access"
    ? "full_access" : "read_only";
}

async function handle(request: Request, splat: string) {
  const idToken = bearer(request);
  if (idToken.length < 20) return json({ error: "Please sign in again." }, 401);
  const { verifyIdToken, adminGetDoc, adminSetDoc, adminQuery } = await import("@/lib/firebase-admin.server");
  const user = await verifyIdToken(idToken);
  const { enforceRateLimit } = await import("@/lib/guard.server");
  await enforceRateLimit("connectors_web", user.uid, 60, 60_000);
  const path = splat.replace(/^\/+|\/+$/g, "");
  const method = request.method.toUpperCase();
  const url = new URL(request.url);
  const body = method === "POST" ? ((await request.json().catch(() => ({}))) as Record<string, unknown>) : undefined;
  const toolkit = String((body?.toolkit ?? url.searchParams.get("toolkit") ?? "")).trim().toLowerCase();

  if (path === "list" && method === "GET") {
    const sessions = await adminQuery({
      from: [{ collectionId: "composioSessions" }],
      where: { fieldFilter: { field: { fieldPath: "uid" }, op: "EQUAL", value: { stringValue: user.uid } } },
      limit: 30,
    } as never);
    const connectors = await Promise.all(sessions
      .filter((item) => item.uid === user.uid && item.sessionId && ALLOWED.has(String(item.toolkit ?? "")))
      .map(async (item) => ({
        toolkit: String(item.toolkit),
        accessMode: await accessMode(user.uid, String(item.toolkit)),
        createdAt: item.createdAt ?? null,
        updatedAt: item.updatedAt ?? null,
      })));
    return json({ connectors });
  }

  if (!ALLOWED.has(toolkit)) return json({ error: "This connector is not supported." }, 400);

  if (path === "permissions" && method === "GET") {
    return json({ toolkit, accessMode: await accessMode(user.uid, toolkit) });
  }
  if (path === "permissions" && method === "POST") {
    const mode = String(body?.accessMode ?? "").trim().toLowerCase();
    if (!["read_only", "full_access"].includes(mode)) return json({ error: "Choose read-only or full access." }, 400);
    await adminSetDoc(`composioPermissions/${user.uid}__${toolkit}`, {
      uid: user.uid, toolkit, accessMode: mode, updatedAt: new Date().toISOString(),
    });
    return json({ ok: true, toolkit, accessMode: mode });
  }

  const headers = providerHeaders({ Accept: "application/json" });
  if (!headers) {
    if (["link", "status", "tools"].includes(path)) return relay(request, path, idToken, body);
    return json({ error: "Not found." }, 404);
  }

  if (path === "status" && method === "GET") {
    const query = new URLSearchParams({ user_ids: user.uid, toolkit_slugs: toolkit, statuses: "ACTIVE", limit: "100" });
    const response = await fetch(`${PROVIDER}/connected_accounts?${query}`, { headers, signal: AbortSignal.timeout(12000) });
    const data = (await response.json().catch(() => ({}))) as { items?: Array<Record<string, any>> };
    if (!response.ok) return json({ error: "Connector status is unavailable right now." }, 502);
    const active = (data.items ?? []).filter((item) =>
      String(item.user_id ?? "") === user.uid &&
      String(item.toolkit?.slug ?? "").toLowerCase() === toolkit &&
      String(item.status ?? "").toUpperCase() === "ACTIVE" && item.is_disabled !== true);
    const account = active[0];
    const accountName = String(account?.display_name || account?.account?.name || account?.name || account?.email || "").trim().slice(0, 100) || null;
    return json({ toolkit, connected: active.length > 0, status: active.length ? "connected" : "not-connected", connectedAccounts: active.length, accountName });
  }

  if (path === "tools" && method === "GET") {
    const saved = await adminGetDoc(`composioSessions/${user.uid}__${toolkit}`);
    if (!saved || saved.uid !== user.uid || !saved.sessionId) return json({ error: "Connect this app first." }, 404);
    const response = await fetch(`${PROVIDER}/tool_router/session/${encodeURIComponent(String(saved.sessionId))}/tools`, { headers, signal: AbortSignal.timeout(15000) });
    const data = (await response.json().catch(() => ({}))) as { tools?: any[]; items?: any[] };
    if (!response.ok) return json({ error: "Connector tools are unavailable right now." }, 502);
    const tools = Array.isArray(data.tools) ? data.tools : Array.isArray(data.items) ? data.items : [];
    return json({ toolkit, tools: tools.map((tool) => ({
      slug: String(tool.slug || tool.name || ""),
      name: String(tool.name || tool.slug || ""),
      description: String(tool.description || "").slice(0, 300),
      inputSchema: tool.input_parameters || tool.parameters || tool.schema || {},
    })) });
  }

  if (path === "link" && method === "POST") {
    const postHeaders = { ...headers, "Content-Type": "application/json" };
    const session = await fetch(`${PROVIDER}/tool_router/session`, {
      method: "POST", headers: postHeaders, signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        user_id: user.uid,
        toolkits: { enable: [toolkit] },
        manage_connections: { enable: true, enable_wait_for_connections: true, enable_connection_removal: true },
      }),
    });
    const sessionData = (await session.json().catch(() => ({}))) as { session_id?: string };
    if (!session.ok || !sessionData.session_id) return json({ error: "Could not start the connection. Please try again." }, 502);
    const android = String(body?.returnTo ?? "").toLowerCase() === "android";
    const link = await fetch(`${PROVIDER}/tool_router/session/${encodeURIComponent(sessionData.session_id)}/link`, {
      method: "POST", headers: postHeaders, signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        toolkit,
        alias: `bq-${toolkit}-${user.uid.slice(0, 12)}-${Date.now()}`,
        callback_url: android
          ? "https://bqsqwadai.com/connectors?oauth=complete&source=android"
          : "https://bqsqwadai.com/connectors?oauth=complete",
      }),
    });
    const linkData = (await link.json().catch(() => ({}))) as { redirect_url?: string; expires_at?: string };
    if (!link.ok || typeof linkData.redirect_url !== "string" || !linkData.redirect_url.startsWith("https://")) {
      return json({ error: "Could not create the sign-in link. Please try again." }, 502);
    }
    const now = new Date().toISOString();
    await adminSetDoc(`composioSessions/${user.uid}__${toolkit}`, {
      uid: user.uid, sessionId: sessionData.session_id, toolkit, createdAt: now, updatedAt: now,
    }, false);
    return json({ ok: true, toolkit, redirectUrl: linkData.redirect_url, expiresAt: linkData.expires_at ?? null });
  }

  return json({ error: "Not found." }, 404);
}

async function safeHandle(request: Request, params: unknown) {
  try {
    return await handle(request, (params as { _splat?: string })._splat ?? "");
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/token|auth|sign in/i.test(message)) return json({ error: "Please sign in again." }, 401);
    if (/rate|too many/i.test(message)) return json({ error: "Too many requests. Please wait a moment." }, 429);
    console.error("[connectors]", error);
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
}

export const Route = createFileRoute("/api/connectors/$")({
  server: {
    handlers: {
      GET: ({ request, params }) => safeHandle(request, params),
      POST: ({ request, params }) => safeHandle(request, params),
    },
  },
});
