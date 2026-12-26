/** Syntax-highlighted code editor for BQ-Codron (open-source CodeMirror 6). */
import { useEffect, useRef } from "react";
import { EditorView, basicSetup } from "codemirror";
import { EditorState, Compartment } from "@codemirror/state";
import { keymap, Decoration, type DecorationSet } from "@codemirror/view";
import { StateEffect, StateField } from "@codemirror/state";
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

/** Briefly highlights the line a search result or error pointed at. */
const flashLine = StateEffect.define<number | null>();
const flashField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes);
    for (const e of tr.effects) {
      if (!e.is(flashLine)) continue;
      if (e.value == null) return Decoration.none;
      const line = tr.state.doc.line(e.value);
      return Decoration.set([Decoration.line({ class: "cm-bq-flash" }).range(line.from)]);
    }
    return deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

/** A request to jump to a line. `nonce` changes each time so the same line can be revisited. */
export type CodeEditorJump = { line: number; nonce: number };

export function CodeEditor({
  path,
  value,
  onChange,
  onSave,
  jump,
  readOnly = false,
}: {
  path: string;
  value: string;
  onChange: (v: string) => void;
  onSave: () => void;
  /** Scrolls to, selects and highlights this 1-based line once the file is loaded. */
  jump?: CodeEditorJump | null;
  readOnly?: boolean;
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
          flashField,
          EditorState.readOnly.of(readOnly),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) handlers.current.onChange(u.state.doc.toString());
          }),
          EditorView.theme({
            "&": { height: "100%", fontSize: "13px" },
            ".cm-scroller": { fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" },
            ".cm-bq-flash": {
              backgroundColor: "color-mix(in oklab, var(--neon, #22d3ee) 22%, transparent)",
              transition: "background-color 600ms ease",
            },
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
  }, [path, readOnly]);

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

  const lastJump = useRef<number | null>(null);
  useEffect(() => {
    const v = view.current;
    if (!v || !jump || lastJump.current === jump.nonce) return;
    // Wait until the requested file's text is in the editor.
    if (v.state.doc.toString() !== value) return;
    lastJump.current = jump.nonce;
    const lineNo = Math.min(Math.max(1, Math.floor(jump.line)), v.state.doc.lines);
    const line = v.state.doc.line(lineNo);
    v.dispatch({
      selection: { anchor: line.from, head: line.to },
      effects: [EditorView.scrollIntoView(line.from, { y: "center" }), flashLine.of(lineNo)],
    });
    v.focus();
    const t = window.setTimeout(() => view.current?.dispatch({ effects: flashLine.of(null) }), 2200);
    return () => window.clearTimeout(t);
  }, [jump, value, path]);

  return (
    <div ref={host} className="min-h-0 flex-1 overflow-hidden rounded-lg border border-border" />
  );
}
