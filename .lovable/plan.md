# UI Cleanup and Controls Update Plan

Targeted UI/UX improvements for BQ Sqwad AI, focusing on readability, functional controls placement, and professional cleanup while preserving brand identity.

## User Review Required

> [!IMPORTANT]
> - The **Camera** control will use standard browser `getUserMedia` to show a preview if not already handled by a dedicated route.
> - **AI Voice** (Read Aloud) will be moved to the control row and updated to indicate active/inactive state clearly.
> - **Flash control** is being removed as it's not a standard web feature and wasn't functional.

## Proposed Changes

### UI & Readability
- **Typography**: Increase base font size for messages (user/AI), composer, and placeholders to `text-lg` (approx 18px) with `leading-relaxed` for comfort.
- **Pure Dark Theme**: Ensure background is `#000000` and cards use dark surfaces.
- **Visibility**: Sharpen white icons and text for better contrast without changing brand colors.

### Chat Controls & Layout
- **Repositioning**: Move all functional AI controls (Camera, Voice, Live Camera, AI Voice) from inside the composer footer to a dedicated row **directly underneath** the message input box.
- **Cleanup**: Remove the inactive "Flash" icon and any decorative placeholders.
- **Composer**: Increase padding and text size in the typing area for a modern "ChatGPT-style" feel.

### Functional Logic
- **Camera**: Connect the Camera button to trigger browser camera permissions and show an active state.
- **Voice/Mic**: Enhance the Microphone button to show clear "Recording" vs "Idle" states.
- **AI Voice**: Link the "AI Voice" button to the existing `readAloud` functionality with a clear active toggle.
- **Live Camera**: Ensure the button navigates to/opens the existing Live Camera feature.
- **Responsive Design**: Implement a wrapping layout for controls on mobile so they remain tappable and don't crowd the input when the keyboard is open.

## Technical Details

### Files to Modify
- `src/components/chat/ChatWindow.tsx`: Major layout changes for the composer and controls.
- `src/components/ai-elements/message.tsx`: Update typography classes for larger, readable text.
- `src/components/ai-elements/prompt-input.tsx`: Adjust padding and font size for the textarea.
- `src/styles.css`: Ensure base typography and dark theme variables are optimized.

### Implementation Strategy
1. **Refactor ChatWindow layout**: Create a new `ControlBar` component inside `ChatWindow` that sits between the `PromptInput` and the `Explore` section.
2. **Typography update**: Apply `text-lg` or `text-base` consistently across message components.
3. **Control logic**: Bind the new buttons to the existing hooks (`useLive`, `useReadAloud`, `useDictation`).
4. **Mobile Polish**: Use flex-wrap and responsive utility classes to ensure the layout remains stable on Android devices.
