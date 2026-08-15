import { createFileRoute } from "@tanstack/react-router";
/**
 * Serves a generated Studio file from managed storage.
 *
 * Objects are stored privately, so the link carries a signature (`t`) that this
 * route verifies before streaming the bytes back. `dl=1` forces a download,
 * otherwise the file is served inline so images, video and audio can preview.
 */
export const Route = createFileRoute("/api/file/$")({
    server: {
        handlers: {
            GET: async ({ params, request }) => {
                const path = params._splat ?? "";
                if (!path || path.includes(".."))
                    return new Response("Not found", { status: 404 });
                const url = new URL(request.url);
                const token = url.searchParams.get("t") ?? "";
                const name = url.searchParams.get("name") ?? path.split("/").pop() ?? "file";
                const attachment = url.searchParams.get("dl") === "1";
                const storage = await import("@/lib/studio.server");
                let expected;
                try {
                    expected = await storage.signStoragePath(path);
                }
                catch {
                    return new Response("File storage is not configured.", { status: 500 });
                }
                if (token.length !== expected.length || token !== expected) {
                    return new Response("Not authorised", { status: 403 });
                }
                const upstream = await fetch(storage.storageObjectUrl(path), {
                    headers: storage.storageAuthHeaders(),
                });
                if (!upstream.ok || !upstream.body) {
                    return new Response("That file is no longer available.", { status: upstream.status });
                }
                const safeName = name.replace(/["\\\r\n]/g, "");
                return new Response(upstream.body, {
                    headers: {
                        "content-type": upstream.headers.get("content-type") ?? "application/octet-stream",
                        "content-disposition": `${attachment ? "attachment" : "inline"}; filename="${safeName}"`,
                        "cache-control": "private, max-age=3600",
                        ...(upstream.headers.get("content-length")
                            ? { "content-length": upstream.headers.get("content-length") }
                            : {}),
                    },
                });
            },
        },
    },
});
