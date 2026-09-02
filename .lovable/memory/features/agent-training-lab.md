---
name: BQ Sqwad AI Agent Training Lab
description: Rules for the consent-gated agent training pipeline, evaluation metrics, and admin activation controls
type: feature
---
Pipeline: consented interactions → privacy filter (re-redaction + hard exclusion of credentials/cards) → knowledge dataset → distilled knowledge entries in `config/training` (RAG layer) → evaluation.

- No OpenAI/Gemini foundation model is ever fine-tuned; no provider key is read or exposed by the pipeline.
- The agent itself is OFF by default (`config/bqAgent.active = false`) and only an admin with `system.manage` can activate it.
- Training/ingestion (`trainingEnabled`) stays ON until an admin deactivates it.
- Evaluation must be a real measurable number: token-overlap F1 (%) against held-out recorded replies, reported as before → after per job.
- Agent-generated knowledge entries are prefixed `[Agent]` with ids `agent_<jobId>_<n>`; the knowledge layer is capped at 80 entries.
- Admin surface: Admin → AI services → AI Agent Lab (jobs, metrics, activation switches, live agent test).
- Lab layout is fixed: TOP = "Ask BQ Sqwad AI Agent" (chat, image, memory, video, verification); BELOW = status/controls, diagnostics, material ingestion, Training History, versions.
- Training History is one database-backed feed (`listAgentActivity`) merging training jobs, materials, long-video trainings and version snapshots.
- Agent video generation is its own path (`agent-video.server.ts`, Veo via the secure backend, stored in managed storage). HeyGen is never used for the Agent.
- Retrieval verification (`verifyAgentRetrieval`) auto-builds questions from approved knowledge and asks them with NO chat history; pass threshold is 15% token overlap.
