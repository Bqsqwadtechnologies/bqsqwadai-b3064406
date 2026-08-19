# Plan: Reorganize AI Capabilities & Fix Chat Composer

1. **Fix Chat Box (Highest Priority)**
    - Implement a visual viewport-aware layout in `src/components/chat/ChatWindow.tsx` to ensure the composer moves above the virtual keyboard.
    - Ensure the Send, Attachment, and Dictation buttons remain visible at all times.
    - Adjust safe area insets for Android 15 edge-to-edge compatibility.

2. **Horizontal AI Toolbelt**
    - Move "General AI", "Generate Image", "Image Editing", "AI Caption", "Document AI", "PDF AI", and "Resume AI" to a new horizontal scrollable toolbar directly above the text box.
    - Style as compact, professional chips.

3. **Unified Plus (+) Menu**
    - Replace the "X" button (if any remains) or repurpose the existing Plus functionality to sit beside the attachment area.
    - The menu will contain: AI Live Camera, AI Live Voice, AI Business, AI Math, AI Learning, AI Companions, and Studio.

4. **UI Cleanup**
    - Remove AI modes from the header's left menu (if applicable).
    - Ensure the header remains clean with just Logo, Feature Trigger, and Settings.

## Technical Details

- **Visual Viewport API**: Use `window.visualViewport` in `ChatWindow.tsx` to dynamically calculate the composer's position relative to the keyboard.
- **Tailwind Utility**: Update `src/styles.css` with a custom `--visual-viewport-height` if needed for robust mobile layout.
- **Component Refactoring**: 
    - Update `src/components/chat/ChatWindow.tsx` for the main layout.
    - Update `src/components/chat/FeatureMenu.tsx` to include the specific requested categories.
    - Update `src/components/ai-elements/prompt-input.tsx` to accommodate the toolbelt and new button placement.
