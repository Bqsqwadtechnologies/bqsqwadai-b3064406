# BQ Sqwad AI — Feature inventory, security, unfinished work

Generated 2026-10-29 from website `main` + Android contract docs.

---

## A. Unfinished / partial on website `main`

| Item | Status |
|------|--------|
| Team AI opt-in (Ask AI / @ai only) | **Done** |
| Team pool billing | **Done** |
| Member opt-in personal credit contribution | **Server done** — wire UI toggle on team settings |
| Leave team + ownership transfer | **Server done** — wire UI buttons |
| Admin broadcast + acknowledge gate | **Server done** — wire admin form + chat blocking overlay |
| Credit reload banner (GMT+1 midnight) | **Component done** — mount above main chat composer |
| Seed White team | Helper ready — admin must run once |
| Transparent logo asset | Missing binary `/bq-logo-transparent.png` |
| Full team AI streaming (token stream UI) | Uses generateText; stream UX still optional |
| Contact Sales pipeline UI for admins | Server + submit done; admin pipeline board thin |
| `credits-micro` in every settlement path | Module exists; not every caller migrated |
| Lighthouse 90+/95+ measured | Not run on production URL |
| Android `/native/team/*` parity | Contract written; app repo not edited |

---

## B. Features already in the product (website +/or app)

### Core AI
- Main chat (streaming, attachments, sources)
- Live voice, live camera
- Image / video generation & edit paths
- Translator, Learning, Companion, Frontier, TruthGuard, Life Mathis
- Organization AI + Studio
- Business Plan + Contact Sales
- Connectors (Drive, Calendar, Gmail, GitHub, OneDrive, Outlook, Dropbox, Notion, Slack, Trello, Linear, Docs, Sheets, Meet, Figma, Jira, Airtable) with read_only / full_access

### Credits & monetization
- Permanent and subscription balances, plus a one-time 2-credit welcome grant for eligible new accounts
- Recurring daily free-credit bucket retired; legacy Firestore values are zeroed on balance access
- Admin token rates (input / cached / output) with 7-decimal step
- Generation operation prices (web search, research, live voice/camera, transcription)
- Paystack (web) + Google Play (Android) — IDs immutable
- Fail-closed missing prices
- OpenAI → Gemini sticky fallback

### Teams (new on website main)
- Create public/private team, unique username `/t/{username}`
- Join / approve / search / recommend White
- Projects, messages, memory, team credit pool
- Ask AI only when requested; member chat free
- Member contribute-credits consent (server)

### Account & safety
- Firebase Auth, server-only Firestore (client deny-all rules)
- Notifications + FCM push
- Consent / privacy / terms / cookie banner
- Admin dashboard (pricing, models, sales routing, orgs)

---

## C. Security posture (both surfaces)

| Control | Notes |
|---------|--------|
| No direct client Firestore writes | Global deny in `firestore.rules` |
| ID token verification on every server function | `verifyIdToken` |
| Credits only moved server-side | `spendCredits` / team pool atomic updates |
| Provider API keys server-only | OpenAI / Gemini / Composio |
| Connector OAuth via Worker | Trusted redirect validation |
| Admin allow-list by email | `ADMIN_EMAILS` |
| Immutable payment product IDs | Paystack + Play |
| Storage UID-scoped paths | Upload limits enforced |

Gaps to tighten next: broadcast fan-out scale, team membership index for large lists, rate limits on team Ask AI.

---

## D. Recommended next integrations (app + website)

1. **Team settings UI** — leave team, contribute credits toggle (min / daily max), approve pending members  
2. **Admin broadcast UI** + **BlockingBroadcastGate** on chat until acknowledged  
3. **Mount CreditReloadBanner** above main chat + team composer when total = 0  
4. **Admin sales pipeline board** (submitted → … → expired)  
5. **Native team routes** on Android Worker matching `APP_CONTRACT_TEAMS.md`  
6. **Streaming team AI** (optional UX) using same settlement  
7. **Realtime message listeners** for team rooms (currently refresh-on-action)  
8. **Invite by email** + deep link accept flow  
9. **Per-feature admin prices** already exist — ensure Android always reads website config cache  
10. **Security**: per-team rate limits, audit log for contribute-credit spends  

---

## E. Admin pricing note

Website admin already edits token and generation prices live in Firestore (`tokenPricingRules`, `generationCostRules`, `config/pricing`). Worker caches ~60s. Setting chat-related generation or token rates to `0` (with up to 7 decimal places in the form, extendable to 8) makes that operation free for customers. No second website is required — one admin dashboard drives both clients when they read the same config documents.
