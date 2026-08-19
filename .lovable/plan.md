# AI Live Camera & Voice Professional Fix Plan

## Goal
Fix root causes of AI Live Camera and Voice issues: remove internal AI identifiers, implement true full-screen responsive camera, and lock down voice selection persistence and accuracy.

## Proposed Changes

### 1. AI Live Camera Refinement
- **Remove "ChatGPT Luna 5.6"**: Scan `LiveAssistant.tsx` and `LiveCameraView.tsx` to remove all internal AI model/version displays.
- **True Full Screen**: Update `LiveCameraView.tsx` CSS and `LiveAssistant.tsx` layout to use `100dvh`, safe-area insets, and `object-cover` to ensure the camera fills the viewport on all devices (Android, tablets, desktops).
- **Responsive Positioning**: Ensure controls (Start, Flip, Mic, Settings) use absolute positioning relative to the viewport safe areas so they never clip or disappear.

### 2. Live Voice Engine Hardening
- **Strict Voice Locking**: Update `use-voice-engine.ts` and `speech.ts` to ensure `preferredVoiceId` is the single source of truth.
- **Prevent Auto-Switching**: Remove any logic that reverts voice selection or allows other components to overwrite the user's choice.
- **Microphone & Language Detection**:
  - Enhance `use-voice-engine.ts` VAD (Voice Activity Detection) to handle natural pauses and diverse accents.
  - Refine `api/voice-turn.ts` system instructions to prioritize detected speech language over the default "auto" hint, preventing forced translation.
  - Ensure Pidgin, Igbo, Yoruba, and other regional dialects are preserved in transcripts.

### 3. Session & Interaction Improvements
- **Barge-in / Interruption**: Hardened `interrupt()` in `use-voice-engine.ts` to ensure AI playback stops immediately when user speech is detected, preventing combined audio.
- **Permission Handling**: Ensure `LiveAssistant.tsx` provides clear feedback on camera/mic permission denial with an explicit retry mechanism.
- **Stream Verification**: Add checks to ensure the `videoRef` stream is the exact one being sampled for AI Vision input.

## Technical Details
- Use `Visual Viewport API` for mobile keyboard handling.
- Use `localStorage` + Profile Sync for cross-device voice persistence.
- Implement `480ms` VAD endpointing (Fast Mode) by default for responsiveness.
- Use `shadcn` / `Tailwind v4` for responsive layouts.

## Verification Plan
- **Camera**: Verify full-screen on mobile (Portrait/Landscape) and desktop. Confirm NO "Luna" text.
- **Voice**: Change to Male, ask 3 questions. Change to Female, ask 3 questions. Confirm no "drifting" back to default.
- **Language**: Speak in Pidgin/Nigerian English, verify the AI responds in kind without forced translation.
