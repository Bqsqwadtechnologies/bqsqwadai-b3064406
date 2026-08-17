# Plan: BQ Sqwad AI — Chat Drawer, Copy System, Settings & Workspace UI Refinement

Refine the UI/UX for professional mobile and desktop use, focusing on navigation organization, universal copy functionality, and typography accessibility.

## User Review Required

> [!IMPORTANT]
> - The LEFT drawer will handle all chat-specific navigation (History, New Chat).
> - The RIGHT three-dots menu will handle all global app options (Settings, Workspace, Account).
> - Copy functionality will be standardized for clean text extraction (no UI elements included).

- **Navigation**: Should the left chat drawer overlay the main chat or push it to the side on tablet/desktop? (Defaulting to overlay for mobile, side-by-side for desktop if screen allows).
- **Copy Format**: The conversation copy format is fixed as `User: ... BQ Sqwad AI: ...`. Any objections to this specific labeling?

## Proposed Changes

### 1. Universal Copy System
- Update `src/components/ai-elements/message.tsx` to include a "Universal Copy" function.
- Implement logic to extract clean text from markdown/code blocks, filtering out UI labels, buttons, and metadata.
- Add visual feedback (temporary checkmark + "Copied" toast).
- Add "Copy Conversation" to the `AppMenu` and `MessageToolbar` with the specific `User/BQ Sqwad AI` formatting.

### 2. Chat Navigation Overhaul
- **LEFT SIDE**: Implement a `ChatDrawer.tsx` (or update `ChatWindow.tsx`) containing:
    - New Chat button (large target).
    - Search chats input.
    - Categorized history (Recent, Older).
    - Left-swipe gesture support for mobile.
- **RIGHT SIDE**: Refactor the existing three-dots menu in `AppMenu.tsx` to organize all global settings (Settings, Workspace, Account, Memory, AI Preferences).

### 3. Typography & UI Cleanup
- **Settings & Workspace**:
    - Increase typography size (Headings: `text-2xl` or `text-3xl`, Subheadings: `text-xl`, Descriptions: `text-lg`).
    - Remove excessive ALL CAPS (e.g., `ACCOUNT` -> `Account`).
    - Standardize hierarchy using spacing/weight instead of colors.
    - Ensure all buttons and inputs use the `xl` variants for mobile accessibility.
- **Pure Black Identity**: Ensure all panels and backgrounds strictly adhere to `#000000` while maintaining visibility of controls.

## Technical Details

- **Gestures**: Use a lightweight gesture library or native CSS/JS touch handlers to ensure no interference with existing camera/live controls.
- **Copy Logic**: Use `navigator.clipboard.writeText` with a text-normalization utility that traverses the VDOM or DOM of the message to extract only semantic text.
- **Responsive Layout**: Use Tailwind's `hidden lg:block` and mobile-first drawer patterns.

## Performance & Security

- **UID Isolation**: Maintain existing UID-filtering for all history and memory queries.
- **Bundle Size**: Avoid adding heavy dependencies for gestures; keep it minimal for mobile performance.
