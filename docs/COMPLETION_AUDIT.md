# COMPLETION_AUDIT — website main (2026-11-01)

## On main
- Entitlements: `entitlements.server.ts`, `GET /api/native/entitlements`, `me.plans`
- Onboarding: `onboarding.server.ts`, `GET/POST /api/native/onboarding`
- Composer: `ChatComposerExtras`, `ChatWindow` with `modelKey` + model/plus UI
- Business: `BusinessPlanCards.tsx`, `business-ai.server.ts` (agent scaffold + `mirrorBusinessEntitlement`)
- Admin plan switch grants multi-plan entitlements

## Sync with Android app
- Same Firebase project
- Plans via entitlements API
- Models via `/api/public/models`
- Onboarding via `/api/native/onboarding`

## App status
Owner restored full `BQSqwadApp.kt` on app `main` (commit “Update bq sqwad AP kt”). Supporting clients/components are on app main.

## Open
- Full Business AI product runtime
- Optional 5 composer wiring edits inside app `BQSqwadApp.kt` (documented in app `docs/COMPLETION_AUDIT.md`)
- CI tests not run here

**Ready for next prompt.**
