/**
 * Public health check for BQ Sqwad AI infrastructure.
 * Verifies connectivity to OpenAI service account without exposing secrets.
 */
import { createFileRoute } from "@tanstack/react-router";
import { getOpenAiApiKey } from "@/lib/ai-gateway.server";
import { createTraceContext, logTrace, logError } from "@/lib/tracing.server";

export const Route = createFileRoute("/api/public/health")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const ctx = createTraceContext();
        logTrace(ctx, "Health check started");

        try {
          const apiKey = getOpenAiApiKey();
          if (!apiKey) {
            logError(ctx, "Health check failed: OpenAI key missing", { status: "missing" });
            return Response.json({ 
              status: "ERROR", 
              service: "openai", 
              message: "OPENAI_CONFIG_MISSING",
              requestId: ctx.requestId 
            }, { status: 500 });
          }

          // Minimal connectivity test
          const response = await fetch("https://api.openai.com/v1/models", {
            headers: { Authorization: `Bearer ${apiKey}` },
          });

          if (response.ok) {
            logTrace(ctx, "Health check successful");
            return Response.json({ 
              status: "SUCCESS", 
              service: "openai", 
              message: "OPENAI_AUTHENTICATED",
              requestId: ctx.requestId 
            });
          } else {
            const error = await response.text();
            logError(ctx, "Health check failed: OpenAI API error", { status: response.status, error });
            return Response.json({ 
              status: "ERROR", 
              service: "openai", 
              message: "OPENAI_AUTHENTICATION_FAILED",
              requestId: ctx.requestId 
            }, { status: 502 });
          }
        } catch (err) {
          logError(ctx, "Health check failed: Exception", err);
          return Response.json({ 
            status: "ERROR", 
            message: "INTERNAL_SERVER_ERROR",
            requestId: ctx.requestId 
          }, { status: 500 });
        }
      },
    },
  },
});
