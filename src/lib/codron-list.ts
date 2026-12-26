/**
 * A30: workspace list search, sort and folders. Pure helpers shared by the
 * website list (Android mirrors them in core/CodronList.kt).
 */
export type CodronSort = "recent" | "name" | "created";
export const CODRON_SORTS: { id: CodronSort; label: string }[] = [
  { id: "recent", label: "Last used" },
  { id: "name", label: "Name" },
  { id: "created", label: "Newest" },
];
export const NO_FOLDER = "";

export type ListItem = {
  name: string;
  template: string;
  folder?: string;
  lastActiveAt: string;
  createdAt: string;
};

/** Trim, collapse spaces and cap folder names; empty means "no folder". */
export function cleanFolder(value: string | undefined | null): string {
  return String(value ?? "")
    .replace(/[\u0000-\u001f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);
}

/** Folder names in use, alphabetical, case-insensitive unique. */
export function foldersOf(items: ListItem[]): string[] {
  const seen = new Map<string, string>();
  for (const it of items) {
    const f = cleanFolder(it.folder);
    if (f && !seen.has(f.toLowerCase())) seen.set(f.toLowerCase(), f);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

/**
 * Filter by folder (null = all) and a search over name, template label and
 * folder (every word must match), then sort.
 */
export function filterWorkspaces<T extends ListItem>(
  items: T[],
  opts: {
    query?: string;
    folder?: string | null;
    sort?: CodronSort;
    label?: (t: string) => string;
  },
): T[] {
  const words = (opts.query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const folder = opts.folder == null ? null : cleanFolder(opts.folder).toLowerCase();
  const label = opts.label ?? ((t: string) => t);
  const out = items.filter((it) => {
    if (folder !== null && cleanFolder(it.folder).toLowerCase() !== folder) return false;
    if (!words.length) return true;
    const hay = `${it.name} ${label(it.template)} ${it.template} ${it.folder ?? ""}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  const sort = opts.sort ?? "recent";
  return out.sort((a, b) =>
    sort === "name"
      ? a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true })
      : sort === "created"
        ? b.createdAt.localeCompare(a.createdAt)
        : b.lastActiveAt.localeCompare(a.lastActiveAt),
  );
}
