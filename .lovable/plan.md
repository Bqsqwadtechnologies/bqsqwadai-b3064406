import { plan--show } from "lovable";

/**
 * BQ Sqwad AI — SYSTEM RECOVERY & PERFORMANCE PLAN
 * 
 * Objectives:
 * 1. Remove unnecessary loading and artificial delays.
 * 2. Restore AI Chat, Camera, and Live Camera functionality.
 * 3. Optimize AI response speed (OpenAI primary, fast failover).
 * 4. Restore Admin Dashboard visibility for Super Admins.
 * 5. Ensure seamless PWA and mobile behavior.
 */

## 1. Startup & Auth Performance
- **Minimize Blocking**: `AuthProvider` already sets `loading(false)` early, but `RequireAuth` waits up to 3.5s for profile.
- **Fix**: Reduce profile timeout in `RequireAuth.tsx` to 1.5s for faster transition to active UI.
- **Background Sync**: Ensure `syncUserProfile` never blocks the main thread.

## 2. AI Chat Restoration & Speed
- **Primary Provider**: Ensure `src/lib/ai-gateway.server.ts` correctly prioritizes OpenAI `gpt-5.6-luna`.
- **Fast Response**: Audit `src/routes/api/chat.ts` to ensure orchestration doesn't add overhead for simple text messages.
- **Idempotency**: Fix any issues causing messages to "disappear" by verifying the server-side claim logic.

## 3. AI Camera & Live Camera Fix
- **Visibility**: Fix the `opacity-0` logic in `LiveCameraView.tsx` which might be stuck.
- **Initialization**: Streamline `LiveAssistant.tsx` startup sequence. Remove duplicate `voice.stop()` calls that might be causing race conditions.
- **Billing**: Ensure `startLiveCameraSession` and `tickLiveCameraSession` are responsive and don't block the UI.

## 4. Admin Dashboard Visibility
- **RBAC Alignment**: Ensure `isAdmin` check in `src/lib/auth-context.tsx` and `AppMenu.tsx` matches the Super Admin bypass in `src/lib/admin-access.server.ts`.
- **Fix**: Explicitly check for `isSuperAdmin` or the platform owner email in `AppMenu.tsx`.

## 5. Mobile & PWA Cleanup
- **Keyboard Pinning**: Verify `visualViewport` logic in `ChatWindow.tsx` for zero-gap pinning on Android 15.
- **Service Worker**: Ensure `sw.js` is v1.0.5 and correctly handling cache-control.

## Technical Tasks
- Edit `src/components/RequireAuth.tsx` to shorten profile wait.
- Edit `src/components/AppMenu.tsx` to fix Admin Dashboard visibility.
- Edit `src/components/assistant/LiveCameraView.tsx` to ensure visibility.
- Edit `src/routes/api/chat.ts` for speed optimization.
- Edit `src/lib/ai-gateway.server.ts` to harden OpenAI priority.
