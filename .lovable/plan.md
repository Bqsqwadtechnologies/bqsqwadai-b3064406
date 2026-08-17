# Plan: AI Mode Switcher & Chat Interaction Cleanup

Implement a top-level AI mode switcher, stabilize chat gestures to prevent accidental sliding, and remove non-functional controls from the composer.

## User Review Required

> [!IMPORTANT]
> - **Navigation Change**: AI modes (Live Voice, Camera, Studio, etc.) are moving from the bottom tiles/drawer to a new horizontally scrollable bar at the top, right next to the logo.
> - **Gesture Lock**: Horizontal swiping in the main chat area will be disabled to ensure stability. Swiping the top bar will remain active for mode selection.

## Technical Details

### 1. Mode Architecture (`src/lib/modes.ts`)
- Define `AI_MODES` registry (General, Live Voice, Live Camera, Business, Studio, Life Mathis, Learning, Loneliness AI).
- Map modes to their respective routes or internal view states.

### 2. UI Components
- **Top Mode Bar (`src/components/chat/ModeSwitcher.tsx`)**:
  - Horizontally scrollable container using `ScrollArea`.
  - Instant state updates for mode switching.
  - Active indicator (subtle border/glow + pulse).
- **Composer Cleanup (`src/components/chat/ChatWindow.tsx`)**:
  - Remove `ModuleTiles` and non-functional voice/camera buttons from the prompt input area.
  - Keep core chat controls: Input, Send, Attachments.
- **Gesture Stabilization**:
  - Add `touch-action: pan-y` to the conversation container to block horizontal swipe-to-move behaviors.
  - Remove existing swipe-to-history listeners that interfere with stability.

### 3. State Management (`src/components/chat/ChatWindow.tsx`)
- Add `activeMode` state to control which view is rendered (Standard Chat, Live Voice, Live Camera).
- Persona modes (Companion, Life Mathis) will use the existing `PersonaChat` component but integrated into the same view hierarchy for instant switching.

### 4. Visual Standards
- Pure black background (#000000).
- Preserve BQ Sqwad AI logo exactly as is.
- Typography scale remains ChatGPT-professional (`text-base`).
