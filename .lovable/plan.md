# BQ Sqwad AI — Critical Existing-System Fix & UX Update

This plan addresses the critical conversation ownership bug, credit system inaccuracies, and UI/UX improvements requested.

## 1. Critical Fix: User-Specific Conversations and Permissions

### Root Cause Analysis
The "You do not have permission to access this conversation" error likely stems from:
- Stale `chatId` in the frontend (stored in `useState` or derived from URL) after account switching.
- Lack of server-side ownership verification during the *creation* or *initial write* of the first message.
- Race conditions between profile syncing and the first chat request.

### Implementation Plan
1.  **Frontend (`src/components/chat/ChatWindow.tsx`)**:
    -   Update the `useEffect` that handles UID changes to not only refresh chats but explicitly reset the `chatId` to a fresh one and clear `initialMessages`.
    -   Ensure `idToken()` always fetches a fresh token from the current user.
    -   In `useChat`, handle 403 Forbidden errors by alerting the user and offering to start a fresh conversation.
2.  **Server (`src/routes/api/chat.ts`)**:
    -   Harden the ownership check: if `chatId` is provided, verify it belongs to the `uid` from the verified token *before* any other operation.
    -   If the `chatId` does not exist or belongs to another user, and it's the first message, automatically generate a new `chatId` server-side and return it in the response headers or a specific metadata chunk (though `DefaultChatTransport` might need careful handling). Better: if ownership fails, return a specific error that the frontend catches to reset and retry.
3.  **Server (`src/lib/chat.server.ts`)**:
    -   Verify `writeChat` and `readChat` strictly enforce `uid`.
    -   Ensure `newChatId()` is only used when a truly new chat is intended.

## 2. Critical Fix: BQ Sqwad AI Credit System

### Root Cause Analysis
The "out of credits" message appearing for high-balance accounts suggests:
- The frontend `CreditsContext` is using a stale or incorrect `total` balance.
- `ensureFreeChat` or `ensureCredits` logic in `CreditsProvider` is incorrectly blocking requests.
- Server-side `reserveChatCredits` or `claimAiRequest` is failing or miscalculating.

### Implementation Plan
1.  **Server (`src/lib/credits.server.ts`)**:
    -   Audit `getBalance(uid)` to ensure it accurately sums `permanent` and `subscription` credits.
    -   Check `isAdminProfile` logic — ensure admins truly have the `ADMIN_CREDITS` bypass.
    -   Audit `reserveChatCredits`: Ensure it doesn't fail due to rounding errors or incorrect "insufficient balance" checks when the balance is clearly high.
2.  **Frontend (`src/lib/credits-context.tsx`)**:
    -   Audit `ensureFreeChat`: It currently blocks if `dailyChat` limits are reached *unless* `total > 0`. If `total` is `null` (loading), it might be incorrectly blocking.
    -   Improve the "Out of Credits" dialog to show the *actual* balance and the *required* credits to prove the system's honesty.
3.  **Frontend (`src/components/credits/OutOfCreditsDialog.tsx`)**:
    -   Display the user's current balance in the dialog to reduce confusion.

## 3. General AI Camera/Audio & Flash Control

### Implementation Plan
1.  **Frontend (`src/components/chat/ChatWindow.tsx` / `src/components/live/LiveWindow.tsx`)**:
    -   Remove the decorative/non-functional flash button.
    -   Implement a real Torch control using `track.applyConstraints({ advanced: [{ torch: true }] })` on the video stream, gated by `capabilities.torch`.
    -   Ensure Camera and Audio controls in the General AI area are primary, functional, and handle permissions/states correctly.
    -   Connect the "Live" control directly to `startLive()` from `useLive()`.

## 4. Typography & Readability

### Implementation Plan
1.  **CSS (`src/styles.css` / `src/components/ai-elements/message.tsx`)**:
    -   Increase the default font size for chat messages (user and AI) to `text-base` or slightly larger for mobile.
    -   Improve line height and spacing for better readability on Android/small screens.

## Technical Details

### Server-Side Ownership Guard
```typescript
// src/routes/api/chat.ts audit
const chatRecord = (chatId && typeof chatId === 'string') ? await readChat(uid, chatId) : null;
if (chatId && !chatRecord) {
   // This is where the permission error happens. 
   // Fix: if first message, ignore invalid chatId and create new.
}
```

### Credit Reconciliation Fix
- Ensure `dailyUsage` does not block users who have active subscription credits.
- Fix `isAdmin` detection in `src/lib/credits.server.ts` to use `ADMIN_EMAIL` from `firebase-admin.server.ts`.

## Verification Steps
-   Multi-account isolation test: Log in as User A, send message, log out, log in as User B, verify no User A chats visible.
-   First-message test: Ensure new accounts can send their first message without permission errors.
-   Credit test: Verify balance accurately reflects in `CreditsContext` and allows requests.
-   Camera/Torch test: Verify Torch only appears when supported and actually works.
