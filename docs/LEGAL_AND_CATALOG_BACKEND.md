# Legal, consent and shared catalogue — backend reference

Production notes for the admin-controlled legal system and the shared plan /
integration catalogue. No manual migration or deployment step is required: every
document is created on first read from the seed content in
`src/lib/legal-content.ts`.

## Firestore documents

| Path | Purpose | Written by |
| --- | --- | --- |
| `config/legalDocs/{slug}` | The published document users and other clients see | `publishLegalDraft`, `setLegalPublished` |
| `config/legalDrafts/{slug}` | Administrator working copy — never public | `saveLegalDraft`, `restoreLegalVersion` |
| `legalVersions/{slug}__{version}` | Immutable snapshot taken on every publish | `publishLegalDraft` |

`slug` is one of: `privacy-policy`, `terms`, `refund-policy`, `ai-usage`,
`community-guidelines`, `copyright`, `delete-account`.

All three collections are written only through the Firebase Admin SDK on the
server, so no client security rule grants access to them.

## Server modules

- `src/lib/legal-content.ts` — client-safe types, slugs, labels and the seed
  content. Section bodies use a safe markup subset (paragraphs, `- ` bullets,
  `1. ` numbered lists, `**bold**`, `[label](url)`); nothing is rendered as HTML.
- `src/lib/legal.server.ts` — read/write/publish/version store.
- `src/lib/legal.functions.ts` — the API. Public: `getLegalDocument`,
  `getLegalDocuments`. Administrator: `getLegalAdminState`, `saveLegalDraftFn`,
  `publishLegalDraftFn`, `setLegalPublishedFn`, `restoreLegalVersionFn` — each
  one calls `requirePermission(idToken, "system.manage", callerIp())` before
  doing anything, and writes to the existing audit log
  (`legal.draft.save`, `legal.publish`, `legal.published`, `legal.unpublished`,
  `legal.version.restore`).

## Public surfaces

- `/privacy-policy`, `/terms`, `/refund-policy`, `/ai-usage`,
  `/community-guidelines`, `/copyright`, `/delete-account` each load their
  document in the route loader and render it with an "On this page" index, so
  every section has a stable deep link (`/privacy-policy#retention`).
- `/privacy` permanently redirects (301) to `/privacy-policy`. There is exactly
  one canonical Privacy Policy and one canonical Terms & Conditions.
- `GET /api/public/legal` → every published document.
  `GET /api/public/legal?slug=terms` → one document. Other clients (for example
  the Android app) consume this so the wording never diverges.

## Admin surface

Admin Control Center → **Legal & privacy pages** (`AdminLegalCenter`):
edit title, summary and last-updated stamp; add, rename, reorder and remove
sections; preview; save draft; publish; unpublish/publish-live; browse version
history and restore any version into the draft. The existing
**Privacy & consent** panel still owns the signup/consent wording and policy
version bump.

## Shared plan & integration catalogue

`GET /api/public/catalog` returns, entirely from backend configuration:

- `pricing` — credit costs and generation rates (`config/pricing`)
- `business` — business tiers and add-ons (`config/businessPricing`)
- `organizationPlans` — administrator-defined organization plans
  (`organizationPlans/{id}`)
- `paymentPlans` — subscription/payment plans with their billing interval
- `integrations` — channel availability, reported honestly: `widget` and
  `telegram` are `available`; WhatsApp, Messenger and Instagram are
  `not_available_yet` because they require the business owner's own approved
  provider credentials. No provider is ever reported as connected without a
  real, authenticated integration.

`GET /api/native/pricing` remains available for existing clients.
