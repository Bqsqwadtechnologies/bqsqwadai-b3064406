# Plan - Professional Chat Composer Fix

Fixing the BQ Sqwad AI chat composer to ensure it is responsive, correctly positioned relative to the keyboard, and always keeps typed text visible across all devices.

## Proposed Changes

### 1. Root Layout & Viewport Stability
- Standardize `h-dvh` usage and ensure no internal overflows cause the composer to shift.
- Refine `visualViewport` logic to handle Android and iOS keyboard shifts accurately without manual offsets that create gaps.

### 2. Chat Composer Component Refactor
- Refactor `ChatWindow.tsx` and `PersonaChat.tsx` composer sections into a unified responsive structure.
- **Positioning**: Use a container that responds to the `visualViewport` API more robustly.
- **Width**: Set width to `100%` with appropriate margins/max-width for a professional full-width look.
- **Height**: Slightly increase base height for better touch targets and internal spacing.

### 3. Text Visibility & Scroll Behavior
- **Visibility**: Fix the CSS in `PromptInputTextarea` to ensure the cursor and typed text are never clipped or hidden behind other elements.
- **Expansion**: Implement automatic vertical expansion for long messages with a max-height limit and internal scrolling.
- **Alignment**: Ensure all controls (Mic, Send, Upload, Plus) are vertically centered within the composer area.

### 4. Keyboard & Safe Area Integration
- **Keyboard Docking**: Eliminate the large gap by pinning the composer directly to the top of the `visualViewport` when the keyboard is active.
- **Safe Areas**: Use standard `env(safe-area-inset-bottom)` without adding arbitrary margins.
- **Feature Button**: Ensure the `+` (Plus) button is anchored correctly and doesn't float disconnectedly.

## Technical Details

- **Files affected**:
  - `src/components/chat/ChatWindow.tsx`: Primary chat interface.
  - `src/components/chat/PersonaChat.tsx`: Specialized chat interface.
  - `src/components/ai-elements/prompt-input.tsx`: Underlying textarea styling.
  - `src/styles.css`: Global viewport and scroll settings.
- **Visual Viewport API**: Use `window.visualViewport.height` to calculate the exact keyboard height and adjust the `bottom` property of the composer container dynamically.
- **CSS Flexbox**: Utilize flexbox for internal alignment to keep all icons and the text area perfectly centered.
- **Textarea Autosize**: Ensure the textarea component correctly reports its height during input events.

## Verification Plan

- **Automated Tests**:
  - Run Playwright tests on different viewport sizes (Small Mobile, Tablet, Desktop).
  - Simulate keyboard appearance and verify composer positioning.
- **Manual Verification**:
  - Open app on mobile preview.
  - Type long messages to verify expansion and scrolling.
  - Open/close keyboard multiple times to ensure zero gap.
  - Verify all touch targets (+, mic, send) are accessible.
