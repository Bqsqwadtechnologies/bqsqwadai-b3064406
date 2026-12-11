/** Syntax-highlighted code editor for BQ-Codron (open-source CodeMirror 6). */
import { useEffect, useRef } from "react";
import { EditorView, basicSetup } from "codemirror";
import { EditorState, Compartment } from "@codemirror/state";
import { keymap } from "@codemirror/view";
import { indentWithTab } from "@codemirror/commands";
import { oneDark } from "@codemirror/theme-one-dark";

async function languageFor(path: string) {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  if (["js", "jsx", "mjs", "cjs"].includes(ext))
    return (await import("@codemirror/lang-javascript")).javascript({ jsx: true });
  if (["ts", "tsx", "mts", "cts"].includes(ext))
    return (await import("@codemirror/lang-javascript")).javascript({
      jsx: ext.endsWith("x"),
      typescript: true,
    });
  if (ext === "py") return (await import("@codemirror/lang-python")).python();
  if (["html", "htm", "vue", "svelte"].includes(ext))
    return (await import("@codemirror/lang-html")).html();
  if (["css", "scss", "less"].includes(ext)) return (await import("@codemirror/lang-css")).css();
  if (ext === "json") return (await import("@codemirror/lang-json")).json();
  if (["md", "markdown"].includes(ext))
    return (await import("@codemirror/lang-markdown")).markdown();
  return [];
}

export function CodeEditor({
  path,
  value,
  onChange,
  onSave,
}: {
  path: string;
  value: string;
  onChange: (v: string) => void;
  onSave: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const lang = useRef(new Compartment());
  const handlers = useRef({ onChange, onSave });
  handlers.current = { onChange, onSave };

  useEffect(() => {
    if (!host.current) return;
    const v = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          basicSetup,
          oneDark,
          keymap.of([
            indentWithTab,
            {
              key: "Mod-s",
              preventDefault: true,
              run: () => {
                handlers.current.onSave();
                return true;
              },
            },
          ]),
          lang.current.of([]),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) handlers.current.onChange(u.state.doc.toString());
          }),
          EditorView.theme({
            "&": { height: "100%", fontSize: "13px" },
            ".cm-scroller": { fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" },
          }),
        ],
      }),
    });
    view.current = v;
    return () => {
      v.destroy();
      view.current = null;
    };
    // The editor is created once per file path; content updates are applied below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  useEffect(() => {
    let cancelled = false;
    void languageFor(path).then((ext) => {
      if (!cancelled && view.current)
        view.current.dispatch({ effects: lang.current.reconfigure(ext) });
    });
    return () => {
      cancelled = true;
    };
  }, [path]);

  useEffect(() => {
    const v = view.current;
    if (v && v.state.doc.toString() !== value)
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } });
  }, [value]);

  return (
    <div ref={host} className="min-h-0 flex-1 overflow-hidden rounded-lg border border-border" />
  );
}
