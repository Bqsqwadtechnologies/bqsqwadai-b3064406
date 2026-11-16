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
      PUT: async ({ params, request }) => {
        const path = (params as { _splat?: string })._splat ?? "";
        if ((!path.startsWith("firebase/") && !path.startsWith("supabase/")) || !path || path.includes("..")) {
          return new Response("Not found", { status: 404 });
        }
        const url = new URL(request.url);
        const expiresAt = Number(url.searchParams.get("exp") || 0);
        const token = url.searchParams.get("t") || "";
        if (url.searchParams.get("upload") !== "1" || !Number.isSafeInteger(expiresAt) ||
            expiresAt <= Date.now() || expiresAt > Date.now() + 60 * 60 * 1000 + 5000) {
          return new Response("Upload link expired. Please choose the file again.", { status: 403 });
        }
        const contentLength = Number(request.headers.get("content-length") || 0);
        if (contentLength > 2 * 1024 * 1024 * 1024) {
          return new Response("File is too large.", { status: 413 });
        }
        const storage = await import("@/lib/gcs-storage.server");
        const expected = await storage.signStorageUploadPath(path, expiresAt);
        if (token.length !== expected.length || token !== expected) {
          return new Response("Not authorised", { status: 403 });
        }
        try {
          const contentType = request.headers.get("content-type") || "application/octet-stream";
          if (path.startsWith("supabase/")) {
            const [, bucket, ...segments] = path.split("/");
            if (!["photo", "files", "documents", "ai-training"].includes(bucket) ||
                segments.length < 5 || segments[0] !== "users" ||
                segments.some((part) => !part || part === "." || part === "..")) {
              return new Response("Invalid media path.", { status: 400 });
            }
            const { uploadPrivateObject } = await import("@/lib/storage-upload.server");
            await uploadPrivateObject(bucket, segments.join("/"), new Uint8Array(await request.arrayBuffer()), contentType);
          } else {
            await storage.uploadObjectStream(path, request.body, contentType);
          }
          return Response.json({ ok: true });
        } catch {
          console.error("signed storage upload failed");
          return Response.json(
            { error: "Upload could not be saved. Please check the connection and try again." },
            { status: 502 },
          );
        }
      },
      GET: async ({ params, request }) => {
        const path = (params as { _splat?: string })._splat ?? "";
        if (!path || path.includes("..")) return new Response("Not found", { status: 404 });

        const url = new URL(request.url);
        const token = url.searchParams.get("t") ?? "";
        const name = url.searchParams.get("name") ?? path.split("/").pop() ?? "file";
        const attachment = url.searchParams.get("dl") === "1";

        const storage = await import("@/lib/studio.server");
        let expected: string;
        try {
          expected = await storage.signStoragePath(path);
        } catch {
          return new Response("File storage is not configured.", { status: 500 });
        }
        if (token.length !== expected.length || token !== expected) {
          return new Response("Not authorised", { status: 403 });
        }

        let upstream: Response;
        try {
          upstream = await fetch(storage.storageObjectUrl(path), {
            headers: await storage.storageAuthHeaders(path),
          });
        } catch (error) {
          console.error("file storage unreachable", error);
          return new Response("File storage is temporarily unavailable.", { status: 503, headers: { "retry-after": "60" } });
        }
        if (!upstream.ok || !upstream.body) {
          return new Response("That file is no longer available.", { status: upstream.status });
        }

        const safeName = name.replace(/["\\\r\n]/g, "");
        return new Response(upstream.body, {
          headers: {
            "content-type": upstream.headers.get("content-type") ?? "application/octet-stream",
            "content-disposition": `${attachment ? "attachment" : "inline"}; filename="${safeName}"`,
            // These are private user files; do not leave them in shared browser or proxy caches.
            "cache-control": "private, no-store, max-age=0, must-revalidate",
            "pragma": "no-cache",
            "x-content-type-options": "nosniff",
            "cross-origin-resource-policy": "same-site",
            ...(upstream.headers.get("content-length")
              ? { "content-length": upstream.headers.get("content-length")! }
              : {}),
          },
        });
      },
    },
  },
});
