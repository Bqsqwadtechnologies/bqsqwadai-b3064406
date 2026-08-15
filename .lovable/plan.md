# Production PWA Service Worker Implementation Plan

## Objective
Integrate the PWABuilder Service Worker into the BQ Sqwad AI project to enable PWA detection and offline fallback while strictly preserving all existing AI and backend functionality.

## Proposed Changes

### PWA Configuration
- Create `public/sw.js` using the PWABuilder template, customized for BQ Sqwad AI.
  - Implements `install`, `activate`, `fetch`, and `message` listeners.
  - Uses Workbox for navigation preloading.
  - Implements a strict "Network Only" policy for AI, Firebase, and private API routes.
  - Includes cache versioning (`bq-sqwad-ai-static-v1`, `bq-sqwad-ai-offline-v1`) and cleanup of old caches.
- Create `public/offline.html` as a professional fallback page matching the app's black-themed aesthetic.
- Update `src/routes/__root.tsx` to register the Service Worker in production at the root scope (`/`).

### Verification Strategy
- **Type Checking**: Run `tsgo` to ensure no regressions.
- **Build**: Run `bun run build` to verify the Service Worker and offline page are included in the production bundle.
- **Runtime Simulation**: Use Playwright to:
  1. Verify the Service Worker registers successfully on `localhost:8080`.
  2. Simulate offline mode and verify the `offline.html` fallback page displays correctly.
  3. Verify AI chat and streaming still work correctly when online (ensuring no intercept interference).

## Technical Details
- **Service Worker Location**: `/sw.js` (Root of the domain).
- **Scope**: `/` (Full application coverage).
- **Dependencies**: Workbox via Google CDN (version 6.4.1).
- **Environment**: Registration is gated by `import.meta.env.PROD` to avoid development interference.
