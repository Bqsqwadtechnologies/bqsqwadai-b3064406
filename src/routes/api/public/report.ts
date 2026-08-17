import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { adminSetDoc } from "@/lib/firebase-admin.server";
import { recordSecurityEvent } from "@/lib/monitoring.server";

export const Route = createFileRoute("/api/public/report")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const body = (await request.json()) as {
            messageId: string;
            chatId: string;
            userId: string;
            reason: string;
            content: string;
            metadata?: Record<string, unknown>;
          };

          const { messageId, chatId, userId, reason, content, metadata } = z
            .object({
              messageId: z.string().min(1),
              chatId: z.string().min(1),
              userId: z.string().min(1),
              reason: z.string().min(1),
              content: z.string(),
              metadata: z.record(z.unknown()).optional(),
            })
            .parse(body);

          const reportId = `rep_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
          
          await adminSetDoc(`reports/${reportId}`, {
            messageId,
            chatId,
            userId,
            reason,
            content: content.slice(0, 5000), // Safety limit
            metadata: metadata || {},
            status: "pending",
            createdAt: new Date().toISOString(),
          });

          // Log security event for audit
          void recordSecurityEvent({
            kind: "api.abuse", // Using as a general bucket for content reports
            severity: "warning",
            subject: `User ${userId} reported message ${messageId}`,
            detail: `Reason: ${reason}`,
            recommendation: "Review the reported message in the admin console.",
            ip: request.headers.get("x-forwarded-for")?.split(",")[0] || null,
          });

          return new Response(JSON.stringify({ ok: true, reportId }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        } catch (error) {
          console.error("[report-error]", error);
          return new Response(
            JSON.stringify({ error: error instanceof Error ? error.message : "Report failed" }),
            { status: 400, headers: { "Content-Type": "application/json" } }
          );
        }
      },
    },
  },
});
