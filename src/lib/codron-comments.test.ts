import { describe, expect, it } from "vitest";
import {
  applyCommentOp,
  cleanCommentPath,
  commentsForFile,
  openCommentCounts,
  parseComments,
  MAX_COMMENTS,
  type CodronComment,
} from "./codron-comments";

const ann = { uid: "a", name: "Ann", role: "viewer" as const };
const bob = { uid: "b", name: "Bob", role: "editor" as const };
const cat = { uid: "c", name: "Cat", role: "admin" as const };
const now = "2026-12-26T10:00:00.000Z";

describe("comments", () => {
  it("adds cleaned comments and rejects bad input", () => {
    const l = applyCommentOp([], { kind: "add", id: "1", path: "/src/App.tsx", line: 12.7, text: "  Fix this\n\n\n\nplease " }, ann, now);
    expect(l[0]).toMatchObject({ path: "src/App.tsx", line: 12, text: "Fix this\n\nplease", authorName: "Ann", resolved: false });
    expect(() => applyCommentOp([], { kind: "add", id: "2", path: "../x", text: "hi" }, ann, now)).toThrow(/file/);
    expect(() => applyCommentOp([], { kind: "add", id: "2", path: "a.ts", text: "  " }, ann, now)).toThrow(/Write/);
    expect(cleanCommentPath("a//b")).toBe("");
  });
  it("lets authors and editors resolve, authors and admins delete", () => {
    let l = applyCommentOp([], { kind: "add", id: "1", path: "a.ts", text: "x" }, bob, now);
    expect(() => applyCommentOp(l, { kind: "resolve", id: "1", resolved: true }, ann, now)).toThrow(/editor/);
    l = applyCommentOp(l, { kind: "resolve", id: "1", resolved: true }, bob, now);
    expect(l[0]).toMatchObject({ resolved: true, resolvedBy: "Bob" });
    l = applyCommentOp(l, { kind: "resolve", id: "1", resolved: false }, bob, now);
    expect(l[0].resolvedBy).toBeUndefined();
    const mine = applyCommentOp(l, { kind: "add", id: "2", path: "a.ts", text: "y" }, ann, now);
    expect(() => applyCommentOp(mine, { kind: "delete", id: "1" }, ann, now)).toThrow(/admin/);
    expect(applyCommentOp(mine, { kind: "delete", id: "2" }, ann, now)).toHaveLength(1);
    expect(applyCommentOp(mine, { kind: "delete", id: "1" }, cat, now)).toHaveLength(1);
    expect(() => applyCommentOp(mine, { kind: "delete", id: "9" }, cat, now)).toThrow(/already/);
  });
  it("caps the list, dropping resolved ones first", () => {
    let l: CodronComment[] = [];
    for (let i = 0; i < MAX_COMMENTS; i++)
      l.push({ id: String(i), path: "a", line: 0, text: "t", authorUid: "a", authorName: "A", at: now, resolved: i === 5 });
    l = applyCommentOp(l, { kind: "add", id: "new", path: "a", text: "t" }, ann, now);
    expect(l).toHaveLength(MAX_COMMENTS);
    expect(l.find((c) => c.id === "5")).toBeUndefined();
  });
  it("sorts, counts and parses", () => {
    const l = parseComments([
      { id: "1", path: "a", line: 9, text: "x", at: "2", resolved: true },
      { id: "2", path: "a", line: 3, text: "y", at: "1" },
      { id: "3", path: "b", line: 0, text: "z", at: "1" },
      { nope: 1 },
    ]);
    expect(commentsForFile(l, "a").map((c) => c.id)).toEqual(["2", "1"]);
    expect(openCommentCounts(l)).toEqual({ a: 1, b: 1 });
  });
});
