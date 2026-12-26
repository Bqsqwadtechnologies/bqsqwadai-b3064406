/**
 * A32 Comments on files and lines. Pure rules shared by the website and the
 * Android app (`core/CodronComments.kt`). Anyone with access can read and add
 * comments; the author or an editor+ can resolve; the author or an admin+ can delete.
 */
import { CODRON_ROLE_RANK, type CodronRole } from "./codron-access";

export const MAX_COMMENTS = 300;
export const MAX_COMMENT_CHARS = 1000;

export type CodronComment = {
  id: string;
  path: string;
  line: number; // 0 = whole file
  text: string;
  authorUid: string;
  authorName: string;
  at: string;
  resolved: boolean;
  resolvedBy?: string;
};

export function cleanCommentText(raw: string): string {
  return raw
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_COMMENT_CHARS);
}

export function cleanCommentPath(raw: string): string {
  const p = raw.replace(/\\/g, "/").replace(/^\/+/, "").trim().slice(0, 300);
  if (!p || p.split("/").some((s) => s === ".." || s === "")) return "";
  return p;
}

export type CommentOp =
  | { kind: "add"; id: string; path: string; line?: number; text: string }
  | { kind: "resolve"; id: string; resolved: boolean }
  | { kind: "delete"; id: string };

export type CommentActor = { uid: string; name: string; role: CodronRole };

/** Applies one change, or throws a plain-language error. Returns the new list. */
export function applyCommentOp(
  list: CodronComment[],
  op: CommentOp,
  actor: CommentActor,
  now: string,
): CodronComment[] {
  if (op.kind === "add") {
    const path = cleanCommentPath(op.path);
    const text = cleanCommentText(op.text);
    if (!path) throw new Error("Choose a file to comment on.");
    if (!text) throw new Error("Write a comment first.");
    const line = Math.max(0, Math.min(1_000_000, Math.floor(op.line ?? 0)));
    const next = [
      ...list,
      { id: op.id, path, line, text, authorUid: actor.uid, authorName: actor.name.slice(0, 80), at: now, resolved: false },
    ];
    // Keep the newest; drop the oldest resolved first when full.
    while (next.length > MAX_COMMENTS) {
      const i = next.findIndex((c) => c.resolved);
      next.splice(i >= 0 ? i : 0, 1);
    }
    return next;
  }
  const i = list.findIndex((c) => c.id === op.id);
  if (i < 0) throw new Error("That comment was already removed.");
  const c = list[i];
  const mine = c.authorUid === actor.uid;
  const rank = CODRON_ROLE_RANK[actor.role];
  if (op.kind === "resolve") {
    if (!mine && rank < CODRON_ROLE_RANK.editor)
      throw new Error("Only the author or an editor can resolve this comment.");
    const next = list.slice();
    next[i] = { ...c, resolved: op.resolved, resolvedBy: op.resolved ? actor.name.slice(0, 80) : undefined };
    if (!op.resolved) delete next[i].resolvedBy;
    return next;
  }
  if (!mine && rank < CODRON_ROLE_RANK.admin)
    throw new Error("Only the author or an admin can delete this comment.");
  return list.filter((_, j) => j !== i);
}

/** Comments for one file, open first then by line and time. */
export function commentsForFile(list: CodronComment[], path: string): CodronComment[] {
  return list
    .filter((c) => c.path === path)
    .sort((a, b) => Number(a.resolved) - Number(b.resolved) || a.line - b.line || a.at.localeCompare(b.at));
}

export function openCommentCounts(list: CodronComment[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of list) if (!c.resolved) out[c.path] = (out[c.path] ?? 0) + 1;
  return out;
}

export function parseComments(raw: unknown): CodronComment[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((r): r is Record<string, unknown> => !!r && typeof r === "object")
    .map((r) => ({
      id: String(r.id ?? ""),
      path: String(r.path ?? ""),
      line: Number(r.line ?? 0) || 0,
      text: String(r.text ?? ""),
      authorUid: String(r.authorUid ?? ""),
      authorName: String(r.authorName ?? "Someone"),
      at: String(r.at ?? ""),
      resolved: r.resolved === true,
      ...(typeof r.resolvedBy === "string" ? { resolvedBy: r.resolvedBy } : {}),
    }))
    .filter((c) => c.id && c.path);
}
