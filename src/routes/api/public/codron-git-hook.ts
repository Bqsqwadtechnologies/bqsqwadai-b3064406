/**
 * Push webhook for two-way Git sync (GitHub, GitLab and Bitbucket). Trusted
 * only when it carries the secret we created for that workspace's link; the
 * payload is used just to see which branch changed, and the code itself is
 * always fetched from the repository.
 */
import { createFileRoute } from "@tanstack/react-router";

async function handle(request: Request): Promise<Response> {
  const wsId = (new URL(request.url).searchParams.get("ws") ?? "").trim();
  if (!/^[A-Za-z0-9_-]{4,80}$/.test(wsId)) return new Response("Bad request", { status: 400 });
  const raw = await request.text();
  if (raw.length > 5_000_000) return new Response("Too large", { status: 413 });
  try {
    const { handleHook } = await import("@/lib/codron-gitsync.server");
    const status = await handleHook(wsId, request.headers, raw);
    return Response.json({ ok: status < 300 }, { status });
  } catch {
    return Response.json({ ok: false }, { status: 500 });
  }
}

export const Route = createFileRoute("/api/public/codron-git-hook")({
  server: { handlers: { POST: ({ request }) => handle(request) } },
});
