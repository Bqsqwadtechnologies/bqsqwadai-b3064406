# BQ Sqwad AI — Missing Price Audit

Date: 2026-10-29

This is a **source-code audit only**. It does not read live Firestore pricing documents or test a signed-in production account, so it cannot certify which prices are currently saved in production.

## What the website admin code supports

- `src/components/admin/AdminTokenPricing.tsx` presents editable customer credit rates per individual uncached-input, cached-input, and output token. It converts to the existing shared per-1,000-token storage fields at the UI boundary so Worker billing remains compatible.
- The token-price inputs support seven decimal places (`step=0.0000001`) and pass the cached-input rate through the save request.
- The same panel supports fixed and per-unit generation prices in credits.
- The server writes token rules to `tokenPricingRules` and generation rules to `generationCostRules`.
- Main chat is pinned in code to `gpt-6-luna`. This source review cannot verify the live API key, project allowlist, or a successful production response.

## Production values that still need live verification

| Item | What to verify in the website admin dashboard |
|---|---|
| OpenAI main chat | An active `openai` rule for `gpt-6-luna` (or an intentional `*` wildcard), with the intended input, cached-input, and output credit rates |
| New model price | Confirm the rate is saved, active, and matches the provider/model names reported by the request path |
| Image generation | Active credit price for the exact image-generation operation and any required token/model rules |
| Video generation | Active credit price per configured unit for each enabled video model |
| Voice, camera and transcription | Configure active `live.voice`, `live.camera`, and `speech.transcribe` generation rules in credits; USD connection rates are private telemetry only |
| Zero-price entries | Check that any zero rate is intentional; the UI permits zero and must not silently substitute a different price |
| Provider spend telemetry | If USD provider-rate metadata is absent, the website's private estimated provider-cost figure may be zero even while the external API provider bills real usage |

## Important code finding

The synthetic default token-price fallback has been removed from `src/lib/token-pricing.server.ts`. A provider/model request now requires an active rule with explicit uncached-input, cached-input, and output credit rates. Chat checks this before calling the provider and returns a configuration error instead of generating unpriced API spend.

## Usage and spend safety changes in this audit

- Main-chat input limits are clamped to 8,000 estimated tokens and output to 512 tokens per model step, including when legacy configuration contains larger values.
- The website admin UI uses **Token & generation costs** for token rates and fixed/per-unit generation prices. Voice/camera/transcription credit rules are now editable there, and the website duration-pricing helper reads those rules; active production call sites and Android realtime duration settlement still need end-to-end verification. Private USD provider rates remain telemetry only.
- Signed-in admin chat now creates a zero-credit reservation under the existing admin-bypass rules so provider token usage can be recorded. Plan Test Mode still follows the ordinary preflight path.
- First-time profile synchronization is awaited before reservation, preventing the prior fire-and-forget race with a new user's first chat request.

## Not verified

- Live Firestore pricing records and admin privileges.
- The actual API provider/model behind the reported 104,105-token / $1.31 event; repository code cannot inspect the provider account usage dashboard.
- Runtime response, signed-in first-chat flow, production provider usage records, and deployed-site build.
- App/Worker consumption of the same canonical settings; this document records the intended contract, not proof of a live cross-platform request.

