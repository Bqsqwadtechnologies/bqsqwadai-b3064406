---
name: Referral program rules
description: BQ referral points, levels, leaderboards, tasks, rewards and the five unlabeled official automated accounts
type: feature
---
Referral program (server-authoritative, `src/lib/referral-program*.ts`):

- Codes are `BQ-XXXXXX`, permanent, unique; invite links are `https://bqsqwadai.com/ref/<CODE>`.
- Default points: join = 5 referrer / 5 invited; verified subscription = 50 / 50 (per-plan overrides allowed); milestone = 500 points at 100 subscribed referrals.
- Points are idempotent: every award is keyed (`join_*`, `sub_*`, `task_*`, `milestone_*`) so webhook replays cannot pay twice.
- Daily/weekly/monthly points reset per period; all-time points never reset. Archived snapshots live in `referralPeriods`.
- Reward types: credits (auto-settled into the credit ledger), cash, tokens, tickets, airtime (recorded pending for admin payout). Tokens are off until an admin enables them.
- Five official automated accounts (Bangladesh, USA, India, Nigeria, Argentina) are stored as `accountType: "OFFICIAL_AUTOMATED"`. **They carry NO public label** — `showOfficialLabel` defaults to false by user instruction. The marker is only visible to admins.
- Admin actions (point adjustments, rewards, blocks) require a reason and are written to the append-only audit log.