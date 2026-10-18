---
name: Main chat provider and Gemini fallback
description: OpenAI (service account key) is primary for chat; Gemini is the automatic backup whenever OpenAI fails
type: preference
---
User (Sep 2026) explicitly asked: automatically fall back to Gemini any time OpenAI fails.
- Main chat, voice, Business AI, Organization AI: OpenAI first, then Gemini (direct key), then gateway Gemini.
- Implemented via withFallback in src/lib/ai-fallback.server.ts; only replays when OpenAI fails before any output. Stop/abort is never treated as a failure.
- This supersedes the earlier "no fallbacks" rule.
