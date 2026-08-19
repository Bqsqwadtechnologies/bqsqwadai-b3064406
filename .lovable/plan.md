# Plan: BQ Sqwad AI — Authentication, Startup & Admin Access Fix

Redesign the application startup flow, authentication experience, and administrative access to ensure a "chat-first" experience while maintaining strict security and a professional UI.

## User Review Required

> [!IMPORTANT]
> The admin account email is canonically set to `isaacoshiomole0@gmail.com` in `src/lib/firebase-admin.server.ts`.

- **Authentication Trigger**: Users can view the chat but must sign in to send messages or use specialized tools.
- **Three-Dot Menu**: Consolidate all secondary actions (Settings, Profile, Sign Out, Admin Dashboard) into a clean top-right menu.
- **Admin Security**: Server-side verification of admin status for the dashboard and sensitive operations.

## Proposed Changes

### 1. Startup & Navigation
- **Redirects**: Remove the landing page detour. All users (signed-in or not) land directly on `/chat`.
- **Public Chat View**: Update `RequireAuth` and `ChatWindow` to allow signed-out users to see the interface but prompt for login on interaction.

### 2. Authentication UI
- **In-Chat Auth**: Implement an authentication overlay or redirect to `/login` when a signed-out user tries to type in the composer.
- **Persistence**: Ensure Firebase session persistence is correctly configured for seamless returns to the chat.

### 3. App Header & Menus
- **Header Update**: Move all links from the header/sidebar into the top-right three-dot menu.
- **Dynamic Menu**:
    - For all users: Profile, Account, Settings, Workspace, Balance, Pricing, About, Terms, Privacy, Help.
    - For Admins: Show "Admin Dashboard".
    - For Authenticated: "Sign Out".
- **Sign Out Flow**: Ensure a full session clear and redirect to the public chat state.

### 4. Admin Hardening
- **Authorization**: Use `src/lib/firebase-admin.server.ts` to verify `isAdmin` via email or custom claims.
- **Route Guard**: Protect `/admin` routes with a server-side check.

## Technical Details

- **Auth State**: Use `useAuth` hook to drive UI visibility.
- **Firebase**: Use `signInWithPopup` for Google and `signInWithEmailAndPassword` for email.
- **Server Functions**: Use `checkAdminStatus` in `src/lib/admin.functions.ts` for authoritative checks.
- **PWA**: Verify service worker continues to cache the chat interface for offline viewing.

## Verification Plan

- **Automated**: Typecheck and build verification.
- **Manual (Playwright)**:
    - Test A: Guest opens app -> Sees chat -> Tries to send -> Prompted for login.
    - Test B: User signs in -> Redirected back to chat -> Sends message.
    - Test C: Admin signs in -> Sees "Admin Dashboard" in menu.
    - Test D: Sign out -> Session cleared -> Returned to public chat state.
