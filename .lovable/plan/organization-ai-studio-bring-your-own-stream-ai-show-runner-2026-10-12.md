# Organization AI Studio: "Bring your own stream" + AI Show Runner

## Goal
Churches connect the Studio to their own streaming setup (OBS/vMix, a multi-streaming service like Restream/StreamYard/Castr, or a hardware encoder that sends to many platforms at once). BQ Sqwad AI does not push the video itself — it **produces and runs the show** (graphics, verses, captions, lower thirds, run order) from start to finish without stopping. YouTube sign-in stays in place but is no longer required.

## How it works
```text
Cameras -> Church's encoder / OBS / multistream device -> Facebook, YouTube, TikTok...
                    ^ adds "Studio Output" page as a browser source
BQ Sqwad AI Studio -> drives that page live (graphics, verses, captions, scenes)
```

## What gets built
1. **Outputs tab (replaces "YouTube required")**
   - Add destinations by hand: name, platform (Facebook, YouTube, TikTok, Instagram, X, Restream, Castr, hardware encoder, Other), optional watch link. Saved per organization; nothing is sent from our servers.
   - Step-by-step connect guides for OBS, vMix, Restream and hardware encoders, with a one-click copy of the **Studio Output link** (the existing on-air display page, upgraded) to add as a browser source.
   - "Connected" check: the Output page reports a heartbeat, so the Studio shows a green light when the encoder actually has it open.

2. **Service sessions without YouTube**
   - New "Start service / End service" for self-connected setups. Pre-stream check covers: output page connected, balance, run order loaded, cameras listed.
   - Per-minute PAYG billing uses the session heartbeat instead of YouTube status: billing stops automatically if the output page stops reporting for 3 minutes, or when the service ends. Same prices, test mode, low-balance alerts and audit log as today.

3. **AI Show Runner (runs until the service ends)**
   - Run-of-show builder: ordered segments (Welcome, Worship, Announcements, Sermon, Offering, Closing) each with duration, lower third, background, saved items.
   - Auto mode: AI advances segments on time, shows verses it hears in live captions, puts the speaker's lower third up, shows key points during the sermon; operator can pause, skip or override anytime.
   - Never-stop safeguards: state saved on the server every few seconds; if the operator's tab reloads or the Output page reconnects, it resumes exactly where it was. Failed AI calls retry and fall back to the last good graphic instead of going blank.
   - Live activity log of every action the AI took.

4. **Output page upgrade**
   - Smooth transitions, full-screen verse slides, caption bar, countdown/holding slide, scene switching driven by the Show Runner; transparent background for overlays.

5. **Check every existing Studio feature still works**
   - Walk through Live, Lower thirds, Saved content, Program, Media, Cameras, Channels, Schedule, Analytics, Billing, Settings, watch page and display page; fix anything broken. Analytics also counts self-connected services.

## Not included
- Our servers relaying video to platforms (not possible on this hosting; the church's encoder or multistream service does that).
- New YouTube sign-in work (left as is).

## Technical details
- Schema: `outputs[]` and `runOfShow[]` added to `StudioWorkspace` in studio-schema.ts; sessions in `studioLiveSessions/{orgId}__{sessionId}` with `source: "self"`.
- New server fns in live-studio.functions.ts: `startSelfSession`, `endSelfSession`, `heartbeatOutput` (public via display key), `chargeSelfSession` (bills by last heartbeat), `saveShowState`/`getShowState`.
- `chargeLiveElapsed` branches on session source; YouTube path unchanged.
- Show Runner logic in a new `src/components/studio-live/ShowRunner.tsx`; display page `studio-display.$orgId.tsx` polls show state and sends heartbeats.
- New admin PAYG rate not needed; reuses `streaming_hour`.
