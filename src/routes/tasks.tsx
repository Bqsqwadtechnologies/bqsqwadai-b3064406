/**
 * BQ SQWAD AI — My Tasks & Monthly Goals Hub
 * Production-ready, fully responsive, zero-dead-buttons task and goal dashboard.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  CheckCircle2,
  Clock,
  Plus,
  Target,
  Sparkles,
  Code2,
  AlertCircle,
  Filter,
  Calendar,
  ChevronRight,
  ShieldCheck,
  RefreshCw,
  FolderKanban,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { RequireAuth } from "@/components/RequireAuth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  tasksListMine,
  tasksUpdateStatus,
  tasksCreatePersonal,
} from "@/lib/admin-tags-tasks.functions";
import type { AdminTask, TaskStatus } from "@/lib/admin-tags-tasks.server";

export const Route = createFileRoute("/tasks")({
  component: () => (
    <RequireAuth>
      <TasksPage />
    </RequireAuth>
  ),
});

async function idToken(): Promise<string> {
  const u = getFirebaseAuth().currentUser;
  if (!u) throw new Error("Please sign in to access your tasks.");
  return u.getIdToken();
}

type FilterType = "all" | "open" | "in_progress" | "goal" | "done";

function TasksPage() {
  const [rows, setRows] = useState<AdminTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterType>("all");

  // New task modal
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createTitle, setCreateTitle] = useState("");
  const [createDesc, setCreateDesc] = useState("");
  const [createType, setCreateType] = useState<"personal" | "monthly_goal">("personal");
  const [createDueDate, setCreateDueDate] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // BQ Code Run gating modal
  const [isCodeRunOpen, setIsCodeRunOpen] = useState(false);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const token = await idToken();
      const list = await tasksListMine({ data: { idToken: token } });
      setRows(list);
    } catch {
      // User-friendly messaging without technical jargon
      toast.error("Could not load tasks right now. Please check your connection.");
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
      toast.success(
        status === "done" ? "Task marked as completed!" : "Task status updated"
      );
      await load(true);
    } catch {
      toast.error("Unable to update task. Please try again in a moment.");
    } finally {
      setBusyId(null);
    }
  };

  const handleCreate = async () => {
    const trimmedTitle = createTitle.trim();
    if (!trimmedTitle) {
      toast.error("Please enter a task or goal title.");
      return;
    }

    setIsSubmitting(true);
    try {
      const token = await idToken();
      await tasksCreatePersonal({
        data: {
          idToken: token,
          title: trimmedTitle,
          description: createDesc.trim(),
          type: createType,
          dueAt: createDueDate.trim() || undefined,
        },
      });

      toast.success(
        createType === "monthly_goal"
          ? "Monthly goal set successfully!"
          : "Personal task added!"
      );
      setCreateTitle("");
      setCreateDesc("");
      setCreateType("personal");
      setCreateDueDate("");
      setIsCreateOpen(false);
      await load(true);
    } catch {
      toast.error("Failed to create task. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Metrics
  const stats = useMemo(() => {
    const total = rows.length;
    const completed = rows.filter((r) => r.status === "done").length;
    const inProgress = rows.filter((r) => r.status === "in_progress").length;
    const goals = rows.filter(
      (r) => r.type === "monthly_goal" || r.type === "goal"
    );
    const goalsCompleted = goals.filter((r) => r.status === "done").length;
    const progressPercent =
      goals.length > 0
        ? Math.round((goalsCompleted / goals.length) * 100)
        : total > 0
        ? Math.round((completed / total) * 100)
        : 0;

    return { total, completed, inProgress, goals: goals.length, goalsCompleted, progressPercent };
  }, [rows]);

  // Filtered list
  const filteredRows = useMemo(() => {
    return rows.filter((t) => {
      if (filter === "all") return true;
      if (filter === "open") return t.status === "open";
      if (filter === "in_progress") return t.status === "in_progress";
      if (filter === "goal")
        return t.type === "monthly_goal" || t.type === "goal";
      if (filter === "done") return t.status === "done";
      return true;
    });
  }, [rows, filter]);

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8">
      {/* Header with quick actions */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <FolderKanban className="size-4" />
            </span>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
              BQ SQWAD AI • Workspace
            </p>
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            My Tasks & Goals
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage your personal tasks, team assignments, and monthly milestones.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void load()}
            disabled={loading}
            className="gap-1.5"
          >
            <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>

          <Button
            size="sm"
            onClick={() => setIsCreateOpen(true)}
            className="gap-1.5 bg-primary font-medium shadow-sm"
          >
            <Plus className="size-4" />
            New Task or Goal
          </Button>
        </div>
      </header>

      {/* Monthly Achievement & Progress Card */}
      <div className="relative overflow-hidden rounded-2xl border border-border/70 bg-gradient-to-br from-card via-card/90 to-primary/5 p-5 shadow-sm">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Target className="size-4 text-primary" />
              <h2 className="text-sm font-semibold tracking-wide text-foreground">
                Monthly Achievement Progress
              </h2>
              <Badge variant="secondary" className="text-[10px] font-semibold">
                {stats.progressPercent}% Complete
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              {stats.goals > 0
                ? `${stats.goalsCompleted} of ${stats.goals} monthly goals completed`
                : `${stats.completed} of ${stats.total} total tasks completed`}
            </p>
          </div>

          <div className="flex items-center gap-6 text-xs text-muted-foreground">
            <div>
              <span className="block text-lg font-bold text-foreground">
                {stats.total}
              </span>
              Total Tasks
            </div>
            <div className="h-7 w-px bg-border" />
            <div>
              <span className="block text-lg font-bold text-amber-500">
                {stats.inProgress}
              </span>
              In Progress
            </div>
            <div className="h-7 w-px bg-border" />
            <div>
              <span className="block text-lg font-bold text-emerald-500">
                {stats.completed}
              </span>
              Finished
            </div>
          </div>
        </div>

        <div className="mt-4">
          <Progress value={stats.progressPercent} className="h-2" />
        </div>
      </div>

      {/* BQ Code Run Banner — Gated for Paid Credits */}
      <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-dashed border-primary/30 bg-primary/5 p-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Code2 className="size-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <p className="text-sm font-semibold text-foreground">
                BQ Code Run Sandbox
              </p>
              <Badge variant="outline" className="border-primary/40 text-[10px] text-primary">
                Paid Credits Required
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Execute sandboxed Python & TypeScript code directly from your tasks.
            </p>
          </div>
        </div>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setIsCodeRunOpen(true)}
          className="shrink-0 gap-1 text-xs"
        >
          <Zap className="size-3.5 text-primary" />
          Launch Code Run
        </Button>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-border pb-3">
        {(
          [
            { id: "all", label: "All Tasks", count: stats.total },
            { id: "open", label: "Open" },
            { id: "in_progress", label: "In Progress", count: stats.inProgress },
            { id: "goal", label: "Monthly Goals", count: stats.goals },
            { id: "done", label: "Completed", count: stats.completed },
          ] as const
        ).map((tab) => (
          <Button
            key={tab.id}
            size="sm"
            variant={filter === tab.id ? "default" : "ghost"}
            onClick={() => setFilter(tab.id)}
            className="h-8 rounded-lg px-3 text-xs"
          >
            {tab.label}
            {"count" in tab && tab.count !== undefined && tab.count > 0 && (
              <span className="ml-1.5 rounded-full bg-primary-foreground/20 px-1.5 py-0.2 text-[10px]">
                {tab.count}
              </span>
            )}
          </Button>
        ))}
      </div>

      {/* Task List */}
      {loading ? (
        <div className="flex h-40 flex-col items-center justify-center gap-2 text-muted-foreground">
          <RefreshCw className="size-5 animate-spin text-primary" />
          <p className="text-xs">Loading tasks...</p>
        </div>
      ) : filteredRows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border px-4 py-12 text-center">
          <Target className="mx-auto size-8 text-muted-foreground/60" />
          <h3 className="mt-3 text-sm font-semibold text-foreground">
            No tasks found
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            {filter === "all"
              ? "You haven't created any tasks or goals yet. Tap the button below to get started!"
              : `No tasks matching the "${filter}" filter.`}
          </p>
          <Button
            size="sm"
            onClick={() => setIsCreateOpen(true)}
            className="mt-4 gap-1.5 text-xs"
          >
            <Plus className="size-3.5" />
            Create Your First Task
          </Button>
        </div>
      ) : (
        <ul className="space-y-3">
          {filteredRows.map((t) => {
            const isGoal = t.type === "monthly_goal" || t.type === "goal";
            return (
              <li
                key={t.id}
                className="group rounded-2xl border border-border/70 bg-card p-4 transition-all hover:border-primary/40 hover:shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-foreground">{t.title}</p>
                      {isGoal && (
                        <Badge
                          variant="secondary"
                          className="bg-primary/10 text-[10px] text-primary"
                        >
                          <Target className="mr-1 size-2.5" />
                          Monthly Goal
                        </Badge>
                      )}
                      <Badge
                        variant={
                          t.status === "done"
                            ? "default"
                            : t.status === "in_progress"
                            ? "secondary"
                            : "outline"
                        }
                        className="text-[10px] uppercase"
                      >
                        {t.status.replace("_", " ")}
                      </Badge>
                    </div>

                    {t.description && (
                      <p className="text-xs text-muted-foreground">
                        {t.description}
                      </p>
                    )}

                    {t.dueAt && (
                      <p className="flex items-center gap-1 text-[11px] text-muted-foreground/80">
                        <Calendar className="size-3" />
                        Due: {t.dueAt.slice(0, 10)}
                      </p>
                    )}
                  </div>

                  {/* Action buttons: 100% active with feedback */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {t.status === "open" && (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busyId === t.id}
                        onClick={() => void setStatus(t.id, "in_progress")}
                        className="h-8 gap-1 text-xs"
                      >
                        <Clock className="size-3" />
                        Start
                      </Button>
                    )}

                    {t.status === "in_progress" && (
                      <Button
                        size="sm"
                        disabled={busyId === t.id}
                        onClick={() => void setStatus(t.id, "done")}
                        className="h-8 gap-1 bg-emerald-600 text-xs text-white hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="size-3" />
                        Complete
                      </Button>
                    )}

                    {t.status === "done" && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === t.id}
                        onClick={() => void setStatus(t.id, "open")}
                        className="h-8 text-xs text-muted-foreground hover:text-foreground"
                      >
                        Reopen
                      </Button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Create Task / Goal Modal Dialog */}
      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Plus className="size-4 text-primary" />
              Create Task or Monthly Goal
            </DialogTitle>
            <DialogDescription className="text-xs">
              Add a personal assignment or define an achievement milestone for this month.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">Title</label>
              <Input
                placeholder="e.g. Finalize App Store assets or complete 10 client check-ins"
                value={createTitle}
                onChange={(e) => setCreateTitle(e.target.value)}
                className="text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">Category</label>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant={createType === "personal" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setCreateType("personal")}
                  className="text-xs"
                >
                  Personal Task
                </Button>
                <Button
                  type="button"
                  variant={createType === "monthly_goal" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setCreateType("monthly_goal")}
                  className="text-xs"
                >
                  <Target className="mr-1 size-3" />
                  Monthly Goal
                </Button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">
                Target Date (Optional)
              </label>
              <Input
                type="date"
                value={createDueDate}
                onChange={(e) => setCreateDueDate(e.target.value)}
                className="text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">
                Notes & Details (Optional)
              </label>
              <Textarea
                placeholder="Add steps, requirements, or achievements needed to complete this task..."
                value={createDesc}
                onChange={(e) => setCreateDesc(e.target.value)}
                rows={3}
                className="text-sm"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsCreateOpen(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => void handleCreate()}
              disabled={isSubmitting || !createTitle.trim()}
              className="gap-1.5 bg-primary"
            >
              {isSubmitting ? (
                <RefreshCw className="size-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="size-3.5" />
              )}
              Save Task
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* BQ Code Run Credits Modal */}
      <Dialog open={isCodeRunOpen} onOpenChange={setIsCodeRunOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Code2 className="size-5 text-primary" />
              BQ Code Run Execution Engine
            </DialogTitle>
            <DialogDescription className="text-xs">
              Live sandboxed server-side code execution.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-3">
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="size-4 shrink-0 text-amber-500" />
                <div className="text-xs">
                  <p className="font-semibold text-foreground">
                    Paid Credits Required
                  </p>
                  <p className="mt-0.5 text-muted-foreground">
                    BQ Code Run requires active paid credits. Free tier credits cannot open sandboxed code execution environments.
                  </p>
                </div>
              </div>
            </div>

            <p className="text-xs text-muted-foreground">
              To execute custom automations, scripts, or automated tests against your tasks, upgrade to a paid credit plan.
            </p>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsCodeRunOpen(false)}
            >
              Close
            </Button>
            <Button
              asChild
              size="sm"
              className="gap-1 bg-primary text-xs"
            >
              <Link to="/pricing">
                Buy Credits to Unlock
                <ChevronRight className="size-3" />
              </Link>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
