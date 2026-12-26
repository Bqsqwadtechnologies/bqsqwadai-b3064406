/**
 * BQ-Codron coding workspace server functions. Every call verifies the
 * Firebase session on the server; sandbox keys never reach the browser.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { friendlyCodronMessage } from "./codron-errors";

const token = z.string().min(20);
const wsId = z.string().regex(/^[A-Za-z0-9_-]{6,64}$/);

async function uidFrom(idToken: string) {
  return (await userFrom(idToken)).uid;
}

async function userFrom(idToken: string) {
  const { verifyIdToken } = await import("./firebase-admin.server");
  return verifyIdToken(idToken);
}

function friendly(error: unknown): never {
  // Never show internal errors to people: map them to plain language (website and app).
  if (error instanceof Error)
    console.error("[codron]", error.message.replace(/Bearer\s+\S+/g, "").slice(0, 600));
  throw new Error(friendlyCodronMessage(error));
}

/** Public price list + templates, so the UI never hardcodes prices. */
export const codronGetPricing = createServerFn({ method: "POST" }).handler(async () => {
  const { readCodronPricing } = await import("./codron-pricing.server");
  const { CODRON_TEMPLATES } = await import("./codron-pricing");
  const { sandboxConfigured } = await import("./daytona.server");
  const pricing = await readCodronPricing();
  return {
    available: sandboxConfigured(),
    items: Object.values(pricing.items).map(({ key, label, unit, credits, enabled, note }) => ({
      key,
      label,
      unit,
      credits,
      enabled,
      note,
    })),
    templates: CODRON_TEMPLATES.map(({ id, label, description, size }) => ({
      id,
      label,
      description,
      size,
    })),
  };
});

export const codronListWorkspaces = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token }).parse(d))
  .handler(async ({ data }) => {
    const user = await userFrom(data.idToken);
    const { listWorkspaces, listWorkspacesByIds } = await import("./codron-workspace.server");
    const access = await import("./codron-access.server");
    try {
      const owned = (await listWorkspaces(user.uid)).map((w) => ({
        ...w,
        role: "owner" as import("./codron-access").CodronRole,
        sharedVia: "" as "" | "person" | "team",
        teamName: "",
      }));
      // Workspaces other people shared with you, directly or through one of your teams.
      const sharedIds = await access.listSharedWorkspaceIds(user).catch(() => new Map());
      const shared = (
        await listWorkspacesByIds(
          [...sharedIds.keys()].filter((id) => !owned.some((o) => o.id === id)),
        )
      ).map((w) => {
        const a = sharedIds.get(w.id)!;
        return { ...w, role: a.role, sharedVia: a.via, teamName: a.teamName ?? "" };
      });
      return [...owned, ...shared];
    } catch (error) {
      friendly(error);
    }
  });

export const codronCreateWorkspace = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        idToken: token,
        name: z.string().max(80),
        template: z.string().max(40),
        size: z.enum(["standard", "performance", "gpu"]).optional(),
        copyFrom: wsId.optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const uid = await uidFrom(data.idToken);
    const { createWorkspace } = await import("./codron-workspace.server");
    return createWorkspace(uid, data).catch(friendly);
  });

/** A29 Trash: list, restore or delete for good (owner only). */
export const codronTrash = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        idToken: token,
        action: z.enum(["list", "restore", "delete_forever", "empty"]),
        workspaceId: wsId.optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const uid = await uidFrom(data.idToken);
    const ws = await import("./codron-workspace.server");
    try {
      if (data.action === "list") return { trash: await ws.listTrash(uid) };
      if (data.action === "empty") {
        for (const w of await ws.listTrash(uid)) await ws.deleteWorkspaceForever(uid, w.id);
        return { trash: [] };
      }
      if (!data.workspaceId) throw new Error("Choose a workspace.");
      if (data.action === "restore") return await ws.restoreWorkspace(uid, data.workspaceId);
      await ws.deleteWorkspaceForever(uid, data.workspaceId);
      return { ok: true };
    } catch (error) {
      friendly(error);
    }
  });

/** A11: save a PDF, ZIP or text attachment into the workspace's uploads/ folder. */
export const codronUploadFile = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        idToken: token,
        workspaceId: wsId,
        filename: z.string().min(1).max(200),
        mediaType: z.string().max(100).optional(),
        base64: z.string().max(14_500_000),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const user = await userFrom(data.idToken);
    const up = await import("./codron-uploads");
    const kind = up.uploadKind(data.filename, data.mediaType);
    if (!kind) throw new Error("Attach a PDF, a ZIP or a text/code file.");
    const bytes = Buffer.from(data.base64, "base64");
    if (bytes.byteLength > up.MAX_UPLOAD_BYTES) throw new Error("Files can be up to 10 MB.");
    try {
      const accessLib = await import("./codron-access.server");
      const access = await accessLib.requireWorkspaceAccess(user, data.workspaceId, "edit");
      const { openWorkspace } = await import("./codron-workspace.server");
      const dt = await import("./daytona.server");
      const { toolbox } = await openWorkspace(access.ownerUid, data.workspaceId);
      const name = up.safeUploadName(data.filename);
      const rel = `${up.UPLOAD_DIR}/${name}`;
      await dt.execCommand(toolbox, `mkdir -p ${up.UPLOAD_DIR}`, { timeoutSec: 15 });
      await dt.writeFileBytes(toolbox, rel, new Uint8Array(bytes));
      const result: import("./codron-uploads").UploadResult = {
        name: data.filename,
        kind,
        path: rel,
      };
      if (kind === "zip") {
        const dir = up.zipFolder(name);
        // Python's zipfile drops absolute paths and ".." so nothing lands outside the folder.
        const r = await dt.execCommand(
          toolbox,
          `python3 - <<'PY'
import zipfile, os, json
src, dst = ${JSON.stringify(rel)}, ${JSON.stringify(dir)}
os.makedirs(dst, exist_ok=True)
with zipfile.ZipFile(src) as z:
    total = sum(i.file_size for i in z.infolist())
    if total > 200 * 1024 * 1024: raise SystemExit("too big")
    z.extractall(dst)
    names = [n for n in z.namelist() if not n.endswith("/") and "__MACOSX" not in n][:40]
print(json.dumps(names))
PY`,
          { timeoutSec: 120 },
        );
        if (r.exitCode !== 0) result.note = "The ZIP could not be unpacked; it is saved as is.";
        else {
          result.extracted = dir;
          try {
            result.entries = JSON.parse(r.output.trim().split("\n").pop() ?? "[]") as string[];
          } catch {
            result.entries = [];
          }
        }
      }
      if (kind === "pdf") {
        const txt = `${rel}.txt`;
        const r = await dt.execCommand(
          toolbox,
          `if command -v pdftotext >/dev/null; then pdftotext -layout ${JSON.stringify(rel)} ${JSON.stringify(txt)}; else
python3 -c "import pypdf" 2>/dev/null || pip install -q pypdf >/dev/null 2>&1
python3 - <<'PY'
import pypdf
r = pypdf.PdfReader(${JSON.stringify(rel)})
open(${JSON.stringify(txt)}, "w").write("\\n\\n".join((p.extract_text() or "") for p in r.pages))
PY
fi`,
          { timeoutSec: 150 },
        );
        if (r.exitCode === 0) result.extracted = txt;
      }
      return result;
    } catch (e) {
      return friendly(e);
    }
  });

/** A30: rename or move a workspace to a folder (owner only, does not wake it). */
export const codronOrganizeWorkspace = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        idToken: token,
        workspaceId: wsId,
        name: z.string().max(80).optional(),
        folder: z.string().max(60).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const user = await userFrom(data.idToken);
    const { organizeWorkspace } = await import("./codron-workspace.server");
    const res = await organizeWorkspace(user.uid, data.workspaceId, data).catch(friendly);
    if (data.name !== undefined) {
      const accessLib = await import("./codron-access.server");
      void accessLib
        .logActivity(data.workspaceId, user, "renamed", res.workspace.name)
        .catch(() => undefined);
    }
    return res;
  });

export const codronWorkspaceAction = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        idToken: token,
        workspaceId: wsId,
        action: z.enum([
          "tree",
          "read",
          "write",
          "run",
          "background",
          "preview",
          "stop",
          "delete",
          "setup_log",
          "download_zip",
          "changes",
          "publish",
          "unpublish",
          "site",
          "site_rollback",
          "site_seo_set",
          "site_stats",
          "site_errors",
          "site_errors_clear",
          "comments",
          "comment_add",
          "comment_resolve",
          "comment_delete",
          "checkpoints",
          "checkpoint",
          "restore",
          "run_tests",
          "lint",
          "install",
          "audit",
          "github_import",
          "github_push",
          "secrets",
          "secret_set",
          "secret_delete",
          "settings",
          "settings_set",
          "screenshot",
          "search",
          "problems",
          "console",
          "discard_file",
          "keep_files",
          "keepalive",
          "git_sync_get",
          "git_sync_connect",
          "git_sync_disconnect",
          "git_sync_auto",
          "git_sync_now",
        ]),
        path: z.string().max(500).optional(),
        content: z.string().max(1_000_000).optional(),
        command: z.string().max(8000).optional(),
        port: z.number().int().min(1024).max(65535).optional(),
        slug: z.string().max(40).optional(),
        folder: z.string().max(200).optional(),
        title: z.string().max(80).optional(),
        label: z.string().max(200).optional(),
        version: z.number().int().min(1).max(100_000).optional(),
        filter: z.string().max(120).optional(),
        packages: z.array(z.string().max(120)).max(20).optional(),
        dev: z.boolean().optional(),
        fix: z.boolean().optional(),
        repo: z.string().max(200).optional(),
        branch: z.string().max(100).optional(),
        message: z.string().max(200).optional(),
        name: z.string().max(64).optional(),
        value: z.string().max(8000).optional(),
        device: z.enum(["desktop", "laptop", "tablet", "phone"]).optional(),
        settings: z.record(z.string(), z.unknown()).optional(),
        seo: z.record(z.string(), z.unknown()).optional(),
        query: z.string().max(200).optional(),
        regex: z.boolean().optional(),
        matchCase: z.boolean().optional(),
        glob: z.string().max(60).optional(),
        paths: z.array(z.string().max(300)).max(200).optional(),
        lines: z.number().int().min(20).max(400).optional(),
        line: z.number().int().min(0).max(1_000_000).optional(),
        text: z.string().max(2000).optional(),
        commentId: z.string().max(40).optional(),
        resolved: z.boolean().optional(),
        provider: z.enum(["github", "gitlab", "bitbucket", "git"]).optional(),
        create: z.boolean().optional(),
        private: z.boolean().optional(),
        host: z.string().max(120).optional(),
        bitbucketWorkspace: z.string().max(62).optional(),
        auto: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const user = await userFrom(data.idToken);
    const ws = await import("./codron-workspace.server");
    const dt = await import("./daytona.server");
    try {
      // Shared workspaces: check the caller's role for this action, then work as
      // the owner (owner's files, secrets and credits). Owners pass straight through.
      const accessLib = await import("./codron-access.server");
      const { permissionForAction, personMayCallAction, CODRON_AI_ONLY_MESSAGE } = await import(
        "./codron-access"
      );
      if (!personMayCallAction(data.action)) throw new Error(CODRON_AI_ONLY_MESSAGE);
      const access = await accessLib.requireWorkspaceAccess(
        user,
        data.workspaceId,
        permissionForAction(data.action),
      );
      const uid = access.ownerUid;
      const audit = (kind: import("./codron-access").CodronActivityKind, detail = "") =>
        void accessLib.logActivity(data.workspaceId, user, kind, detail).catch(() => undefined);
      if (data.action === "publish") audit("published");
      if (data.action === "unpublish") audit("unpublished");
      if (data.action === "site_rollback")
        audit("published", data.version ? `(back to version ${data.version})` : "");
      if (data.action === "restore")
        audit("restored", data.version ? `to version ${data.version}` : "");
      if (data.action === "secret_set" || data.action === "secret_delete")
        audit("secret_changed", data.name ?? "");
      if (data.action === "settings_set") audit("settings_changed");
      if (data.action === "git_sync_connect") audit("settings_changed", "linked a Git repository");
      if (data.action === "git_sync_disconnect") audit("settings_changed", "unlinked the Git repository");
      if (data.action.startsWith("git_sync_")) {
        const gs = await import("./codron-gitsync.server");
        switch (data.action) {
          case "git_sync_get":
            return { sync: gs.publicSync(await gs.readSync(data.workspaceId)) };
          case "git_sync_connect": {
            const meta = await ws.getWorkspaceMeta(uid, data.workspaceId).catch(() => null);
            return {
              sync: await gs.connectSync(uid, data.workspaceId, {
                provider: data.provider ?? "github",
                repo: data.repo,
                create: data.create,
                name: data.name,
                private: data.private,
                branch: data.branch,
                host: data.host,
                bitbucketWorkspace: data.bitbucketWorkspace,
                workspaceName: meta?.name,
              }),
            };
          }
          case "git_sync_disconnect":
            return { sync: await gs.disconnectSync(uid, data.workspaceId) };
          case "git_sync_auto":
            return { sync: await gs.setAuto(data.workspaceId, data.auto !== false) };
          case "git_sync_now":
            return { sync: await gs.syncNow(uid, data.workspaceId, "sync now") };
        }
      }
      switch (data.action) {
        case "stop":
          await ws.stopWorkspace(uid, data.workspaceId);
          return { ok: true };
        case "delete":
          // A29: goes to Trash for 30 days; people keep their access if it's restored.
          await ws.deleteWorkspace(uid, data.workspaceId);
          audit("settings_changed", "moved to Trash");
          return { ok: true, trashed: true };
        case "preview":
          return { url: await ws.createPreview(uid, data.workspaceId, data.port ?? 5173) };
        case "download_zip":
          return await ws.downloadZip(uid, data.workspaceId);
        case "publish": {
          const pub = await import("./codron-publish.server");
          return {
            site: await pub.publishSite(uid, data.workspaceId, {
              slug: data.slug,
              folder: data.folder,
              title: data.title,
            }),
          };
        }
        case "unpublish": {
          const pub = await import("./codron-publish.server");
          return await pub.unpublishSite(uid, data.workspaceId);
        }
        case "site": {
          const pub = await import("./codron-publish.server");
          return { site: await pub.siteForWorkspace(uid, data.workspaceId) };
        }
        case "site_rollback": {
          if (!data.version) throw new Error("Choose a version to put live.");
          const pub = await import("./codron-publish.server");
          return { site: await pub.rollbackSite(uid, data.workspaceId, data.version) };
        }
        case "site_seo_set": {
          const pub = await import("./codron-publish.server");
          audit("settings_changed", "search and sharing");
          return { site: await pub.saveSiteSeo(uid, data.workspaceId, data.seo ?? {}) };
        }
        case "site_stats": {
          const pub = await import("./codron-publish.server");
          return { stats: await pub.siteStats(uid, data.workspaceId) };
        }
        case "site_errors": {
          const pub = await import("./codron-publish.server");
          return { errors: await pub.siteErrors(uid, data.workspaceId) };
        }
        case "site_errors_clear": {
          const pub = await import("./codron-publish.server");
          return await pub.clearSiteErrors(uid, data.workspaceId);
        }
        // A32: comments on files and lines (rules in codron-comments.ts).
        case "comments": {
          const cm = await import("./codron-comments.server");
          return { comments: await cm.listComments(data.workspaceId) };
        }
        case "comment_add":
        case "comment_resolve":
        case "comment_delete": {
          await ws.assertOwned(uid, data.workspaceId);
          const cm = await import("./codron-comments.server");
          const actor = { uid: user.uid, name: accessLib.actorName(user), role: access.role };
          const id = data.commentId ?? "";
          const op =
            data.action === "comment_add"
              ? {
                  kind: "add" as const,
                  id: crypto.randomUUID().slice(0, 12),
                  path: data.path ?? "",
                  line: data.line,
                  text: data.text ?? "",
                }
              : data.action === "comment_resolve"
                ? { kind: "resolve" as const, id, resolved: data.resolved !== false }
                : { kind: "delete" as const, id };
          const comments = await cm.changeComments(data.workspaceId, op, actor);
          return { comments };
        }
      }
      // Developer tools: versions, tests, lint, packages, audit and GitHub (same on web and app).
      const devtools = await import("./codron-devtools.server");
      switch (data.action) {
        case "checkpoints":
          return { checkpoints: await devtools.listCheckpoints(uid, data.workspaceId) };
        case "problems":
          return await devtools.problems(uid, data.workspaceId, data.folder);
        case "console":
          return { console: await devtools.consoleOutput(uid, data.workspaceId, data.lines) };
        case "discard_file":
          audit("file_undone", String(data.path ?? "").slice(0, 120));
          return await devtools.discardFile(uid, data.workspaceId, data.path ?? "");
        case "keep_files":
          return await devtools.keepFiles(uid, data.workspaceId, data.paths ?? [], data.label);
        case "search":
          return await devtools.searchCode(uid, data.workspaceId, data.query ?? "", {
            regex: data.regex,
            matchCase: data.matchCase,
            glob: data.glob,
            folder: data.folder,
          });
        case "checkpoint":
          return { checkpoint: await devtools.createCheckpoint(uid, data.workspaceId, data.label) };
        case "restore":
          if (!data.version) throw new Error("Choose a version to restore.");
          return await devtools.restoreCheckpoint(uid, data.workspaceId, data.version);
        case "run_tests":
          return {
            tests: await devtools.runTests(uid, data.workspaceId, {
              folder: data.folder,
              filter: data.filter,
            }),
          };
        case "lint":
          return {
            lint: await devtools.lint(uid, data.workspaceId, {
              fix: data.fix ?? true,
              folder: data.folder,
            }),
          };
        case "install":
          return {
            install: await devtools.installPackages(uid, data.workspaceId, {
              packages: data.packages ?? [],
              dev: data.dev,
              folder: data.folder,
            }),
          };
        case "audit":
          return { audit: await devtools.auditSite(uid, data.workspaceId, data.folder) };
        case "github_import":
          return await devtools.githubImport(uid, data.workspaceId, {
            repo: data.repo ?? "",
            folder: data.folder,
            branch: data.branch,
          });
        case "secrets":
          return {
            secrets: await (
              await import("./codron-extras.server")
            ).listSecrets(uid, data.workspaceId),
          };
        case "secret_set": {
          const ex = await import("./codron-extras.server");
          const secrets = await ex.saveSecret(
            uid,
            data.workspaceId,
            data.name ?? "",
            data.value ?? "",
          );
          // A task waiting for this secret can continue now.
          const s = await import("./codron-session.server");
          const cur = await s.readSession(uid, data.workspaceId).catch(() => null);
          if (cur?.pendingSecret && secrets.some((x) => x.name === cur.pendingSecret?.name))
            await s.patchSession(data.workspaceId, uid, {
              pendingSecret: null,
              question: "",
              statusLine: "Secret saved.",
            });
          return { secrets };
        }
        case "secret_delete":
          return {
            secrets: await (
              await import("./codron-extras.server")
            ).deleteSecret(uid, data.workspaceId, data.name ?? ""),
          };
        case "settings":
          return {
            settings: await (
              await import("./codron-extras.server")
            ).readProjectSettings(uid, data.workspaceId),
          };
        case "settings_set":
          return {
            settings: await (
              await import("./codron-extras.server")
            ).saveProjectSettings(uid, data.workspaceId, data.settings ?? {}),
          };
        case "screenshot": {
          const { readCodronPricing } = await import("./codron-pricing.server");
          const snapPrice = (await readCodronPricing()).items.screenshot_preview;
          if (!snapPrice.enabled) throw new Error("Device previews are currently unavailable.");
          const shot = await (
            await import("./codron-extras.server")
          ).screenshotPreview(uid, data.workspaceId, {
            port: data.port,
            path: data.path,
            device: data.device,
          });
          // Charge only for a snapshot that was actually taken.
          await ws.chargeCodron(
            uid,
            snapPrice.credits,
            `BQ-Codron device preview (${shot.device})`,
            `codron:${data.workspaceId}:shot:${Date.now()}`,
            { workspaceId: data.workspaceId, device: shot.device },
          );
          return {
            image: `data:image/png;base64,${shot.base64}`,
            errors: shot.errors,
            device: shot.device,
          };
        }
        case "github_push":
          return await devtools.githubPush(uid, data.workspaceId, {
            repo: data.repo ?? "",
            message: data.message,
            branch: data.branch,
            folder: data.folder,
          });
      }
      const { toolbox } = await ws.openWorkspace(uid, data.workspaceId);
      switch (data.action) {
        case "keepalive":
          // openWorkspace above already started (or woke) the workspace.
          return { ok: true };
        case "tree":
          return { entries: await dt.listTree(toolbox) };
        case "read":
          return { content: await dt.readFile(toolbox, data.path ?? "") };
        case "write":
          await dt.writeFile(toolbox, data.path ?? "", data.content ?? "");
          return { ok: true };
        case "run": {
          // The terminal keeps its own working folder; report where the command ended.
          const cwd = data.path ? dt.resolveWorkspacePath(data.path) : dt.WORKSPACE_ROOT;
          const r = await dt.execCommand(
            toolbox,
            `${data.command ?? "true"}\n__c=$?; printf '\\n__CODRON_CWD__%s' "$(pwd)"; exit $__c`,
            { timeoutSec: 120, cwd },
          );
          const marker = r.output.lastIndexOf("__CODRON_CWD__");
          const endCwd = marker >= 0 ? r.output.slice(marker + 14).trim() : "";
          const output = marker >= 0 ? r.output.slice(0, marker).replace(/\n$/, "") : r.output;
          const rel = endCwd.startsWith(dt.PUBLIC_WORKSPACE_ROOT)
            ? endCwd.slice(dt.PUBLIC_WORKSPACE_ROOT.length).replace(/^\//, "")
            : "";
          return { exitCode: r.exitCode, output, cwd: rel };
        }
        case "changes": {
          // Shows staged and unstaged edits plus new files. Workspaces without Git
          // get a repository first so every added file appears in the diff.
          const r = await dt.execCommand(
            toolbox,
            [
              'if [ ! -d .git ]; then git init -q && git config user.name "BQ-Codron" && git config user.email "codron@bqsqwadai.com"; fi',
              "git add --intent-to-add -A >/dev/null 2>&1",
              "git -c core.quotepath=off status --short | head -n 300",
              "echo '__CODRON_DIFF__'",
              "if git rev-parse --verify -q HEAD >/dev/null; then base=HEAD; else base=$(git hash-object -t tree /dev/null); fi",
              'git --no-pager diff "$base" --no-color | head -c 300000',
            ].join("; "),
            { timeoutSec: 60 },
          );
          const [status = "", diff = ""] = r.output.split("__CODRON_DIFF__");
          return { status: status.trim(), diff: diff.replace(/^\n/, ""), git: true };
        }
        case "background": {
          const log = `${dt.WORKSPACE_ROOT}/.codron-logs/${Date.now()}.log`;
          await dt.execCommand(toolbox, `mkdir -p ${dt.WORKSPACE_ROOT}/.codron-logs`, {
            timeoutSec: 10,
          });
          await dt.execBackground(toolbox, data.command ?? "true", log);
          return { log: log.replace(`${dt.WORKSPACE_ROOT}/`, "") };
        }
        case "setup_log":
          return await dt.execCommand(
            toolbox,
            "tail -n 60 .codron-setup.log 2>/dev/null || echo 'No setup log.'",
            { timeoutSec: 10 },
          );
      }
    } catch (error) {
      friendly(error);
    }
  });

/** Agent task state for a workspace: conversation, plan, autopilot and control actions. */
export const codronSession = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        idToken: token,
        workspaceId: wsId,
        action: z.enum(["get", "heartbeat", "stop", "clear", "resume"]),
        includeMessages: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const user = await userFrom(data.idToken);
    const s = await import("./codron-session.server");
    try {
      const accessLib = await import("./codron-access.server");
      const needs = data.action === "get" || data.action === "heartbeat" ? "view" : "chat";
      const access = await accessLib.requireWorkspaceAccess(user, data.workspaceId, needs);
      const uid = access.ownerUid;
      if (data.action === "heartbeat") await s.touchClient(data.workspaceId, uid);
      if (data.action === "stop")
        await s.patchSession(data.workspaceId, uid, {
          status: "stopped",
          autopilot: false,
          statusLine: "Stopped by you.",
        });
      if (data.action === "clear") await s.deleteSessionMessages(data.workspaceId, uid);
      if (data.action === "resume") {
        const cur = await s.readSession(uid, data.workspaceId);
        const deadline =
          cur.deadline && Date.parse(cur.deadline) > Date.now()
            ? cur.deadline
            : new Date(Date.now() + s.CODRON_DEFAULT_AUTOPILOT_HOURS * 3_600_000).toISOString();
        const overBudget = cur.maxCredits > 0 && cur.creditsUsed >= cur.maxCredits;
        await s.patchSession(data.workspaceId, uid, {
          status: "running",
          autopilot: true,
          deadline,
          // Resuming after the task limit adds 25 credits of headroom.
          ...(overBudget ? { maxCredits: Math.round((cur.creditsUsed + 25) * 100) / 100 } : {}),
          question: "",
          pendingAccount: null,
        });
      }
      const session = await s.readSession(uid, data.workspaceId);
      // Messages travel as JSON text (UI message parts are not plain serializable types).
      return {
        session: s.publicSession(session),
        messagesJson: data.includeMessages ? JSON.stringify(session.messages) : "",
      };
    } catch (error) {
      friendly(error);
    }
  });

/** The user's own third-party accounts for BQ-Codron (values are write-only). */
export const codronAccounts = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        idToken: token,
        action: z.enum(["list", "save", "remove"]),
        service: z.string().max(40).optional(),
        values: z.record(z.string().max(64), z.string().max(4000)).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const uid = await uidFrom(data.idToken);
    const acc = await import("./codron-accounts.server");
    try {
      if (data.action === "save") await acc.saveAccount(uid, data.service ?? "", data.values ?? {});
      if (data.action === "remove") await acc.removeAccount(uid, data.service ?? "");
      return { connected: await acc.listConnectedAccounts(uid) };
    } catch (error) {
      friendly(error);
    }
  });

async function requirePricingAdmin(idToken: string) {
  const guard = await import("./learning-guard.server");
  const access = await import("./admin-access.server");
  return access.requirePermission(idToken, "pricing.manage", await guard.callerIp());
}

export const adminGetCodronPricing = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token }).parse(d))
  .handler(async ({ data }) => {
    await requirePricingAdmin(data.idToken);
    const { readCodronPricing } = await import("./codron-pricing.server");
    return readCodronPricing({ fresh: true });
  });

export const adminSaveCodronPricing = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        idToken: token,
        items: z.record(
          z.string().max(60),
          z.object({
            credits: z.number().min(0).max(100000),
            enabled: z.boolean(),
          }),
        ),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const admin = await requirePricingAdmin(data.idToken);
    const { saveCodronPricing, readCodronPricing } = await import("./codron-pricing.server");
    const current = await readCodronPricing({ fresh: true });
    const next = structuredClone(current);
    for (const [key, v] of Object.entries(data.items)) {
      const it = (next.items as Record<string, typeof next.items.workspace_create>)[key];
      if (it) Object.assign(it, v);
    }
    const saved = await saveCodronPricing(next, admin.uid);
    const { auditLog } = await import("./admin-access.server");
    await auditLog({
      actorUid: admin.uid,
      actorEmail: admin.email ?? "",
      role: admin.role,
      action: "codron.pricing.update",
      target: "config/codronPricing",
      summary: `BQ-Codron prices updated to version ${saved.version}`,
      before: current,
      after: saved,
    }).catch(() => undefined);
    return saved;
  });

/** Admin: fast-start images for heavy templates. */
export const adminCodronFastStart = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        idToken: token,
        action: z.enum(["status", "build", "enable", "disable"]),
        template: z.string().max(40).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    await requirePricingAdmin(data.idToken);
    const rt = await import("./codron-runtime.server");
    try {
      if (data.action === "build") return { items: await rt.buildFastStart(data.template ?? "") };
      if (data.action === "enable" || data.action === "disable")
        return {
          items: await rt.setFastStartEnabled(data.template ?? "", data.action === "enable"),
        };
      return { items: await rt.fastStartStatus() };
    } catch (error) {
      friendly(error);
    }
  });

/**
 * Sharing for a BQ-Codron workspace (website and app): people with roles,
 * teams, monthly limits, leaving, and the activity feed. Sharing is free.
 */
export const codronSharing = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        idToken: token,
        workspaceId: wsId.optional(),
        action: z.enum([
          "people",
          "add_person",
          "update_person",
          "remove_person",
          "leave",
          "add_team",
          "update_team",
          "remove_team",
          "activity",
          "my_teams",
          "access",
          "notifications",
          "notifications_read",
          "notify_prefs",
          "notify_prefs_set",
        ]),
        ids: z.array(z.string().max(80)).max(100).optional(),
        prefs: z
          .object({
            muted: z.boolean().optional(),
            topics: z.record(z.string(), z.boolean()).optional(),
          })
          .optional(),
        email: z.string().max(254).optional(),
        key: z.string().max(128).optional(),
        teamId: z.string().max(80).optional(),
        role: z.enum(["admin", "editor", "viewer"]).optional(),
        spendLimit: z.number().min(0).max(1_000_000).nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const user = await userFrom(data.idToken);
    const a = await import("./codron-access.server");
    const { rolePermissions } = await import("./codron-access");
    try {
      if (data.action === "my_teams") {
        // Teams you can share with: you are their owner, admin or moderator.
        const { listMyTeams } = await import("./teams.server");
        const teams = await listMyTeams(user);
        return {
          teams: teams
            .filter(
              (t) =>
                t.myStatus === "active" &&
                ["owner", "admin", "moderator"].includes(String(t.myRole)),
            )
            .map((t) => ({
              id: t.id,
              name: t.name,
              username: t.username,
              memberCount: t.memberCount,
            })),
        };
      }
      const id = data.workspaceId;
      if (!id) throw new Error("Workspace not found.");
      switch (data.action) {
        case "access": {
          const r = await a.resolveRole(user, id);
          if (!r) throw new Error("Workspace not found.");
          return { role: r.role, via: r.via, permissions: rolePermissions(r.role) };
        }
        case "people":
          return await a.listPeople(user, id);
        case "add_person":
          return await a.addPerson(user, id, {
            email: data.email ?? "",
            role: data.role ?? "editor",
            spendLimit: data.spendLimit,
          });
        case "update_person":
          return await a.updatePerson(user, id, data.key ?? "", {
            role: data.role,
            spendLimit: data.spendLimit,
          });
        case "remove_person":
          return await a.removePerson(user, id, data.key ?? "");
        case "leave":
          return await a.removePerson(user, id, user.uid);
        case "add_team":
          return await a.addTeam(user, id, data.teamId ?? "", data.role ?? "editor");
        case "update_team":
          return await a.updateTeam(user, id, data.teamId ?? "", data.role ?? "editor");
        case "remove_team":
          return await a.removeTeam(user, id, data.teamId ?? "");
        case "activity":
          return { activity: await a.listActivity(user, id) };
        case "notifications":
        case "notifications_read":
        case "notify_prefs":
        case "notify_prefs_set": {
          // Everyone who can open the workspace has their own notifications and choices.
          await a.requireWorkspaceAccess(user, id, "view");
          const n = await import("./codron-notify.server");
          if (data.action === "notifications")
            return await n.listWorkspaceNotifications(user.uid, id);
          if (data.action === "notifications_read")
            return await n.markWorkspaceNotificationsRead(user.uid, id, data.ids);
          if (data.action === "notify_prefs")
            return { prefs: await n.getWorkspaceNotifyPrefs(user.uid, id) };
          return { prefs: await n.saveWorkspaceNotifyPrefs(user.uid, id, data.prefs ?? {}) };
        }
      }
    } catch (error) {
      friendly(error);
    }
  });
