/**
 * My tasks — assignees update status; admins see all via the same list API.
 */
import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { RequireAuth } from "@/components/RequireAuth";
import { Button } from "@/components/ui/button";
import { getFirebaseAuth } from "@/lib/firebase";
import { tasksListMine, tasksUpdateStatus } from "@/lib/admin-tags-tasks.functions";
import type { AdminTask, TaskStatus } from "@/lib/admin-tags-tasks.server";

export const Route = createFileRoute("/tasks")({
  component: () => (
    <RequireAuth>
      <TasksPage />
    </RequireAuth>
  ),
});

async function idToken() {
  const u = getFirebaseAuth().currentUser;
  if (!u) throw new Error("Please sign in again.");
  return u.getIdToken();
}

const STATUSES: TaskStatus[] = ["open", "in_progress", "blocked", "done"];

function TasksPage() {
  const [rows, setRows] = useState<AdminTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const token = await idToken();
      const list = await tasksListMine({ data: { idToken: token } });
      setRows(list);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load tasks.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const setStatus = async (taskId: string, status: TaskStatus) => {
    setBusyId(taskId);
    try {
      const token = await idToken();
      await tasksUpdateStatus({ data: { idToken: token, taskId, status } });
      toast.success("Task updated");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Update failed");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <header>
        <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Work</p>
        <h1 className="text-2xl font-semibold tracking-tight">My tasks</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Tasks assigned to you by an administrator. Update status as you progress.
        </p>
      </header>

      {loading ? (
        <div className="flex h-32 items-center justify-center text-muted-foreground">
          <Loader2 className="size-5 animate-spin" />
        </div>
      ) : rows.length === 0 ? (
        <p className="rounded-2xl border border-border/60 px-4 py-10 text-center text-sm text-muted-foreground">
          No tasks assigned yet.
        </p>
      ) : (
        <ul className="space-y-3">
          {rows.map((t) => (
            <li key={t.id} className="rounded-2xl border border-border/60 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-medium">{t.title}</p>
                  <p className="mt-1 text-xs uppercase tracking-wide text-muted-foreground">
                    {t.type} · {t.status}
                    {t.dueAt ? ` · due ${t.dueAt.slice(0, 10)}` : ""}
                  </p>
                </div>
              </div>
              {t.description && (
                <p className="mt-2 text-sm text-muted-foreground">{t.description}</p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                {STATUSES.map((s) => (
                  <Button
                    key={s}
                    size="sm"
                    variant={t.status === s ? "default" : "secondary"}
                    disabled={busyId === t.id || t.status === s}
                    onClick={() => void setStatus(t.id, s)}
                  >
                    {s.replace("_", " ")}
                  </Button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
