/**
 * Native bridge for the existing Gemini device-command receiver.
 *
 * Gemini is deliberately limited to interpreting a direct phone instruction.
 * It never executes a device action. The Android app remains responsible for
 * local command parsing, permissions, confirmations and actual execution.
 * Normal AI chat must not call this endpoint unless the local phone-command
 * gate has already identified the utterance as a possible device instruction.
 */
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { verifyNativeUser, nativeError } from "@/lib/native-api.server";
import { interpretDeviceCommandServer } from "@/lib/device-command.server";

const bodySchema = z.object({
  text: z.string().trim().min(1).max(400),
});

export const Route = createFileRoute("/api/native/device-command")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const user = await verifyNativeUser(request);
        if (!user) return nativeError("Sign in required.", 401);

        let body: z.infer<typeof bodySchema>;
        try {
          body = bodySchema.parse(await request.json());
        } catch {
          return nativeError("That phone command was not valid.", 400);
        }

        try {
          const result = await interpretDeviceCommandServer(body.text);
          return Response.json(result);
        } catch (error) {
          const message = error instanceof Error ? error.message : "Phone command interpretation failed.";
          return nativeError(message, 500);
        }
      },
    },
  },
});
