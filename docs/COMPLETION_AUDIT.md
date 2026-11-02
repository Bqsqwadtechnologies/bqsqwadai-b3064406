# COMPLETION_AUDIT — Phase 0.2 / 0.3 / 0.4 status

## Phase 0.2 model eligibility — 2026-11-02 (source review only)
- Website `/api/chat` already calls `canUseModel` before `streamText`.
- Evidence: `src/routes/api/chat.ts` resolves catalog entry, checks `status === "active"`, maps `bq-codron` → `gpt-5.6-luna` and `bq-7-star` → `gpt-6-luna`, and rejects with `model_unavailable` / `purchased_credits_required` / `out_of_credits`.
- `hasPurchasedCredits` is `balance.permanent + balance.subscription > 0` (daily free credit excluded).
- Credit reservation uses `purchasedOnly: modelKey === "bq-codron"` via `reserveChatCredits`.
- BQ-Codron disables Gemini fallback substitution.
- Worker parity confirmed in `Bq-sqwad-AI-app-` (`enforceChatModelEligibility` on `ai()` and `stream()`).
- Existing unit coverage in `src/lib/ai-models.server.test.ts` exercises `canUseModel` cases but was not executed in this session.
- Status: DONE in source, NOT verified by website build, Vitest, or authenticated chat requests. No code change was required for Phase 0.2 on the website.

## Phase 0.3 vault, expiry and secrets — 2026-11-02 (source review only)
- Website Firestore rules deny all direct client reads/writes (`match /{document=**}` allow false), so vault documents are not client-readable from the website app.
- Business vault write path lives on the Worker (`business-vault-native.js` + Business AI routes in `Bq-sqwad-AI-app-`); website does not expose a client vault reader.
- Status: DONE in source for client-deny posture, NOT verified by rules deploy or authenticated client-token proof in this session.

## Phase 0.4 model rule audit — 2026-11-02 (source review only)
- `src/lib/ai-models.server.ts` defaults: `openaiDefaultModel` / `openaiStrongModel` / `openaiExtremeModel` are all `gpt-6-luna`; `normalise()` forces those three fields to `gpt-6-luna` even if Firestore still stores legacy values.
- `gatewayChatModel` rejects any stored `openai/gpt-5.6-*` and replaces it with the default gateway model (Codron is selected only via explicit `modelKey`).
- `src/lib/ai-gateway.server.ts` gateway pool primary is `openai/gpt-6-luna`; no `gpt-5.6` entry in the fallback pool.
- `src/routes/api/chat.ts` and `src/lib/main-chat.server.ts`: only `gpt-5.6-luna` when `modelKey === "bq-codron"`, otherwise `gpt-6-luna`.
- `src/lib/ai-model-catalog.ts` seed: BQ-7-Star → `gpt-6-luna`; BQ-Codron → `gpt-5.6-luna`.
- Historical `.lovable/plan/*` notes still mention older model names; those are planning docs only and are not runtime routes.
- Status: DONE in source, NOT verified by website build, Vitest, or live provider calls. No code change required.

## Prior long-form audit
- The previous full website `docs/COMPLETION_AUDIT.md` remains in git history on `main` (last full body before the Phase 0 notes was at `a4f083f77466728417340d36af33f0eff19c0663`).
