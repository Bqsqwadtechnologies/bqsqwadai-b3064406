# BQ SQWAD AI — FINAL PRE-LAUNCH MASTER FIX

This plan finalizes the stabilization of BQ Sqwad AI by unifying device action capabilities, fixing the critical chat composer keyboard positioning, and ensuring PWA and Android compatibility.

## System Unification & Stability

### 1. Unified Device Actions
- Activate the shared Device Action Engine (`src/lib/device/engine.ts`) across all AI surfaces (Chat, Live Voice, Live Camera, Companion).
- Implement the "Flashlight" capability in `src/lib/device/engine.ts` using the Web Camera API and native bridge, ensuring clear user feedback for unsupported devices.
- Harden the "Phone Call" intent to use standard `tel:` links with user confirmation, and native dialer integration where available.

### 2. Chat Composer & Keyboard
- Fix the `visualViewport` logic in `ChatWindow.tsx` and `PersonaChat.tsx` to precisely pin the composer above the mobile keyboard with zero gap.
- Implement vertical text wrapping for long transcripts and messages in `PromptInputTextarea`, ensuring controls (Mic, Send) remain in fixed positions and never shift horizontally.
- Standardize the composer width to a responsive `max-w-4xl` for a more compact and professional appearance across all screen sizes.

### 3. Voice-to-Text Workflow
- Upgrade `useDictation` to automatically process and transcribe speech after a configurable pause (1.5s), eliminating the need for a manual "Translate" button.
- Ensure transcripts appear directly in the composer for review before manual sending, preserving the multilingual recognition of English, Pidgin, and other supported languages.
- Maintain consistent voice selection (male/female) across AI modes, ensuring the assistant's personality remains stable.

### 4. PWA & Android Hardening
- Audit and stabilize the PWA Service Worker (`public/sw.js`) to ensure successful registration, activation, and offline fallback in production.
- Refine `manifest.webmanifest` to enlarge the primary BQ Sqwad AI logo artwork for better visibility on Android and iOS launchers.
- Address Android 15+ edge-to-edge layout issues by ensuring the UI respects system bars, cutouts, and keyboard insets via `safe-area-inset` CSS variables.

### 5. Production Reliability
- Harden the AI Orchestrator (`src/lib/orchestrator.ts`) to prevent valid messages from being ignored or resulting in silent "Processing..." failures.
- Implement robust error states and "Retry" buttons for API or network failures, ensuring the user's message is never lost.
- Perform a complete production acceptance test on the deployed website and PWA across mobile and desktop devices.

## Technical Details

- **Device Actions**: Standardized through `DeviceActionBridge` interface; uses `window.BQNative` when available.
- **Keyboard Handling**: Uses `visualViewport` `resize` and `scroll` events to calculate `translateY` offset dynamically.
- **Dictation**: Upgraded with RMS-based voice activity detection (VAD) for automatic turn-endings.
- **Layout**: Transitioned to `h-dvh` and `min-h-dvh` with `overscroll-behavior: none` for stable mobile scrolling.
- **Logo Assets**: Scaling icons in `public/` to maximize artwork occupancy within the 192x192 and 512x512 bounds.
