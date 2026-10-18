# Organization AI Studio (Live Church Production) — Phases 1–3

Your brief asks for one phase at a time, with a sketch of each screen before it's built. This plan covers the first three phases. The later phases (multi-platform, switching, live AI, auto-editing, TV, program tools, reliability) come after this, one at a time.

## What already exists (and will be reused)

- The Organization AI workspace (/organization): organizations, members, roles, knowledge, the assistant, plans and plan assignment.
- Admin → Organization plans and Token & generation pricing.
- Sign-in, the audit log, and one shared Firebase backend (the Android app sees the same data).
- Saved secrets: YOUTUBE_CLIENT_ID and YouTube_client_secret.

## Phase 1 — Studio workspace

New page: /organization/studio. It opens only for organizations whose plan includes the Studio feature. Otherwise it shows a friendly "Coming soon".

```text
+-----------+--------------------------------------+
| Live      |  [Org logo] Grace Chapel   ● Offline |
| Program   |--------------------------------------|
| Media     |  Program (live preview)  | Checklist |
| Cameras   |  [ YouTube embed ]       | ✔ Channel |
| Channels  |                          | ✖ Stream  |
| Lower 3rds|--------------------------------------|
| Schedule  |  Upcoming services / broadcasts      |
| Analytics |                                      |
| Settings  |                                      |
+-----------+--------------------------------------+
On a phone, the left menu becomes a menu at the top.
```

- Studio roles are added on top of the existing organization roles: Organization Owner, Studio Operator and Viewer. Super Admin comes from the existing admin roles.
- Each workspace has a logo, name, members, channels, saved content, and a live storage usage bar.
- Sections that later phases fill in say "Available in a later phase". Nothing fake is shown.

## Phase 2 — Admin pricing and activation

Admin → Organization plans gets a "Studio" group on each plan:

- limits for channels, cameras, streaming hours, storage and AI features
- a switch for each feature
Admin also gets a new Studio add-ons panel for extra storage, channels and cameras: create, edit, delete, set price and currency, activate or deactivate. Every change is written to the audit log and takes effect at once, without republishing. No prices live in the code.

## Phase 3 — YouTube live (first channel)

- "Connect YouTube channel" goes through Google sign-in with the youtube.force-ssl permission. Tokens are stored encrypted on the server and refreshed automatically. Disconnect also cancels Google's access.
- From the studio you can:
  - create a broadcast (title, description, privacy, scheduled start, thumbnail)
  - create and bind a stream, then show the stream key and server URL (RTMP) to paste into OBS or your encoder
  - go live and end the stream
  - see live status and stream health (connection state and warnings), with automatic refresh
- If the YouTube quota runs out, the studio waits and retries, and tells you plainly what happened.
- Google redirect URI: [https://bqsqwadai.com/api/public/youtube/callback](https://bqsqwadai.com/api/public/youtube/callback). Add the preview address too if you want to test there.

## Honest limits

- The picture is mixed and sent to YouTube by your encoder software (OBS, vMix, or a hardware encoder), not by the website. A real mixing server (Phase 5) needs separate streaming hosting, which will be raised when we get there.
- The YouTube API does not report dropped frames directly. It reports health status and issues, and those are what will be shown.

## Technical details

- New files: src/lib/studio-schema.ts, studio.server.ts, studio.functions.ts, youtube.server.ts (OAuth, AES-GCM token encryption using a generated STUDIO_TOKEN_KEY secret, Live Streaming API calls), and src/routes/api/public/youtube/callback.ts (signed state check).
- New studio screens under src/components/studio-live/, plus the route src/routes/organization.studio.tsx. Because /organization then becomes a parent page, its current content moves to organization.index.tsx.
- New Firestore collections: studioWorkspaces, studioChannels (encrypted tokens), studioBroadcasts, studioAddons. Every read is scoped to the organization, reusing requireMembership.
- New feature IDs in ORG_FEATURES: studio.live, studio.youtube, studio.lowerThirds, and so on.
- Please make it professional do everything phase now make sure you use your intelligence to Add feutures and settings making it more advanced 