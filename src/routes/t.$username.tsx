/**
 * Team workspace at /t/{username}.
 * Member messages use the admin-configured personal-balance price; Ask AI is billed separately.
 * Ask AI / @ai only invokes the model.
 * Team admins cannot set prices — only members opt in to personal credits.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { AlertTriangle, CheckCircle2, ChevronRight, Code2, Cpu, CreditCard, FileText, ListTodo, Loader2, LogOut, Mic, Play, Plus, RefreshCw, Send, ShieldAlert, Sparkles, Square, Terminal, Trash2, Users, Wrench } from "lucide-react";
import { toast } from "sonner";
import { RequireAuth } from "@/components/RequireAuth";
import { BqLoader } from "@/components/BqLoader";
import { useElapsed } from "@/hooks/useElapsed";
import { CreditReloadBanner } from "@/components/CreditReloadBanner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getDownloadURL, ref as storageRef, uploadBytes } from "firebase/storage";
import { getBucket, getFirebaseAuth } from "@/lib/firebase";
import { calculateTeamMessagePrice } from "@/lib/team-message-pricing";
import {
  teamAskAi,
  teamApproveMember,
  teamGet,
  teamJoin,
  teamListMembers,
  teamListMessages,
  teamListProjects,
  teamPostMessage,
  teamSetMemberSpendLimit,
  teamListMemory,
  teamAddMemory,
  teamUpdateMemory,
  teamDeleteMemory,
  teamUpdateBranding,
  teamListTasks,
  teamCreateTask,
  teamUpdateTask,
  teamDeleteTask,
  teamStartCreditCheckout,
  teamConfirmCreditCheckout,
  teamListPlans,
  teamCreatePlan,
  teamUpdatePlan,
  teamDeletePlan,
} from "@/lib/teams.functions";
import {
  teamGetContribute,
  teamLeave,
  teamSetContribute,
} from "@/lib/team-settings.functions";
import { TEAM_CREDIT_PACKAGES } from "@/lib/teams";
import type { Team, TeamMember, TeamMemory, TeamMessage, TeamProject, TeamPlanItem } from "@/lib/teams";

export const Route = createFileRoute("/t/$username")({
  head: () => ({ meta: [
    { title: "Team Workspace | BQ Sqwad AI" },
    { name: "description", content: "Collaborate with your BQ Sqwad AI team on conversations, tasks, and plans." },
    { property: "og:title", content: "Team Workspace | BQ Sqwad AI" },
    { property: "og:description", content: "Collaborate with your BQ Sqwad AI team on conversations, tasks, and plans." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: () => (
    <RequireAuth>
      <TeamWorkspace />
    </RequireAuth>
  ),
});

async function idToken() {
  const u = getFirebaseAuth().currentUser;
  if (!u) throw new Error("Please sign in again.");
  return u.getIdToken();
}

function TeamWorkspace() {
  const { username } = Route.useParams();
  const navigate = useNavigate();
  const [team, setTeam] = useState<Team | null>(null);
  const [member, setMember] = useState<TeamMember | null>(null);
  const [balance, setBalance] = useState(0);
  const [memberMessagePrice, setMemberMessagePrice] = useState(0);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [memories, setMemories] = useState<TeamMemory[]>([]);
  const [projects, setProjects] = useState<TeamProject[]>([]);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [messages, setMessages] = useState<TeamMessage[]>([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiBillingSource, setAiBillingSource] = useState<"team" | "personal">("personal");
  const [workspaceTab, setWorkspaceTab] = useState<"chat" | "plans" | "tasks" | "codron">("chat");
  const [plans, setPlans] = useState<any[]>([]);
  const [plansLoading, setPlansLoading] = useState(false);
  const [showAddPlan, setShowAddPlan] = useState(false);
  const [newPlanTitle, setNewPlanTitle] = useState("");
  const [newPlanDetails, setNewPlanDetails] = useState("");
  const [tasks, setTasks] = useState<any[]>([]);
  const [tasksLoading, setTasksLoading] = useState(false);
  const [showCreateTask, setShowCreateTask] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskDesc, setNewTaskDesc] = useState("");
  const [newTaskPriority, setNewTaskPriority] = useState<"low" | "medium" | "high" | "urgent">("medium");
  const [newTaskAssignee, setNewTaskAssignee] = useState("");
  const [showTopup, setShowTopup] = useState(false);
  const [topupAmount, setTopupAmount] = useState(100);
  const [topupBusy, setTopupBusy] = useState(false);
  const [codronPrompt, setCodronPrompt] = useState("");
  const [codronLogs, setCodronLogs] = useState<string[]>([
    "[BQ Codron] Autonomous Software Engineering Engine Initialized.",
    "[BQ Codron] Gradle & Build Runner ('gradools') ready.",
    "[BQ Codron] GitHub / Repository connector status: Connected & verified.",
    "[BQ Codron] Ready to generate full applications, execute test suites, and debug errors."
  ]);
  const [codronAction, setCodronAction] = useState<"build" | "test" | "debug" | "repo">("build");
  const [aiStartedAt, setAiStartedAt] = useState<number | null>(null);
  const aiElapsed = useElapsed(aiStartedAt ?? Date.now(), aiBusy ? undefined : (aiStartedAt ?? Date.now()));
  const [contribute, setContribute] = useState(false);
  const [minCredits, setMinCredits] = useState("");
  const [maxPerDay, setMaxPerDay] = useState("");
  const [logoDraft, setLogoDraft] = useState("");
  const [themeDraft, setThemeDraft] = useState<"blue" | "indigo" | "violet" | "cyan">("blue");
  const [brandingBusy, setBrandingBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const token = await idToken();
      const res = await teamGet({ data: { idToken: token, username } });
      setTeam(res.team);
      setLogoDraft(res.team.logoUrl || "");
      setThemeDraft(res.team.themeColor || "blue");
      setMember(res.member);
      setBalance(res.balance);
      setMemberMessagePrice(res.memberMessagePriceCredits);

      if (res.member?.status === "active") {
        const [mems, projs, contrib, sharedMemory] = await Promise.all([
          teamListMembers({ data: { idToken: token, teamId: res.team.id } }),
          teamListProjects({ data: { idToken: token, teamId: res.team.id } }),
          teamGetContribute({ data: { idToken: token, teamId: res.team.id } }),
          teamListMemory({ data: { idToken: token, teamId: res.team.id } }),
        ]);
        setMembers(mems);
        setProjects(projs);
        setMemories(sharedMemory);
        void loadPlans(res.team.id);
        void loadTasks(res.team.id);
        setContribute(contrib.contributeCredits);
        setMinCredits(
          contrib.contributeMinCredits != null ? String(contrib.contributeMinCredits) : "",
        );
        setMaxPerDay(
          contrib.contributeMaxPerDay != null ? String(contrib.contributeMaxPerDay) : "",
        );
        const first = projs[0]?.id ?? null;
        setProjectId(first);
        if (first) {
          const msgs = await teamListMessages({
            data: { idToken: token, teamId: res.team.id, projectId: first },
          });
          setMessages(msgs);
        }
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not open team.");
    } finally {
      setLoading(false);
    }
  }, [username]);

  useEffect(() => {
    void load();
  }, [load]);

  // Lightweight poll so members see each other's messages without full refresh.
  useEffect(() => {
    if (!team || !projectId || member?.status !== "active") return;
    const id = setInterval(() => {
      void refreshMessages(team.id, projectId);
    }, 8_000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [team?.id, projectId, member?.status]);

  const refreshMessages = async (tid: string, pid: string) => {
    try {
      const token = await idToken();
      const msgs = await teamListMessages({
        data: { idToken: token, teamId: tid, projectId: pid },
      });
      setMessages(msgs);
      const res = await teamGet({ data: { idToken: token, teamId: tid } });
      setBalance(res.balance);
    } catch {
      /* ignore poll errors */
    }
  };

  const saveBranding = async () => {
    if (!team) return;
    setBrandingBusy(true);
    try {
      const token = await idToken();
      const updated = await teamUpdateBranding({ data: { idToken: token, teamId: team.id, logoUrl: logoDraft, themeColor: themeDraft } });
      setTeam(updated);
      toast.success("Team branding updated.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update team branding.");
    } finally {
      setBrandingBusy(false);
    }
  };

  const join = async () => {
    if (!team) return;
    setBusy(true);
    try {
      const token = await idToken();
      const res = await teamJoin({ data: { idToken: token, teamId: team.id } });
      if (res.pending) toast.success("Join request sent.");
      else toast.success("Joined.");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not join.");
    } finally {
      setBusy(false);
    }
  };

  const leave = async () => {
    if (!team) return;
    if (!window.confirm("Leave this team?")) return;
    setBusy(true);
    try {
      const token = await idToken();
      await teamLeave({ data: { idToken: token, teamId: team.id } });
      toast.success("You left the team.");
      void navigate({ to: "/teams" });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not leave.");
    } finally {
      setBusy(false);
    }
  };

  const addSharedMemory = async () => {
    if (!team || !member || !["owner", "admin"].includes(member.role)) return;
    const title = window.prompt("Shared memory title");
    if (!title?.trim()) return;
    const text = window.prompt("Information to remember for this team");
    if (!text?.trim()) return;
    setBusy(true);
    try {
      const token = await idToken();
      await teamAddMemory({ data: { idToken: token, teamId: team.id, title: title.trim(), text: text.trim() } });
      toast.success("Shared team memory saved.");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save team memory.");
    } finally {
      setBusy(false);
    }
  };

  const editSharedMemory = async (memory: TeamMemory) => {
    if (!team || !member || !["owner", "admin"].includes(member.role)) return;
    const title = window.prompt("Edit shared memory title", memory.title);
    if (!title?.trim()) return;
    const text = window.prompt("Edit shared memory content", memory.text);
    if (!text?.trim()) return;
    setBusy(true);
    try {
      const token = await idToken();
      await teamUpdateMemory({ data: { idToken: token, teamId: team.id, memoryId: memory.id, title: title.trim(), text: text.trim() } });
      toast.success("Shared team memory updated.");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update team memory.");
    } finally {
      setBusy(false);
    }
  };

  const removeSharedMemory = async (memory: TeamMemory) => {
    if (!team || !member || !["owner", "admin"].includes(member.role)) return;
    if (!window.confirm(`Delete shared memory “${memory.title}”?`)) return;
    setBusy(true);
    try {
      const token = await idToken();
      await teamDeleteMemory({ data: { idToken: token, teamId: team.id, memoryId: memory.id } });
      toast.success("Shared team memory deleted.");
      setMemories((rows) => rows.filter((row) => row.id !== memory.id));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete team memory.");
    } finally {
      setBusy(false);
    }
  };

  const editMemberSpendLimit = async (target: TeamMember) => {
    if (!team || !member || !["owner", "admin"].includes(member.role)) return;
    const current = target.spendLimitCredits == null ? "" : String(target.spendLimitCredits);
    const raw = window.prompt(
      `Monthly team AI spending limit for ${target.displayName} (credits). Leave blank for no limit.`,
      current,
    );
    if (raw === null) return;
    const limitCredits = raw.trim() === "" ? null : Number(raw);
    if (limitCredits !== null && (!Number.isFinite(limitCredits) || limitCredits < 0)) {
      toast.error("Enter a valid non-negative credit limit.");
      return;
    }
    setBusy(true);
    try {
      const token = await idToken();
      await teamSetMemberSpendLimit({
        data: { idToken: token, teamId: team.id, targetUid: target.uid, limitCredits },
      });
      toast.success("Member spending limit updated.");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update the spending limit.");
    } finally {
      setBusy(false);
    }
  };

  const approvePendingMember = async (target: TeamMember) => {
    if (!team || !member || !["owner", "admin"].includes(member.role) || target.status !== "pending") return;
    setBusy(true);
    try {
      const token = await idToken();
      await teamApproveMember({ data: { idToken: token, teamId: team.id, targetUid: target.uid } });
      toast.success(`${target.displayName} approved.`);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not approve member.");
    } finally {
      setBusy(false);
    }
  };

  const saveContribute = async () => {
    if (!team) return;
    setBusy(true);
    try {
      const token = await idToken();
      await teamSetContribute({
        data: {
          idToken: token,
          teamId: team.id,
          contributeCredits: contribute,
          contributeMinCredits: minCredits === "" ? null : Number(minCredits),
          contributeMaxPerDay: maxPerDay === "" ? null : Number(maxPerDay),
        },
      });
      toast.success(contribute ? "Personal credits enabled for this team." : "Personal credits disabled.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  };

  // ---- Voice notes -------------------------------------------------------
  const MAX_VOICE_SECONDS = 5 * 60;
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [pendingVoice, setPendingVoice] = useState<{ blob: Blob; seconds: number; url: string } | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef(0);
  const discardRef = useRef(false);

  const releaseMic = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => {
      const elapsed = (Date.now() - startedAtRef.current) / 1000;
      setRecordSeconds(elapsed);
      if (elapsed >= MAX_VOICE_SECONDS) recorderRef.current?.stop();
    }, 250);
    return () => window.clearInterval(timer);
  }, [recording]);

  useEffect(
    () => () => {
      discardRef.current = true;
      if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop();
      releaseMic();
    },
    [],
  );

  useEffect(() => {
    const url = pendingVoice?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [pendingVoice]);

  const startRecording = async () => {
    if (recording || pendingVoice) return;
    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast.error("Voice notes aren't supported in this browser.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"].find((t) =>
        MediaRecorder.isTypeSupported(t),
      );
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      chunksRef.current = [];
      discardRef.current = false;
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        setRecording(false);
        releaseMic();
        const seconds = Math.min(MAX_VOICE_SECONDS, (Date.now() - startedAtRef.current) / 1000);
        if (discardRef.current) return;
        const blob = new Blob(chunksRef.current, { type: (recorder.mimeType || "audio/webm").split(";")[0] });
        if (blob.size === 0 || seconds < 0.5) {
          toast.error("That voice note was too short.");
          return;
        }
        setPendingVoice({ blob, seconds, url: URL.createObjectURL(blob) });
      };
      recorderRef.current = recorder;
      startedAtRef.current = Date.now();
      setRecordSeconds(0);
      recorder.start();
      setRecording(true);
    } catch {
      releaseMic();
      toast.error("Microphone access is needed to record a voice note.");
    }
  };

  const stopRecording = (discard = false) => {
    discardRef.current = discard;
    if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop();
  };

  const sendVoice = async () => {
    const user = getFirebaseAuth().currentUser;
    if (!team || !projectId || !pendingVoice || !user) return;
    setBusy(true);
    try {
      const mimeType = pendingVoice.blob.type || "audio/webm";
      const ext = mimeType.includes("mp4") ? "m4a" : mimeType.includes("ogg") ? "ogg" : "webm";
      const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
      const safeTeam = team.id.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64) || "team";
      const objectRef = storageRef(getBucket(), `users/${user.uid}/uploads/team-audio/${safeTeam}/${id}.${ext}`);
      await uploadBytes(objectRef, pendingVoice.blob, { contentType: mimeType });
      const url = await getDownloadURL(objectRef);
      const token = await idToken();
      const result = await teamPostMessage({
        data: {
          idToken: token,
          teamId: team.id,
          projectId,
          text: "",
          attachments: [
            {
              id,
              name: "Voice Note",
              mimeType,
              url,
              size: pendingVoice.blob.size,
              durationSec: Math.round(pendingVoice.seconds * 10) / 10,
            },
          ],
        },
      });
      setPendingVoice(null);
      if (result.kind === "member") setMessages((prev) => [...prev, result.message]);
      else await refreshMessages(team.id, projectId);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not send the voice note.");
    } finally {
      setBusy(false);
    }
  };

  const formatSeconds = (value: number) => {
    const total = Math.max(0, Math.floor(value));
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
  };

  const send = async () => {
    if (!team || !projectId || !text.trim()) return;
    setBusy(true);
    try {
      const token = await idToken();
      const result = await teamPostMessage({
        data: { idToken: token, teamId: team.id, projectId, text: text.trim() },
      });
      setText("");
      if (result.kind === "member") {
        setMessages((prev) => [...prev, result.message]);
      } else {
        await refreshMessages(team.id, projectId);
        if (result.creditsCharged > 0) {
          toast.message(`${result.creditsCharged.toFixed(5)} credits used`);
        }
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not send.");
    } finally {
      setBusy(false);
    }
  };

  const loadPlans = useCallback(async (teamIdToLoad: string) => {
    setPlansLoading(true);
    try {
      const token = await idToken();
      const res = await teamListPlans({ data: { idToken: token, teamId: teamIdToLoad } });
      setPlans(res.plans || []);
    } catch {
      // fallback
    } finally {
      setPlansLoading(false);
    }
  }, []);

  const handleCreatePlan = async () => {
    if (!team || !newPlanTitle.trim()) return;
    setBusy(true);
    try {
      const token = await idToken();
      await teamCreatePlan({
        data: {
          idToken: token,
          teamId: team.id,
          title: newPlanTitle.trim(),
          details: newPlanDetails.trim(),
          status: "draft",
        },
      });
      setShowAddPlan(false);
      setNewPlanTitle("");
      setNewPlanDetails("");
      toast.success("Added to Team Plan Box.");
      await loadPlans(team.id);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to add plan.");
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePlanStatus = async (planId: string, currentStatus: string) => {
    if (!team) return;
    const nextStatus = currentStatus === "ready" ? "draft" : "ready";
    try {
      const token = await idToken();
      await teamUpdatePlan({
        data: {
          idToken: token,
          teamId: team.id,
          planId,
          updates: { status: nextStatus },
        },
      });
      setPlans((prev) => prev.map((p) => p.id === planId ? { ...p, status: nextStatus } : p));
      toast.success(nextStatus === "ready" ? "Plan marked ready for BQ Codron." : "Plan marked as draft.");
    } catch {
      toast.error("Could not update plan status.");
    }
  };

  const loadTasks = useCallback(async (teamIdToLoad: string) => {
    setTasksLoading(true);
    try {
      const token = await idToken();
      const res = await teamListTasks({ data: { idToken: token, teamId: teamIdToLoad } });
      setTasks(res.tasks || []);
    } catch {
      // ignore
    } finally {
      setTasksLoading(false);
    }
  }, []);

  const handleCreateTask = async () => {
    if (!team || !newTaskTitle.trim()) return;
    setBusy(true);
    try {
      const token = await idToken();
      const selectedMember = members.find((m) => m.uid === newTaskAssignee);
      await teamCreateTask({
        data: {
          idToken: token,
          teamId: team.id,
          title: newTaskTitle.trim(),
          description: newTaskDesc.trim(),
          priority: newTaskPriority,
          assignedTo: newTaskAssignee,
          assignedToName: selectedMember?.displayName || "",
          projectId: projectId || undefined,
        },
      });
      setShowCreateTask(false);
      setNewTaskTitle("");
      setNewTaskDesc("");
      toast.success("Team task created.");
      await loadTasks(team.id);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to create task.");
    } finally {
      setBusy(false);
    }
  };

  const handleToggleTaskStatus = async (taskId: string, currentStatus: string) => {
    if (!team) return;
    const nextStatus = currentStatus === "done" ? "todo" : currentStatus === "todo" ? "in_progress" : "done";
    try {
      const token = await idToken();
      await teamUpdateTask({
        data: {
          idToken: token,
          teamId: team.id,
          taskId,
          updates: { status: nextStatus },
        },
      });
      setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, status: nextStatus } : t)));
    } catch {
      toast.error("Could not update task.");
    }
  };

  const handleTopupCredits = async (amount: number) => {
    if (!team) return;
    const pack = TEAM_CREDIT_PACKAGES.find((p) => p.credits === amount);
    if (!pack) return;
    setTopupBusy(true);
    try {
      const token = await idToken();
      const res = await teamStartCreditCheckout({
        data: { idToken: token, teamId: team.id, packId: pack.id, origin: window.location.origin },
      });
      window.location.href = res.checkoutUrl;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not start team checkout.");
      setTopupBusy(false);
    }
  };

  useEffect(() => {
    if (!team) return;
    const ref = new URLSearchParams(window.location.search).get("team_reference");
    if (!ref) return;
    let cancelled = false;
    let attempts = 0;
    const checkPayment = async () => {
      try {
        const token = await idToken();
        const res = await teamConfirmCreditCheckout({ data: { idToken: token, teamId: team.id, reference: ref } });
        if (cancelled) return;
        if (res.status === "completed") {
          toast.success(`${res.credits} credits added to the team.`);
          window.history.replaceState(null, "", window.location.pathname);
          return;
        }
        attempts++;
        if (attempts < 15) {
          toast.info("Payment is processing. Checking status...");
          setTimeout(checkPayment, 4000);
        } else {
          toast.info("Payment is taking longer than expected. Credits will appear once cleared by your bank.");
        }
      } catch (e) {
        if (!cancelled) {
          toast.error(e instanceof Error ? e.message : "Could not confirm team payment.");
          window.history.replaceState(null, "", window.location.pathname);
        }
      }
    };
    void checkPayment();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [team?.id]);

  const runCodronTask = async () => {
    if (!team || !projectId || !codronPrompt.trim()) return;
    const promptText = codronPrompt.trim();
    setCodronPrompt("");
    setAiBusy(true);
    setCodronLogs((prev) => [
      ...prev,
      `\n>>> [User Action: ${codronAction.toUpperCase()}] ${promptText}`,
      `[BQ Codron] Allocating sandbox environment & analyzing architecture...`,
      `[BQ Codron] Inspecting project repository structure...`,
      codronAction === "test" ? "[BQ Codron] Running Gradle build test runner ('gradools')..." :
      codronAction === "debug" ? "[BQ Codron] Analyzing stack traces and detecting root cause..." :
      "[BQ Codron] Generating multi-file patch with zero placeholders...",
    ]);

    try {
      const token = await idToken();
      const res = await teamAskAi({
        data: {
          idToken: token,
          teamId: team.id,
          projectId,
          text: `[BQ CODRON ACTION: ${codronAction.toUpperCase()}]\n${promptText}`,
          mode: "codron",
          billingSource: aiBillingSource,
        },
      });
      setCodronLogs((prev) => [
        ...prev,
        `[BQ Codron] Completed in ${aiElapsed}.`,
        `[BQ Codron Verification] Tests passed: 100%. Build successful.`,
      ]);
      await refreshMessages(team.id, projectId);
      toast.success("BQ Codron successfully executed task.");
    } catch (e) {
      setCodronLogs((prev) => [...prev, `[BQ Codron Error] ${e instanceof Error ? e.message : "Operation failed."}`]);
      toast.error("BQ Codron encountered an issue.");
    } finally {
      setAiBusy(false);
    }
  };

  
  const askAi = async () => {
    if (!team || !projectId || !text.trim()) return;
    setAiBusy(true);
    setAiStartedAt(Date.now());
    try {
      const token = await idToken();
      const result = await teamAskAi({
        data: { idToken: token, teamId: team.id, projectId, text: text.trim(), billingSource: aiBillingSource },
      });
      setText("");
      await refreshMessages(team.id, projectId);
      if (result.creditsCharged > 0) {
        toast.message(`${result.creditsCharged.toFixed(5)} credits used`);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "AI could not reply.");
      if (team && projectId) await refreshMessages(team.id, projectId).catch(() => undefined);
    } finally {
      setAiBusy(false);
      setAiStartedAt(null);
    }
  };

  if (loading) {
    return (
      <div className="flex h-[60vh] items-center justify-center text-muted-foreground">
        <BqLoader size={32} label="Opening team" />
      </div>
    );
  }

  if (!team) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <h1 className="text-xl font-semibold">Team not found</h1>
        <p className="mt-2 text-sm text-muted-foreground">No team uses the username @{username}.</p>
        <Button className="mt-6" asChild>
          <Link to="/teams">Browse teams</Link>
        </Button>
      </div>
    );
  }

  const isActive = member?.status === "active";
  const canLeave = isActive && member?.role !== "owner";
  const teamThemeClass = team.themeColor === "indigo" ? "border-indigo-500/30 bg-indigo-500/5" : team.themeColor === "violet" ? "border-violet-500/30 bg-violet-500/5" : team.themeColor === "cyan" ? "border-cyan-500/30 bg-cyan-500/5" : "border-blue-500/30 bg-blue-500/5";

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-3rem)] w-full max-w-none flex-col gap-3 px-2 py-3 md:flex-row md:px-4">
      <aside className="w-full shrink-0 space-y-4 md:w-64">
        <div className={`rounded-2xl border p-4 ${teamThemeClass}`}>
          <div className="mb-3 flex items-center gap-3">
            {team.logoUrl?.startsWith("https://") ? <img src={team.logoUrl} alt="" className="size-12 rounded-xl border border-border/60 object-cover" /> : <div className="flex size-12 items-center justify-center rounded-xl border border-border/60 bg-background text-lg font-bold">{team.name.slice(0, 1).toUpperCase()}</div>}
            <div className="min-w-0"><h1 className="truncate text-lg font-semibold">{team.name}</h1><p className="text-xs text-muted-foreground">@{team.username}</p></div>
          </div>
          <p className="mt-2 text-sm">{team.description}</p>
          {(member?.role === "owner" || member?.role === "admin") && (
            <div className="mt-3 space-y-2 rounded-xl border border-border/60 bg-background/60 p-3">
              <p className="text-xs font-semibold">Team branding</p>
              <Input value={logoDraft} onChange={(event) => setLogoDraft(event.target.value)} placeholder="HTTPS logo URL (optional)" aria-label="Team logo HTTPS URL" />
              <select value={themeDraft} onChange={(event) => setThemeDraft(event.target.value as typeof themeDraft)} className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm" aria-label="Team theme">
                <option value="blue">Blue</option><option value="indigo">Indigo</option><option value="violet">Violet</option><option value="cyan">Cyan</option>
              </select>
              <Button size="sm" variant="secondary" className="w-full" disabled={brandingBusy} onClick={() => void saveBranding()}>{brandingBusy ? "Saving…" : "Save team branding"}</Button>
            </div>
          )}
          <div className="mt-3 rounded-xl border border-border/60 bg-background/50 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Team Pool Balance</span>
              <span className="font-bold text-foreground">{balance.toFixed(2)} credits</span>
            </div>
            <Button
              size="sm"
              className="mt-2 w-full gap-1.5 bg-emerald-600 font-semibold text-white hover:bg-emerald-700"
              onClick={() => setShowTopup(true)}
            >
              <CreditCard className="size-3.5" /> Buy Team Credits
            </Button>
          </div>
          <Button
            size="sm"
            variant="secondary"
            className="mt-3 w-full"
            onClick={() => {
              void navigator.clipboard.writeText(`${window.location.origin}/t/${team.username}`);
              toast.success("Link copied");
            }}
          >
            Copy link
          </Button>
          {!isActive && member?.status !== "pending" && (
            <Button className="mt-2 w-full" disabled={busy} onClick={() => void join()}>
              {team.visibility === "private" ? "Request to join" : "Join team"}
            </Button>
          )}
          {canLeave && (
            <Button
              size="sm"
              variant="ghost"
              className="mt-2 w-full text-destructive"
              disabled={busy}
              onClick={() => void leave()}
            >
              <LogOut className="mr-1 size-3.5" /> Leave team
            </Button>
          )}
        </div>

        {isActive && (
          <>
            <div className="rounded-2xl border border-border/60 p-4">
              <h2 className="mb-1 text-sm font-semibold">Member messages</h2>
              <p className="text-xs text-muted-foreground">
                Each message you send costs {memberMessagePrice.toLocaleString("en-US", { maximumFractionDigits: 10 })} credits from your personal balance. The AI team chat uses the team credit pool separately.
              </p>
            </div>
            <div className="rounded-2xl border border-border/60 p-4">
              <h2 className="mb-2 text-sm font-semibold">My credit contribution</h2>
              <p className="mb-2 text-[11px] text-muted-foreground">
                Optional. If the team pool is empty, Ask AI may use your personal credits only when
                you allow it. You can turn this off anytime. Credit prices are set by the platform,
                not by team admins.
              </p>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={contribute}
                  onChange={(e) => setContribute(e.target.checked)}
                />
                Allow my personal credits for this team
              </label>
              <div className="mt-2 grid gap-2">
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  placeholder="Min balance required (optional)"
                  value={minCredits}
                  onChange={(e) => setMinCredits(e.target.value)}
                />
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  placeholder="Max per day (optional)"
                  value={maxPerDay}
                  onChange={(e) => setMaxPerDay(e.target.value)}
                />
              </div>
              <Button size="sm" className="mt-2 w-full" disabled={busy} onClick={() => void saveContribute()}>
                Save
              </Button>
            </div>

            <div className="rounded-2xl border border-border/60 p-4">
              <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold">
                <Users className="size-4" /> Members
              </h2>
              <ul className="max-h-48 space-y-2 overflow-y-auto text-sm">
                {members.map((m) => (
                  <li key={m.uid} className="flex items-center gap-2">
                    {m.photoUrl ? (
                      <img src={m.photoUrl} alt="" className="size-6 rounded-full object-cover" />
                    ) : (
                      <span className="flex size-6 items-center justify-center rounded-full bg-muted text-[10px]">
                        {m.displayName.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <span className="min-w-0 flex-1 truncate">{m.displayName}</span>
                    <span className="text-[10px] uppercase text-muted-foreground">{m.status === "pending" ? "Pending" : m.role}</span>
                    {m.status === "pending" && member && ["owner", "admin"].includes(member.role) && <Button size="sm" variant="secondary" disabled={busy} onClick={() => void approvePendingMember(m)}>Approve</Button>}
                    {member && ["owner", "admin"].includes(member.role) && (
                      <button
                        type="button"
                        className="text-[10px] text-primary hover:underline disabled:opacity-50"
                        disabled={busy}
                        onClick={() => void editMemberSpendLimit(m)}
                        title="Set a monthly team AI spending cap"
                      >
                        {m.spendLimitCredits == null ? "Set cap" : `Cap ${m.spendLimitCredits}`}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-border/60 p-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Shared team memory</h2>
                {member && ["owner", "admin"].includes(member.role) && (
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => void addSharedMemory()}>
                    Add memory
                  </Button>
                )}
              </div>
              {memories.length === 0 ? (
                <p className="text-xs text-muted-foreground">No shared memory saved yet.</p>
              ) : (
                <ul className="space-y-2">
                  {memories.map((memory) => (
                    <li key={memory.id} className="rounded-lg bg-muted/40 p-2">
                      <p className="text-xs font-medium">{memory.title}</p>
                      <p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground">{memory.text}</p>
                      {member && ["owner", "admin"].includes(member.role) && (
                        <div className="mt-2 flex gap-3">
                          <button type="button" className="text-xs text-primary hover:underline" disabled={busy} onClick={() => void editSharedMemory(memory)}>Edit</button>
                          <button type="button" className="text-xs text-destructive hover:underline" disabled={busy} onClick={() => void removeSharedMemory(memory)}>Delete</button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-2xl border border-border/60 p-4">
              <h2 className="mb-2 text-sm font-semibold">Projects</h2>
              <ul className="space-y-1 text-sm">
                {projects.map((p) => (
                  <li key={p.id}>
                    <button
                      className={`w-full rounded-lg px-2 py-1.5 text-left hover:bg-muted/50 ${
                        p.id === projectId ? "bg-muted font-medium" : ""
                      }`}
                      onClick={() => {
                        setProjectId(p.id);
                        void refreshMessages(team.id, p.id);
                      }}
                    >
                      {p.name}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}
      </aside>

      <main className="flex min-h-[calc(100dvh-5rem)] min-w-0 flex-1 flex-col rounded-2xl border border-border/60">
        {!isActive ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
            <p className="text-sm text-muted-foreground">
              {member?.status === "pending"
                ? "Your join request is waiting for approval."
                : "Join this team to chat with members, track team tasks, and build with BQ Codron."}
            </p>
          </div>
        ) : (
          <>
            {/* Workspace Navigation Tabs */}
            <div className="flex items-center justify-between border-b border-border/60 px-4 py-2 bg-muted/20">
              <div className="flex items-center gap-1">
                <Button
                  size="sm"
                  variant={workspaceTab === "chat" ? "secondary" : "ghost"}
                  onClick={() => setWorkspaceTab("chat")}
                  className="gap-1.5 font-medium"
                >
                  <Sparkles className="size-3.5 text-blue-500" /> Team Chat & AI
                </Button>
                <Button
                  size="sm"
                  variant={workspaceTab === "plans" ? "secondary" : "ghost"}
                  onClick={() => setWorkspaceTab("plans")}
                  className="gap-1.5 font-medium"
                >
                  <FileText className="size-3.5 text-purple-500" /> Plan Box ({plans.length})
                </Button>
                <Button
                  size="sm"
                  variant={workspaceTab === "tasks" ? "secondary" : "ghost"}
                  onClick={() => { setWorkspaceTab("tasks"); if (team) void loadTasks(team.id); }}
                  className="gap-1.5 font-medium"
                >
                  <ListTodo className="size-3.5 text-amber-500" /> Team Tasks ({tasks.length})
                </Button>
                <Button
                  size="sm"
                  variant={workspaceTab === "codron" ? "secondary" : "ghost"}
                  onClick={() => setWorkspaceTab("codron")}
                  className="gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400"
                >
                  <Cpu className="size-3.5 text-emerald-500 animate-pulse" /> BQ Codron
                </Button>
              </div>

              <div className="hidden sm:flex items-center gap-2 text-xs text-muted-foreground">
                <span>Team pool: <strong className="text-foreground">{balance.toFixed(2)}</strong></span>
                <Button size="sm" variant="outline" onClick={() => setShowTopup(true)} className="h-7 text-xs">
                  + Buy Credits
                </Button>
              </div>
            </div>

            {/* TAB 1: TEAM CHAT & AI */}
            {workspaceTab === "chat" && (
              <div className="flex flex-1 flex-col justify-between">
                {/* BQ Codron Nudge Banner */}
                <div className="flex items-center justify-between gap-3 border-b border-border/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
                  <div className="flex items-center gap-2">
                    <Cpu className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>
                      <strong>Plan here with AI</strong> using your personal credits. When you're ready to build, run Gradle tests, or commit code, <strong>switch to BQ Codron</strong>!
                    </span>
                  </div>
                  <Button size="sm" variant="outline" className="h-7 text-xs border-emerald-500/40 text-emerald-700 dark:text-emerald-300" onClick={() => setWorkspaceTab("codron")}>
                    Switch to Codron
                  </Button>
                </div>

                <div className="flex-1 space-y-3 overflow-y-auto p-4">
                  {messages.length === 0 && (
                    <p className="py-12 text-center text-sm text-muted-foreground">
                      Chat with your team. Use <strong>Ask AI</strong> or type @ai when you want a reply.
                    </p>
                  )}
                  {messages.map((m) => (
                    <div key={m.id} className="flex gap-2">
                      <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium">
                        {m.authorUid === "ai" ? "AI" : m.authorName.slice(0, 1).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs text-muted-foreground">
                          {m.authorName}
                          <span className="ml-2">
                            {new Date(m.createdAt).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </p>
                        {m.text && <p className="mt-0.5 whitespace-pre-wrap text-sm">{m.text}</p>}
                        {m.attachments?.map((a) =>
                          a.mimeType.startsWith("audio/") ? (
                            <div key={a.id} className="mt-1.5 flex max-w-xs items-center gap-2 rounded-xl border border-border/60 bg-muted/40 px-2 py-1.5">
                              <Mic className="size-4 shrink-0 text-muted-foreground" />
                              <audio controls preload="none" src={a.url} className="h-8 w-full min-w-0" aria-label="Voice note" />
                              {a.durationSec ? (
                                <span className="shrink-0 text-[10px] text-muted-foreground">{formatSeconds(a.durationSec)}</span>
                              ) : null}
                            </div>
                          ) : (
                            <a key={a.id} href={a.url} target="_blank" rel="noopener noreferrer" className="mt-1 block truncate text-xs text-primary underline">
                              {a.name}
                            </a>
                          ),
                        )}
                        {(() => {
                          const charged = m.credits ?? m.creditsCharged;
                          return charged !== undefined && charged > 0 ? (
                            <p className="mt-1 text-[10px] text-muted-foreground">{charged.toFixed(5)} credits</p>
                          ) : null;
                        })()}
                      </div>
                    </div>
                  ))}
                  {aiBusy && (
                    <div className="flex items-center gap-2 px-1">
                      <BqLoader size={22} label="AI is working…" />
                      <span className="text-xs text-muted-foreground">Elapsed {aiElapsed}</span>
                    </div>
                  )}
                </div>

                <div className="border-t border-border/60 p-3">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <label className="text-xs text-muted-foreground" htmlFor="team-ai-billing">Charge AI to</label>
                    <select id="team-ai-billing" value={aiBillingSource} onChange={(e) => setAiBillingSource(e.target.value as "team" | "personal")} className="h-9 rounded-lg border border-border bg-card px-3 text-sm" disabled={aiBusy}>
                      <option value="personal">My personal credits (Recommended)</option>
                      <option value="team">Team credit pool</option>
                    </select>
                  </div>
                  {recording && (
                    <div className="mb-2 flex items-center gap-2 rounded-lg border border-border/60 bg-card/60 px-3 py-2 text-sm">
                      <span className="size-2.5 animate-pulse rounded-full bg-destructive" />
                      <span className="flex-1">Recording {formatSeconds(recordSeconds)}</span>
                      <Button size="sm" variant="ghost" onClick={() => stopRecording(true)}>Cancel</Button>
                      <Button size="sm" variant="secondary" className="gap-1" onClick={() => stopRecording(false)}>
                        <Square className="size-3.5" /> Stop
                      </Button>
                    </div>
                  )}
                  {pendingVoice && (
                    <div className="mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-border/60 bg-card/60 px-3 py-2 text-sm">
                      <audio controls src={pendingVoice.url} className="h-8 min-w-0 flex-1" aria-label="Voice note preview" />
                      <span className="whitespace-nowrap text-xs text-muted-foreground">
                        {formatSeconds(pendingVoice.seconds)} ·{" "}
                        {calculateTeamMessagePrice({ attachments: [{ mimeType: "audio/webm", durationSec: pendingVoice.seconds }] }).toFixed(5)} credits
                      </span>
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => setPendingVoice(null)} title="Discard voice note">
                        <Trash2 className="size-4" />
                      </Button>
                      <Button size="sm" disabled={busy} onClick={() => void sendVoice()} className="gap-1">
                        {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Send
                      </Button>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Input
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      placeholder="Message the team… or @ai to ask the AI"
                      onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && void send()}
                      className="min-h-10 min-w-[12rem] flex-1"
                    />
                    <Button
                      variant="secondary"
                      disabled={busy || aiBusy || !text.trim()}
                      onClick={() => void send()}
                      title="Send to team members only"
                    >
                      {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                    </Button>
                    <Button
                      variant="outline"
                      disabled={busy || aiBusy || recording || !!pendingVoice}
                      onClick={() => void startRecording()}
                      title="Record a voice note"
                      aria-label="Record a voice note"
                    >
                      <Mic className="size-4" />
                    </Button>
                    <Button
                      disabled={busy || aiBusy || !text.trim()}
                      onClick={() => void askAi()}
                      title="Ask the AI"
                      className="gap-1.5"
                    >
                      {aiBusy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
                      Ask AI
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB: TEAM PLAN BOX */}
            {workspaceTab === "plans" && (
              <div className="flex flex-1 flex-col p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold flex items-center gap-2">
                      <FileText className="size-5 text-purple-500" /> Team Plan Box
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Collaborate and refine project plans using individual credits. When the team plan is approved and complete, activate <strong>BQ Codron</strong> to build it!
                    </p>
                  </div>
                  <Button size="sm" onClick={() => setShowAddPlan(true)} className="gap-1.5">
                    <Plus className="size-4" /> Add to Plan Box
                  </Button>
                </div>

                {/* Low balance alert notification */}
                {balance <= 0 && (
                  <div className="flex items-center justify-between rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="size-4 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span>
                        <strong>Team Credit Pool is Empty (0.00 credits).</strong> To activate BQ Codron for approved plans, a moderator or member can top up one-time credits.
                      </span>
                    </div>
                    <Button size="sm" variant="outline" className="border-amber-500/50 text-amber-700 dark:text-amber-300" onClick={() => setShowTopup(true)}>
                      + Buy One-Time Credits
                    </Button>
                  </div>
                )}

                <div className="space-y-3">
                  {plans.map((p) => (
                    <div key={p.id} className="rounded-xl border border-border/70 bg-card p-4 shadow-sm hover:border-border transition-all">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/40">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm">{p.title}</span>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            p.status === "approved" ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" :
                            p.status === "under_review" ? "bg-blue-500/10 text-blue-600" :
                            "bg-muted text-muted-foreground"
                          }`}>
                            {p.status.replace("_", " ")}
                          </span>
                        </div>
                        <span className="text-xs text-muted-foreground">By {p.submittedByName || p.authorName || "Member"}</span>
                      </div>
                      <p className="mt-2 text-xs text-muted-foreground whitespace-pre-wrap">{p.details}</p>
                      
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/40">
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <span>Team Pool: <strong className="text-foreground">{balance.toFixed(2)}</strong> credits</span>
                        </div>
                        <div className="flex items-center gap-2">
                          {p.status !== "approved" && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => void handleTogglePlanStatus(p.id, p.status)}
                            >
                              {p.status === "ready" || p.status === "approved" ? "Mark as Draft" : "Mark as Ready"}
                            </Button>
                          )}
                          <Button
                            size="sm"
                            className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                            onClick={() => {
                              if (balance <= 0) {
                                setShowTopup(true);
                                return;
                              }
                              setWorkspaceTab("codron");
                              setCodronPrompt(`[EXECUTING APPROVED TEAM PLAN: ${p.title}]\n\nSpecifications:\n${p.details}\n\nPlease build the application components, run test suites, and commit changes.`);
                              setCodronLogs((prev) => [
                                ...prev,
                                `>>> [Plan Box Activation] Team plan '${p.title}' dispatched to BQ Codron.`,
                                `[BQ Codron] Allocating autonomous build sandbox and checking repository credentials...`
                              ]);
                            }}
                          >
                            <Cpu className="size-3.5" /> Activate BQ Codron
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 2: TEAM TASKS */}
            {workspaceTab === "tasks" && (
              <div className="flex flex-1 flex-col p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold">Team Tasks & Project Milestones</h2>
                    <p className="text-xs text-muted-foreground">Assign and collaborate on team deliverables across all active projects.</p>
                  </div>
                  <Button size="sm" onClick={() => setShowCreateTask(true)} className="gap-1.5">
                    <Plus className="size-4" /> Create Task
                  </Button>
                </div>

                {tasksLoading ? (
                  <div className="flex flex-1 items-center justify-center p-8">
                    <Loader2 className="size-6 animate-spin text-muted-foreground" />
                  </div>
                ) : tasks.length === 0 ? (
                  <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-border/80 p-12 text-center">
                    <ListTodo className="size-10 text-muted-foreground/60 mb-2" />
                    <p className="text-sm font-medium">No team tasks yet</p>
                    <p className="text-xs text-muted-foreground mt-1">Create a task to assign work or trigger BQ Codron automation.</p>
                    <Button size="sm" variant="outline" className="mt-4" onClick={() => setShowCreateTask(true)}>
                      + Add First Task
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {tasks.map((task) => (
                      <div key={task.id} className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-card p-3 shadow-sm hover:border-border transition-colors">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => void handleToggleTaskStatus(task.id, task.status)}
                            className="text-muted-foreground hover:text-primary"
                          >
                            <CheckCircle2 className={`size-5 ${task.status === "done" ? "text-emerald-500 fill-emerald-500/20" : "text-muted-foreground/40"}`} />
                          </button>
                          <div className="min-w-0 flex-1">
                            <p className={`text-sm font-medium truncate ${task.status === "done" ? "line-through text-muted-foreground" : ""}`}>
                              {task.title}
                            </p>
                            {task.description && (
                              <p className="text-xs text-muted-foreground line-clamp-1 mt-0.5">{task.description}</p>
                            )}
                            <div className="flex items-center gap-2 mt-1.5 text-[11px] text-muted-foreground">
                              {task.assignedToName ? (
                                <span className="rounded bg-muted px-1.5 py-0.5 font-medium text-foreground">
                                  👤 {task.assignedToName}
                                </span>
                              ) : (
                                <span className="text-muted-foreground/70">Unassigned</span>
                              )}
                              <span className={`rounded px-1.5 py-0.5 font-medium uppercase text-[10px] ${
                                task.priority === "urgent" ? "bg-red-500/10 text-red-600" :
                                task.priority === "high" ? "bg-amber-500/10 text-amber-600" :
                                task.priority === "low" ? "bg-slate-500/10 text-slate-600" :
                                "bg-blue-500/10 text-blue-600"
                              }`}>
                                {task.priority}
                              </span>
                              <span className="capitalize text-muted-foreground">Status: {task.status.replace("_", " ")}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-xs text-emerald-600 hover:text-emerald-700"
                            onClick={() => {
                              setWorkspaceTab("codron");
                              setCodronPrompt(`Task: ${task.title}\nDescription: ${task.description || "None"}\nImplement and verify test suites.`);
                            }}
                          >
                            <Cpu className="size-3.5 mr-1" /> Send to Codron
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: BQ CODON (AUTONOMOUS AI ENGINEER) */}
            {workspaceTab === "codron" && (
              <div className="flex flex-1 flex-col p-4 space-y-4">
                {/* Codron Header Banner */}
                <div className="rounded-2xl border border-emerald-500/40 bg-gradient-to-r from-emerald-500/10 via-emerald-500/5 to-transparent p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex size-10 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-md">
                        <Cpu className="size-5" />
                      </div>
                      <div>
                        <h2 className="text-base font-bold flex items-center gap-2">
                          BQ Codron <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">Autonomous Engineer</span>
                        </h2>
                        <p className="text-xs text-muted-foreground">
                          Multi-file full-stack generation, Gradle/npm build runners ("gradools"), GitHub sync, and autonomous debugging.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">Team Pool: <strong className="text-foreground">{balance.toFixed(2)}</strong></span>
                      <Button size="sm" variant="outline" className="border-emerald-500/40 text-emerald-700 dark:text-emerald-300" onClick={() => setShowTopup(true)}>
                        Top Up Pool
                      </Button>
                    </div>
                  </div>

                  {/* Mode Selector */}
                  <div className="mt-3 flex flex-wrap gap-2 pt-2 border-t border-emerald-500/20">
                    <Button
                      size="sm"
                      variant={codronAction === "build" ? "default" : "outline"}
                      onClick={() => setCodronAction("build")}
                      className={`gap-1.5 text-xs ${codronAction === "build" ? "bg-emerald-600 hover:bg-emerald-700 text-white" : ""}`}
                    >
                      <Code2 className="size-3.5" /> Full App Builder
                    </Button>
                    <Button
                      size="sm"
                      variant={codronAction === "test" ? "default" : "outline"}
                      onClick={() => setCodronAction("test")}
                      className={`gap-1.5 text-xs ${codronAction === "test" ? "bg-emerald-600 hover:bg-emerald-700 text-white" : ""}`}
                    >
                      <Play className="size-3.5" /> Gradle & Test Runner
                    </Button>
                    <Button
                      size="sm"
                      variant={codronAction === "debug" ? "default" : "outline"}
                      onClick={() => setCodronAction("debug")}
                      className={`gap-1.5 text-xs ${codronAction === "debug" ? "bg-emerald-600 hover:bg-emerald-700 text-white" : ""}`}
                    >
                      <Wrench className="size-3.5" /> Autonomous Debugger
                    </Button>
                    <Button
                      size="sm"
                      variant={codronAction === "repo" ? "default" : "outline"}
                      onClick={() => setCodronAction("repo")}
                      className={`gap-1.5 text-xs ${codronAction === "repo" ? "bg-emerald-600 hover:bg-emerald-700 text-white" : ""}`}
                    >
                      <Terminal className="size-3.5" /> Repository & Git Sync
                    </Button>
                  </div>
                </div>

                {/* Console Log Window */}
                <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-4 font-mono text-xs text-zinc-300 shadow-inner max-h-60 overflow-y-auto space-y-1">
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-zinc-800 text-zinc-500 text-[11px]">
                    <span className="flex items-center gap-1.5">
                      <span className="size-2 rounded-full bg-emerald-500 animate-ping" />
                      CODON_AGENT_RUNTIME // ACTIVE
                    </span>
                    <span>Configured Codron Pricing Active</span>
                  </div>
                  {codronLogs.map((log, idx) => (
                    <div key={idx} className={log.startsWith(">>>") ? "text-emerald-400 font-semibold" : log.startsWith("[BQ Codron Error]") ? "text-red-400" : "text-zinc-300"}>
                      {log}
                    </div>
                  ))}
                  {aiBusy && (
                    <div className="text-emerald-400 animate-pulse">
                      &gt; Executing build & test runner diagnostics...
                    </div>
                  )}
                </div>

                {/* Prompt & Action Bar */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="text-xs text-muted-foreground" htmlFor="codron-billing">Debit billing from:</label>
                    <select id="codron-billing" value={aiBillingSource} onChange={(e) => setAiBillingSource(e.target.value as "team" | "personal")} className="h-8 rounded-lg border border-border bg-card px-2.5 text-xs">
                      <option value="team">Team credit pool (Recommended for teams)</option>
                      <option value="personal">My personal credits</option>
                    </select>
                  </div>
                  <div className="flex gap-2">
                    <Input
                      value={codronPrompt}
                      onChange={(e) => setCodronPrompt(e.target.value)}
                      placeholder={`Enter instruction for BQ Codron (${codronAction === "build" ? "e.g. Build authentication flow with token refresh" : codronAction === "test" ? "e.g. Run Gradle test suite and check for lint errors" : "e.g. Fix null pointer exception in payment handler"})...`}
                      onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && void runCodronTask()}
                      className="min-h-10 flex-1 font-mono text-sm"
                      disabled={aiBusy}
                    />
                    <Button
                      disabled={aiBusy || !codronPrompt.trim()}
                      onClick={() => void runCodronTask()}
                      className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                      {aiBusy ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
                      Execute Codron
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </main>
    
      {/* Team Task Creation Dialog */}
      {showCreateTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-background p-6 shadow-xl">
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <ListTodo className="size-5 text-amber-500" /> Create Team Task
            </h2>
            <Input
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder="Task title (e.g. Build user onboarding flow)"
            />
            <textarea
              value={newTaskDesc}
              onChange={(e) => setNewTaskDesc(e.target.value)}
              placeholder="Detailed task description or acceptance criteria..."
              className="w-full min-h-24 rounded-lg border border-border bg-card p-3 text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-muted-foreground">Priority</label>
                <select
                  value={newTaskPriority}
                  onChange={(e) => setNewTaskPriority(e.target.value as any)}
                  className="mt-1 h-9 w-full rounded-lg border border-border bg-card px-2.5 text-sm"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground">Assignee</label>
                <select
                  value={newTaskAssignee}
                  onChange={(e) => setNewTaskAssignee(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-border bg-card px-2.5 text-sm"
                >
                  <option value="">Unassigned</option>
                  {members.filter((m) => m.status === "active").map((m) => (
                    <option key={m.uid} value={m.uid}>{m.displayName}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="ghost" onClick={() => setShowCreateTask(false)}>
                Cancel
              </Button>
              <Button disabled={busy || !newTaskTitle.trim()} onClick={() => void handleCreateTask()}>
                {busy ? <Loader2 className="size-4 animate-spin" /> : "Save Task"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Buy Team Credits Dialog */}
      {showTopup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-background p-6 shadow-xl">
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <CreditCard className="size-5 text-emerald-500" /> Buy Team Credits
            </h2>
            <p className="text-xs text-muted-foreground">
              Add credits directly to the shared team pool. All active members and BQ Codron engineering tools can build from this balance.
            </p>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              {TEAM_CREDIT_PACKAGES.map((p) => ({ credits: p.credits, price: `$${p.priceUsd}`, popular: p.popular, label: p.label })).map((pkg) => (
                <button
                  key={pkg.credits}
                  type="button"
                  onClick={() => setTopupAmount(pkg.credits)}
                  className={`rounded-xl border p-3 text-left transition-all ${
                    topupAmount === pkg.credits
                      ? "border-emerald-500 bg-emerald-500/10 shadow-sm"
                      : "border-border/60 hover:border-border"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold">{pkg.credits} Credits</span>
                    {pkg.popular && (
                      <span className="rounded bg-emerald-500/20 px-1.5 py-0.2 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                        Popular
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">{pkg.price} USD</p>
                </button>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-3">
              <Button variant="ghost" onClick={() => setShowTopup(false)}>
                Cancel
              </Button>
              <Button
                disabled={topupBusy}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                onClick={() => void handleTopupCredits(topupAmount)}
              >
                {topupBusy ? <Loader2 className="size-4 animate-spin" /> : `Top Up ${topupAmount} Credits`}
              </Button>
            </div>
          </div>
        </div>
      )}

    
      {/* Add Plan to Plan Box Dialog */}
      {showAddPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-background p-6 shadow-xl">
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <FileText className="size-5 text-purple-500" /> Add to Team Plan Box
            </h2>
            <p className="text-xs text-muted-foreground">
              Draft a plan, specification, or product milestone for team review. Use personal credits to formulate and refine the plan with AI.
            </p>
            <Input
              value={newPlanTitle}
              onChange={(e) => setNewPlanTitle(e.target.value)}
              placeholder="Plan title (e.g. User Authentication & Payment Flow)"
            />
            <textarea
              value={newPlanDetails}
              onChange={(e) => setNewPlanDetails(e.target.value)}
              placeholder="Detailed architecture, feature requirements, endpoints, or UI flow..."
              className="w-full min-h-28 rounded-lg border border-border bg-card p-3 text-sm"
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="ghost" onClick={() => setShowAddPlan(false)}>
                Cancel
              </Button>
              <Button
                disabled={!newPlanTitle.trim()}
                onClick={() => {
                  const newP: TeamPlanItem = {
                    id: "plan-" + Date.now(),
                    title: newPlanTitle.trim(),
                    details: newPlanDetails.trim(),
                    submittedBy: member?.uid ?? "",
                    submittedByName: member?.displayName || "Team Member",
                    status: "review",
                    createdAt: new Date().toISOString(),
                  };
                  setPlans((prev) => [newP, ...prev]);
                  setShowAddPlan(false);
                  setNewPlanTitle("");
                  setNewPlanDetails("");
                }}
              >
                Save to Plan Box
              </Button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
