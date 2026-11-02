import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { RequireAuth } from "@/components/RequireAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getFirebaseAuth } from "@/lib/firebase";
import { decryptSecret, type EncryptedBlob } from "@/lib/secret-chat-crypto";
import { toast } from "sonner";

type SecretItem = { id: string; updatedAt: string };
type SecretRecord = { primary: EncryptedBlob; recovery: EncryptedBlob; updatedAt: string };
type DecryptedSecret = { title: string; transcript: string };

async function authHeaders(): Promise<HeadersInit> {
  const user = getFirebaseAuth().currentUser;
  if (!user) throw new Error("Sign in required.");
  return { Authorization: `Bearer ${await user.getIdToken()}`, Accept: "application/json" };
}

function SecretChatsPage() {
  const [items, setItems] = useState<SecretItem[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [record, setRecord] = useState<SecretRecord | null>(null);
  const [password, setPassword] = useState("");
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [opened, setOpened] = useState<DecryptedSecret | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const lock = useCallback(() => {
    setOpened(null);
    setPassword("");
    setRecord(null);
    setSelected(null);
    setRecoveryMode(false);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/native/secret-chats", { headers: await authHeaders(), cache: "no-store" });
      const payload = await response.json().catch(() => ({})) as { chats?: SecretItem[]; error?: string };
      if (!response.ok) throw new Error(payload.error || "Could not load secret chats.");
      setItems(payload.chats || []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load secret chats.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!opened) return;
    let timeout = window.setTimeout(lock, 5 * 60 * 1000);
    const resetTimer = () => {
      window.clearTimeout(timeout);
      timeout = window.setTimeout(lock, 5 * 60 * 1000);
    };
    const onVisibility = () => { if (document.visibilityState !== "visible") lock(); };
    const events = ["pointerdown", "keydown", "touchstart"] as const;
    events.forEach((event) => window.addEventListener(event, resetTimer, { passive: true }));
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearTimeout(timeout);
      events.forEach((event) => window.removeEventListener(event, resetTimer));
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [opened, lock]);

  const choose = async (id: string) => {
    lock();
    setBusy(true);
    try {
      const response = await fetch(`/api/native/secret-chats?chatId=${encodeURIComponent(id)}`, { headers: await authHeaders(), cache: "no-store" });
      const payload = await response.json().catch(() => ({})) as { chat?: SecretRecord; error?: string };
      if (!response.ok || !payload.chat) throw new Error(payload.error || "Could not open this secret chat.");
      setSelected(id);
      setRecord(payload.chat);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open this secret chat.");
    } finally {
      setBusy(false);
    }
  };

  const unlock = async () => {
    if (!record || !password) return;
    setBusy(true);
    try {
      const blob = recoveryMode ? record.recovery : record.primary;
      const plaintext = await decryptSecret(password, blob);
      const parsed = JSON.parse(plaintext) as DecryptedSecret;
      if (typeof parsed.transcript !== "string" || typeof parsed.title !== "string") throw new Error("Secret chat content is invalid.");
      setOpened(parsed);
      setPassword("");
    } catch {
      toast.error("That password or recovery code could not unlock this secret chat.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!selected || !window.confirm("Permanently delete this encrypted secret chat?")) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/native/secret-chats?chatId=${encodeURIComponent(selected)}`, {
        method: "DELETE", headers: await authHeaders(),
      });
      if (!response.ok) throw new Error("Could not delete this secret chat.");
      lock();
      await load();
      toast.success("Secret chat deleted.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete this secret chat.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <RequireAuth>
      <main className="mx-auto flex min-h-[70vh] w-full max-w-3xl flex-col gap-5 p-4 sm:p-6">
        <header>
          <h1 className="text-2xl font-semibold">Secret chats</h1>
          <p className="mt-1 text-sm text-muted-foreground">Encrypted conversations are stored as ciphertext. Unlock content only when you need it; this page locks after five minutes of inactivity or when hidden.</p>
        </header>
        {opened ? (
          <section className="space-y-4 rounded-2xl border p-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-semibold">{opened.title}</h2>
              <Button variant="outline" onClick={lock}>Lock now</Button>
            </div>
            <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap break-words text-sm">{opened.transcript}</pre>
            <Button variant="destructive" onClick={() => void remove()} disabled={busy}>Delete secret chat</Button>
          </section>
        ) : record ? (
          <section className="space-y-3 rounded-2xl border p-4">
            <h2 className="font-semibold">Unlock secret chat</h2>
            <p className="text-xs text-muted-foreground">Chat ID: {selected}</p>
            <Input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder={recoveryMode ? "Recovery code" : "Password"} autoComplete="off" />
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void unlock()} disabled={busy || !password}>{busy ? "Unlocking…" : "Unlock"}</Button>
              <Button variant="outline" onClick={() => { setRecoveryMode((value) => !value); setPassword(""); }}>{recoveryMode ? "Use password" : "Use recovery code"}</Button>
              <Button variant="ghost" onClick={lock}>Cancel</Button>
            </div>
            <p className="text-xs text-muted-foreground">Biometric/WebAuthn unlock is not enabled in this web flow. The secret chat is not sent to the AI model from this viewer.</p>
          </section>
        ) : (
          <section className="space-y-3">
            {loading ? <p className="text-sm text-muted-foreground">Loading encrypted chats…</p> : items.length === 0 ? <p className="rounded-xl border p-5 text-sm text-muted-foreground">No secret chats saved yet.</p> : items.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-3 rounded-xl border p-4">
                <div className="min-w-0">
                  <p className="truncate font-medium">Secret chat</p>
                  <p className="text-xs text-muted-foreground">Updated {item.updatedAt ? new Date(item.updatedAt).toLocaleString() : "—"}</p>
                </div>
                <Button variant="outline" onClick={() => void choose(item.id)} disabled={busy}>Unlock</Button>
              </div>
            ))}
          </section>
        )}
      </main>
    </RequireAuth>
  );
}

export const Route = createFileRoute("/secret-chats")({ component: SecretChatsPage });
