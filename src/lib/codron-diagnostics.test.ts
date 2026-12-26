import { describe, expect, it } from "vitest";
import {
  cleanProblemPath,
  discardFileScript,
  groupProblems,
  keepFilesScript,
  parseChangedFiles,
  parseConsole,
  parseDiscard,
  parseProblems,
  problemForLine,
  splitDiffByFile,
  summarizeProblems,
  validChangePath,
} from "./codron-diagnostics";

describe("parseProblems", () => {
  it("reads TypeScript, ESLint, Ruff, Vite and runtime output", () => {
    const out = [
      "src/App.tsx(12,5): error TS2322: Type 'string' is not assignable to type 'number'.",
      "/home/daytona/workspace/src/a.ts:3:7: 'x' is defined but never used. [Warning/no-unused-vars]",
      "app.py:4:1: F401 [*] `os` imported but unused",
      'src/main.tsx:4:12: ERROR: Expected ";" but found "}"',
      "[plugin:vite:react-babel] /home/daytona/workspace/src/Card.jsx: Unexpected token (8:4)",
      "    at handler (/home/daytona/workspace/server.js:10:3)",
      "    at Module._compile (node:internal/modules/cjs/loader:1256:14)",
      "    at x (/home/daytona/workspace/node_modules/vite/dist/index.js:1:1)",
    ].join("\n");
    const p = parseProblems(out);
    expect(p.map((x) => `${x.file}:${x.line}`)).toEqual([
      "app.py:4",
      "server.js:10",
      "src/App.tsx:12",
      "src/Card.jsx:8",
      "src/main.tsx:4",
      "src/a.ts:3",
    ]);
    expect(p.find((x) => x.file === "src/a.ts")?.severity).toBe("warning");
    expect(p.find((x) => x.file === "src/App.tsx")?.source).toBe("types");
  });

  it("uses the Python exception line as the message", () => {
    const p = parseProblems(
      'Traceback (most recent call last):\n  File "/home/daytona/workspace/main.py", line 7, in <module>\n    1/0\nZeroDivisionError: division by zero',
    );
    expect(p[0]).toMatchObject({
      file: "main.py",
      line: 7,
      message: "ZeroDivisionError: division by zero",
    });
  });

  it("drops duplicates and colour codes", () => {
    const line = "\x1b[31msrc/x.ts(1,1): error TS1005: ';' expected.\x1b[0m";
    expect(parseProblems(`${line}\n${line}`)).toHaveLength(1);
  });

  it("summarises and groups", () => {
    const p = parseProblems(
      "a.ts(1,1): error TS1: x\na.ts(2,1): warning TS2: y\nb.ts(1,1): error TS3: z",
    );
    expect(summarizeProblems(p).text).toBe("2 errors and 1 warning in 2 files.");
    expect(summarizeProblems([]).text).toBe("No problems found.");
    expect(groupProblems(p).map((g) => g.file)).toEqual(["a.ts", "b.ts"]);
  });
});

describe("paths", () => {
  it("keeps project files only", () => {
    expect(cleanProblemPath("/home/daytona/workspace/src/a.ts")).toBe("src/a.ts");
    expect(cleanProblemPath("/etc/passwd.txt")).toBeNull();
    expect(cleanProblemPath("node_modules/x/a.js")).toBeNull();
    expect(cleanProblemPath("../secret.ts")).toBeNull();
  });
});

describe("console", () => {
  it("parses the log header, hides tokens and links errors", () => {
    const c = parseConsole(
      "__CODRON_LOG__1700.log|1700000000|42\n  VITE ready\nsrc/main.tsx:4:12: ERROR: Bad\nhttps://x-access-token:abc123@github.com\n\n",
    );
    expect(c.log).toBe("1700.log");
    expect(c.updatedAt).toBe(1_700_000_000_000);
    expect(c.lines.at(-1)).toContain("x-access-token:***");
    expect(c.problems[0].file).toBe("src/main.tsx");
    expect(problemForLine("src/main.tsx:4:12: ERROR: Bad")?.line).toBe(4);
  });
  it("handles no log", () => {
    expect(parseConsole("__CODRON_NO_LOG__").log).toBeNull();
  });
});

describe("review changes per file", () => {
  it("parses status lines", () => {
    expect(
      parseChangedFiles(" M src/a.ts\n?? new.ts\n D old.ts\nR  a.ts -> b.ts\nA  added.ts"),
    ).toEqual([
      { path: "src/a.ts", kind: "modified" },
      { path: "new.ts", kind: "added" },
      { path: "old.ts", kind: "deleted" },
      { path: "b.ts", kind: "renamed" },
      { path: "added.ts", kind: "added" },
    ]);
  });
  it("splits a diff per file", () => {
    const d = "diff --git a/x.ts b/x.ts\n+1\ndiff --git a/y.ts b/y.ts\n-2\n";
    expect(Object.keys(splitDiffByFile(d))).toEqual(["x.ts", "y.ts"]);
    expect(splitDiffByFile(d)["y.ts"]).toContain("-2");
  });
  it("only accepts safe paths", () => {
    expect(validChangePath("src/a b.ts")).toBe(true);
    expect(validChangePath("../x")).toBe(false);
    expect(validChangePath("/etc/x")).toBe(false);
    expect(validChangePath(".git/config")).toBe(false);
    expect(() => discardFileScript("a;rm -rf /")).toThrow();
    expect(discardFileScript("src/a.ts")).toContain("git checkout HEAD -- 'src/a.ts'");
    expect(parseDiscard("__CODRON_UNDONE__removed")).toBe("removed");
    expect(keepFilesScript(["a.ts", "../x"])).toContain("__CODRON_KEPT__1");
  });
});
