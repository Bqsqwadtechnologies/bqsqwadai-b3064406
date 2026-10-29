# BQ Sqwad AI Website — Combined Prompt 1 + 2 Release Report

Date: 2026-10-29  
Branch: `main` only (no feature branches, no local workspace deliverables)  
Repo: `Bqsqwadtechnologies/bqsqwadai-b3064406`

## Commits on main this session (high level)

### Teams
- `src/lib/teams.ts`, `teams.server.ts`, `teams.functions.ts`
- `src/routes/teams.tsx`, `src/routes/t.$username.tsx`
- `src/lib/team-ai.server.ts`, `team-notify.server.ts`, `seed-white-team.server.ts`
- `docs/APP_CONTRACT_TEAMS.md`
- Navbar **Teams** link

### Tags / tasks / Contact Sales
- `src/lib/admin-tags-tasks.server.ts`, `admin-tags-tasks.functions.ts`
- `ContactSalesDialog` also creates `salesRequests` + admin task when signed in

### Prompt 1 support
- `src/lib/credits-micro.ts` (bigint 7-decimal math)
- Theme anti-flash script in `__root.tsx`
- `BqLoader` / `BqStreamText`, `useElapsed`
- Fixed duplicate `priceConfigurationError` in `token-pricing.server.ts`
- `docs/AI_FAILURE_ROOT_CAUSE.md`

### Connectors
- Existing panel already supports Connected + account name + Refresh + access mode (read_only / full_access) via Worker routes — left intact

## Product rules encoded

- Unique team username → `/t/{username}`
- Public join immediate; private = pending approval
- Team AI never uses personal / free credits
- Zero team balance → explicit message + low-credits notify to admins
- Recommended team username: `white` (admin seed helper)
- Sales pipeline: submitted → assigned → negotiating → agreed → active → expired|cancelled
- Custom plan expiry enforced in `expireCustomPlans` + entitlement time check helper

## Not claimed complete / still needs runtime

1. Live stream of team AI through main-chat orchestrator with production keys
2. Admin clicks “seed White team” once in production
3. Transparent logo PNG at `/bq-logo-transparent.png`
4. Drop `credits-micro` into every settlement path + full test-vector suite in CI
5. Lighthouse 90+/95+ measured on production URL
6. Android Worker `/native/team/*` parity (contract written; app repo not edited here)

## Deployed?

No production publish from this agent. All work is commits on `main` for Lovable sync.
