# AI failure root-cause (website)

Status: baseline from code inspection of `src/lib/ai-fallback.server.ts`, `token-pricing.server.ts`, and provider wrappers. Replace anecdote with real production log excerpts when available.

## Observed failure classes

1. **Provider HTTP / quota / key errors before first content chunk**
   - Handled by `withFallback`: primary OpenAI attempt fails → sticky switch to Gemini for the remainder of that request.
   - User-facing: continue on fallback when configured; otherwise a single friendly unavailable message (no raw SDK text).

2. **Missing or inactive token pricing rule**
   - `resolveTokenRule` returns null / `priceConfigurationError` → `PricingUnavailableError`.
   - Fail closed: no silent 1-credit charge.

3. **Stream abort (user Stop)**
   - `AbortError` is rethrown and must never trigger fallback or a second charge.

4. **Mid-stream provider drop after content started**
   - Fallback is intentionally **not** applied once primary has produced a step (avoids mixed receipts).
   - Partial reply may be saved with interrupted status; unused reservation should reverse via settlement path.

## What is not yet verified live

- Exact HTTP status codes from production OpenAI/Gemini calls in the last 7 days (needs Worker/website log export).
- Whether admin `config/providerConnections` has both primary and fallback keys populated in production secrets.

## Remediation in code

- Sticky failover per request (`ai-fallback.server.ts`).
- Separate input / cached-input / output credit rates on admin rules.
- Team chat uses the same fail-closed pricing and settles only against `teamCreditPools`.
