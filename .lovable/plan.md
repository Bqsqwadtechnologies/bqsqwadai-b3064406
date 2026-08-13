# Admin Control Center, Video vs Animation split, one pricing source of truth

## What the audit found

I inspected the live app before proposing anything.

**Admin dashboard today** — `/admin` is one very long page: stat cards, analytics, revenue, announcements, error logs, user table, then 12 lazily-loaded panels stacked underneath (credits, credit control, business, roles, learning, learning studio, life matters, video providers, AI providers, avatar video, audit, monitoring). No categories, no navigation, no search.

**Pricing is currently spread across many files**, each read directly by UI and by the charging code:
- `pricing.ts` — credit packs and subscription plans
- `video-pricing.ts` — video generation credits/second by quality
- `video-edit-pricing.ts` — video editing credits/second
- `animation-catalog.ts` — cartoon 20 credits/second
- `quality-pricing.ts`, `business-catalog.ts`, `learning-catalog.ts`, `companion-catalog.ts`, `solutions-catalog.ts`, `paystack-plans.ts`

Only some of these are admin-editable today: credit/pricing config (`savePricingConfig`), animation config (`saveAnimationConfigFn`), video providers/models, AI models, camera quality. The rest are code constants, so an admin has no real control over them — that is the disconnect you described.

**Video vs Animation** — already two separate systems in code (`/studio` + `video-*` vs `/animation` + `animation-*`), with separate pricing. Good foundation; what is missing is clear labelling ("Video Creator" vs "Animation Studio"), and animation still lacks the layered scene state.

## Plan (phased, nothing existing removed until proven dead)

### Phase 1 — Runtime configuration service (the source of truth)
- New Firestore document set `system_config/*` with sections: `pricing.video`, `pricing.videoEdit`, `pricing.animation`, `pricing.image`, `pricing.voice`, `pricing.creditPacks`, `pricing.subscriptions`, `features`, `providers`, `limits`.
- New `src/lib/system-config.server.ts`: reads config, merges over the existing code constants as *defaults*, short server cache with explicit invalidation on write. Existing constants stay as fallback so nothing breaks if a document is missing.
- New public server fn `getPublicConfiguration()` (safe fields only) and admin `getAdminConfiguration()` / `updateConfiguration()` with Zod validation, optimistic-concurrency `version` field, server timestamp, and an audit record via the existing audit engine.
- Charging code (`studio-actions.server.ts`, `video-edit.server.ts`, `animation.server.ts`, credit engine) reads rates from the config service — never from the request.

### Phase 2 — Wire the public surfaces
- Pricing page, credits page, subscribe page, Studio cost calculators, Animation cost preview all read the active configuration through one `usePublicConfig()` query (with the code constants as instant fallback so first paint is never empty).
- Verify the loop end-to-end: change animation 20 → 25 in admin, confirm admin, pricing page, animation calculator, and the server-side charge all report 25 without a deploy.

### Phase 3 — Admin Control Center reorganisation
- `/admin` becomes a shell with a left category rail + mobile category select, and child routes: Overview, AI Services, Video, Animation, Users, Monetization, Providers, Content, Security, System.
- Existing panels are moved into their categories unchanged (no rewrite, no data loss).
- Admin search box: fuzzy search over a registry of admin sections + settings keys, jumping straight to the section ("Cartoon" → Animation, Cartoon Pricing, Characters, Animation Jobs).
- Save lifecycle on every editable section: `Saving…` → `Saved` only after backend confirmation, `Save failed / Retry` on error, and an `Unsaved changes` bar with Save / Discard.

### Phase 4 — Dead control cleanup
- Build a control inventory: every admin control → the server fn it calls → the production value it affects. Anything with no live consumer is either connected or removed from the UI. Historical transaction/audit records are never touched.

### Phase 5 — Layered, non-destructive animation scenes
- Scene state becomes explicit layers: `background`, `characters` (+ positions), `animations`, `dialogue`, `voice`, `camera`, `music`, `sfx`, `effects`, `timeline`.
- Editing one layer patches only that layer (server-side field-level merge), so changing a background never pauses movement or resets the timeline or scene duration.
- Studio preview keeps the character/animation layer mounted while the background layer swaps.

### Phase 6 — Labelling and QA
- Rename the normal video surface to **Video Creator** (no cartoon-only controls), keep **Animation Studio** for cartoon work, with the workflows you specified.
- Full QA pass: admin change → refresh → public page → studio calculator → real generation → credit deduction, on mobile and desktop; plus a non-admin session confirming configuration writes are rejected server-side.

## Notes
- LANDLY spelling is enforced already and stays.
- Firestore rules stay deny-all for browsers; all config writes go through verified server code.
- Historical payments, credit transactions and audit logs are read-only in this work.

## Scope check
This is a large body of work. Phases 1–2 are the actual fix for "admin changes do nothing"; Phase 3 is the reorganisation; Phase 5 is the animation editing bug. I will do them in that order and report after each phase so you can see it working.
