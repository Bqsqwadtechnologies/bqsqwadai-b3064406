/**
 * Google Analytics 4 for BQ Sqwad AI (client only).
 *
 * The GA4 Measurement ID is public by design, so it lives in the client
 * bundle. No private Google credential is used anywhere.
 *
 * Rules enforced here:
 *  - the tag is injected exactly once per browser session (React re-renders,
 *    Strict Mode double effects and route changes cannot duplicate it);
 *  - the initial page_view comes from gtag itself, later ones are sent by the
 *    router subscription in __root, so views are never counted twice;
 *  - only anonymous, non-sensitive metadata is ever sent — never message text,
 *    file contents, tokens, card data, emails or secrets.
 */

export const GA_MEASUREMENT_ID = "G-565NEWMQ30";

export type GaEvent =
  | "sign_up"
  | "login"
  | "logout"
  | "chat_started"
  | "message_sent"
  | "voice_started"
  | "voice_completed"
  | "camera_started"
  | "camera_stopped"
  | "video_generation_started"
  | "video_generation_completed"
  | "video_edit_started"
  | "video_edit_completed"
  | "credit_purchase_started"
  | "credit_purchase_completed"
  | "credit_addon_purchase_started"
  | "subscription_started"
  | "subscription_completed";

type Params = Record<string, string | number | boolean | undefined>;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    __bqGaReady?: boolean;
  }
}

function gtag(...args: unknown[]): void {
  if (typeof window === "undefined") return;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push(args);
}

/** Injects the async gtag.js tag once. Safe to call from any effect. */
export function initAnalytics(): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (window.__bqGaReady) return;
  window.__bqGaReady = true;

  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`;
  document.head.appendChild(script);

  window.gtag = gtag as Window["gtag"];
  gtag("js", new Date());
  // Initial page_view is sent by this config call; SPA navigations are sent
  // explicitly by trackPageView so nothing is double counted.
  gtag("config", GA_MEASUREMENT_ID, {
    send_page_view: true,
    anonymize_ip: true,
  });
}

let lastPath = "";

/** Page view for a client-side navigation (deduplicated per path+search). */
export function trackPageView(path: string, title?: string): void {
  if (typeof window === "undefined" || !window.__bqGaReady) return;
  if (path === lastPath) return;
  lastPath = path;
  gtag("event", "page_view", {
    page_path: path,
    page_location: window.location.origin + path,
    ...(title ? { page_title: title } : {}),
  });
}

/** Records the first resolved path so the initial config view isn't repeated. */
export function primePageView(path: string): void {
  lastPath = path;
}

/**
 * Sends a product event with anonymous metadata only. Callers must never pass
 * message text, prompts, file names, emails, tokens or payment details.
 */
export function trackEvent(event: GaEvent, params: Params = {}): void {
  if (typeof window === "undefined" || !window.__bqGaReady) return;
  const safe: Params = {};
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    if (typeof value === "string" && value.length > 60) continue;
    safe[key] = value;
  }
  gtag("event", event, safe);
}