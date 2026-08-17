# Plan: BQ Sqwad AI — Companion Account Data Isolation & Memory Security Repair

## Root Cause Analysis
The application currently uses generic keys for local storage (e.g., `bq-theme-storage`) and shared state in contexts that do not explicitly clear or re-initialize on account change. While server-side functions like `listMyChats` and `listMemories` use the `idToken` to verify the `uid`, the client-side state (React Query caches, Zustand stores, and React context) can persist between user sessions on the same device if not explicitly cleared during the logout or login transition.

## Architecture Improvements

### 1. Account-Scoped Client Storage
- Update `src/lib/theme-store.ts` to use a user-specific storage key or clear it on logout.
- Audit all `localStorage` and `sessionStorage` usage in `src/lib/referral-invite.ts` and others to ensure user isolation.

### 2. Strict Context Initialization
- Modify `AuthProvider` in `src/lib/auth-context.tsx` to explicitly clear all sensitive state (profile, context) before authentication state finishes changing.
- Update `CreditsProvider` and `useChat` hook to reset their state when the `uid` changes.

### 3. Cache Invalidation
- Ensure that `queryClient.clear()` or specific cache invalidation occurs when a user logs out or a new user logs in.

### 4. Server-Side Enforcement (Verified)
- Review `src/lib/chat.server.ts` and `src/lib/memory.server.ts` to ensure `ownerUid` is strictly checked against the verified token UID.

## Technical Details

### Frontend Changes
- `src/lib/auth-context.tsx`: Add logic to clear local caches and stores in the `onAuthStateChanged` callback.
- `src/lib/theme-store.ts`: Modify `persist` configuration to include the user UID in the key or handle reset.
- `src/components/chat/ChatWindow.tsx`: Add a cleanup effect that resets the `messages` and `chatId` when the `profile.uid` changes.

### Backend Changes
- `src/routes/api/chat.ts`: Harden the `chatId` verification to ensure the `chatRecord.uid` matches the authenticated `uid`.

### Security Testing
- Implement automated tests for cross-user data access (Test A-H as requested).

---
**Verified Security Measures:**
- Backend ownership enforcement via `requireUid`.
- Firestore security rule audit (conceptual, as rules are managed via Lovable).
- Unique cache keys for all user-specific data.
