# Plan - Voice-to-Text Live Composer Fix

Fix the Voice-to-Text (Dictation) interface to provide a seamless, real-time voice input experience with a professional audio visualization, as requested.

## User Review Required

> [!IMPORTANT]
> The Voice-to-Text mode will now replace the text input area with a dedicated live listening interface when active.

## Proposed Changes

### Components & UI

#### `DictationBar.tsx`
- Complete redesign to fulfill the "Voice Input Mode" requirement.
- When recording, it will occupy the full composer area (replacing the text input).
- Integration of the new `VoiceVisualizer` component.
- Removal of the harsh red bars, replaced with a smooth neon wave animation.
- Controls (Stop, Discard, Convert) will be repositioned for a cleaner "voice assistant" feel.

#### `VoiceVisualizer.tsx` (New)
- A dedicated canvas-based audio visualizer.
- Responsive to real-time microphone amplitude from `useDictation`.
- Smooth horizontal animation moving from right to left (Send button towards the left).
- Neon theme consistent with the BQ Sqwad AI brand.

#### `ChatWindow.tsx` & `PersonaChat.tsx`
- Update the layout logic to hide the `PromptInputTextarea` when `dictation.state === 'recording'`.
- Ensure the `DictationBar` is rendered inside the composer area for a unified transition.
- Maintain existing specialized routing (PDF, Image, etc.) and model logic.

### Logic & Performance

#### `useDictation.ts`
- Ensure level detection is optimized for visual representation.
- Maintain the manual Dictation workflow: Record -> Stop -> Edit (Preview) -> Send.

## Technical Details

- Use the **Web Audio API** via `analyser.getByteFrequencyData` or `getByteTimeDomainData` to drive the `VoiceVisualizer`.
- Implement **CSS transitions** and **React state** for smooth switching between text and voice modes (0.1-0.2s duration).
- Use **HTML5 Canvas** for the visualizer to ensure high performance (60fps) without blocking the UI thread.
- Ensure **Z-index** and **Absolute positioning** within the composer container prevent layout shifts.

## Verification Plan

### Automated Tests
- Run Playwright scripts to verify the visibility transition of the composer when clicking the Mic icon.
- Verify that `dictation.state` correctly toggles the UI elements.

### Manual Verification
- Test microphone activation on mobile and desktop.
- Verify the waveform reacts to loudness and silence.
- Confirm the "Convert to text" step correctly populates the composer before sending.
