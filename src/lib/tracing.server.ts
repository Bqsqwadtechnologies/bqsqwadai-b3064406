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
  // Correlation IDs are metadata, never a place for arbitrary client text.
  const safeRequestId = typeof requestId === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(requestId)
    ? requestId
    : `req_${nanoid(12)}`;
  return { requestId: safeRequestId, chatId, uid };
}

/**
 * Redacts common secrets from a string or object.
 */
export function redact(data: any): any {
  if (typeof data === "string") {
    // Never write arbitrary free-form strings to logs: they may contain prompts,
    // private conversation text, personal data, provider responses or credentials.
    return "[REDACTED_TEXT]";
  }

  if (Array.isArray(data)) return data.map(redact);

  if (data !== null && typeof data === "object") {
    const redacted: any = {};
    for (const [key, value] of Object.entries(data)) {
      if (/key|secret|token|password|auth|authorization|prompt|content|text|message|history|conversation|attachment|payload|body|query|input|output|error|stack|summary|preview|email|phone|uid|chatid/i.test(key)) {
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
  // Preserve only bounded diagnostic metadata. Error messages and stacks can
  // accidentally contain user prompts, uploaded text, provider payloads or tokens.
  const code = typeof error?.code === "string" && /^[A-Za-z0-9_.-]{1,64}$/.test(error.code)
    ? error.code
    : undefined;
  const status = Number.isInteger(error?.status) ? error.status : undefined;
  const errorDetails = {
    name: typeof error?.name === "string" ? error.name.slice(0, 80) : "UnknownError",
    ...(code ? { code } : {}),
    ...(status !== undefined ? { status } : {}),
  };

  console.error(`[TRACE-ERROR] [${ctx.requestId}] ${message}`, JSON.stringify({
    requestId: ctx.requestId,
    timestamp,
    error: errorDetails,
  }));
}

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
