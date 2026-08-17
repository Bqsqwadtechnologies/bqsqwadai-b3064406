# BQ Sqwad AI — Professional Live Assistant Overhaul Plan

Restructure the AI Live system into a premium, futuristic multimodal experience (Voice, Camera, Avatar) with optimized visuals and interaction flow.

## User Review Required
> [!IMPORTANT]
> - The existing "Smart Camera" and various modes (Describe, Read, Identify, etc.) will be reorganized into a cleaner hierarchy.
> - The circular voice visualizer will replace the current bar-based level meter.

## Proposed Changes

### Core Architecture & State
- Refactor `LiveAssistant.tsx` to handle high-level routing between **Voice** and **Camera** modes.
- Ensure mode switching does not auto-start sessions or microphone recording.
- Maintain UID isolation and credit validation using existing backend hooks.

### AI Live Voice (Premium Interface)
- Create `LiveVoiceView.tsx`: A dedicated full-screen voice experience.
- **Circular Interface**: A large central orb/circle with reactive animations.
- **States**:
  - `Idle`: Soft breathing animation.
  - `Listening`: Pulses and waveform intensity mapped to real-time microphone level.
  - `Processing`: Subtle shimmering ring (replaces "Thinking..." text).
  - `Speaking`: Waveform animation synced with AI audio output.
- **Natural Interaction**: Automatically detect end-of-speech and trigger processing without manual button presses.

### AI Live Camera (Multimodal Options)
- Create `LiveCameraView.tsx`: Independent camera/avatar interface.
- **Visual Options**: Professional selector for:
  - **Real Camera**: Front/back toggle with permission handling.
  - **Male AI Avatar**: Futuristic, professional representation with subtle idle/speaking animations.
  - **Female AI Avatar**: Professional futuristic representation.
- **Independent Control**: User explicitly starts the camera or avatar; switching to this mode stays idle by default.

### Dashboard Restructure (Hierarchy)
- **Top**: Title, status indicator (subtle), and session settings.
- **Center**: Active visual area (The Voice Circle or Camera/Avatar Preview).
- **Bottom**: Clean, grouped controls (Mute, End, Flip Camera, AI Voice toggle) and the main Mode Switcher (Voice ↔ Camera).
- **Typography**: Scaled up for readability, high contrast (text-white) against pure black backgrounds.

### Performance & Polish
- Use `framer-motion` for fluid, hardware-accelerated animations.
- Standardize all buttons, icons, and spacing for a premium feel.
- Optimize for mobile (Android PWA) with reachable touch targets and robust keyboard handling.

## Technical Details
- Animations: Use `voice.level` and `presenterLevelRef` to drive SVG/Canvas visualizations.
- Permissions: Proper async handling of `getUserMedia` with clear error UI.
- Layout: Pure black (#000000) background with high-contrast white elements and neon accents.
