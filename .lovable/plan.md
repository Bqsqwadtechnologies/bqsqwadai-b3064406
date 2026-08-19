# Chat Composer & Voice-to-Text Enhancement Plan

Refine the chat composer for compactness, fix control layout bugs during text expansion, improve keyboard behavior, and automate the voice-to-text workflow with pause detection.

## Proposed Changes

### 1. Chat UI & Responsiveness
- **Compact Composer**: Reduce `max-w-6xl` to `max-w-4xl` for a cleaner, more portable look on desktop while maintaining responsiveness.
- **Fixed Layout**: Overhaul the flex structure of the composer to ensure Microphone, Send, and Upload controls have reserved space.
- **Text Wrapping**: Replace current horizontal expansion logic with strict `whitespace-pre-wrap` and `break-words` in a vertically scrolling `PromptInputTextarea`.
- **Vertical Alignment**: Ensure all controls stay vertically centered regardless of how many lines of text are typed.

### 2. Keyboard Inset Handling
- **Viewport Resilience**: Update `visualViewport` logic in `ChatWindow.tsx` and `PersonaChat.tsx` to explicitly reset `translateY` to `0` when the viewport height returns to full size, preventing "stuck" elevation.
- **Scroll Synchronization**: Ensure the message list scrolls to the bottom when the keyboard appears/disappears to maintain context.

### 3. Automated Voice-to-Text Workflow
- **Continuous Listening**: Modify `useDictation` to support a mode where transcription is triggered by a short configurable period of silence (e.g., 1.5s - 1.8s) while the microphone remains active.
- **Language Preservation**: Ensure the `onTranscribed` callback is called as soon as a segment is processed, appending the result directly to the chatbox input.
- **No Auto-Send**: The processed text will be placed in the composer, requiring the user to tap "Send" to finalize.
- **Live Feedback**: Show the raw transcript (or a "Processing..." indicator) inside the composer as it becomes available.

### 4. Code Changes

#### `src/components/chat/ChatWindow.tsx` & `src/components/chat/PersonaChat.tsx`
- Refactor the composer layout to reserve side columns for controls.
- Update `visualViewport` cleanup and reset logic.
- Remove redundant dictation UI elements in favor of the integrated multiline transcript view.

#### `src/hooks/use-dictation.ts`
- Add `autoTranscribe` and `silenceThreshold` options.
- Implement immediate `transcribeWav` call upon silence detection instead of waiting for a manual tap.
- Ensure the state transitions smoothly from "recording" to "transcribing" and back to "recording" or "idle" without breaking the user flow.

#### `src/components/chat/DictationBar.tsx`
- Simplify or merge into the main composer to avoid layout shifts.

## Technical Details
- **CSS**: Use `grid-template-columns: auto 1fr auto` for the composer to guarantee space for icons.
- **VAD**: Leverage the existing RMS-based detector in `use-dictation.ts` for pause detection.
- **TanStack**: No changes to routing or server functions; purely UI/UX logic.

## Verification Plan
- **Test A**: Type 10 lines of text. Verify icons don't move.
- **Test B**: Record speech, pause. Verify text appears automatically in the box.
- **Test C**: Open/close mobile keyboard. Verify composer returns to the bottom.
- **Test D**: Verify "Send" button only appears when text is present.
