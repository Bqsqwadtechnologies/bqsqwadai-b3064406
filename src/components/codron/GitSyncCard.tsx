/**
 * Two-way Git sync card (GitHub, GitLab, Bitbucket or any Git host). Link a
 * workspace once; BQ-Codron then pushes after every task and pulls changes
 * pushed to the repository. The Android app has the same card.
 */
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { GitBranch, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { GIT_PROVIDERS, type GitProvider } from "@/lib/codron-gitsync";

type Act = (payload: Record<string, unknown>) => Promise<Record<string, unknown>>;
type Sync =
  | { linked: false }
  | {
      linked: true;
      providerName: string;
      repo: string;
      branch: string;
      auto: boolean;
      live: boolean;
      pendingPull: boolean;
      url: string;
      lastSync: { at: string; summary: string } | null;
    };

export function GitSyncCard({ act, onChanged }: { act: Act; onChanged?: () => void }) {
  const [sync, setSync] = useState<Sync | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [provider, setProvider] = useState<GitProvider>("github");
  const [mode, setMode] = useState<"link" | "create">("create");
  const [repo, setRepo] = useState("");
  const [name, setName] = useState("");
  const [bbWorkspace, setBbWorkspace] = useState("");
  const [branch, setBranch] = useState("main");
  const [isPrivate, setIsPrivate] = useState(true);
  const info = GIT_PROVIDERS.find((p) => p.id === provider)!;

  useEffect(() => {
    act({ action: "git_sync_get" })
      .then((r) => setSync(r.sync as Sync))
      .catch(() => setSync({ linked: false }));
  }, [act]);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "That didn't work. Try again.");
    } finally {
      setBusy(null);
    }
  };
  const spin = (key: string) =>
    busy === key ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null;
  const creating = mode === "create" && info.canCreate;

  return (
    <section className="rounded-xl border bg-card p-4">
      <div className="mb-1 flex items-center gap-2 font-medium">
        <GitBranch className="h-4 w-4 text-primary" />
        Git sync
        {sync?.linked && <Badge variant="secondary">On</Badge>}
      </div>
      <p className="mb-3 text-sm text-muted-foreground">
        Keep this workspace and a repository the same, both ways. BQ-Codron sends its work after
        every task and brings in changes pushed to the repository.
      </p>
      {sync === null ? (
        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
      ) : sync.linked ? (
        <div className="space-y-2 text-sm">
          <div>
            <a className="font-medium underline" href={sync.url} target="_blank" rel="noopener noreferrer">
              {sync.repo}
            </a>{" "}
            on {sync.providerName}, branch {sync.branch}
          </div>
          <div className="text-muted-foreground">
            {sync.live
              ? "Changes pushed to the repository come in right away when the workspace is awake, otherwise when work starts."
              : "Changes pushed to the repository come in each time work starts, or when you press Sync now."}
          </div>
          {sync.pendingPull && <div>New changes are waiting in the repository.</div>}
          {sync.lastSync && (
            <div>
              Last sync {new Date(sync.lastSync.at).toLocaleString()}: {sync.lastSync.summary}
            </div>
          )}
          <label className="flex items-center gap-2">
            <Switch
              checked={sync.auto}
              disabled={busy !== null}
              onCheckedChange={(v) =>
                run("auto", async () => setSync((await act({ action: "git_sync_auto", auto: v })).sync as Sync))
              }
            />
            Sync automatically
          </label>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={busy !== null}
              onClick={() =>
                run("now", async () => {
                  const r = await act({ action: "git_sync_now" });
                  const s = r.sync as Sync;
                  setSync(s);
                  if (s.linked && s.lastSync) toast.success(s.lastSync.summary);
                  onChanged?.();
                })
              }
            >
              {spin("now") ?? <RefreshCw className="mr-1 h-4 w-4" />}Sync now
            </Button>
            <Button
              variant="outline"
              disabled={busy !== null}
              onClick={() =>
                run("off", async () => {
                  if (!window.confirm("Stop syncing with this repository? Nothing is deleted on either side.")) return;
                  setSync((await act({ action: "git_sync_disconnect" })).sync as Sync);
                })
              }
            >
              {spin("off")}Unlink
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            {GIT_PROVIDERS.map((p) => (
              <Button
                key={p.id}
                size="sm"
                variant={p.id === provider ? "default" : "outline"}
                onClick={() => setProvider(p.id)}
              >
                {p.name}
              </Button>
            ))}
          </div>
          {info.canCreate && (
            <div className="flex gap-2 text-sm">
              <Button size="sm" variant={mode === "create" ? "secondary" : "ghost"} onClick={() => setMode("create")}>
                New repository
              </Button>
              <Button size="sm" variant={mode === "link" ? "secondary" : "ghost"} onClick={() => setMode("link")}>
                Existing repository
              </Button>
            </div>
          )}
          {creating ? (
            <>
              {provider === "bitbucket" && (
                <Input value={bbWorkspace} onChange={(e) => setBbWorkspace(e.target.value)} placeholder="Bitbucket workspace" />
              )}
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Repository name (optional)" />
              <label className="flex items-center gap-2 text-sm">
                <Switch checked={isPrivate} onCheckedChange={setIsPrivate} /> Private
              </label>
            </>
          ) : (
            <Input value={repo} onChange={(e) => setRepo(e.target.value)} placeholder={info.repoHint} />
          )}
          <Input value={branch} onChange={(e) => setBranch(e.target.value)} placeholder="Branch" />
          <p className="text-xs text-muted-foreground">
            Uses your own {info.name} account from BQ-Codron settings. If both sides change the same
            lines, nothing is lost: your workspace is saved to a separate branch.
          </p>
          <Button
            disabled={busy !== null || (!creating && !repo.trim())}
            onClick={() =>
              run("link", async () => {
                const r = await act({
                  action: "git_sync_connect",
                  provider,
                  create: creating,
                  ...(creating ? { name: name.trim() || undefined, private: isPrivate } : { repo: repo.trim() }),
                  ...(provider === "bitbucket" && creating ? { bitbucketWorkspace: bbWorkspace.trim() } : {}),
                  branch: branch.trim() || "main",
                });
                const s = r.sync as Sync & { firstSync?: { error?: string } };
                setSync(s);
                if (s.firstSync?.error) toast.error(s.firstSync.error);
                else if (s.linked && s.lastSync) toast.success(s.lastSync.summary);
                onChanged?.();
              })
            }
          >
            {spin("link") ?? <GitBranch className="mr-1 h-4 w-4" />}
            {creating ? `Create on ${info.name} and sync` : "Link and sync"}
          </Button>
        </div>
      )}
    </section>
  );
}
