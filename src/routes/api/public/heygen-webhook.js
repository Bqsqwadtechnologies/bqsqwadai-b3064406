/**
 * Video completion callback. The provider calls this URL when a render
 * finishes; the request is trusted only when it carries the HMAC we generated
 * for that exact job, and the finished state is always re-read from the
 * provider rather than taken from the payload. Polling stays as the fallback.
 */
import { createFileRoute } from "@tanstack/react-router";
async function handle(request) {
    const url = new URL(request.url);
    const uid = (url.searchParams.get("uid") ?? "").trim();
    const jobId = (url.searchParams.get("job") ?? "").trim();
    const sig = (url.searchParams.get("sig") ?? "").trim();
    if (!uid || !jobId || !sig)
        return new Response("Bad request", { status: 400 });
    const { verifyHeygenCallback } = await import("@/lib/heygen.server");
    if (!(await verifyHeygenCallback(uid, jobId, sig))) {
        return new Response("Unauthorized", { status: 401 });
    }
    try {
        const { settleHeygenJob } = await import("@/lib/heygen-actions.server");
        const result = await settleHeygenJob(uid, jobId);
        return Response.json({ ok: true, status: result.status });
    }
    catch (error) {
        console.error("heygen webhook settle failed", error);
        return Response.json({ ok: false }, { status: 500 });
    }
}
export const Route = createFileRoute("/api/public/heygen-webhook")({
    server: {
        handlers: {
            GET: async ({ request }) => handle(request),
            POST: async ({ request }) => handle(request),
        },
    },
});
