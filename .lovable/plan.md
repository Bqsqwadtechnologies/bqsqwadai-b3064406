# Website bug fixes + full UI/UX redesign — BQ Sqwad AI

Website only. No Android files are touched or built. Colours, theme, logo, brand name, features and all copy stay exactly as they are.

## Part A — Critical fixes first (website side of the reported bugs)
1. **Unpublish really hides legal pages** — a hidden document returns "not available" on its public page and is left out of the public legal API (single and list), instead of serving the full text.
2. **Organization AI unlocked** — new organizations automatically get the admin-selected default plan; admin can assign or change an organization's plan from the Organization plans screen (already in the admin menu). Owners no longer see "This organization has no plan yet".
3. **Organization page reachable** — confirm the links in the top menu, footer, app menu and sitemap (added earlier) show on desktop and mobile.
4. **Chat never freezes on everyday words** — typed messages go straight to the AI. Phone-style commands only run through a deliberate command action, not a silent check before every send.
5. **Voice never goes silent** — the browser's backup voice waits until it is ready before speaking when the cloud voice fails.
6. **Automatic Gemini backup** — whenever the OpenAI call fails (error, outage, timeout before any reply), the same request is answered by Gemini, in main chat, voice, Business AI and Organization AI. Users see the answer, not an error.

Android items (launcher screen, placeholder business page) are skipped — the app is outside this website work.

## Part B — Full redesign (structure, spacing, type), every page
- **Shared foundation:** one type scale (larger body text, clear headings), one spacing scale, page container widths, and standard card/section/form patterns applied everywhere.
- **Public pages:** home, features, pricing, business, organization, about, contact, legal pages — clear hierarchy, nothing cramped or cut off, clean on phone, tablet and desktop.
- **Admin dashboard:** grouped left navigation (Overview, Users & access, Pricing & credits, AI & models, Business & organizations, Content & legal, System), searchable, collapsible on mobile; each panel with a consistent header and grouped cards.
- **Settings:** options arranged into clear groups (Account, Appearance, Voice, Privacy, Notifications, Billing) with even spacing and labels.
- **App screens:** chat, dashboard, business, organization, studio and the rest get the same spacing and type rules.

## Order and checks
Part A first, each fix checked in the preview; then Part B page group by page group, checked at phone and desktop sizes. This is a large job and will take several messages.
