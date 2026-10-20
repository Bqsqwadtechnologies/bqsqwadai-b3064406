import { createStart, createCsrfMiddleware, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";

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

// Keep cross-site request protection for server functions.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

/**
 * Makes the caller's IP and country available to every server function.
 * Admin access decisions and regional pricing must come from the request,
 * never from client-supplied data.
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
  // Authentication is Firebase-based. Do not initialize a Supabase browser
  // session globally: it breaks every server function when Supabase env vars
  // are absent, even for routes that correctly use Firebase ID tokens.
  requestMiddleware: [errorMiddleware, csrfMiddleware, clientInfoMiddleware],
}));
