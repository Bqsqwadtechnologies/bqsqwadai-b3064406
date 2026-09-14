/**
 * Shared helpers for the `/api/native/*` HTTP surface used by the BQ Sqwad AI
 * Android app.
 *
 * These endpoints are an additional transport over the SAME server logic the
 * website uses (same Firestore documents, same credit ledger, same ownership
 * checks). They never hold provider secrets and never trust the client for
 * identity: every authenticated call must carry a Firebase ID token.
 */
import type { VerifiedUser } from "@/lib/firebase-admin.server";

/** Extracts the raw Firebase ID token from an `Authorization: Bearer` header. */
export function bearerToken(request: Request): string {
  return (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
}

/** One consistent error shape for every native endpoint. */
export function nativeError(message: string, status: number): Response {
  return Response.json({ error: message }, { status });
}

export const NATIVE_UNAUTHORIZED = "Sign in required.";

/**
 * Verifies the caller and returns the trusted user record, or `null` when the
 * request is not authenticated. Callers must treat `null` as 401.
 */
export async function verifyNativeUser(request: Request): Promise<VerifiedUser | null> {
  const idToken = bearerToken(request);
  if (idToken.length < 20) return null;
  try {
    const { verifyIdToken } = await import("@/lib/firebase-admin.server");
    return await verifyIdToken(idToken);
  } catch {
    return null;
  }
}

/**
 * Wraps an authenticated native handler: validates the token, maps thrown
 * errors to a structured JSON response, and keeps status codes consistent.
 */
export async function withNativeUser(
  request: Request,
  handler: (user: VerifiedUser) => Promise<Response>,
): Promise<Response> {
  const user = await verifyNativeUser(request);
  if (!user) return nativeError(NATIVE_UNAUTHORIZED, 401);
  try {
    return await handler(user);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Request failed.";
    return nativeError(message, 400);
  }
}
