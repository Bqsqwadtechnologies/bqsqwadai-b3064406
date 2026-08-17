# Theme & Customization System Implementation

Implementation of a professional appearance system with preset themes, custom wallpaper support, and profile persistence.

## User Review Required

> [!IMPORTANT]
> The default theme remains the pure black (#000000) AMOLED-friendly design as per project memory.

- **Wallpaper Storage**: Custom uploaded wallpapers are stored locally in the browser's storage or referenced via Unsplash URLs. For production persistence across devices, these could be uploaded to Lovable Cloud storage.
- **Theme Presets**: Includes Dark (default), Light, AMOLED, Blue, Purple, and Green.

## Proposed Changes

### Theme Infrastructure
- **Store**: `src/lib/theme-store.ts` (Zustand) for client-side state and persistence.
- **Management**: `src/components/theme/ThemeManager.tsx` to inject CSS variables (`--primary`, `--user-bubble`, etc.) and handle light/dark mode classes.
- **Layout**: Update `src/components/Layout.tsx` to support the wallpaper layer.

### Customization UI
- **Panel**: `src/components/settings/AppearancePanel.tsx` in the Settings route.
- **Controls**: 
    - Theme selection (grid of presets)
    - Wallpaper gallery (Unsplash integration)
    - File upload for custom wallpapers
    - Sliders for Opacity, Brightness, Blur, and Overlay intensity.

### Visual Integration
- **Chat**: Update `src/components/chat/ChatWindow.tsx` to render the wallpaper background and respect theme variables.
- **Messages**: `src/components/ai-elements/message.tsx` to use `--user-bubble` and `--ai-bubble`.

### Backend Sync
- **Profile**: Update `UserProfile` type and `updateMyProfile` in `src/lib/account.functions.ts` to persist the theme object.

## Technical Details

- **Zustand Persistence**: Uses `persist` middleware for local storage.
- **CSS Variables**: Dynamic injection into `:root` for real-time preview.
- **Performance**: Wallpaper layers use `pointer-events-none` and `z-index` to avoid interfering with chat interactions.
- **Language**: Preserve multi-language support (English, French, Spanish, Igbo, Yoruba, Pidgin) during UI updates.
