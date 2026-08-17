# UI/UX Polish Plan

Refine visibility of white elements, improve mobile responsiveness of the composer, and ensure active AI controls are fully functional.

## User Review Required
> [!IMPORTANT]
> No critical questions.

## Proposed Changes

### UI & Visibility Improvements
- Update icons and text in `ChatWindow.tsx` and `message.tsx` to use high-contrast variants (`text-white`, `opacity-90+`) to ensure readability against dark wallpapers.
- Add subtle backdrops or shadows to floating AI controls to maintain visibility.

### Composer & Mobile Responsiveness
- Refine `PromptInput` in `prompt-input.tsx` to handle dynamic height and keyboard focus states on Android.
- Ensure the AI controls row beneath the composer wraps correctly without obscuring the input field.

### AI Controls Cleanup
- Verify and hook up `Camera`, `Voice`, `Live Camera`, and `AI Voice` buttons to their respective state handlers in `ChatWindow.tsx`.
- Remove any remaining inactive "Flash" or decorative icons.

## Technical Details
- CSS: Use `backdrop-blur` and high-contrast semantic tokens for better visibility.
- React: Ensure `PromptInput` uses `field-sizing-content` (or a polyfill) for smooth height adjustment.
- UX: Scaled typography (text-lg/xl) is already applied; final check on padding/margins for mobile tap targets.
