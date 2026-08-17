# Plan - Unify Credit System and Mode Switcher UI

Fix the critical credit system discrepancy where Live Voice and Live Camera incorrectly report zero credits, and upgrade the top navigation to include professional mode icons alongside the main logo.

## User Review Required

> [!IMPORTANT]
> - The application will now strictly use the Firebase UID for all credit operations in Live Voice and Live Camera.
> - The credit check threshold for starting a Live Camera session will be reduced to a safe minimum to avoid false "out of credits" errors when a user has a small but sufficient balance.
> - The top navigation bar will be updated with professional icons for each AI mode, ensuring they are visually distinct yet part of the same BQ Sqwad brand.

## Proposed Changes

### Credit System Fix
- **Unify Credit Source**: Ensure `LiveAssistant.tsx` and all backend functions (`analyzeCameraFrame`, `startLiveCameraSession`) exclusively use the Firebase `uid` retrieved from the verified ID token.
- **Fix "Out of Credits" Logic**:
    - Update `analyzeCameraFrame` (server-side) to allow operations if the balance is greater than 0, relying on the per-second session billing to handle exhaustion.
    - Adjust `startLiveCameraSession` to check against the real per-second rate instead of a hardcoded "1 credit" threshold.
    - Update `CreditsProvider` to ensure it correctly reflects the unified balance across all components.

### UI/UX Upgrades (Top Navigation)
- **Mode Icons**: Add professional icons (General AI, Live Voice, Live Camera, Business, etc.) to the `AI_MODES` configuration in `src/lib/modes.ts`.
- **Professional Mode Switcher**:
    - Update `ModeSwitcher.tsx` to display these icons prominently beside the mode labels.
    - Ensure the active mode has a clear, subtle professional indicator (accent underline or soft background highlight).
- **Header Integration**:
    - Refactor `ChatWindow.tsx` and `Logo.tsx` to position the main brand logo and the scrollable mode switcher in a unified top header.
    - Ensure horizontal scrolling is restricted to the mode bar, keeping the main chat stable.
- **Interaction Cleanup**:
    - Confirm all "dead" buttons are removed from the message composer area.
    - Ensure tapping a mode icon triggers an instant in-place switch without a page reload or second login.

## Technical Details
- **Auth**: Always retrieve UID via `getFirebaseAuth().currentUser.uid` or verified server-side tokens.
- **Credits**: Authoritative balance is stored in `users/{uid}` in Firestore.
- **Icons**: Use existing `lucide-react` icons that match the "professional/robotic" aesthetic of the existing app.
- **CSS**: Apply `touch-pan-y` to the conversation container and `overflow-x-auto` to the mode switcher for mobile gesture stability.
