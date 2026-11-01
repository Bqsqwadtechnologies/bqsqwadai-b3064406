# COMPLETION_AUDIT — Prompts G, H, I vs main (2026-11-01)

**Repos:** `Bqsqwadtechnologies/Bq-sqwad-AI-app-` + `Bqsqwadtechnologies/bqsqwadai-b3064406`  
**Branch:** main only

## Prompt G — Model selector, admin pricing, composer

| Item | Status |
|---|---|
| Catalog types + seed BQ-7-Star / BQ-Codron | Done (website + Worker) |
| `canUseModel` eligibility | Done (shared rule) |
| `GET /api/public/models` | Done |
| ModelSelector UI component | Done website; app composable exists |
| Wire selector under composer ChatWindow / BQSqwadApp | **Partial** — components not fully wired into send path |
| Persist selectedModelKey per conversation | **Partial** |
| Server never swaps model except admin failure fallback | **Partial** — Worker forces allowlist; catalog key→provider mapping needs full chat path |
| Admin OpenAI `/v1/models` table + activate when priced | **Missing / partial** |
| Per-token fields migration (`inputCreditsPerToken` …) | **Partial** — catalog pricing uses per-token strings; legacy metering still per-token floats in `ai-models.server` |
| `+` menu (PlusAttachmentMenu / Sheet) | Components exist; **wire into composer partial** |
| Dictation hold-to-talk state machine | **Unverified** |
| Download conversation PDF/DOCX/MD/TXT | **Unverified** |
| File card message type | Contract documented; **UI/generation path incomplete** |
| Three-dot menu | **Partial / missing** |
| Theme default White (System) | Done website theme-store |
| Tests green (npm / gradle) | **Not run in this agent environment** |

## Prompt H — Onboarding, memory, secret chat, notifications

| Item | Status |
|---|---|
| Onboarding survey UI + contract | Done (website + app foundations) |
| Persist `users/{uid}/profile/onboarding` + memory mirror | **Missing** |
| Launch gate for incomplete onboarding | **Missing** |
| Memory panel pin/delete/forget | Existing panels; **pin/secret rules partial** |
| Secret chat crypto (PBKDF2 600k + AES-GCM) | Foundations done |
| Secret folder UI, biometric, FLAG_SECURE, auto-lock | **Missing** |
| Sign-in consent line + consent version | **Partial** (consent API exists) |
| Notification MessagingStyle + logo | **Missing / needs Part 3 of Prompt I** |
| Monthly campaign + feedback survey | **Missing** |
| Team logos / wallpaper upload | **Missing** |

## Prompt I — Corrections, plan sync, Business AI agents

| Item | Status |
|---|---|
| Default model `gpt-6-luna` (BQ-7-Star) | Website `ai-models.server` + Worker `providers.js` already default luna |
| Codron `gpt-5.6-luna` only when selected | Catalog seeded; Worker allowlist was luna-only → must allow Codron when selected |
| Entitlements multi-plan model | **Added** `entitlements.server.ts` + `/api/native/entitlements` + `me.plans` |
| Route all writers through grantEntitlement | **Not done** |
| App WorkspaceAccessGate consumes new API | **Not done** |
| Business AI customer-care agents / integrations / verification links | **Not started** (major feature) |
| Integration docs `/docs/business-ai/integration` | **Not started** |
| Notification logo MessagingStyle | **Not done** |
| COMPLETION_AUDIT / PLAN_SYNC / BUSINESS_AI_RELEASE_REPORT | This file + PLAN_SYNC written; Business AI report stub |

## Honest blockers

1. No Firebase-signed-in session or device lab in this environment — cannot prove live plan sync, notifications on Android 11–14, or paid billing vectors.
2. ChatWindow.tsx is large; full composer wiring needs careful merge to avoid breaking Lovable preview.
3. Business AI agent platform (2.x) is a multi-day subsystem; scaffolding only is honest progress.
