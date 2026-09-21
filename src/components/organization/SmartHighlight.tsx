/**
 * Smart Highlight renderer.
 *
 * The assistant marks source-backed facts as ==fact== and prefixes anything it
 * reasoned itself with "Inference:". This component paints those two kinds
 * differently so a reader can always tell retrieved information from the AI's
 * own reasoning. It renders text only — it never adds a highlight of its own.
 */
export function SmartHighlight({ text, enabled }: { text: string; enabled: boolean }) {
  if (!enabled) return <span className="whitespace-pre-wrap">{text}</span>;

  return (
    <span className="whitespace-pre-wrap">
      {text.split("\n").map((line, lineIndex) => {
        const inference = line.trimStart().toLowerCase().startsWith("inference:");
        return (
          <span key={lineIndex} className={inference ? "text-muted-foreground italic" : undefined}>
            {line.split(/(==[^=]+==)/g).map((part, index) =>
              part.startsWith("==") && part.endsWith("==") && part.length > 4 ? (
                <mark
                  key={index}
                  className="rounded bg-yellow-300/20 px-1 font-medium text-yellow-200"
                  title="From your organization's knowledge base"
                >
                  {part.slice(2, -2)}
                </mark>
              ) : (
                <span key={index}>{part}</span>
              ),
            )}
            {"\n"}
          </span>
        );
      })}
    </span>
  );
}
