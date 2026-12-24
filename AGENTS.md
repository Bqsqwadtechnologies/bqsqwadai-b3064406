<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Android app lives in a separate repo; this repo is website + shared Firebase backend only. Keep /api/native/* and /api/public/catalog endpoints — the app reads the same accounts, credits, plans and history through them.
- Organization AI Studio (live church production) lives in src/lib/live-studio.* + youtube.server.ts + studio-schema.ts, UI in src/components/studio-live/; kept separate from the creative Studio (src/lib/studio.*) so the two never collide.
- YouTube OAuth refresh/access tokens are AES-GCM encrypted with STUDIO_TOKEN_KEY in studioChannels/{orgId}__youtube; tokens never reach the browser.

- Admin Plan Test Mode lives in src/lib/admin-plan-switch.* (flag adminPlanTest/{uid}); every admin all-access bypass must go through adminBypass() so test mode shows real plan behaviour.
- AI features require sign-in: `/api/chat` rejects guests with 401 SIGN_IN_REQUIRED and chat UIs call `promptSignIn()` (src/lib/sign-in-prompt.ts) — keeps pages visible but AI usage tied to an account.
- Admin dashboard password lives in src/lib/admin-passcode.* (hash in config/adminPasscode, unlocks in adminUnlocks/{uid}); `requirePermission()` enforces it so every admin action is locked server-side, not just the UI.
- Business owner AI Studio lives in src/lib/business-ai-studio.* (settings in businessAssistantStudio/{assistantId}, snapshots in businessAssistantVersions); `replyAsAssistant` adds `studioPrompt()` and runs `guardReply()` on every outgoing reply so configuration never leaks. Gated by the `assistant_studio` Business feature.
- Self-connected Studio services (source "self" in studioLiveSessions) bill by the Studio Output page heartbeat (studioOnAir.lastSeenAt) and keep Show Runner state in studioShow/{orgId} — video never relays through our servers, so billing must follow proof the church's encoder is running.
- Usage billing policy lives in config/usageBilling, separate from provider USD rates in tokenPricingRules; measured chat/image usage uses usage-billing.server.ts and plan includedFeatures so percentage changes cannot rewrite provider costs or stack a second feature charge.
- Usage policy defaults and conservative legacy normalization live in usage-billing-policy.ts; explicit saves are marked customized so defaults never replace owner pricing. Token-based calculators call priceProviderTokens; fixed generation rules bypass markup.
- Complete-turn token accounting uses provider-usage.ts to prefer SDK totalUsage and preserve cache-read tokens; last-step usage undercounts tool calls.
- Firestore atomic commits use resource names without an HTTPS prefix and `update` with `currentDocument.exists: false` for new documents; this preserves exclusive reservation/ledger creation using the REST Write schema.
- Every Firestore write to an existing document must carry a field mask (`updateMask.fieldPaths` / `updateMask: { fieldPaths }`); an unmasked `update` replaces the whole document and silently deletes every field the payload omitted.

- Team role ranks and collaborative plan DTOs are shared through the client-safe teams module; server and UI must reuse them to prevent permission and status drift.

- Server records go through `fsFetch` in firebase-admin.server.ts, which picks the store from `DOCUMENT_STORE` + `fs_state()` (firestore | mirror | postgres) via document-store.server.ts; never call Firestore REST elsewhere, and never switch to postgres while any other service still writes to Firestore, or balances split.
