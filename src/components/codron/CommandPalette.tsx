/**
 * BQ-Codron command palette (Ctrl/Cmd+K): jump to any panel, open a file or run
 * a workspace command from the keyboard. The Android app has the same list in
 * a search sheet.
 */
import { useEffect, useMemo, useState } from "react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { FileCode2 } from "lucide-react";

export type PaletteAction = {
  id: string;
  label: string;
  group: "Go to" | "Actions";
  icon?: React.ReactNode;
  shortcut?: string;
  run: () => void;
};

export function CommandPalette({
  actions,
  files,
  onOpenFile,
}: {
  actions: PaletteAction[];
  files: string[];
  onOpenFile: (path: string) => void;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const groups = useMemo(
    () => ({
      go: actions.filter((a) => a.group === "Go to"),
      act: actions.filter((a) => a.group === "Actions"),
    }),
    [actions],
  );
  const pick = (fn: () => void) => {
    setOpen(false);
    setTimeout(fn, 0);
  };
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="hidden items-center gap-2 rounded-md border px-2 py-1 text-xs text-muted-foreground hover:bg-muted md:inline-flex"
        aria-label="Open command palette"
      >
        Search or run a command
        <kbd className="rounded border bg-muted px-1 font-mono text-[10px]">Ctrl K</kbd>
      </button>
      <CommandDialog open={open} onOpenChange={setOpen}>
        <CommandInput placeholder="Type a command or file name…" />
        <CommandList>
          <CommandEmpty>Nothing found.</CommandEmpty>
          <CommandGroup heading="Actions">
            {groups.act.map((a) => (
              <CommandItem key={a.id} value={`action ${a.label}`} onSelect={() => pick(a.run)}>
                {a.icon}
                <span>{a.label}</span>
                {a.shortcut && <CommandShortcut>{a.shortcut}</CommandShortcut>}
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandSeparator />
          <CommandGroup heading="Go to">
            {groups.go.map((a) => (
              <CommandItem key={a.id} value={`go ${a.label}`} onSelect={() => pick(a.run)}>
                {a.icon}
                <span>{a.label}</span>
              </CommandItem>
            ))}
          </CommandGroup>
          {files.length > 0 && (
            <>
              <CommandSeparator />
              <CommandGroup heading="Files">
                {files.slice(0, 300).map((f) => (
                  <CommandItem
                    key={f}
                    value={`file ${f}`}
                    onSelect={() => pick(() => onOpenFile(f))}
                  >
                    <FileCode2 />
                    <span className="truncate font-mono text-xs">{f}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </>
          )}
        </CommandList>
      </CommandDialog>
    </>
  );
}
