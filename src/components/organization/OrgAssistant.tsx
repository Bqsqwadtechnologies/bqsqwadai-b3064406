/**
 * Organization AI assistant panel.
 *
 * Answers come from the server, which retrieves only knowledge the signed-in
 * member is allowed to read and charges the measured usage. Sources actually
 * used are listed under each answer; when none were used the answer says so
 * rather than pretending an internal fact exists.
 */
import { useRef, useState } from "react";
import { Loader2, Send, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { SmartHighlight } from "@/components/organization/SmartHighlight";
import { BqLoader, BqStreamText } from "@/components/BqLoader";
import { useElapsed } from "@/hooks/useElapsed";
import { askOrganizationAssistant } from "@/lib/organization.functions";

type Turn = {
  role: "user" | "assistant";
  content: string;
  sources?: Array<{ id: string; title: string; scope: string; version: number }>;
  highlight?: boolean;
  credits?: number;
};

export function OrgAssistant({
  orgId,
  workspaceId,
  idToken,
  locked,
  lockReason,
  showCredits = false,
}: {
  /** Organization admins may see per-turn usage; everyone else never sees charges. */
  showCredits?: boolean;
  orgId: string;
  workspaceId: string | null;
  idToken: () => Promise<string>;
  locked: boolean;
  lockReason: string | null;
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [taskStartedAt, setTaskStartedAt] = useState<number | null>(null);
  const elapsed = useElapsed(taskStartedAt ?? Date.now(), busy ? undefined : taskStartedAt ? Date.now() : undefined);
  const endRef = useRef<HTMLDivElement>(null);

  async function send() {
    const question = draft.trim();
    if (!question || busy) return;
    setDraft("");
    setTurns((prev) => [...prev, { role: "user", content: question }]);
    setBusy(true);
    setTaskStartedAt(Date.now());
    try {
      const history = turns.slice(-16).map((t) => ({ role: t.role, content: t.content }));
      const result = await askOrganizationAssistant({
        data: {
          idToken: await idToken(),
          orgId,
          ...(workspaceId ? { workspaceId } : {}),
          question,
          history,
        },
      });
      setTurns((prev) => [
        ...prev,
        {
          role: "assistant",
          content: result.answer,
          sources: result.sources,
          highlight: result.smartHighlight,
          credits: result.usage.creditsCharged,
        },
      ]);
      requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: "smooth" }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That question could not be answered.");
      setTurns((prev) => [
        ...prev,
        {
          role: "assistant",
          content:
            error instanceof Error
              ? `${error.message}`
              : "That question could not be answered and nothing was charged.",
        },
      ]);
    } finally {
      setBusy(false);
      setTaskStartedAt(null);
    }
  }

  if (locked) {
    return (
      <div className="panel p-6 text-sm text-muted-foreground">
        {lockReason ?? "An active organization plan is required to use the assistant."}
      </div>
    );
  }

  return (
    <div className="panel flex h-[32rem] flex-col p-4">
      <div className="flex-1 space-y-4 overflow-y-auto pr-1">
        {turns.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Ask about your policies, documents, projects or teams. Answers use only the knowledge
            your role is allowed to see.
          </p>
        ) : null}
        {turns.map((turn, index) => (
          <div key={index} className={turn.role === "user" ? "text-right" : ""}>
            <div
              className={
                turn.role === "user"
                  ? "inline-block max-w-[85%] rounded-2xl bg-card px-4 py-2 text-left text-sm"
                  : "rounded-2xl border border-border/50 bg-card/40 px-4 py-3 text-sm"
              }
            >
              {turn.role === "assistant" ? (
                <BqStreamText text={turn.content} streaming={false}><SmartHighlight text={turn.content} enabled={turn.highlight === true} /></BqStreamText>
              ) : (
                <span className="whitespace-pre-wrap">{turn.content}</span>
              )}
            </div>
            {turn.role === "assistant" && turn.sources && turn.sources.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-1">
                {turn.sources.map((source) => (
                  <Badge key={source.id} variant="secondary" className="text-[10px]">
                    {source.title} · {source.scope} · v{source.version}
                  </Badge>
                ))}
              </div>
            ) : null}
            {showCredits && turn.role === "assistant" && typeof turn.credits === "number" && turn.credits > 0 ? (
              <p className="mt-1 text-[10px] text-muted-foreground">
                {turn.credits.toFixed(4)} credits
              </p>
            ) : null}
          </div>
        ))}
        {busy && <div className="flex items-center gap-2 text-xs text-muted-foreground"><BqLoader size={20} label="Working with organization knowledge" /><span>Elapsed {elapsed}</span></div>}
        <div ref={endRef} />
      </div>

      <div className="mt-3 flex items-end gap-2">
        <Textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              void send();
            }
          }}
          placeholder="Ask the Organization AI…"
          rows={2}
          className="resize-none"
          aria-label="Ask the Organization AI"
        />
        <Button onClick={() => void send()} disabled={busy || draft.trim().length === 0} className="gap-2">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          Ask
        </Button>
      </div>
      <p className="mt-2 flex items-center gap-1 text-[10px] text-muted-foreground">
        <Sparkles className="size-3" /> Highlighted words come from your knowledge base; lines marked
        “Inference” are the AI’s own reasoning.
      </p>
    </div>
  );
}
