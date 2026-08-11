# BQ Sqwad AI — Phase 1: Production AI Credit + 15 Daily Free Requests

Build a server-side credit + free-daily-request system for normal AI chat, then test it end-to-end. Notifications are Phase 2 and will only start after Phase 1 is verified.

## Scope

- Apply credit accounting to **normal AI chat** (text, voice, companion chat through the unified chat route). Studio features (image/video/music generation) already have their own credit paths and are not duplicated.
- Preserve existing subscriptions, entitlements, and the current AI-provider fallback chain (Gateway → Gemini → OpenAI).
- Do not rebuild the app; integrate with the existing Firestore credit engine, Firebase Auth, and the `/api/chat` streaming route.

## How it works

1. **Free daily allowance**: every user gets 15 successful AI chat requests per calendar day, tracked server-side by UTC date key (`dailyUsage/{uid}_{date}`). A failed request does not count.
2. **Usage-aware tiers**: once the free allowance is used, each chat request costs credits based on size/complexity:
   - Short (≤ 400 input tokens) → 1 credit
   - Normal (≤ 1,500 input tokens) → 2 credits
   - Complex (≤ 4,000 input tokens, or deep/research mode) → 3–5 credits
   - Very large (> 4,000 input tokens, or long context upload) → 5–10 credits
3. **Reserve-first billing**: before streaming starts, the server reserves the tier estimate. After the model finishes, the actual token usage is recorded and the charge is finalised. If the request fails before the user receives a response, the reserved credits are released.
4. **Fallback safety**: a provider fallback (Gateway → Gemini → OpenAI) is still the same user request, so credits are only charged once. If one provider fails mid-stream, the failure path releases the reserve and the next provider attempt is treated as a new reservation for the same logical request, with the final ledger entry reflecting the successful provider.
5. **Admin control**: the tier thresholds and credit costs are editable in the existing Credit Economy admin panel.

## File changes

### Server-side credit engine

- `src/lib/pricing.ts`
  - Add `ChatRequestTier` type and `DEFAULT_CHAT_TIERS` with thresholds (short/normal/complex/veryLarge) and credit costs.
  - Add `dailyFreeChatRequests: 15` to `DailyLimits` and `DEFAULT_DAILY_LIMITS`.
- `src/lib/credits.server.ts`
  - Add `getChatTierCost(config, estimatedInputTokens, options)` helper.
  - Add `getDailyChatUsage(uid)` and `consumeDailyChat(uid, requestId)` with idempotency so retries never double-count a free request.
  - Add `reserveChatCredits(uid, estimatedCost, requestId)` / `releaseChatReservation(requestId)` / `settleChatReservation(requestId, actualCost, usage)` so the ledger stays auditable.
  - Add `recordProviderUsage(input)` to store `providerUsage/{id}` with input tokens, output tokens, model, provider, estimated API cost, credits charged, request ID, and timestamp.
- `src/lib/admin-credits.functions.ts`
  - Expose chat tier configuration in `getCreditAdminState` and accept it in `savePricingConfig`.

### Chat route integration

- `src/routes/api/chat.ts`
  - After auth, estimate request size from the last user message and recent history.
  - Determine tier and reserve credits (or consume a free daily request if available).
  - Return a clear `402`/`403` response when the user is out of free requests and credits.
  - On stream success, call `settleChatReservation` with actual token usage from `result.usage`.
  - On stream failure, call `releaseChatReservation` and return the existing classified error to the user.
  - Pass `x-bq-chat-cost` and `x-bq-free-remaining` headers (non-sensitive) so the UI can display state without a second round trip.

### Client UI

- `src/lib/credits-context.tsx`
  - Extend state to expose `freeRemaining`, `freeLimit`, and a `lowCredits` flag.
- `src/components/chat/ChatWindow.tsx`
  - Show a compact free-request counter and a low-credit warning in the chat header.
  - When the user exhausts the 15 free requests, render the existing `OutOfCreditsDialog` with the reason "You used your 15 free requests today. Subscribe to keep chatting."
- `src/components/admin/AdminCredits.tsx`
  - Add a "Chat request tiers" panel under Free limits with editable threshold tokens and credit costs.

### Testing

- Add a lightweight server-function test (`src/lib/credits-chat.test.functions.ts` style) or use `invoke-server-function` to verify:
  - Free requests decrement and reset with a new date key.
  - A failed request does not consume a free request or credits.
  - Provider fallback does not double-charge.
  - Admin tier edits are reflected immediately in the next chat request.

## Out of scope for Phase 1

- Push notifications and in-app notification center (Phase 2).
- Changing Studio feature pricing (already implemented).
- Replacing the existing payment providers or subscription model.

## Acceptance criteria

- A signed-in user can send 15 chat messages per day without spending credits.
- The 16th chat message triggers a clear upgrade prompt if they have no credits, or deducts the correct tiered credits if they do.
- A failed model response never charges the user.
- Actual provider usage is recorded server-side with tokens, model, provider, and timestamp.
- Administrators can edit the daily free limit and tier costs from the existing admin panel.
