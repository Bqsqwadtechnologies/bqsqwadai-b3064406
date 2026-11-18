import { json } from "@tanstack/react-start";
import { createFileRoute } from "@tanstack/react-router";

import { bearerToken, withNativeUser } from "@/lib/native-api.server";

import {
  getPaymentStatus,
  getCreditPaymentPreview,
  startPaystackCheckout,
  confirmPaystackPayment,
  listMyReceipts,
  setAutoRenew,
  startCardVerification,
  confirmCardVerification,
  getCardVerificationStatus,
} from "@/lib/payments.functions";

import {
  startSubscription,
  confirmSubscription,
  myRecurringSubscriptions,
  cancelRecurringSubscription,
} from "@/lib/subscriptions.functions";

function requestOrigin(request: Request) {
  const origin = request.headers.get("origin");

  if (origin) {
    return origin;
  }

  const url = new URL(request.url);
  return `${url.protocol}//${url.host}`;
}

function bodyObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  return value as Record<string, unknown>;
}

function stringValue(
  body: Record<string, unknown>,
  key: string,
): string | undefined {
  const value = body[key];

  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim();
  return trimmed || undefined;
}

function booleanValue(
  body: Record<string, unknown>,
  key: string,
): boolean | undefined {
  const value = body[key];

  return typeof value === "boolean" ? value : undefined;
}

async function readBody(request: Request) {
  try {
    const contentType = request.headers.get("content-type") ?? "";

    if (!contentType.toLowerCase().includes("application/json")) {
      return {};
    }

    const parsed = await request.json();
    return bodyObject(parsed);
  } catch {
    return {};
  }
}

async function handleGet(request: Request) {
  const idToken = bearerToken(request);
  return withNativeUser(request, async () => {
    const url = new URL(request.url);
    const action = url.searchParams.get("action")?.trim().toLowerCase();

    const origin = requestOrigin(request);

    if (action === "status") {
      const result = await getPaymentStatus();

      return json({
        ok: true,
        action,
        payment: result,
      });
    }

    if (action === "receipts") {
      const result = await listMyReceipts({
        data: {
          idToken,
        },
      });

      return json({
        ok: true,
        action,
        receipts: result,
      });
    }

    if (action === "subscriptions") {
      const result = await myRecurringSubscriptions({
        data: {
          idToken,
        },
      });

      return json({
        ok: true,
        action,
        subscriptions: result,
      });
    }

    if (action === "verify_card_status") {
      const result = await getCardVerificationStatus({
        data: { idToken },
      });
      return json({ ok: true, action, verification: result });
    }

    if (action === "methods") {
      const result = await getPaymentStatus();

      return json({
        ok: true,
        action,
        payment: result,
      });
    }

    return json(
      {
        ok: false,
        error:
          "Missing or unsupported payment action. Use status, receipts, subscriptions, or methods.",
      },
      { status: 400 },
    );
  });
}

async function handlePost(request: Request) {
  const idToken = bearerToken(request);
  return withNativeUser(request, async () => {
    const body = await readBody(request);
    const action = stringValue(body, "action")?.toLowerCase();
    const origin = requestOrigin(request);

    if (!action) {
      return json(
        {
          ok: false,
          error: "Payment action is required.",
        },
        { status: 400 },
      );
    }

    /*
     * CREDIT PAYMENT PREVIEW
     *
     * Uses the existing website pricing/payment engine.
     * Android does not calculate prices or settlement amounts.
     */
    if (action === "generate_image") {
      const prompt = stringValue(body, "prompt");
      if (!prompt) {
        return json({ ok: false, error: "Prompt is required." }, { status: 400 });
      }
      const quality = (stringValue(body, "quality") || "standard") as "standard" | "hd";
      const imageBase64 = stringValue(body, "imageBase64");
      const mimeType = stringValue(body, "mimeType") || "image/png";

      const attachments = imageBase64
        ? [{
            name: "edit-input.png",
            mimeType,
            dataUrl: imageBase64.startsWith("data:") ? imageBase64 : `data:${mimeType};base64,${imageBase64}`,
          }]
        : [];

      try {
        const { runImageGeneration } = await import("@/lib/studio-actions.server");
        const record = await runImageGeneration({
          idToken,
          prompt,
          quality: quality === "hd" ? "hd" : "standard",
          attachments,
        });

        const fullUrl = record.url.startsWith("https://")
          ? record.url
          : `https://bqsqwadai.com${record.url.startsWith("/") ? "" : "/"}${record.url}`;

        return json({
          ok: true,
          action,
          imageUrl: fullUrl,
          url: fullUrl,
          creditsCharged: record.credits,
          modelId: "gpt-image-2.5-sunburst",
          generationId: record.id,
          status: "completed",
          contentType: "image/png",
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Image generation failed.";
        return json({ ok: false, error: message }, { status: 400 });
      }
    }

    if (action === "verify_card_start") {
      const result = await startCardVerification({
        data: {
          idToken,
          origin,
        },
      });
      return json({
        ok: true,
        action,
        verification: result,
      });
    }

    if (action === "verify_card_confirm") {
      const reference = stringValue(body, "reference");
      if (!reference) {
        return json({ ok: false, error: "reference is required." }, { status: 400 });
      }
      const result = await confirmCardVerification({
        data: {
          idToken,
          reference,
        },
      });
      return json({
        ok: true,
        action,
        confirmation: result,
      });
    }

    if (action === "preview") {
      const planId = stringValue(body, "planId");
      const promoCode = stringValue(body, "promoCode");

      if (!planId) {
        return json(
          {
            ok: false,
            error: "planId is required.",
          },
          { status: 400 },
        );
      }

      const result = await getCreditPaymentPreview({
        data: {
          idToken,
          planId,
          promoCode,
        },
      });

      return json({
        ok: true,
        action,
        preview: result,
      });
    }

    /*
     * CREDIT / HOSTED PAYSTACK CHECKOUT
     *
     * The website's existing startPaystackCheckout function remains
     * authoritative for:
     * - live pricing
     * - promo validation
     * - currency conversion
     * - Paystack amount
     * - receipt number
     * - purchase record
     * - callback URL
     */
    if (action === "checkout") {
      const planId = stringValue(body, "planId");
      const promoCode = stringValue(body, "promoCode");
      const autoRenew = booleanValue(body, "autoRenew");

      if (!planId) {
        return json(
          {
            ok: false,
            error: "planId is required.",
          },
          { status: 400 },
        );
      }

      const result = await startPaystackCheckout({
        data: {
          idToken,
          kind: "subscription",
          planId,
          promoCode,
          origin,
          autoRenew,
        },
      });

      return json({
        ok: true,
        action,
        checkout: result,
      });
    }

    /*
     * CONFIRM HOSTED CREDIT PAYMENT
     *
     * Paystack verification and fulfilment remain entirely server-side.
     */
    if (action === "confirm") {
      const reference = stringValue(body, "reference");

      if (!reference) {
        return json(
          {
            ok: false,
            error: "Payment reference is required.",
          },
          { status: 400 },
        );
      }

      const result = await confirmPaystackPayment({
        data: {
          idToken,
          reference,
        },
      });

      return json({
        ok: true,
        action,
        result,
      });
    }

    /*
     * RECURRING SUBSCRIPTION CHECKOUT
     *
     * Uses the existing BQ_PLANS + Paystack Plan Code engine.
     */
    if (action === "subscription_checkout") {
      const planId = stringValue(body, "planId");

      if (!planId) {
        return json(
          {
            ok: false,
            error: "planId is required.",
          },
          { status: 400 },
        );
      }

      const result = await startSubscription({
        data: {
          idToken,
          planId,
          origin,
        },
      });

      return json({
        ok: true,
        action,
        checkout: result,
      });
    }

    /*
     * CONFIRM RECURRING SUBSCRIPTION PAYMENT
     */
    if (action === "subscription_confirm") {
      const reference = stringValue(body, "reference");

      if (!reference) {
        return json(
          {
            ok: false,
            error: "Payment reference is required.",
          },
          { status: 400 },
        );
      }

      const result = await confirmSubscription({
        data: {
          idToken,
          reference,
        },
      });

      return json({
        ok: true,
        action,
        result,
      });
    }

    /*
     * CANCEL RECURRING SUBSCRIPTION
     */
    if (action === "subscription_cancel") {
      const planId = stringValue(body, "planId");

      if (!planId) {
        return json(
          {
            ok: false,
            error: "planId is required.",
          },
          { status: 400 },
        );
      }

      const result = await cancelRecurringSubscription({
        data: {
          idToken,
          planId,
        },
      });

      return json({
        ok: true,
        action,
        result,
      });
    }

    /*
     * AUTO-RENEW SETTING
     */
    if (action === "auto_renew") {
      const enabled = booleanValue(body, "enabled");

      if (enabled === undefined) {
        return json(
          {
            ok: false,
            error: "enabled must be true or false.",
          },
          { status: 400 },
        );
      }

      const result = await setAutoRenew({
        data: {
          idToken,
          autoRenew: enabled,
        },
      });

      return json({
        ok: true,
        action,
        result,
      });
    }

    return json(
      {
        ok: false,
        error: `Unsupported payment action: ${action}`,
      },
      { status: 400 },
    );
  });
}

export const Route = createFileRoute("/api/native/payments")({
  server: {
    handlers: {
      GET: ({ request }) => handleGet(request),
      POST: ({ request }) => handlePost(request),
    },
  },
});
