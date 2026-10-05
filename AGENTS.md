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
