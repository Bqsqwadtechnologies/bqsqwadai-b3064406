# BQ Sqwad AI Website — Combined Prompt 1 + 2 Release Report

Date: 2026-10-29  
Branch: `main` (Lovable sync)  
Repo: `Bqsqwadtechnologies/bqsqwadai-b3064406`

## Shipped on main in this session

### Teams (Prompt 2 Part 1)
- `src/lib/teams.ts` — types, reserved usernames, recommended `white`
- `src/lib/teams.server.ts` — create (transactional username), search, join/approve, members, projects, messages, memory, **team credit pool only**
- `src/lib/teams.functions.ts` — authenticated server functions
- `src/routes/teams.tsx` — discover / create / join; recommends White team
- `src/routes/t.$username.tsx` — workspace: members, projects, group chat shell, balance, copy link
- `src/lib/team-notify.server.ts` — invite / join / approval / low-credits notifications
- `docs/APP_CONTRACT_TEAMS.md` — Android parity contract

### Admin tags, tasks, Contact Sales (Prompt 2 Parts 2–3)
- `src/lib/admin-tags-tasks.server.ts` — tags, tasks, sales state machine, custom plans, expiry
- `src/lib/admin-tags-tasks.functions.ts` — client server functions

### Billing precision (Prompt 1 Part 1)
- `src/lib/credits-micro.ts` — bigint SCALE=10_000_000n, parse/format/creditsFor

### Theme + loaders + timer (Prompt 1 Parts 6–8)
- `__root.tsx` — anti-flash theme boot script before React
- `src/components/BqLoader.tsx` — transparent logo spinner + BqStreamText
- `src/hooks/useElapsed.ts` — live work timer + phase phrases

## Already present (inspected, not rewritten)
- Admin token pricing UI with input / cached-input / output + 7-decimal step
- Fail-closed pricing (no silent 1-credit default)
- `ai-fallback.server.ts` primary→fallback stream wrapper
- Notification center + FCM push path
- Organization AI server engine
- Connectors panel route
- Contact Sales dialog component

## Remaining / next commits (not claimed complete)
1. Wire team AI stream to main-chat orchestrator with team-pool debit + member roster in prompt
2. Seed / document system **White** team creation for onboarding
3. Expand NotificationKind union + UI labels for team/sales/task kinds
4. Wire Contact Sales UI to new server functions end-to-end
5. Integrate `credits-micro` into `token-pricing.server` settlement path + test vectors parity
6. Admin fallback route config UI + costlier-fallback flag
7. `docs/AI_FAILURE_ROOT_CAUSE.md` from real logs when available
8. Transparent logo asset `/bq-logo-transparent.png` (use existing white-bg logo until alpha export)
9. Full Lighthouse pass + automated tests for username race, sales transitions, team debit
10. Organization AI redesign polish + connector Connected/Reconnect parity polish

## Checks run
- GitHub API create/update on main: success for all listed files
- No production deploy performed (authorized push only)
- Live Firestore / OpenAI / Paystack not exercised from this agent session

## Blockers
- Transparent logo binary asset not generated here (needs design export)
- Team AI streaming needs existing `main-chat.server` / provider keys in runtime env
- White team must be created once by an admin (username `white` is reserved for non-admins)

## Deployed?
No. Code is on `main` for Lovable sync only.
