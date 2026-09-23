/**
 * Renders the small, safe markup subset used by admin-editable legal sections.
 *
 * Supported: blank-line separated paragraphs, `- ` bullet lists, `1. ` ordered
 * lists, `**bold**` and `[label](url)` links. Nothing is rendered as raw HTML,
 * so administrator-authored copy can never inject markup or scripts.
 */
import type { ReactNode } from "react";

const INLINE = /(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/g;

function inline(text: string, keyPrefix: string): ReactNode[] {
  return text.split(INLINE).filter(Boolean).map((part, i) => {
    const key = `${keyPrefix}-${i}`;
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={key} className="font-semibold text-foreground">
          {part.slice(2, -2)}
        </strong>
      );
    }
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
    if (link) {
      const href = link[2]!;
      const external = /^https?:\/\//.test(href);
      return (
        <a
          key={key}
          href={href}
          className="text-neon hover:underline"
          {...(external ? { target: "_blank", rel: "noreferrer noopener" } : {})}
        >
          {link[1]}
        </a>
      );
    }
    return <span key={key}>{part}</span>;
  });
}

export function LegalMarkup({ body }: { body: string }) {
  const blocks = body.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);

  return (
    <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
      {blocks.map((block, bi) => {
        const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
        const bullets = lines.every((l) => l.startsWith("- "));
        const ordered = lines.every((l) => /^\d+[.)]\s/.test(l));

        if (bullets && lines.length) {
          return (
            <ul key={bi} className="list-disc space-y-2 pl-5">
              {lines.map((l, li) => (
                <li key={li}>{inline(l.slice(2), `${bi}-${li}`)}</li>
              ))}
            </ul>
          );
        }
        if (ordered && lines.length) {
          return (
            <ol key={bi} className="list-decimal space-y-2 pl-5">
              {lines.map((l, li) => (
                <li key={li}>{inline(l.replace(/^\d+[.)]\s*/, ""), `${bi}-${li}`)}</li>
              ))}
            </ol>
          );
        }
        return <p key={bi}>{inline(lines.join(" "), String(bi))}</p>;
      })}
    </div>
  );
}
