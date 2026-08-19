# Plan: Mobile Responsiveness & Instant Startup

## User Impact
Users will experience an immediate entry into the BQ Sqwad AI chat interface upon opening the application, without any splash screens, logos, or artificial delays. The interface will be perfectly responsive across all mobile devices, tablets, and desktops, with the chat composer correctly handling the on-screen keyboard on Android devices.

## Technical Details

### 1. Instant Startup
- **Root Route Redirect**: Modify `src/routes/index.tsx` to redirect immediately to `/chat` regardless of auth state.
- **Loading State**: Update `src/routes/__root.tsx` to minimize or remove any global loading overlays that might block the initial render.
- **Chat Initialization**: Optimize `src/components/chat/ChatWindow.tsx` to handle guest state immediately and postpone auth triggers until the user interacts with the input.

### 2. Mobile Responsiveness & Viewport Handling
- **Dynamic Viewport Units**: Replace `h-screen` or `100vh` with `h-dvh` (dynamic viewport height) in `Layout.tsx` and `ChatWindow.tsx` to account for browser chrome and the Android keyboard.
- **Safe Area Insets**: Refine the use of `env(safe-area-inset-*)` in `src/styles.css` and component headers/footers to ensure content isn't clipped by notches or navigation bars.
- **Word Wrapping**: Ensure `src/components/ai-elements/message.tsx` (and related components) use `break-words` and `whitespace-pre-wrap` to prevent horizontal overflow from long strings.

### 3. Keyboard Visibility (Visual Viewport API)
- **Composer Pinning**: Strengthen the Visual Viewport API logic in `ChatWindow.tsx` and `PersonaChat.tsx` to ensure the `#chat-composer-container` accurately follows the keyboard height on mobile.
- **Flex Layout**: Use a flexible layout for the conversation area so it shrinks correctly when the keyboard consumes screen space, maintaining the scroll position.

### 4. Code Changes

#### `src/routes/index.tsx`
- Remove the `useEffect` that waits for `!loading` and instead redirect immediately or render the chat view if feasible.

#### `src/components/chat/ChatWindow.tsx` & `src/components/chat/PersonaChat.tsx`
- Replace `h-screen` with `h-dvh`.
- Verify the `visualViewport` listener covers all edge cases (orientation changes, different keyboard types).
- Ensure the conversation area uses `flex-1` with `min-h-0` to allow correct shrinking.

#### `src/styles.css`
- Global fixes for `overscroll-behavior-y: none` to prevent "pull-to-refresh" interfering with chat scrolling.
- Ensure `html, body, #root` all use `height: 100%` or `min-height: 100dvh`.

## Implementation Order
1.  **Immediate Redirect**: Change `src/routes/index.tsx` to move to `/chat` instantly.
2.  **Viewport & Layout**: Update `ChatWindow.tsx` and `Layout.tsx` with `dvh` units and better flex properties.
3.  **Keyboard Logic**: Refine the `visualViewport` logic.
4.  **UI Verification**: Test across simulated device sizes.
