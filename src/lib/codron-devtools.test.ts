import { describe, expect, it } from "vitest";
import {
  auditHtml,
  checkpointCreateScript,
  checkpointRestoreScript,
  cleanLabel,
  detectPackageManager,
  detectTestRunner,
  githubImportScript,
  githubPushScript,
  installCommand,
  parseAuditCollect,
  parseCheckpointCreated,
  parseCheckpoints,
  parseProjectInfo,
  parseRepo,
  shq,
  summarizeTestOutput,
  testRunScript,
} from "./codron-devtools";

describe("BQ-Codron checkpoints", () => {
  it("quotes labels safely", () => {
    expect(shq("it's")).toBe(`'it'\\''s'`);
    expect(cleanLabel("a\nb\tc")).toBe("a b c");
    expect(cleanLabel("")).toBe("Checkpoint");
    expect(checkpointCreateScript("x'; rm -rf /")).toContain(
      `'BQ-Codron checkpoint: x'\\''; rm -rf /'`,
    );
  });
  it("parses created and listed checkpoints", () => {
    expect(parseCheckpointCreated("noise\n__CODRON_CP__7|abc123\n")).toEqual({
      version: 7,
      sha: "abc123",
    });
    const list = parseCheckpoints(
      "2|bbb|2026-12-26T00:00:00Z|Add login\n1|aaa|2026-12-25T00:00:00Z|First | draft\njunk",
    );
    expect(list.map((c) => c.version)).toEqual([2, 1]);
    expect(list[1].label).toBe("First | draft");
  });
  it("refuses invalid restore versions and saves before restoring", () => {
    expect(() => checkpointRestoreScript(0)).toThrow();
    const s = checkpointRestoreScript(3);
    expect(s.indexOf("Before restoring v3")).toBeLessThan(s.indexOf('git checkout "codron-v3"'));
  });
});

describe("BQ-Codron test runner", () => {
  it("detects runners", () => {
    expect(
      detectTestRunner(["package.json"], JSON.stringify({ devDependencies: { vitest: "1" } })),
    ).toBe("vitest");
    expect(
      detectTestRunner(["package.json"], JSON.stringify({ devDependencies: { jest: "29" } })),
    ).toBe("jest");
    expect(
      detectTestRunner(
        ["package.json"],
        JSON.stringify({ scripts: { test: 'echo "Error: no test specified"' } }),
      ),
    ).toBe("none");
    expect(detectTestRunner(["pyproject.toml"])).toBe("pytest");
    expect(detectTestRunner(["gradlew"])).toBe("gradle");
    expect(detectTestRunner(["go.mod"])).toBe("go");
  });
  it("adds a safe filter", () => {
    expect(testRunScript("vitest", undefined, "src/a.test.ts")).toContain("'src/a.test.ts' 2>&1");
    expect(testRunScript("vitest", undefined, "$(rm)")).not.toContain("rm");
    expect(testRunScript("none")).toBeNull();
  });
  it("summarises vitest and pytest output", () => {
    const v = summarizeTestOutput(
      "vitest",
      1,
      " FAIL src/a.test.ts > adds\n Tests  2 failed | 5 passed (7)",
    );
    expect(v.passed).toBe(false);
    expect(v.failedCount).toBe(2);
    expect(v.passedCount).toBe(5);
    expect(v.failures[0]).toContain("FAIL");
    const p = summarizeTestOutput("pytest", 0, "==== 12 passed in 0.3s ====");
    expect(p).toMatchObject({ passed: true, passedCount: 12, failedCount: 0 });
  });
  it("reads project info", () => {
    const pkg = btoa('{"name":"x"}');
    expect(parseProjectInfo(`__CODRON_FILES__a b c\n__CODRON_PKG__${pkg}\n`)).toEqual({
      files: ["a", "b", "c"],
      packageJson: '{"name":"x"}',
    });
  });
});

describe("BQ-Codron packages", () => {
  it("detects the package manager", () => {
    expect(detectPackageManager(["package.json", "bun.lock"])).toBe("bun");
    expect(detectPackageManager(["package.json", "pnpm-lock.yaml"])).toBe("pnpm");
    expect(detectPackageManager(["main.py"])).toBe("pip");
  });
  it("builds install commands and rejects unsafe names", () => {
    expect(installCommand("npm", ["react-router@7", "@tanstack/query"], true)).toBe(
      "npm install --save-dev 'react-router@7' '@tanstack/query' --no-audit --no-fund",
    );
    expect(installCommand("pip", ["requests>=2.31"])).toContain("pip install 'requests>=2.31'");
    expect(() => installCommand("npm", ["left-pad; curl evil"])).toThrow();
    expect(() => installCommand("npm", [])).toThrow();
  });
});

describe("BQ-Codron GitHub", () => {
  it("normalises repository names", () => {
    expect(parseRepo("https://github.com/acme/site.git")).toBe("acme/site");
    expect(parseRepo("git@github.com:acme/site.git")).toBe("acme/site");
    expect(() => parseRepo("acme")).toThrow();
    expect(() => parseRepo("a/b; rm -rf /")).toThrow();
  });
  it("never writes the token into the remote or output", () => {
    const imp = githubImportScript("acme/site");
    expect(imp).toContain('remote set-url origin "https://github.com/acme/site.git"');
    expect(imp).toContain("s/${GITHUB_TOKEN}/***/g");
    expect(githubPushScript("acme/site", "Ship it", "main")).toContain("HEAD:'main'");
    expect(() => githubPushScript("acme/site", "x", "bad branch;")).toThrow();
  });
});

describe("BQ-Codron site audit", () => {
  it("flags missing SEO and accessibility basics", () => {
    const r = auditHtml(
      '<html><body><img src="a.png"><script src="x.js"></script></body></html>',
      3_000_000,
    );
    const msgs = r.findings.map((f) => f.message).join("\n");
    expect(msgs).toMatch(/title/);
    expect(msgs).toMatch(/alt text/);
    expect(msgs).toMatch(/defer/);
    expect(msgs).toMatch(/3\.0 MB/);
    expect(r.findings[0].severity).toBe("high");
    expect(r.score.seo).toBeLessThan(80);
  });
  it("scores a well-formed page highly", () => {
    const html = `<html lang="en"><head><title>BQ Store</title><meta name="description" content="Shop the best gear in Lagos today."><meta name="viewport" content="width=device-width"><link rel="canonical" href="https://x"><meta property="og:title" content="x"><link rel="icon" href="/f.ico"></head><body><h1>Hi</h1><img src="a.png" alt="A" width="1" height="1"></body></html>`;
    const r = auditHtml(html, 200_000);
    expect(r.findings).toHaveLength(0);
    expect(Object.values(r.score).every((v) => v === 100)).toBe(true);
  });
  it("parses the collected page", () => {
    expect(parseAuditCollect("__CODRON_NO_HTML__")).toBeNull();
    expect(
      parseAuditCollect("__CODRON_DIR__dist\n__CODRON_BYTES__1234\n__CODRON_HTML__\n<html>"),
    ).toEqual({ dir: "dist", bytes: 1234, html: "\n<html>" });
  });
});
