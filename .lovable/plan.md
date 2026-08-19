# Production Repair and Upgrade Plan: BQ Sqwad AI

## 1. Chat-First Entry
- Update `src/routes/index.tsx` to automatically redirect authenticated users to `/chat` (already partially present, will ensure it's robust and fast).
- Update `src/routes/dashboard.tsx` (if it exists) or any welcome screens to redirect to `/chat`.

## 2. Global Header Rework
- Standardize `src/components/chat/ChatWindow.tsx` header:
  - Left: Logo only (remove "BQ Sqwad AI" text if present).
  - Right: `[X / + AI Features]` and `[⋮ Settings]`.
- Remove horizontal mode switchers from the header.

## 3. AI Features Menu (X/+)
- Overhaul `src/components/chat/FeatureMenu.tsx`:
  - Organize into categories: **AI** (General, Companions, Learning, Math, Business), **LIVE** (Voice, Camera), **STUDIO** (Image, Video, Documents, etc.).
  - Ensure all existing features are mapped.
  - Implement instant, reload-free switching (mode-based for chat/voice/camera, route-based for standalone apps).

## 4. Settings Menu (⋮)
- Update `src/components/AppMenu.tsx` to contain:
  - **Account/Profile**: Profile, Settings, Memory, Security.
  - **Financial**: Balance, Pricing, Subscription.
  - **Information**: About, Terms, Privacy, Help.
  - **Control**: Log Out.
- Integrate the real credit balance from `useCredits()` hook.

## 5. AI Avatar System (Live Mode)
- **Admin Management**: Create `src/routes/admin.avatars.tsx` (or integrate into `admin.tsx`) for admin-only avatar uploads (EP, Ziking, Star, Goodshina, Ella).
- **Data Model**: Update Supabase schema if needed for an `avatars` table (id, name, gender, imageUrl, voiceConfig).
- **Selection UI**: Create a character selector in `LiveAssistant.tsx` (or `LiveCameraView.tsx`) with Male/Female categories.
- **Identity Sync**: Ensure selecting a character locks the correct gender-synced voice.

## 6. Live Modes (Voice & Camera)
- Maintain `LiveAssistant.tsx` as the core engine.
- Ensure **AI Live Camera** is full-screen with front/rear switch and avatar overlay.
- Ensure **AI Live Voice** remains a distinct multimodal interaction mode.

## 7. Upload & UI Refinement
- **Upload Progress**: Fix `useComposerAttachments` or `ChatWindow.tsx` to show explicit percentage-based progress.
- **Message UI**: Enforce natural wrapping and max-width in `message.tsx`.
- **Copy Action**: Ensure the `onCopy` handler in `ChatWindow.tsx` is fully functional.

## 8. PWA & Android 15 Repair
- **Service Worker**: Debug `public/sw.js` and `src/routes/__root.tsx` registration. Ensure it activates and controls the page.
- **Edge-to-Edge**: Update CSS and layouts to use `env(safe-area-inset-*)` and modern viewport units.
- **Responsiveness**: Ensure no orientation locks; test on tablets and foldables.

## Technical Details
- **Tech Stack**: TanStack Start v1, Supabase (backend), Tailwind CSS v4.
- **Auth**: Firebase/Supabase (project uses both, will verify primary).
- **Credits**: Authority in `src/lib/credits.server.ts`.
- **AI**: Orchestration via `src/lib/orchestrator.ts`.
- **Admin**: `has_role(auth.uid(), 'admin')` check for avatar management.

