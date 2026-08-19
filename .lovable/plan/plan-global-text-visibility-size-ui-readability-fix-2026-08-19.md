# Plan: Global Text Visibility, Size & UI Readability Fix

Improve typography, readability, contrast, and text hierarchy across the entire application while maintaining the existing color theme, layout, and functionality.

## 1. Global CSS & Design Tokens (src/styles.css)
- Update primary text color (`--foreground`) and secondary text color (`--muted-foreground`) to be brighter and higher contrast in dark mode.
- Update `oklch` values for `--foreground`, `--muted-foreground`, and `--secondary-foreground` to increase visibility.
- Refine base typography: Set responsive font sizes and enhance heading weights (`h1` through `h4`).
- Add specific utility classes for bright primary and clear secondary text.

## 2. Core UI Components (src/components/ui/)
- **Button:** Update `buttonVariants` to ensure text is semibold and properly contrasted against all background variants (hero, neon, silver).
- **Input & Textarea:** Increase base font size to `text-lg` (mobile) / `text-base` (desktop) and ensure placeholder contrast.
- **Card & Dialog:** Ensure titles use `--font-display` with bold weight and sufficient size.
- **Tabs & Select:** Improve text contrast for active and hover states.
- **Dropdown & Popover:** Ensure menu items use clear, readable text sizes and weights.

## 3. Main Chat Experience
- **Message Bubbles (src/components/ai-elements/message.tsx):** 
    - Increase text size to `text-[1.0625rem]` for better readability.
    - Ensure AI responses use `text-white/95` and User messages use `text-white`.
    - Improve visibility of message action icons (Copy, Like, Dislike, etc.).
- **Composer (src/components/chat/ChatWindow.tsx & PersonaChat.tsx):** 
    - Ensure input text is bright and clearly visible while typing.
    - Adjust padding and font size for a professional, modern feel.
- **Drawer (src/components/chat/ChatDrawer.tsx):**
    - Enhance heading ("Chats") and item titles/previews for better contrast and hierarchy.

## 4. Navigation & Menus (src/components/AppMenu.tsx & FeatureMenu.tsx)
- **App Menu:** Improve label readability (uppercase, bold, tracking) and increase item text size.
- **Feature Menu:** Enhance feature names (bold) and descriptions (slightly brighter) to prevent "dull" appearance.

## 5. Specialized Screens
- **Settings & Profile (src/routes/settings.tsx & profile.tsx):**
    - Implement strong heading hierarchy (Large + Bold categories).
    - Ensure setting names and descriptions are clearly distinguished and readable.
- **Credits & Pricing (src/routes/credits.tsx):**
    - Improve visibility of credit values and plan details.
- **Admin Dashboard (src/components/admin/AdminOverview.tsx):**
    - Enhance statistic labels, table text, and control visibility.

## Technical Details
- **Colors:** Use `oklch(0.98 0.005 255)` for primary text (nearly white) and `oklch(0.85 0.01 255)` for secondary text.
- **Typography:** 
    - Body: 16px to 17px base.
    - Headings: Space Grotesk, Bold/Semibold, 1.2x to 2x body size.
    - Hierarchy: Use Tailwind `font-bold` for primary headings, `font-semibold` for sub-headings, and `font-medium` for UI labels.
- **Contrast:** Ensure all interactive elements meet WCAG AA standards for contrast without changing the core "pure black" aesthetic.

## Verification
- Inspect Main Chat on mobile and desktop viewports.
- Verify Three-dot and Plus menus for text clipping or overflow.
- Check Admin Dashboard tables and statistics for readability.
- Validate Settings forms and inputs.