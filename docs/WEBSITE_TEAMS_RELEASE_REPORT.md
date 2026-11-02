# BQ Sqwad AI Website — Combined Prompt 1 + 2 Release Report

Date: 2026-10-29  
Branch: **`main` only**  
Repo: `Bqsqwadtechnologies/bqsqwadai-b3064406`

## Team AI rule (confirmed in code)

- **Member ↔ member chat:** stored only. No model call. The sender pays the platform-configured per-message price from their personal balance.
- **Ask AI** button or `@ai` / `@bq` mention: model runs, reply posted, **team credit pool** debited from measured tokens.
- Zero team balance → explicit message; personal credits are never used.

## Files on main (this delivery)

### Teams
- `src/lib/teams.ts`, `teams.server.ts`, `teams.functions.ts`
- `src/lib/team-ai.server.ts` (opt-in AI + settlement)
- `src/lib/team-notify.server.ts`, `seed-white-team.server.ts`
- `src/routes/teams.tsx`, `src/routes/t.$username.tsx`
- Navbar + AppMenu Teams / Tasks links
- `docs/APP_CONTRACT_TEAMS.md`

### Tags / tasks / sales
- `src/lib/admin-tags-tasks.server.ts`, `admin-tags-tasks.functions.ts`
- `src/routes/tasks.tsx`
- Contact Sales dialog → pipeline + existing lead path

### Prompt 1 support
- `src/lib/credits-micro.ts`
- Theme anti-flash in `__root.tsx`
- `BqLoader` / `BqStreamText`, `useElapsed`
- Token pricing duplicate-key fix
- Expanded notification kinds + UI labels
- `docs/AI_FAILURE_ROOT_CAUSE.md`

## Connectors / Organization

Existing Connectors panel already implements Connected, account name, Refresh, and read_only / full_access via Worker. Organization AI server engine was already present; not rewritten.

## Owner actions after Lovable sync

1. As admin, call `teamSeedWhite` once to create the public **White** team.
2. Top up `teamCreditPools` for teams that should use AI.
3. Confirm OpenAI (and optional Gemini) keys in production secrets for team Ask AI.
4. Optional: add transparent logo at `/public/bq-logo-transparent.png`.

## Deployed?

No. Commits are on `main` for Lovable sync only.
