/**
 * Automatic provider fallback.
 *
 * Wraps a primary language model (OpenAI) so that, when its call fails before
 * producing any output — an HTTP error, outage, quota, bad key, or an error as
 * the first stream event — the SAME request is replayed on the next model
 * (Gemini). Once the primary has started streaming real content, nothing is
 * replayed, so a reply is never duplicated or mixed.
 */
type AnyModel = {
  modelId?: string;
  provider?: string;
  doGenerate: (options: unknown) => PromiseLike<unknown>;
  doStream: (options: unknown) => PromiseLike<{ stream: ReadableStream<{ type: string }> } & Record<string, unknown>>;
  [key: string]: unknown;
};

const PREAMBLE = new Set(["stream-start", "response-metadata"]);

/** Reads until the first real chunk; throws when that chunk is an error. */
async function primeStream(result: { stream: ReadableStream<{ type: string; error?: unknown }> }) {
  const reader = result.stream.getReader();
  const buffered: Array<{ type: string; error?: unknown }> = [];
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffered.push(value);
    if (value.type === "error") {
      reader.releaseLock();
      throw value.error instanceof Error ? value.error : new Error(String(value.error ?? "stream error"));
    }
    if (!PREAMBLE.has(value.type)) break;
  }
  const stream = new ReadableStream({
    start(controller) {
      for (const chunk of buffered) controller.enqueue(chunk);
    },
    async pull(controller) {
      const { value, done } = await reader.read();
      if (done) controller.close();
      else controller.enqueue(value);
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });
  return { ...result, stream };
}

export function withFallback<T>(primary: T, fallbacks: unknown[], onFallback?: (from: string, to: string, error: unknown) => void): T {
  const chain = [primary, ...fallbacks].filter(Boolean) as AnyModel[];
  if (chain.length < 2) return primary;
  const head = chain[0];
  // Keep failover sticky for this model instance/request. Multi-step tool calls
  // must not jump back to a failing primary midway through one response; a new
  // request creates a new wrapper and tries the primary again.
  let activeIndex = 0;
  // Do not switch providers after the primary has already produced a step;
  // that would mix providers inside one aggregate usage receipt.
  let primaryHasProducedResult = false;
  const label = (m: AnyModel) => `${m.provider ?? "?"}:${m.modelId ?? "?"}`;

  const run = async <R>(call: (m: AnyModel) => Promise<R>): Promise<R> => {
    let lastError: unknown;
    for (let i = activeIndex; i < chain.length; i++) {
      try {
        const result = await call(chain[i]);
        if (i === 0) primaryHasProducedResult = true;
        return result;
      } catch (error) {
        // A user pressing Stop is not a provider failure.
        if ((error as { name?: string })?.name === "AbortError") throw error;
        if (i === 0 && primaryHasProducedResult) throw error;
        lastError = error;
        const next = chain[i + 1];
        if (next) {
          activeIndex = i + 1;
          console.warn(`[ai-fallback] ${label(chain[i])} failed → ${label(next)}`, error instanceof Error ? error.message : error);
          onFallback?.(label(chain[i]), label(next), error);
        }
      }
    }
    throw lastError;
  };

  return new Proxy(head, {
    get(target, prop, receiver) {
      if (prop === "doGenerate") {
        return (options: unknown) => run((m) => Promise.resolve(m.doGenerate(options)));
      }
      if (prop === "doStream") {
        return (options: unknown) =>
          run(async (m) => primeStream(await m.doStream(options)));
      }
      return Reflect.get(target, prop, receiver);
    },
  }) as T;
}
