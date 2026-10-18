import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export type PastedSection = { id?: string; heading: string; body: string };

/** Split a pasted legal document into headed sections. */
export function arrangeIntoSections(text: string): PastedSection[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const out: PastedSection[] = [];
  let cur: PastedSection | null = null;
  const words = (l: string) => l.split(/\s+/).length;
  const isHeading = (raw: string, next: string | undefined) => {
    const l = raw.trim();
    if (!l || l.length > 120) return false;
    if (/^#{1,6}\s+\S/.test(l)) return true;
    if (/^\*\*[^*]+\*\*:?$/.test(l)) return true;
    if (/^(section|article|part|phase|chapter)\s+[\dIVXivx]+\b/i.test(l) && words(l) <= 14) return true;
    if (/^\d{1,2}(\.\d{1,2})*[.)]?\s+[A-Z][^.!?]*[:.]?$/.test(l) && words(l) <= 12) return true;
    if (/[A-Z]/.test(l) && l === l.toUpperCase() && words(l) <= 10) return true;
    if (/:$/.test(l) && words(l) <= 8) return true;
    return (
      words(l) <= 8 && !/[.,;!?]$/.test(l) && /^[A-Z]/.test(l) && !!next?.trim() && !/^[-*•]/.test(l)
    );
  };
  const clean = (h: string) =>
    h.trim().replace(/^#{1,6}\s+/, "").replace(/^\*\*|\*\*:?$/g, "").replace(/:$/, "").trim();
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const prevBlank = i === 0 || !lines[i - 1]!.trim();
    if (prevBlank && isHeading(line, lines[i + 1])) {
      if (cur) out.push(cur);
      cur = { heading: clean(line).slice(0, 200), body: "" };
      continue;
    }
    if (!cur) {
      if (!line.trim()) continue;
      cur = { heading: "Introduction", body: "" };
    }
    cur.body += (cur.body ? "\n" : "") + line.replace(/^\s*[•*]\s+/, "- ");
  }
  if (cur) out.push(cur);
  return out
    .map((s) => ({ heading: s.heading || "Section", body: s.body.replace(/\n{3,}/g, "\n\n").trim() }))
    .slice(0, 200);
}

export function LegalPasteImport({
  onImport,
}: {
  onImport: (rows: PastedSection[], mode: "replace" | "append") => void;
}) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const go = (mode: "replace" | "append") => {
    const rows = arrangeIntoSections(text);
    if (!rows.length) {
      toast.error("Paste some text first.");
      return;
    }
    onImport(rows, mode);
    setText("");
    setOpen(false);
  };
  return (
    <div className="rounded-xl border border-border bg-card/40 p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">Paste full document</p>
          <p className="text-xs text-muted-foreground">
            Paste the entire text — it is arranged into sections automatically from its headings.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => setOpen((v) => !v)}>
          {open ? "Close" : "Paste text"}
        </Button>
      </div>
      {open && (
        <div className="mt-3 space-y-2">
          <Textarea
            className="min-h-64 font-mono text-xs"
            placeholder="Paste your full Privacy Policy or Terms here…"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => go("replace")}>
              Replace all sections
            </Button>
            <Button size="sm" variant="outline" onClick={() => go("append")}>
              Add to end
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
