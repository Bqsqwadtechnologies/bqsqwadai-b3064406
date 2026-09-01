---
name: Admin long-video training for the BQ Sqwad AI Agent
description: Rules for the admin-only long video upload, transcription, analysis and Agent knowledge pipeline
type: feature
---
Admin → AI services → Video Training. Admin-only (`system.manage`), for the BQ Sqwad AI Agent ONLY — never HeyGen and never a foundation-model fine-tune.

- Uploads are sliced in the browser into 16 MB parts (`PART_SIZE`) and PUT to signed per-slice storage URLs; max 2 GB. A 1h30–2h+ video is NEVER loaded into browser memory (duration is read from metadata only) and slices are resumable from `partsUploaded`.
- Pipeline stages: Upload → Storage validation → Transfer to model → Processing → Transcription → Analysis → Dataset → Agent knowledge → Evaluation → New Agent version. The server advances ONE bounded step per `advanceVideoTraining` call; the dashboard polls it.
- All percentages must be real (slice counts and server stages) — no simulated progress.
- Transcription/analysis provider is Google Gemini (video understanding); missing `Geminiapikey` disables uploads with a visible warning.
- Approval is manual: analysed → admin approves → privacy filter → `agentMaterials` corpus + distilled `config/training` entries prefixed `agentvid_` → before/after overlap evaluation → version snapshot.
