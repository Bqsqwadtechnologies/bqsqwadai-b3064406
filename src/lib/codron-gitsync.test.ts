import { describe, expect, it } from "vitest";
import {
  cleanBranch,
  hookBranch,
  hookFromBqCodron,
  normalizeRepo,
  parseSync,
  remoteShellWord,
  suggestRepoName,
  syncScript,
  syncSummary,
} from "./codron-gitsync";

describe("git sync", () => {
  it("normalises repositories for each host", () => {
    expect(normalizeRepo("github", "https://github.com/me/app.git")).toEqual({ path: "me/app", host: "github.com" });
    expect(normalizeRepo("gitlab", "group/sub/app")).toEqual({ path: "group/sub/app", host: "gitlab.com" });
    expect(normalizeRepo("bitbucket", "team/app")).toEqual({ path: "team/app", host: "bitbucket.org" });
    expect(normalizeRepo("github", "a/b/c")).toBeNull();
    expect(normalizeRepo("git", "https://codeberg.org/me/app.git")).toEqual({ path: "me/app", host: "codeberg.org" });
    expect(normalizeRepo("git", "http://x.org/a/b")).toBeNull();
    expect(normalizeRepo("git", "https://u:p@x.org/a/b")).toBeNull();
    expect(normalizeRepo("github", "me/app; rm -rf /")).toBeNull();
  });
  it("keeps tokens out of scripts", () => {
    expect(remoteShellWord("github", "me/app", "github.com")).toBe(
      '"https://x-access-token:${GITHUB_TOKEN}@github.com/me/app.git"',
    );
    const s = syncScript({ provider: "gitlab", path: "g/app", host: "gitlab.com", branch: "main", message: "x'; rm" });
    expect(s).toContain("${GITLAB_TOKEN}");
    expect(s).toContain("'x'\\''; rm'");
    expect(s).toContain("--allow-unrelated-histories");
  });
  it("validates branches", () => {
    expect(cleanBranch(undefined)).toBe("main");
    expect(cleanBranch("feature/x")).toBe("feature/x");
    expect(cleanBranch("-x")).toBeNull();
    expect(cleanBranch("a..b")).toBeNull();
  });
  it("parses results and writes plain summaries", () => {
    const r = parseSync("__SYNC_PULLED__2\n__SYNC_PUSHED__1\n__SYNC_HEAD__abc123");
    expect(r).toMatchObject({ ok: true, pulled: 2, pushed: 1, head: "abc123" });
    expect(syncSummary(r, "GitHub")).toBe("Brought in 2 changes and sent 1 change with GitHub.");
    const c = parseSync("__SYNC_CONFLICT__bq-codron/conflict-1\n__SYNC_HEAD__a1");
    expect(syncSummary(c, "GitLab")).toMatch(/bq-codron\/conflict-1/);
    expect(syncSummary(parseSync("__SYNC_FETCH_FAILED__"), "Bitbucket")).toMatch(/Couldn't reach/);
    expect(syncSummary(parseSync("__SYNC_HEAD__a"), "GitHub")).toBe("Up to date with GitHub.");
  });
  it("reads webhook branches from all three hosts", () => {
    expect(hookBranch({ ref: "refs/heads/main" })).toBe("main");
    expect(hookBranch({ push: { changes: [{ new: { type: "branch", name: "dev" } }] } })).toBe("dev");
    expect(hookFromBqCodron({ head_commit: { author: { email: "bq-codron@bqsqwadai.com" } } })).toBe(true);
    expect(hookFromBqCodron({ head_commit: { author: { email: "me@x.com" } } })).toBe(false);
    expect(suggestRepoName("My Cool App!")).toBe("my-cool-app");
  });
});
