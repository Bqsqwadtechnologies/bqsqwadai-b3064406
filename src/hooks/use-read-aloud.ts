import { useEffect, useRef, useState } from "react";
import type { UIMessage } from "ai";
import { cancelSpeech, createSpeechStream } from "@/lib/speech";
import { readLocalVoiceSettings, speedRate } from "@/lib/voice-settings";
import { useAuth } from "@/lib/auth-context";

const STORAGE_KEY_BASE = "bq.readAloud";

function textOf(message: UIMessage | undefined): string {
  if (!message) return "";
  return (message.parts ?? [])
    .map((part) => (part.type === "text" ? ((part as { text?: string }).text ?? "") : ""))
    .join("");
}

/**
 * Streaming read-aloud: the voice starts speaking the moment the first words
 * of the answer arrive and keeps speaking each new sentence as it streams in —
 * it never waits for the full response.
 */
export function useReadAloud(messages: UIMessage[], streaming: boolean) {
  const { profile } = useAuth();
  const uid = profile?.uid || "anon";
  const storageKey = `${STORAGE_KEY_BASE}:${uid}`;

  const [enabled, setEnabled] = useState(false);
  const streamRef = useRef<ReturnType<typeof createSpeechStream> | null>(null);
  const spokenRef = useRef("");
  const messageIdRef = useRef<string | null>(null);

  useEffect(() => {
    try {
      setEnabled(window.localStorage.getItem(storageKey) === "1");
    } catch {
      /* storage unavailable */
    }
  }, [storageKey]);

  const toggle = () => {
    setEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(storageKey, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      if (!next) {
        streamRef.current?.end();
        streamRef.current = null;
        cancelSpeech();
      }
      return next;
    });
  };

  useEffect(() => {
    if (!enabled) return;
    const last = messages[messages.length - 1];
    if (!last || last.role !== "assistant") return;

    // Read aloud always uses the account's saved voice, language and speed —
    // the same settings Live Voice speaks with, never a silent default voice.
    const openStream = () => {
      const saved = readLocalVoiceSettings();
      return createSpeechStream({
        voiceId: saved.voiceId,
        lang: saved.language,
        rate: speedRate(saved.speed),
      });
    };

    // A new assistant message always starts a fresh spoken session.
    if (messageIdRef.current !== last.id) {
      streamRef.current?.end();
      messageIdRef.current = last.id;
      spokenRef.current = "";
      streamRef.current = openStream();
    }
    const full = textOf(last);
    if (full.length > spokenRef.current.length) {
      const pending = full.slice(spokenRef.current.length);
      // Text that lands after the stream was closed (the final server rewrite)
      // still gets spoken instead of being silently dropped.
      if (!streamRef.current) streamRef.current = openStream();
      streamRef.current.push(pending);
      spokenRef.current = full;
    }
    if (!streaming) {
      streamRef.current?.end();
      streamRef.current = null;
    }
  }, [messages, streaming, enabled]);

  useEffect(() => () => cancelSpeech(), []);

  return { readAloud: enabled, toggleReadAloud: toggle };
}
