# Plan - Admin Dashboard Scroll + Startup Branding Fix

Fixing the Admin Dashboard scrolling issue and removing the startup splash screen to ensure an instant chat-first experience.

## User Review Required

> [!IMPORTANT]
> - I will remove the full-screen "BQ Sqwad AI" startup/welcome screens completely. The app will open directly to the chat interface.
> - The Admin Dashboard will be updated to ensure vertical scrolling works on all devices, especially mobile.

- Does this cover all unwanted startup screens you've observed?
- Should the Admin Dashboard use a single scroll area for the whole page, or keep the header fixed? (I recommend a single scroll area for better mobile compatibility).

## Proposed Changes

### Dashboard Scrolling Fix
- **Admin Control Center**: Remove any `overflow-hidden` or fixed heights from `src/routes/admin.tsx` and its panels.
- **Layout Component**: Ensure `src/components/Layout.tsx` allows its content to grow and scroll naturally.
- **Admin Panels**: Verify `AdminOverview.tsx` and other lazy-loaded panels don't trap the scroll.

### Startup Branding Removal
- **Home Route**: Verify `src/routes/index.tsx` performs an instant redirect to `/chat`.
- **Auth Component**: Remove any "Meet BQ Sqwad AI" or centered branding from `src/components/RequireAuth.tsx` that appears during loading.
- **Loading States**: Replace full-screen branding loaders with subtle, non-blocking progress indicators if necessary.

## Technical Details

- **CSS/Tailwind**: Change `h-screen` or `h-dvh` to `min-h-screen` where scrolling is required.
- **Routing**: Ensure `react-router` redirects are processed immediately without intermediate renders.
- **Accessibility**: Verify touch gestures for scrolling on Android/PWA.
