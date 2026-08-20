/**
 * Server-side tracing utility for BQ Sqwad AI.
 * Handles correlation IDs and redacted logging to protect secrets.
 */
import { nanoid } from "nanoid";

export type TraceContext = {
  requestId: string;
  chatId?: string;
  uid?: string;
};

/**
 * Creates a trace context for a request.
 * If a request ID is provided (e.g., from client headers), it's reused.
 */
export function createTraceContext(requestId?: string, chatId?: string, uid?: string): TraceContext {
  return {
    requestId: requestId || `req_${nanoid(12)}`,
    chatId,
    uid,
  };
}

/**
 * Redacts common secrets from a string or object.
 */
export function redact(data: any): any {
  if (typeof data === "string") {
    // Redact Bearer tokens and common key patterns
    return data
      .replace(/Bearer\s+[a-zA-Z0-9\-\._~+/]+=*/gi, "Bearer [REDACTED]")
      .replace(/sk-[a-zA-Z0-9]{20,}/gi, "sk-[REDACTED]")
      .replace(/sb_publishable_[a-zA-Z0-9]{20,}/gi, "sb_publishable_[REDACTED]")
      .replace(/service_account_api_key=[a-zA-Z0-9\-\._~+/]+=*/gi, "service_account_api_key=[REDACTED]");
  }
  
  if (Array.isArray(data)) {
    return data.map(redact);
  }
  
  if (data !== null && typeof data === "object") {
    const redacted: any = {};
    for (const [key, value] of Object.entries(data)) {
      if (/key|secret|token|password|auth|authorization/i.test(key)) {
        redacted[key] = "[REDACTED]";
      } else {
        redacted[key] = redact(value);
      }
    }
    return redacted;
  }
  
  return data;
}

/**
 * Log a message with trace context.
 */
export function logTrace(ctx: TraceContext, message: string, data?: any) {
  const timestamp = new Date().toISOString();
  const meta = {
    ...ctx,
    timestamp,
  };
  
  if (data) {
    console.log(`[TRACE] [${ctx.requestId}] ${message}`, JSON.stringify({ ...meta, data: redact(data) }));
  } else {
    console.log(`[TRACE] [${ctx.requestId}] ${message}`, JSON.stringify(meta));
  }
}

/**
 * Log an error with trace context.
 */
export function logError(ctx: TraceContext, message: string, error: any) {
  const timestamp = new Date().toISOString();
  const errorDetails = error instanceof Error 
    ? { name: error.name, message: error.message, stack: error.stack }
    : error;
    
  console.error(`[TRACE-ERROR] [${ctx.requestId}] ${message}`, JSON.stringify({
    ...ctx,
    timestamp,
    error: redact(errorDetails),
  }));
}
