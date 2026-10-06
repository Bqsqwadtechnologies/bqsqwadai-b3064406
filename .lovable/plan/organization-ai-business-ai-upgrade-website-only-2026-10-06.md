# Organization AI + Business AI Upgrade (website only)

Improve what already exists. No new "UBA AI" product — UBA's assistant is only a reference for service flows (account opening, requests, verification). Every value (prices, limits, names, tones) comes from admin settings.

## What already exists (will be improved, not re-created)
- Business assistants with brand voice, knowledge, guided service flows and requests
- Organization AI workspace, assistant, roles, knowledge, Smart Highlight
- Organization AI Studio: live streaming to YouTube, lower thirds, pay-as-you-go billing, deposits
- Admin: Studio limits/add-ons, PAYG prices, token pricing, generation pricing, Plan Test Mode

## 1. AI Studio for business owners (Professional plan and above)
Extend the existing assistant editor into one "AI Studio" page with tabs:
- **Design:** name, avatar upload, tone, personality, greeting, languages, reply length
- **Train:** knowledge (text, documents, FAQs), reply rules, things it must never say; shows indexing status
- **Preview:** a live test chat that uses the saved settings
- **Versions:** each save is a version; restore an earlier one, or reset to defaults
- Protection: the system prompt forbids revealing settings, rules, other customers' details or internal notes; replies are checked server-side for leaked setting text before sending
- Gated by plan entitlement (admin decides which plans get it)

## 2. Admin Test Center
New admin section that runs real checks and shows pass/fail with time and error text:
- Chat test per assistant type (business, restaurant/service flows, organization)
- Channel checks (WhatsApp, Telegram, web widget, YouTube connection): token valid, webhook reachable
- Test live stream: creates a private YouTube test broadcast, confirms stream health, ends it; runs in admin Test Mode, so it isn't charged
- History of past runs

## 3. Organization AI Studio upgrade
- **Faster start:** prepare the broadcast and stream key ahead of time ("Prepare" step), start polling right away, and show a step-by-step loading status (Connecting -> Encoder receiving -> Testing -> Live)
- **Pre-stream check:** balance, YouTube connection, encoder signal, bitrate, camera/mic, and scheduled title, shown as a checklist before Go Live
- **New features:**
  - Live captions shown on the display overlay (speech to text), with automatic Bible-verse detection and one-click verse display
  - Service scheduling: upcoming services calendar, reminders, auto-prepare before start time
  - Stream analytics: viewers over time, peak viewers, duration, cost per service
  - Stream health panel: live bitrate/health per connected platform, with alerts
  - AI after-service summary and highlights
- Billing keeps the existing per-minute charge with YouTube status check; adds a server-side meter so charges continue correctly even if the tab is closed

## 4. Admin pricing
- One "Feature & add-on prices" table in admin listing every chargeable feature (captions per minute, verse lookups, summaries, scheduling, Test Center live tests, AI Studio training) and every add-on
- All screens read prices live from this config; no prices in code

## 5. Marketing polish
- Redesign the Business and Organization landing and dashboard screens: clear headline, feature cards, screenshots, consistent spacing on phone and desktop, black background and the existing logo unchanged

## Technical details
- Extend `business-assistant.server.ts` profile with design/training/version fields; versions stored in Firestore subcollection; leak filter on outgoing text
- New `admin-test-center.server.ts` + functions + `AdminTestCenter.tsx`; results in `adminTestRuns`
- `live-studio.*`: prepare/preflight functions, captions via existing transcription, verse detection, schedule collection, analytics snapshots from the YouTube API; `studio-live-meter` cron performs server-side billing
- Pricing keys added to existing PAYG/generation pricing config; UI reads through existing config functions
- Record decisions in AGENTS.md

## Order
1. Pricing keys + Studio prestream/fast start  2. Business AI Studio  3. New Studio features  4. Test Center  5. UI polish  6. Final report
