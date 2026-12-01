import { createFileRoute } from "@tanstack/react-router";
import { withNativeUser, nativeError, bearerToken } from "@/lib/native-api.server";

const WORKER_BASE = "https://bq-sqwad-ai-app.isaacoshiomole0.workers.dev";

export const Route = createFileRoute("/api/native/connectors/call")({
  server: {
    handlers: {
      POST: async ({ request }) => withNativeUser(request, async (user) => {
        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return nativeError("Invalid JSON body.", 400);
        }

        const payload = body as {
          connectorId?: string;
          toolkit?: string;
          action?: string;
          toolSlug?: string;
          params?: Record<string, unknown>;
          arguments?: Record<string, unknown>;
        };

        const rawToolkit = String(payload.toolkit || payload.connectorId || "").trim().toLowerCase();
        if (!/^[a-z0-9_]{1,64}$/.test(rawToolkit)) {
          return nativeError("A valid connectorId or toolkit is required.", 400);
        }

        const rawSlug = String(payload.toolSlug || payload.action || "").trim();
        if (!rawSlug) {
          return nativeError("action or toolSlug is required.", 400);
        }

        const prefix = rawToolkit.toUpperCase() + "_";
        const slug = rawSlug.toUpperCase().startsWith(prefix) ? rawSlug.toUpperCase() : prefix + rawSlug.toUpperCase();
        if (!/^[A-Z0-9_]{1,100}$/.test(slug)) {
          return nativeError("Invalid action or tool slug format.", 400);
        }

        const args = (payload.arguments && typeof payload.arguments === "object"
          ? payload.arguments
          : payload.params && typeof payload.params === "object"
            ? payload.params
            : {}) as Record<string, unknown>;

        const token = bearerToken(request);
        const headers: Record<string, string> = {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Accept: "application/json",
          "X-BQ-Client": "native-android",
        };

        // 1. Fetch user permissions for this connector toolkit
        let accessMode = "read_only";
        try {
          const permRes = await fetch(`${WORKER_BASE}/connectors/permissions?toolkit=${encodeURIComponent(rawToolkit)}`, {
            headers,
            signal: AbortSignal.timeout(8000),
          });
          if (permRes.ok) {
            const permData = (await permRes.json().catch(() => ({}))) as { accessMode?: string };
            accessMode = permData.accessMode === "full_access" ? "full_access" : "read_only";
          }
        } catch {
          accessMode = "read_only";
        }

        // 2. Enforce read-only filter if user has not granted full_access
        const readOnlyAction = /_(GET|LIST|SEARCH|FIND|READ|VIEW|CHECK|WHOAMI|QUERY|FETCH|RETRIEVE|LOOKUP|INFO|DETAILS|STATUS|PROFILE|DESCRIBE|ENUMERATE|DOWNLOAD_METADATA)(_|$)/;
        const mutationAction = /CREATE|UPDATE|DELETE|REMOVE|ADD_|EDIT|PUSH|MERGE|CLOSE|OPEN_ISSUE|COMMENT|PUBLISH|UPLOAD|WRITE|DISPATCH|STAR|FORK|TRANSFER|INVITE|REVOKE|SEND_|MOVE_|ARCHIVE|TRASH|SHARE|UNSHARE|COMPLETE|CANCEL|SUBMIT|POST_/;
        if (accessMode !== "full_access" && (!readOnlyAction.test(slug) || mutationAction.test(slug))) {
          return nativeError(`This connector action requires full access permissions. Currently set to: ${accessMode}.`, 403);
        }

        // 3. Dispatch to authenticated Cloudflare Worker connector execution endpoint
        try {
          const response = await fetch(`${WORKER_BASE}/connectors/call`, {
            method: "POST",
            headers,
            body: JSON.stringify({ toolkit: rawToolkit, toolSlug: slug, arguments: args }),
            signal: AbortSignal.timeout(35000),
          });

          const result = (await response.json().catch(() => ({}))) as {
            ok?: boolean;
            data?: unknown;
            error?: string;
            message?: string;
            billingStatus?: string;
            connectorCreditsCharged?: number;
          };

          if (!response.ok || result.ok !== true) {
            const errMsg = result.message || result.error || "The connector action failed or was rejected by the provider.";
            return nativeError(errMsg, response.status >= 400 && response.status < 500 ? response.status : 400);
          }

          return Response.json({
            ok: true,
            connectorId: rawToolkit,
            action: slug,
            result: result.data ?? null,
            billingStatus: result.billingStatus,
            creditsCharged: result.connectorCreditsCharged ?? 0,
          });
        } catch (callError) {
          const msg = callError instanceof Error ? callError.message : "The connected service is temporarily unreachable.";
          return nativeError(msg, 503);
        }
      }),
    },
  },
});
