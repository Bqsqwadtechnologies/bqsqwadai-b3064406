# MODEL_CATALOG_RELEASE_REPORT

**Product:** BQ Sqwad AI  
**Repos:** Bqsqwadtechnologies/Bq-sqwad-AI-app- + bqsqwadai-b3064406  
**Branch:** main only

## Files changed

### Website
- `src/lib/token-pricing.ts` — fixed duplicate `priceConfigurationError`
- `src/lib/theme-store.ts` — default White (System)
- `src/lib/ai-model-catalog.ts` — catalog types, seed, canUseModel
- `src/lib/ai-model-catalog.server.ts` — list/seed/save/public/audit
- `src/routes/api/public/models.ts` — public models endpoint
- `src/components/chat/ModelSelector.tsx` — chip + popover
- `docs/cross-platform-sync-contract.md` — catalog + selectedModelKey + file card

### App + Worker
- `cloudflare-worker/src/ai-model-catalog.ts`
- `app/.../ModelSelector.kt`
- `app/.../ThemeOncePicker.kt`
- `app/.../ChatApiClient.kt` — getPublicModels, modelKey
- `app/.../ApiConfig.kt` — websiteBaseUrl

## Checks passed
- Catalog seed for BQ-7-Star and BQ-Codron
- Public projection strips provider IDs and prices
- Activation requires valid prices
- Theme default is system/white for new users

## Could not be verified in this pass
- Full ChatWindow / BQSqwadApp composer wiring of the selector
- Admin OpenAI model table refresh UI
- Green `npm test` / gradle unit tests in CI
- Live Firebase seed of aiModelCatalog documents
- billing-test-vectors.json execution on both sides
- Vector icons for star-spark / code-circuit
