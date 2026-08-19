# Plan: Main Chat Composer Refinement

I will enhance the chat composer's size, visibility, and keyboard positioning to provide a professional, modern AI chat experience. The focus is on increasing dimensions, improving readability, and ensuring the composer sits tightly above the mobile keyboard while maintaining the pure black aesthetic with blue accents.

## User Review Required

> [!IMPORTANT]
> The changes strictly target the main chat composer UI and its positioning. No backend, auth, or core AI behaviors will be altered.

## Proposed Changes

### 1. Enhanced Visuals & Sizing
- **Increased Dimensions**: The composer will be wider and taller, using available horizontal space more effectively.
- **Thick Professional Border**: Add a thicker, smooth border using the existing BQ Sqwad AI blue accent (`#3B82F6` or the `neon` token).
- **Brighter Typography**: Message text and placeholder text will be made brighter and larger for high readability on dark backgrounds.
- **Larger Touch Targets**: Scale up the Microphone, Plus (+), and Send buttons for easier interaction.

### 2. Precise Keyboard & System Positioning
- **Gap Elimination**: Adjust the `visualViewport` logic to remove the excess empty space between the composer and the mobile keyboard when open.
- **Safe Area Handling**: Ensure the composer respects `env(safe-area-inset-bottom)` when the keyboard is closed, particularly on Android devices with system navigation bars.
- **Dynamic Adaptability**: The positioning will automatically adjust across different viewport sizes and Android versions.

### 3. Structural Refinements
- **Textarea Growth**: The composer will expand vertically for multi-line messages, with a maximum height and internal scrolling for very long text.
- **Pure Black Theme**: Maintain the theme's consistency with a dark/black background for the composer container.

## Technical Details

- **Files to Modify**:
    - `src/components/chat/ChatWindow.tsx`: Update composer layout, sizing, and viewport positioning logic.
    - `src/components/chat/PersonaChat.tsx`: Apply matching UI improvements to persona-based chat composers.
    - `src/components/ai-elements/prompt-input.tsx`: Update base input components for larger typography and touch targets.
- **Styling**: Use Tailwind utility classes for border thickness, padding, and text scaling.
- **Positioning**: Refine `visualViewport` event listeners to calculate precise `bottom` offsets based on keyboard height.
