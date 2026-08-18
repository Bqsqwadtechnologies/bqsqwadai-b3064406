# BQ Sqwad AI — Critical Restoration + Advanced Live AI Fix

Restore canonical separation between Live Voice and Live Camera, repair the header branding, and ensure unified credit/admin access.

## Proposed Changes

### 1. Header & Navigation Restoration
- **Main Logo Restoration**: Place `LogoLink` at the top-left of `ChatWindow.tsx`.
- **Mode Switcher Refinement**: Update `ModeSwitcher.tsx` to align beside the logo. Use professional icons (Mic, Camera, Bot) for modes.
- **Horizontal Stability**: Ensure only the mode bar scrolls horizontally; main chat remains vertical only.

### 2. Live AI Separation
- **Explicit Mode Handling**: Update `LiveAssistant.tsx` to strictly respect `withCamera` prop. If `withCamera={false}`, it is a pure Voice experience (no camera initialization, no camera UI).
- **Route Sync**: Update `/voice` and `/camera` routes to use `LiveAssistant` with the correct props.
- **Visual Distinction**:
    - **Live Voice**: Pure audio focus, circular visualizer, status indicators (Listening/Thinking/Speaking).
    - **Live Camera**: Video preview focus, vision processing status, camera controls.

### 3. Credit & Admin Security
- **Unified Credit Engine**: Ensure all modes check the same Firestore balance (Permanent + Subscription).
- **Admin Bypass**: Harden server-side checks in `credits.server.ts` to grant unrestricted access to authorized admin UIDs.
- **Zero-Trust Logic**: Credits and admin status are verified via Firebase ID tokens in every sensitive operation.

## Technical Details

### Frontend
- **`src/components/chat/ChatWindow.tsx`**: Reintroduce `LogoLink` in the header.
- **`src/components/assistant/LiveAssistant.tsx`**: Add guards to prevent camera access in voice-only mode.
- **`src/lib/modes.ts`**: Verify icons for "live-voice" and "live-camera".

### Backend
- **`src/lib/credits.server.ts`**:
    - Update `isAdminProfile` to use a more robust check (email, UID, and `isAdmin` flag).
    - Ensure `getBalance` correctly returns `ADMIN_CREDITS` for admins.
- **`src/lib/vision.functions.ts`**: Ensure frame analysis honors admin bypass.

### Routes
- **`src/routes/voice.tsx`**: Force `withCamera={false}`.
- **`src/routes/camera.tsx`**: Force `withCamera={true}`.
