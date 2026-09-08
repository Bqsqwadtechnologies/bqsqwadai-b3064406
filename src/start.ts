import { createStart, createCsrfMiddleware, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { installNativeApiBridge } from "./lib/native-remote";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";

// On the device the screens are packaged locally, so app requests are pointed at
// the existing backend. In a browser this call does nothing.
installNativeApiBridge();

/** Origins used by the packaged Android app. */
const NATIVE_ORIGINS = new Set([
  "https://localhost",
  "http://localhost",
  "capacitor://localhost",
  "ionic://localhost",
]);

const nativeOrigin = (request: Request): string | null => {
  const origin = request.headers.get("origin");
  if (origin && NATIVE_ORIGINS.has(origin) && request.headers.get("x-bq-native-app") === "1") {
    return origin;
  }
  return null;
};

/**
 * Lets the packaged Android app reach the existing backend. Only the app's own
 * local origins are allowed, and only when the request identifies itself as
 * coming from the app; every other origin is unaffected.
 */
const nativeCorsMiddleware = createMiddleware({ type: "request" }).server(
  async ({ request, next }) => {
    const origin = nativeOrigin(request);
    if (!origin) return next();

    const cors = {
      "access-control-allow-origin": origin,
      "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
      "access-control-allow-headers": "content-type,authorization,x-bq-native-app",
      "access-control-max-age": "600",
      vary: "origin",
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    const result = await next();
    for (const [key, value] of Object.entries(cors)) {
      result.response.headers.set(key, value);
    }
    return result;
  },
);


const errorMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

// Start installs this automatically when src/start.ts is absent; defining the
// file opts out, so re-add it explicitly to keep server functions protected
// from cross-site requests.
// Requests from the packaged Android app are identified by their own origin
// plus a header a website cannot set cross-site without our permission, so they
// are exempt; every browser request stays protected.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) =>
    ctx.handlerType === "serverFn" && nativeOrigin(ctx.request as Request) === null,
});

/**
 * Makes the caller's IP and country available to every server function.
 * Admin access decisions (IP allow-list, brute-force lockout) and regional
 * pricing must come from the request itself, never from client-supplied data.
 */
const clientInfoMiddleware = createMiddleware({ type: "request" }).server(({ request, next }) => {
  const headers = request.headers;
  const forwarded = headers.get("x-forwarded-for") ?? "";
  return next({
    context: {
      clientIp:
        headers.get("cf-connecting-ip") ??
        (forwarded.split(",")[0]?.trim() || null) ??
        headers.get("x-real-ip") ??
        null,
      clientCountry: headers.get("cf-ipcountry") ?? null,
    },
  });
});

export const startInstance = createStart(() => ({
  functionMiddleware: [attachSupabaseAuth],
  requestMiddleware: [nativeCorsMiddleware, errorMiddleware, csrfMiddleware, clientInfoMiddleware],
}));
