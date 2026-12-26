/**
 * BQ-Codron developer tools shared by the agent, the website and the Android
 * app (through /api/native/codron). Everything here is a pure function that
 * builds a shell script or parses its output, so it is fully unit-tested and
 * the same on every platform.
 *
 * Covers: version checkpoints (git commit + tag), test runner detection,
 * lint & auto-fix, safe package installs, GitHub import/push and a static
 * performance / accessibility / SEO audit of the built site.
 */

export const CHECKPOINT_TAG_PREFIX = "codron-v";
export const CHECKPOINT_MARK = "__CODRON_CP__";

const GIT_IDENTITY =
  'git config user.name >/dev/null 2>&1 || git config user.name "BQ-Codron"; git config user.email >/dev/null 2>&1 || git config user.email "codron@bqsqwadai.com"';

const ENSURE_GIT = `if [ ! -d .git ]; then git init -q; fi; ${GIT_IDENTITY}; grep -qxF node_modules .gitignore 2>/dev/null || printf 'node_modules\\n.venv\\n.codron-logs\\ndist\\n' >> .gitignore`;

/** Single-quote a value for bash. */
export function shq(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/** A checkpoint label safe for commit messages: one line, max 120 chars. */
export function cleanLabel(label: string | undefined): string {
  const t = (label ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return (t || "Checkpoint").slice(0, 120);
}

/** Script that snapshots every file as a commit and a numbered tag. */
export function checkpointCreateScript(label?: string): string {
  const msg = shq(`BQ-Codron checkpoint: ${cleanLabel(label)}`);
  return [
    ENSURE_GIT,
    "git add -A >/dev/null 2>&1",
    `git commit -q --allow-empty -m ${msg} >/dev/null 2>&1`,
    `n=$(git tag -l '${CHECKPOINT_TAG_PREFIX}*' | sed 's/${CHECKPOINT_TAG_PREFIX}//' | sort -n | tail -n 1)`,
    "n=$(( ${n:-0} + 1 ))",
    `git tag "${CHECKPOINT_TAG_PREFIX}$n"`,
    `printf '${CHECKPOINT_MARK}%s|%s\\n' "$n" "$(git rev-parse --short HEAD)"`,
  ].join("; ");
}

/** Script that lists checkpoints as `n|sha|iso-date|label` lines, newest first. */
export function checkpointListScript(): string {
  return [
    "if [ ! -d .git ]; then exit 0; fi",
    `for t in $(git tag -l '${CHECKPOINT_TAG_PREFIX}*' | sort -t v -k2 -n -r | head -n 50); do printf '%s|%s|%s|%s\\n' "\${t#${CHECKPOINT_TAG_PREFIX}}" "$(git rev-list -n1 --abbrev-commit "$t")" "$(git log -1 --format=%cI "$t")" "$(git log -1 --format=%s "$t" | sed 's/^BQ-Codron checkpoint: //')"; done`,
  ].join("; ");
}

export type CodronCheckpoint = { version: number; sha: string; createdAt: string; label: string };

export function parseCheckpoints(output: string): CodronCheckpoint[] {
  return output
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => /^\d+\|/.test(l))
    .map((l) => {
      const [v, sha, createdAt, ...rest] = l.split("|");
      return {
        version: Number(v),
        sha: sha ?? "",
        createdAt: createdAt ?? "",
        label: rest.join("|"),
      };
    })
    .filter((c) => Number.isFinite(c.version) && c.version > 0)
    .sort((a, b) => b.version - a.version);
}

export function parseCheckpointCreated(output: string): { version: number; sha: string } | null {
  const m = output.match(new RegExp(`${CHECKPOINT_MARK}(\\d+)\\|([0-9a-f]+)`));
  return m ? { version: Number(m[1]), sha: m[2] } : null;
}

/**
 * Script that restores the files of checkpoint `version`. The current state is
 * saved as a new checkpoint first, so a restore can always be undone.
 */
export function checkpointRestoreScript(version: number): string {
  if (!Number.isInteger(version) || version < 1) throw new Error("Choose a version to restore.");
  const tag = `${CHECKPOINT_TAG_PREFIX}${version}`;
  return [
    `git rev-parse -q --verify "refs/tags/${tag}" >/dev/null || { echo "__CODRON_NO_VERSION__"; exit 3; }`,
    checkpointCreateScript(`Before restoring v${version}`),
    // Bring every tracked file back to the snapshot and drop files added since.
    `git rm -r -q --cached . >/dev/null 2>&1; git checkout "${tag}" -- . && git clean -fdq -e node_modules -e .venv -e .codron-logs -e .codron`,
    "git add -A >/dev/null 2>&1",
    `git commit -q --allow-empty -m ${shq(`BQ-Codron checkpoint: Restored v${version}`)} >/dev/null 2>&1`,
    `echo "__CODRON_RESTORED__${version}"`,
  ].join("; ");
}

/* ---------------------------------- tests ---------------------------------- */

export type TestRunner =
  "vitest" | "jest" | "npm-test" | "pytest" | "gradle" | "cargo" | "go" | "none";

/** Detect the test runner from the files and package.json of a project. */
export function detectTestRunner(files: string[], packageJson?: string): TestRunner {
  const set = new Set(files.map((f) => f.replace(/^\.\//, "")));
  let pkg: {
    scripts?: Record<string, string>;
    devDependencies?: Record<string, string>;
    dependencies?: Record<string, string>;
  } = {};
  try {
    pkg = packageJson ? JSON.parse(packageJson) : {};
  } catch {
    pkg = {};
  }
  const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
  if (deps.vitest || [...set].some((f) => /^vitest\.config\./.test(f))) return "vitest";
  if (deps.jest || [...set].some((f) => /^jest\.config\./.test(f))) return "jest";
  const testScript = pkg.scripts?.test ?? "";
  if (testScript && !/no test specified/.test(testScript)) return "npm-test";
  if (
    set.has("pytest.ini") ||
    set.has("pyproject.toml") ||
    set.has("setup.cfg") ||
    [...set].some((f) => /(^|\/)test_[^/]+\.py$/.test(f))
  )
    return "pytest";
  if (set.has("gradlew") || set.has("build.gradle") || set.has("build.gradle.kts")) return "gradle";
  if (set.has("Cargo.toml")) return "cargo";
  if (set.has("go.mod")) return "go";
  return "none";
}

export function testCommand(runner: TestRunner): string | null {
  switch (runner) {
    case "vitest":
      return "npx --yes vitest run --reporter=dot 2>&1";
    case "jest":
      return "npx --yes jest --ci 2>&1";
    case "npm-test":
      return "CI=1 npm test --silent 2>&1";
    case "pytest":
      return "(python3 -m pytest -q 2>&1 || (pip install -q pytest >/dev/null 2>&1 && python3 -m pytest -q 2>&1))";
    case "gradle":
      return "chmod +x gradlew 2>/dev/null; ./gradlew test --console=plain -q 2>&1";
    case "cargo":
      return "cargo test 2>&1";
    case "go":
      return "go test ./... 2>&1";
    default:
      return null;
  }
}

/** Script that prints the top-level files and package.json so the runner can be detected. */
export function projectInfoScript(folder?: string): string {
  const cd = folder ? `cd ${shq(folder)} || exit 2; ` : "";
  return `${cd}echo "__CODRON_FILES__$(ls -A | tr '\\n' ' ')"; echo "__CODRON_PKG__$(cat package.json 2>/dev/null | base64 -w0)"`;
}

export function parseProjectInfo(output: string): { files: string[]; packageJson: string } {
  const files = (output.match(/__CODRON_FILES__(.*)/)?.[1] ?? "").split(/\s+/).filter(Boolean);
  const b64 = output.match(/__CODRON_PKG__(\S*)/)?.[1] ?? "";
  let packageJson = "";
  try {
    packageJson = b64
      ? new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))
      : "";
  } catch {
    packageJson = "";
  }
  return { files, packageJson };
}

/** Run the detected tests (optionally one file or name filter) inside a folder. */
export function testRunScript(runner: TestRunner, folder?: string, filter?: string): string | null {
  const base = testCommand(runner);
  if (!base) return null;
  const cd = folder ? `cd ${shq(folder)} || exit 2; ` : "";
  const f = filter && /^[\w./ :-]{1,120}$/.test(filter) ? ` ${shq(filter)}` : "";
  return cd + (f ? base.replace(/ 2>&1(\)\))?$/, `${f} 2>&1$1`) : base);
}

export type TestSummary = {
  runner: TestRunner;
  passed: boolean;
  passedCount: number;
  failedCount: number;
  failures: string[];
  tail: string;
};

/** Summarise test output from any of the supported runners. */
export function summarizeTestOutput(
  runner: TestRunner,
  exitCode: number,
  output: string,
): TestSummary {
  // eslint-disable-next-line no-control-regex
  const text = output.replace(/\x1b\[[0-9;]*m/g, "");
  const num = (re: RegExp) => {
    const m = text.match(re);
    return m ? Number(m[1]) : 0;
  };
  let passedCount = 0;
  let failedCount = 0;
  if (runner === "vitest" || runner === "jest" || runner === "npm-test") {
    passedCount = num(/Tests?:?\s+(?:.*?)(\d+)\s+passed/i);
    failedCount = num(/Tests?:?\s+(\d+)\s+failed/i) || num(/(\d+)\s+failed/i);
  } else if (runner === "pytest") {
    passedCount = num(/(\d+)\s+passed/);
    failedCount = num(/(\d+)\s+failed/) + num(/(\d+)\s+error/);
  } else if (runner === "cargo") {
    passedCount = num(/(\d+)\s+passed;/);
    failedCount = num(/(\d+)\s+failed;/);
  } else {
    passedCount = (text.match(/^(ok|PASS)\b/gm) ?? []).length;
    failedCount = (text.match(/^(FAIL|--- FAIL)\b/gm) ?? []).length;
  }
  const failures = [
    ...new Set(
      text
        .split("\n")
        .filter((l) => /(FAIL|✗|×|FAILED|AssertionError|Error:|expected)/.test(l))
        .map((l) => l.trim().slice(0, 240)),
    ),
  ].slice(0, 15);
  const tail = text.split("\n").slice(-40).join("\n").slice(-4000);
  return {
    runner,
    passed: exitCode === 0,
    passedCount,
    failedCount: exitCode === 0 ? 0 : Math.max(failedCount, 1),
    failures,
    tail,
  };
}

/* ---------------------------------- lint ----------------------------------- */

/** Lint every language the project uses and apply automatic fixes. */
export function lintScript(fix = true, folder?: string): string {
  const cd = folder ? `cd ${shq(folder)} || exit 2; ` : "";
  const f = fix ? " --fix" : "";
  return (
    cd +
    [
      "status=0; ran=0",
      `if [ -f package.json ] && (ls eslint.config.* .eslintrc* >/dev/null 2>&1 || grep -q '"eslint"' package.json); then ran=1; echo '## eslint'; npx --yes eslint .${f} --max-warnings=500 2>&1 | tail -n 80 || status=1; fi`,
      `if [ -f package.json ] && (ls .prettierrc* prettier.config.* >/dev/null 2>&1 || grep -q '"prettier"' package.json); then ran=1; echo '## prettier'; npx --yes prettier ${fix ? "--write" : "--check"} . --log-level warn 2>&1 | tail -n 40 || status=1; fi`,
      `if ls *.py */*.py >/dev/null 2>&1; then ran=1; echo '## ruff'; (command -v ruff >/dev/null || pip install -q ruff >/dev/null 2>&1); ruff check .${f} 2>&1 | tail -n 80 || status=1; fi`,
      `if ls *.kt */*.kt app/src >/dev/null 2>&1 && [ -f gradlew ]; then ran=1; echo '## ktlint'; ./gradlew ${fix ? "ktlintFormat" : "ktlintCheck"} -q 2>&1 | tail -n 40 || true; fi`,
      `if [ "$ran" = 0 ]; then echo 'No linter found for this project.'; fi`,
      "exit $status",
    ].join("; ")
  );
}

/* -------------------------------- packages --------------------------------- */

const NPM_NAME = /^(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*(@[\w.^~<>=*|-]+)?$/i;
const PY_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*(\[[A-Za-z0-9,._-]+\])?([<>=!~]=?[\w.*]+)?$/;

export type PackageManager = "npm" | "pnpm" | "yarn" | "bun" | "pip" | "cargo" | "go";

export function detectPackageManager(files: string[]): PackageManager {
  const set = new Set(files);
  if (set.has("bun.lock") || set.has("bun.lockb")) return "bun";
  if (set.has("pnpm-lock.yaml")) return "pnpm";
  if (set.has("yarn.lock")) return "yarn";
  if (set.has("package.json")) return "npm";
  if (set.has("Cargo.toml")) return "cargo";
  if (set.has("go.mod")) return "go";
  if (
    set.has("requirements.txt") ||
    set.has("pyproject.toml") ||
    [...set].some((f) => f.endsWith(".py"))
  )
    return "pip";
  return "npm";
}

/** Validated install command; throws a friendly error for unsafe names. */
export function installCommand(manager: PackageManager, packages: string[], dev = false): string {
  const list = packages.map((p) => p.trim()).filter(Boolean);
  if (!list.length || list.length > 20)
    throw new Error("Name between 1 and 20 packages to install.");
  const valid = manager === "pip" ? PY_NAME : manager === "go" ? /^[\w.\-/@]+$/ : NPM_NAME;
  for (const p of list)
    if (!valid.test(p) || p.length > 120)
      throw new Error(`"${p.slice(0, 40)}" is not a valid package name.`);
  const names = list.map(shq).join(" ");
  switch (manager) {
    case "bun":
      return `bun add ${dev ? "-d " : ""}${names}`;
    case "pnpm":
      return `pnpm add ${dev ? "-D " : ""}${names}`;
    case "yarn":
      return `yarn add ${dev ? "-D " : ""}${names}`;
    case "pip":
      return `pip install ${names} && (pip freeze | grep -iE ${shq(list.map((p) => p.split(/[<>=!~[]/)[0]).join("|"))} >> requirements.txt; sort -u -o requirements.txt requirements.txt)`;
    case "cargo":
      return `cargo add ${names}`;
    case "go":
      return `go get ${names}`;
    default:
      return `npm install ${dev ? "--save-dev " : ""}${names} --no-audit --no-fund`;
  }
}

/* --------------------------------- GitHub ---------------------------------- */

const REPO = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;

export function parseRepo(input: string): string {
  const cleaned = input
    .trim()
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/^git@github\.com:/i, "")
    .replace(/\.git$/i, "")
    .replace(/\/+$/, "");
  if (!REPO.test(cleaned)) throw new Error("Use a GitHub repository like owner/name.");
  return cleaned;
}

const BRANCH = /^[A-Za-z0-9._/-]{1,100}$/;

/** Clone a repository into the workspace (GITHUB_TOKEN comes from the user's own account). */
export function githubImportScript(repo: string, folder?: string, branch?: string): string {
  const r = parseRepo(repo);
  if (branch && !BRANCH.test(branch)) throw new Error("That branch name is not valid.");
  const dir = (folder ?? r.split("/")[1]).replace(/[^\w.-]/g, "-").slice(0, 80) || "repo";
  const b = branch ? ` --branch ${shq(branch)}` : "";
  return `test -e ${shq(dir)} && { echo "Folder ${dir} already exists."; exit 4; }; git clone --depth 50${b} "https://x-access-token:\${GITHUB_TOKEN}@github.com/${r}.git" ${shq(dir)} 2>&1 | sed "s/\${GITHUB_TOKEN}/***/g" && cd ${shq(dir)} && git remote set-url origin "https://github.com/${r}.git" && echo "Imported ${r} into ${dir}/"`;
}

/** Commit everything and push to a repository branch with the user's own token. */
export function githubPushScript(
  repo: string,
  message: string,
  branch = "main",
  folder?: string,
): string {
  const r = parseRepo(repo);
  if (!BRANCH.test(branch)) throw new Error("That branch name is not valid.");
  const cd = folder ? `cd ${shq(folder)} || exit 2; ` : "";
  return (
    cd +
    [
      ENSURE_GIT,
      "git add -A",
      `git commit -q -m ${shq(cleanLabel(message))} || true`,
      `git push "https://x-access-token:\${GITHUB_TOKEN}@github.com/${r}.git" HEAD:${shq(branch)} 2>&1 | sed "s/\${GITHUB_TOKEN}/***/g"`,
      `echo "Pushed to https://github.com/${r}/tree/${branch}"`,
    ].join("; ")
  );
}

/* ------------------------------- site audit -------------------------------- */

export type AuditFinding = {
  area: "performance" | "accessibility" | "seo" | "best-practice";
  severity: "high" | "medium" | "low";
  message: string;
};

/** Static audit of one HTML page (the built index.html). Pure and fast. */
export function auditHtml(
  html: string,
  assetBytes = 0,
): { score: Record<string, number>; findings: AuditFinding[] } {
  const f: AuditFinding[] = [];
  const has = (re: RegExp) => re.test(html);
  if (!has(/<title>[^<]{3,}<\/title>/i))
    f.push({
      area: "seo",
      severity: "high",
      message: "Add a descriptive <title> (under 60 characters).",
    });
  else {
    const t = html.match(/<title>([^<]*)<\/title>/i)?.[1] ?? "";
    if (t.length > 60)
      f.push({
        area: "seo",
        severity: "low",
        message: "Shorten the page title to under 60 characters.",
      });
  }
  if (!has(/<meta[^>]+name=["']description["'][^>]+content=["'][^"']{20,}/i))
    f.push({
      area: "seo",
      severity: "high",
      message: "Add a meta description of 50–160 characters.",
    });
  if (!has(/<meta[^>]+name=["']viewport["']/i))
    f.push({
      area: "accessibility",
      severity: "high",
      message: "Add a viewport meta tag so the page works on phones.",
    });
  if (!has(/<html[^>]+lang=["'][a-z-]+["']/i))
    f.push({
      area: "accessibility",
      severity: "medium",
      message: 'Set the page language, e.g. <html lang="en">.',
    });
  if (!has(/<link[^>]+rel=["']canonical["']/i))
    f.push({
      area: "seo",
      severity: "low",
      message: "Add a canonical link to avoid duplicate pages in search.",
    });
  if (!has(/<meta[^>]+property=["']og:title["']/i))
    f.push({
      area: "seo",
      severity: "low",
      message: "Add Open Graph tags (og:title, og:description, og:image) for link previews.",
    });
  if (!has(/<h1[\s>]/i) && !has(/<div id=["'](root|app)["']/i))
    f.push({
      area: "seo",
      severity: "medium",
      message: "Use one <h1> heading for the main topic of the page.",
    });
  const imgs = html.match(/<img\b[^>]*>/gi) ?? [];
  const noAlt = imgs.filter((i) => !/\balt=/i.test(i)).length;
  if (noAlt)
    f.push({
      area: "accessibility",
      severity: "high",
      message: `Add alt text to ${noAlt} image${noAlt > 1 ? "s" : ""}.`,
    });
  const noLazy = imgs.filter((i) => !/loading=["']lazy/i.test(i)).length;
  if (noLazy > 3)
    f.push({
      area: "performance",
      severity: "low",
      message: `Lazy-load ${noLazy} images below the fold (loading="lazy").`,
    });
  const noDims = imgs.filter((i) => !/\bwidth=/i.test(i) || !/\bheight=/i.test(i)).length;
  if (noDims)
    f.push({
      area: "performance",
      severity: "low",
      message: `Give ${noDims} image${noDims > 1 ? "s" : ""} a width and height to stop layout shifts.`,
    });
  const blocking = (
    html.match(/<script(?![^>]*\b(async|defer|type=["']module["']))[^>]*\bsrc=/gi) ?? []
  ).length;
  if (blocking)
    f.push({
      area: "performance",
      severity: "medium",
      message: `Add defer or async to ${blocking} blocking script${blocking > 1 ? "s" : ""}.`,
    });
  const buttonsNoLabel = (
    html.match(/<button\b[^>]*>\s*(<svg[\s\S]*?<\/svg>|<img[^>]*>)?\s*<\/button>/gi) ?? []
  ).filter((b) => !/aria-label=/i.test(b)).length;
  if (buttonsNoLabel)
    f.push({
      area: "accessibility",
      severity: "medium",
      message: `Give ${buttonsNoLabel} icon button${buttonsNoLabel > 1 ? "s" : ""} an aria-label.`,
    });
  if (has(/http:\/\/(?!localhost)/i))
    f.push({
      area: "best-practice",
      severity: "medium",
      message: "Load every resource over https.",
    });
  if (!has(/<link[^>]+rel=["'](icon|shortcut icon)["']/i))
    f.push({ area: "best-practice", severity: "low", message: "Add a favicon." });
  if (assetBytes > 2_000_000)
    f.push({
      area: "performance",
      severity: "high",
      message: `The site downloads ${(assetBytes / 1_000_000).toFixed(1)} MB. Compress images and split large bundles.`,
    });
  else if (assetBytes > 800_000)
    f.push({
      area: "performance",
      severity: "medium",
      message: `The site downloads ${(assetBytes / 1_000_000).toFixed(1)} MB. Aim for under 800 KB.`,
    });
  const weight = { high: 18, medium: 8, low: 3 } as const;
  const score: Record<string, number> = {};
  for (const area of ["performance", "accessibility", "seo", "best-practice"] as const) {
    const lost = f.filter((x) => x.area === area).reduce((s, x) => s + weight[x.severity], 0);
    score[area] = Math.max(0, 100 - lost);
  }
  const order = { high: 0, medium: 1, low: 2 } as const;
  f.sort((a, b) => order[a.severity] - order[b.severity]);
  return { score, findings: f };
}

/** Script that finds the built page (dist/build/out/public/root) and prints it with total asset size. */
export function auditCollectScript(folder?: string): string {
  const cd = folder ? `cd ${shq(folder)} || exit 2; ` : "";
  return `${cd}for d in dist build out public .; do if [ -f "$d/index.html" ]; then echo "__CODRON_DIR__$d"; echo "__CODRON_BYTES__$(du -sb "$d" --exclude=node_modules 2>/dev/null | cut -f1)"; echo "__CODRON_HTML__"; head -c 200000 "$d/index.html"; exit 0; fi; done; echo "__CODRON_NO_HTML__"`;
}

export function parseAuditCollect(
  output: string,
): { dir: string; bytes: number; html: string } | null {
  if (output.includes("__CODRON_NO_HTML__")) return null;
  const dir = output.match(/__CODRON_DIR__(.*)/)?.[1]?.trim() ?? ".";
  const bytes = Number(output.match(/__CODRON_BYTES__(\d+)/)?.[1] ?? 0);
  const i = output.indexOf("__CODRON_HTML__");
  if (i < 0) return null;
  return { dir, bytes: dir === "." ? 0 : bytes, html: output.slice(i + 15) };
}

export function formatAudit(result: ReturnType<typeof auditHtml>): string {
  const s = result.score;
  const lines = [
    `Scores — performance ${s.performance}, accessibility ${s.accessibility}, SEO ${s.seo}, best practices ${s["best-practice"]}.`,
  ];
  if (!result.findings.length) lines.push("No issues found.");
  for (const x of result.findings.slice(0, 12))
    lines.push(`- [${x.severity}] ${x.area}: ${x.message}`);
  return lines.join("\n");
}
