import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  Bot,
  Brain,
  CalendarHeart,
  Check,
  CheckCircle2,
  Clock,
  Database,
  Flame,
  HeartHandshake,
  Loader2,
  Lock,
  Mic,
  MicOff,
  Moon,
  Play,
  RefreshCw,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Volume2,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { Layout } from "@/components/Layout";
import { QuotaBadge } from "@/components/quota/QuotaBadge";
import { CreditBalancePill } from "@/components/credits/FeatureCreditBar";
import { PublicOverview } from "@/components/PublicOverview";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/lib/auth-context";
import { canonical, publicPageMeta } from "@/lib/seo";
import { useEntitlements } from "@/hooks/useEntitlements";
import {
  COMPANION_PLANS,
  companionPlanById,
  type CompanionPlan,
} from "@/lib/companion-catalog";
import {
  clearCompanionHistory,
  getCompanionState,
  saveCompanionProfile,
  sendCompanionMessage,
  triggerCompanionCheckin,
} from "@/lib/companion.functions";

export const Route = createFileRoute("/companion")({
  head: () => ({
    meta: publicPageMeta({
      title: "AI Companion — Powered by Goodshina | BQ SQWAD AI",
      description:
        "Professional AI Companion powered by Goodshina. Intelligent token-saving cache, daily check-ins, tone tuning, and synchronized chat history across web and mobile app.",
      path: "/companion",
    }),
    links: [canonical("/companion")],
  }),
  component: CompanionPage,
});

type MessageItem = {
  id: string;
  role: "user" | "assistant";
  text: string;
  assistantName?: string;
  cached?: boolean;
  createdAt?: string | Date;
};

const PERSONALITIES = [
  { id: "Caring", label: "Caring", desc: "Warm, empathetic, and attentive listener" },
  { id: "Encouraging", label: "Encouraging", desc: "Uplifting, optimistic, and motivational" },
  { id: "Calm", label: "Calm", desc: "Grounded, soothing, and pressure-free" },
  { id: "Motivational", label: "Motivational", desc: "Goal-oriented, energizing, and focused" },
  { id: "Professional", label: "Professional", desc: "Structured, insightful, and clear" },
];

function CompanionPage() {
  const { user, loading: authLoading } = useAuth();
  const { entitlements, loading: entitlementsLoading } = useEntitlements();

  const [activeTab, setActiveTab] = useState<"chat" | "tools" | "sync">("chat");
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [inputMessage, setInputMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [loadingState, setLoadingState] = useState(true);
  const [personality, setPersonality] = useState("Caring");
  const [memoryEnabled, setMemoryEnabled] = useState(true);
  const [activePlanId, setActivePlanId] = useState("companionfree");
  const [adminTestMode, setAdminTestMode] = useState(false);
  const [isExpiring, setIsExpiring] = useState(false);
  const [noActivePlan, setNoActivePlan] = useState(false);
  const [listening, setListening] = useState(false);
  const [syncStatus, setSyncStatus] = useState("Synchronized with BQ SQWAD AI Cloud");

  const chatEndRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);

  const fetchIdToken = useCallback(async (): Promise<string | null> => {
    if (!user) return null;
    return user.getIdToken();
  }, [user]);

  const loadBackendState = useCallback(async () => {
    try {
      setLoadingState(true);
      const token = await fetchIdToken();
      if (!token) return;

      const state = await getCompanionState({ data: { idToken: token } });
      setActivePlanId(state.activePlanId);
      setAdminTestMode(state.adminTestMode);
      setPersonality(state.personality || "Caring");
      setMemoryEnabled(state.memoryEnabled !== false);
      if (Array.isArray(state.messages)) {
        setMessages(state.messages);
      }
      setSyncStatus("Cloud Sync Active • Synchronized with Mobile App");
    } catch (err: any) {
      console.warn("Could not load companion state:", err);
      toast.error(err?.message || "Could not load cloud companion status.");
    } finally {
      setLoadingState(false);
    }
  }, [fetchIdToken]);

  useEffect(() => {
    if (user) {
      loadBackendState();
    }
  }, [user, loadBackendState]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const currentPlan = useMemo(() => {
    return companionPlanById(activePlanId);
  }, [activePlanId]);

  const isFreePlan = activePlanId === "companionfree" || activePlanId === "companion_free" || entitlements?.companion === "free";
  const hasPaidPlan = !isFreePlan || adminTestMode;

  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend ?? inputMessage).trim();
    if (!text || sending) return;

    setInputMessage("");
    const token = await fetchIdToken();
    if (!token) {
      toast.error("Please sign in to send messages.");
      return;
    }

    const optimisticId = `temp-${Date.now()}`;
    const userMsg: MessageItem = {
      id: optimisticId,
      role: "user",
      text,
      createdAt: new Date(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setSending(true);

    try {
      const res = await sendCompanionMessage({
        data: {
          idToken: token,
          message: text,
          personality,
        },
      });

      const assistantMsg: MessageItem = {
        id: `assistant-${Date.now()}`,
        role: "assistant",
        text: res.text,
        assistantName: res.assistantName || "Goodshina",
        cached: res.cached,
        createdAt: new Date(),
      };
      setMessages((prev) => [...prev, assistantMsg]);

      if (res.cached) {
        toast.info("⚡ Instant Response (Retrieved from Token-Saving Cache — 0 Credits)");
      }
    } catch (err: any) {
      toast.error(err?.message || "Message delivery failed.");
    } finally {
      setSending(false);
    }
  };

  const handleDailyCheckin = async () => {
    const token = await fetchIdToken();
    if (!token) {
      toast.error("Please sign in first.");
      return;
    }
    setSending(true);
    toast.info("Generating daily reflection with Goodshina…");
    try {
      const res = await triggerCompanionCheckin({
        data: {
          idToken: token,
          prompt: "Please provide my daily caring reflection and check-in prompt for today.",
          personality,
        },
      });
      const checkinMsg: MessageItem = {
        id: `checkin-${Date.now()}`,
        role: "assistant",
        text: res.text,
        assistantName: "Goodshina (Daily Check-in)",
        createdAt: new Date(),
      };
      setMessages((prev) => [...prev, checkinMsg]);
      toast.success("Daily check-in completed!");
      setActiveTab("chat");
    } catch (err: any) {
      toast.error(err?.message || "Check-in failed.");
    } finally {
      setSending(false);
    }
  };

  const handleUpdatePersonality = async (p: string) => {
    setPersonality(p);
    const token = await fetchIdToken();
    if (!token) return;
    try {
      await saveCompanionProfile({
        data: {
          idToken: token,
          personality: p,
          memoryEnabled,
        },
      });
      toast.success(`Goodshina tone updated to ${p}`);
    } catch (err: any) {
      toast.error("Could not save personality preference.");
    }
  };

  const handleToggleMemory = async (enabled: boolean) => {
    if (!hasPaidPlan && enabled) {
      toast.error("Memory Vault requires Companion Basic or higher.");
      return;
    }
    setMemoryEnabled(enabled);
    const token = await fetchIdToken();
    if (!token) return;
    try {
      await saveCompanionProfile({
        data: {
          idToken: token,
          personality,
          memoryEnabled: enabled,
        },
      });
      toast.success(`Companion memory ${enabled ? "enabled" : "disabled"}`);
    } catch (err: any) {
      toast.error("Could not update memory setting.");
    }
  };

  const handleClearHistory = async () => {
    if (!confirm("Are you sure you want to clear your conversation history? This will delete messages on both website and mobile app.")) {
      return;
    }
    const token = await fetchIdToken();
    if (!token) return;
    try {
      await clearCompanionHistory({ data: { idToken: token } });
      setMessages([]);
      toast.success("Conversation history cleared across app and web.");
    } catch (err: any) {
      toast.error(err?.message || "Could not clear history.");
    }
  };

  const toggleDictation = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      toast.error("Speech recognition is not supported in this browser.");
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = "en-US";
    recognition.interimResults = false;
    recognition.onresult = (e: any) => {
      const transcript = e.results[0][0].transcript;
      if (transcript) {
        setInputMessage((prev) => (prev ? `${prev} ${transcript}` : transcript));
        toast.info("Voice dictation added.");
      }
    };
    recognition.onerror = () => {
      setListening(false);
      toast.error("Microphone or speech recognition error.");
    };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    recognition.start();
    setListening(true);
  };

  if (!authLoading && !user) {
    return (
      <Layout>
        <PublicOverview
          eyebrow="BQ SQWAD AI COMPANION"
          title="Personal AI Companion powered by Goodshina"
          description="Caring, judgment-free conversation in text or voice — with emotional intelligence, token-saving smart cache, and memory you control."
          items={[
            { h: "Goodshina Engine", p: "Dedicated companion intelligence with calibrated emotional boundaries and high-speed token caching." },
            { h: "Tool Guide & Dashboard", p: "Interactive companion tools including tone tuning, daily reflection check-ins, and memory continuity." },
            { h: "Cross-Platform Synchronization", p: "Everything synchronizes between the BQ SQWAD AI mobile app and website in real-time." },
            { h: "Privacy & Cloud Storage", p: "Encrypted memory and message vaults powered by BQ SQWAD AI cloud storage infrastructure." },
          ]}
          note="Sign in or create an account to start your conversation with Goodshina."
        />
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="bq-premium-workspace mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {/* Executive Header Banner */}
        <div className="relative overflow-hidden rounded-3xl border border-sky-400/25 bg-gradient-to-br from-[#071b42] via-[#0b1732] to-[#080d1c] p-6 shadow-2xl">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="border-sky-400/40 bg-sky-500/20 text-sky-200 uppercase font-mono tracking-wider">
                  BQ SQWAD AI COMPANION
                </Badge>
                <Badge className="border-emerald-400/40 bg-emerald-500/20 text-emerald-200 flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-emerald-400 animate-pulse" />
                  Goodshina Active
                </Badge>
                <Badge variant="outline" className="border-cyan-400/30 text-cyan-200">
                  ⚡ Smart Token Cache Enabled
                </Badge>
                <QuotaBadge feature="companion" />
                <CreditBalancePill featureName="AI Companion" />
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                AI Companion Dashboard & Tool Guide
              </h1>
              <p className="max-w-2xl text-sm leading-relaxed text-slate-300">
                Emotional support, mindfulness, and daily reflections. Synchronized seamlessly across the BQ SQWAD AI Android App and Website repository.
              </p>
            </div>

            {/* Plan Badge & Expiring/Free Upgrade Button */}
            <div className="flex flex-col items-end gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-400">Current Plan:</span>
                <Badge className="bg-sky-600/30 text-sky-200 border-sky-400/40 text-xs py-1">
                  {currentPlan.name}
                </Badge>
              </div>

              {/* Blinking Upgrade Button when Expiring or Free */}
              {(isFreePlan || isExpiring) ? (
                <Link to="/pricing">
                  <Button
                    size="sm"
                    className="relative overflow-hidden bg-gradient-to-r from-amber-500 via-rose-500 to-amber-500 text-white font-bold shadow-lg shadow-amber-500/25 animate-pulse transition hover:scale-105"
                  >
                    <Sparkles className="mr-1.5 size-4" />
                    {isExpiring ? "Plan Expiring • Upgrade Now" : "Upgrade Plan"}
                  </Button>
                </Link>
              ) : (
                <Link to="/pricing">
                  <Button variant="outline" size="sm" className="border-white/20 text-slate-200 hover:bg-white/10">
                    Manage Plan
                  </Button>
                </Link>
              )}
            </div>
          </div>

          {/* Cloud Synchronization Bar */}
          <div className="mt-5 flex flex-wrap items-center justify-between border-t border-white/10 pt-4 text-xs text-slate-300">
            <div className="flex items-center gap-2">
              <Database className="size-4 text-sky-400" />
              <span>{syncStatus}</span>
              <span className="text-slate-500">•</span>
              <span className="font-mono text-slate-400">Storage: bqsqwadai.appspot.com</span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={loadBackendState}
                className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-100 transition"
              >
                <RefreshCw className="size-3.5" />
                Force Cloud Sync
              </button>
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as any)} className="space-y-4">
          <TabsList className="grid w-full grid-cols-3 bg-slate-900/80 p-1 border border-white/10 rounded-2xl">
            <TabsTrigger value="chat" className="rounded-xl data-[state=active]:bg-sky-600 data-[state=active]:text-white flex items-center justify-center gap-2">
              <Bot className="size-4" />
              <span>Conversation</span>
            </TabsTrigger>
            <TabsTrigger value="tools" className="rounded-xl data-[state=active]:bg-sky-600 data-[state=active]:text-white flex items-center justify-center gap-2">
              <Brain className="size-4" />
              <span>Tool Guide</span>
            </TabsTrigger>
            <TabsTrigger value="sync" className="rounded-xl data-[state=active]:bg-sky-600 data-[state=active]:text-white flex items-center justify-center gap-2">
              <Database className="size-4" />
              <span>Plan & Storage Status</span>
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: CONVERSATION */}
          <TabsContent value="chat" className="space-y-4">
            <Card className="border-white/10 bg-slate-950/80 shadow-xl rounded-3xl overflow-hidden flex flex-col h-[650px]">
              {/* Tone Quick Selector */}
              <div className="flex items-center gap-2 overflow-x-auto border-b border-white/10 px-4 py-2.5 bg-slate-900/60">
                <span className="text-xs font-semibold text-slate-400 shrink-0">Personality Tone:</span>
                {PERSONALITIES.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleUpdatePersonality(p.id)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      personality === p.id
                        ? "bg-sky-500 text-white shadow-md shadow-sky-500/20"
                        : "bg-white/5 text-slate-300 hover:bg-white/10"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              {/* Chat Message Scrollable Container */}
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {messages.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center text-center p-6 space-y-4">
                    <div className="size-16 rounded-full bg-sky-500/10 border border-sky-400/20 flex items-center justify-center text-sky-400">
                      <HeartHandshake className="size-8" />
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-lg font-bold text-white">Hello, I'm Goodshina</h3>
                      <p className="text-sm text-slate-400 max-w-md">
                        I am your dedicated companion. Let's talk about your day, reflect on your goals, or unwind. Repeat questions are answered instantly from cache at 0 credits.
                      </p>
                    </div>
                    <div className="flex flex-wrap justify-center gap-2 max-w-lg">
                      {[
                        "How can I decompress tonight?",
                        "Help me structure a productive morning",
                        "Give me a positive perspective on my work",
                        "Tell me a short relaxing story",
                      ].map((prompt) => (
                        <Button
                          key={prompt}
                          variant="outline"
                          size="sm"
                          className="border-white/15 bg-white/5 hover:bg-white/10 text-xs rounded-full text-slate-200"
                          onClick={() => handleSendMessage(prompt)}
                        >
                          {prompt}
                        </Button>
                      ))}
                    </div>
                  </div>
                ) : (
                  messages.map((msg, i) => {
                    const isUser = msg.role === "user";
                    return (
                      <div
                        key={msg.id || i}
                        className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
                      >
                        {!isUser && (
                          <div className="flex items-center gap-2 mb-1 px-1">
                            <span className="text-xs font-bold text-sky-400">
                              {msg.assistantName || "Goodshina"}
                            </span>
                            {msg.cached && (
                              <Badge className="bg-emerald-500/20 text-emerald-300 border-emerald-400/30 text-[10px] py-0">
                                ⚡ Instant Cache · 0 Credits
                              </Badge>
                            )}
                          </div>
                        )}
                        <div
                          className={`max-w-[80%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                            isUser
                              ? "bg-sky-600 text-white rounded-br-none"
                              : "bg-slate-900 border border-white/10 text-slate-100 rounded-bl-none shadow-md"
                          }`}
                        >
                          <p className="whitespace-pre-wrap">{msg.text}</p>
                        </div>
                      </div>
                    );
                  })
                )}
                {sending && (
                  <div className="flex items-center gap-2 text-slate-400 text-xs px-2">
                    <Loader2 className="size-4 animate-spin text-sky-400" />
                    <span>Goodshina is thinking…</span>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Chat Input Bar */}
              <div className="p-3 border-t border-white/10 bg-slate-900/70">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSendMessage();
                  }}
                  className="flex items-center gap-2"
                >
                  <Input
                    value={inputMessage}
                    onChange={(e) => setInputMessage(e.target.value)}
                    placeholder="Chat with goodshina"
                    className="flex-1 bg-slate-950 border-white/15 focus-visible:ring-sky-500 rounded-xl"
                    disabled={sending}
                  />

                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={toggleDictation}
                    className={`rounded-xl border-white/15 shrink-0 ${
                      listening ? "bg-rose-500/20 text-rose-300 border-rose-400" : "text-slate-300"
                    }`}
                    title="Voice Dictation"
                  >
                    {listening ? <MicOff className="size-4 text-rose-400" /> : <Mic className="size-4" />}
                  </Button>

                  <Button
                    type="submit"
                    disabled={sending || !inputMessage.trim()}
                    className="rounded-xl bg-sky-600 hover:bg-sky-500 text-white shrink-0 px-4"
                  >
                    <Send className="size-4 mr-1.5" />
                    Send
                  </Button>
                </form>
              </div>
            </Card>
          </TabsContent>

          {/* TAB 2: TOOL GUIDE DASHBOARD */}
          <TabsContent value="tools" className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              {/* TOOL 1: Goodshina Engine */}
              <Card className="border-white/10 bg-slate-950/60 rounded-3xl p-5 shadow-lg space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="size-10 rounded-2xl bg-sky-500/10 border border-sky-400/25 flex items-center justify-center text-sky-400">
                      <Bot className="size-5" />
                    </div>
                    <div>
                      <h3 className="font-bold text-white text-base">Tool 1: Goodshina Engine</h3>
                      <p className="text-xs text-slate-400">Advanced Conversational Core</p>
                    </div>
                  </div>
                  <Badge className="bg-emerald-500/20 text-emerald-300 border-emerald-400/30 text-xs">
                    Online
                  </Badge>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Dedicated companion model configured with warm boundaries, emotional awareness, and token conservation. Repeat questions are served from the high-speed cache at zero credit expense.
                </p>
                <div className="flex flex-wrap gap-2 pt-2">
                  <Button
                    size="sm"
                    className="bg-sky-600 hover:bg-sky-500 text-white rounded-xl text-xs"
                    onClick={() => {
                      setActiveTab("chat");
                      handleSendMessage("Goodshina, introduce your capabilities and how we can work together today.");
                    }}
                  >
                    <Sparkles className="size-3.5 mr-1.5" />
                    Ask Introduction
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-rose-400/30 text-rose-300 hover:bg-rose-500/10 rounded-xl text-xs"
                    onClick={handleClearHistory}
                  >
                    <Trash2 className="size-3.5 mr-1.5" />
                    Clear History
                  </Button>
                </div>
              </Card>

              {/* TOOL 2: Daily Caring Check-in */}
              <Card className="border-white/10 bg-slate-950/60 rounded-3xl p-5 shadow-lg space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="size-10 rounded-2xl bg-amber-500/10 border border-amber-400/25 flex items-center justify-center text-amber-400">
                      <CalendarHeart className="size-5" />
                    </div>
                    <div>
                      <h3 className="font-bold text-white text-base">Tool 2: Daily Reflection Check-in</h3>
                      <p className="text-xs text-slate-400">Mindfulness & Journaling</p>
                    </div>
                  </div>
                  <Badge variant="outline" className="text-amber-300 border-amber-400/30 text-xs">
                    Ready
                  </Badge>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Prompts designed to calibrate your mindset, reduce anxiety, and unpack daily stress. Your reflection is logged to your private companion timeline.
                </p>
                <div className="pt-2">
                  <Button
                    size="sm"
                    className="bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs"
                    onClick={handleDailyCheckin}
                    disabled={sending}
                  >
                    <Play className="size-3.5 mr-1.5" />
                    Run Today's Check-in
                  </Button>
                </div>
              </Card>

              {/* TOOL 3: Memory Vault & Continuity */}
              <Card className="border-white/10 bg-slate-950/60 rounded-3xl p-5 shadow-lg space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="size-10 rounded-2xl bg-purple-500/10 border border-purple-400/25 flex items-center justify-center text-purple-400">
                      <Brain className="size-5" />
                    </div>
                    <div>
                      <h3 className="font-bold text-white text-base">Tool 3: Memory Vault & Context</h3>
                      <p className="text-xs text-slate-400">Cross-Session Recall</p>
                    </div>
                  </div>
                  <Badge
                    variant="outline"
                    className={hasPaidPlan ? "text-purple-300 border-purple-400/30 text-xs" : "text-amber-300 border-amber-400/30 text-xs"}
                  >
                    {hasPaidPlan ? "Unlocked" : "Locked (Free)"}
                  </Badge>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {hasPaidPlan
                    ? "Goodshina remembers key preferences, goals, and conversations you share to maintain deep continuity across every visit."
                    : "Conversation memory is reserved for Companion Basic and higher tiers. Free mode conducts focused stateless sessions."}
                </p>
                <div className="flex items-center justify-between pt-2">
                  {hasPaidPlan ? (
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-semibold text-slate-300">Memory Active:</span>
                      <Switch checked={memoryEnabled} onCheckedChange={handleToggleMemory} />
                    </div>
                  ) : (
                    <Link to="/pricing">
                      <Button size="sm" className="bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs">
                        <Lock className="size-3.5 mr-1.5" />
                        Unlock Memory (View Plans)
                      </Button>
                    </Link>
                  )}
                </div>
              </Card>

              {/* TOOL 4: Personality & Emotional Tone */}
              <Card className="border-white/10 bg-slate-950/60 rounded-3xl p-5 shadow-lg space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="size-10 rounded-2xl bg-cyan-500/10 border border-cyan-400/25 flex items-center justify-center text-cyan-400">
                      <Settings className="size-5" />
                    </div>
                    <div>
                      <h3 className="font-bold text-white text-base">Tool 4: Tone Tuning</h3>
                      <p className="text-xs text-slate-400">Adjust Conversational Style</p>
                    </div>
                  </div>
                  <Badge variant="outline" className="text-cyan-300 border-cyan-400/30 text-xs">
                    {personality}
                  </Badge>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Select how Goodshina interacts with you. Choose Caring for comforting presence, or Motivational for energizing encouragement.
                </p>
                <div className="flex flex-wrap gap-1.5 pt-2">
                  {PERSONALITIES.map((p) => (
                    <Button
                      key={p.id}
                      size="sm"
                      variant={personality === p.id ? "default" : "outline"}
                      className={`text-xs rounded-xl ${
                        personality === p.id ? "bg-cyan-600 text-white" : "border-white/10 text-slate-300"
                      }`}
                      onClick={() => handleUpdatePersonality(p.id)}
                    >
                      {p.label}
                    </Button>
                  ))}
                </div>
              </Card>

              {/* TOOL 5: Voice & Audio Interfaces */}
              <Card className="border-white/10 bg-slate-950/60 rounded-3xl p-5 shadow-lg space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="size-10 rounded-2xl bg-emerald-500/10 border border-emerald-400/25 flex items-center justify-center text-emerald-400">
                      <Volume2 className="size-5" />
                    </div>
                    <div>
                      <h3 className="font-bold text-white text-base">Tool 5: Voice & Speech Engine</h3>
                      <p className="text-xs text-slate-400">Hands-Free Audio</p>
                    </div>
                  </div>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Connect through natural spoken dialogue with Live Voice or Live Camera face-to-face sessions on supported browsers and mobile devices.
                </p>
                <div className="flex flex-wrap gap-2 pt-2">
                  <Link to="/voice">
                    <Button size="sm" variant="outline" className="border-emerald-400/30 text-emerald-300 hover:bg-emerald-500/10 rounded-xl text-xs">
                      <Mic className="size-3.5 mr-1.5" />
                      Open Live Voice
                    </Button>
                  </Link>
                  <Link to="/camera">
                    <Button size="sm" variant="outline" className="border-cyan-400/30 text-cyan-300 hover:bg-cyan-500/10 rounded-xl text-xs">
                      <ShieldCheck className="size-3.5 mr-1.5" />
                      Open Live Camera
                    </Button>
                  </Link>
                </div>
              </Card>

              {/* TOOL 6: Token-Saving Smart Cache */}
              <Card className="border-white/10 bg-slate-950/60 rounded-3xl p-5 shadow-lg space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="size-10 rounded-2xl bg-amber-500/10 border border-amber-400/25 flex items-center justify-center text-amber-400">
                      <Zap className="size-5" />
                    </div>
                    <div>
                      <h3 className="font-bold text-white text-base">Tool 6: Token-Saving Smart Cache</h3>
                      <p className="text-xs text-slate-400">Token Efficiency Engine</p>
                    </div>
                  </div>
                  <Badge className="bg-amber-500/20 text-amber-300 border-amber-400/30 text-xs">
                    Active
                  </Badge>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Every user query and Goodshina response is stored in Firestore. When you ask a question you have asked before, the system retrieves it in milliseconds without billing credits or wasting tokens.
                </p>
                <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-xs text-slate-300">
                  <span className="font-semibold text-white">Status: </span>
                  Normalized exact matching active · 0 tokens billed on repeat questions.
                </div>
              </Card>
            </div>
          </TabsContent>

          {/* TAB 3: PLAN & STORAGE STATUS */}
          <TabsContent value="sync" className="space-y-4">
            <Card className="border-white/10 bg-slate-950/80 rounded-3xl p-6 shadow-xl space-y-6">
              <div>
                <h3 className="text-lg font-bold text-white">Cross-Platform Cloud Sync & Storage</h3>
                <p className="text-xs text-slate-400">
                  BQ SQWAD AI synchronizes all companion configurations between the mobile Android application and this website.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-2xl border border-white/10 bg-white/5 p-4 space-y-2">
                  <div className="flex items-center gap-2 text-sky-400 font-bold text-sm">
                    <Database className="size-4" />
                    <span>Cloud Storage Buckets</span>
                  </div>
                  <ul className="text-xs space-y-1 text-slate-300">
                    <li>• Primary Media Bucket: <code className="text-sky-300">bqsqwadai.appspot.com</code></li>
                    <li>• Firestore Collection: <code className="text-sky-300">companionMessages</code></li>
                    <li>• Profile State: <code className="text-sky-300">companionProfiles/{user?.uid}</code></li>
                    <li>• Settings State: <code className="text-sky-300">companionSettings/{user?.uid}</code></li>
                  </ul>
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/5 p-4 space-y-2">
                  <div className="flex items-center gap-2 text-emerald-400 font-bold text-sm">
                    <CheckCircle2 className="size-4" />
                    <span>Live Synchronization Status</span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Messages typed on your Android device appear here automatically. Settings modified here reflect on Android immediately.
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-white/20 text-xs rounded-xl"
                    onClick={loadBackendState}
                  >
                    <RefreshCw className="size-3.5 mr-1.5" />
                    Force Synchronize Now
                  </Button>
                </div>
              </div>

              {/* Plans Table */}
              <div className="space-y-3">
                <h4 className="text-sm font-bold text-white uppercase tracking-wider text-slate-300">
                  Available Companion Plans
                </h4>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {COMPANION_PLANS.filter((p) => p.enabled).map((plan) => {
                    const isCurrent = plan.id === currentPlan.id;
                    return (
                      <div
                        key={plan.id}
                        className={`rounded-2xl border p-4 space-y-3 transition ${
                          isCurrent
                            ? "border-sky-500 bg-sky-500/10 shadow-lg shadow-sky-500/10"
                            : "border-white/10 bg-white/5"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <h5 className="font-bold text-white text-sm">{plan.name}</h5>
                          {isCurrent && (
                            <Badge className="bg-sky-500 text-white text-[10px]">Active</Badge>
                          )}
                        </div>
                        <p className="text-xs text-slate-400">{plan.tagline}</p>
                        <p className="text-base font-bold text-sky-300">
                          {plan.monthly === 0 ? "Free" : `$${plan.monthly}/mo`}
                        </p>
                        <ul className="text-xs text-slate-300 space-y-1">
                          {plan.features.map((f) => (
                            <li key={f} className="flex items-center gap-1.5">
                              <Check className="size-3 text-sky-400 shrink-0" />
                              <span>{f}</span>
                            </li>
                          ))}
                        </ul>
                        {!isCurrent && (
                          <Link to="/pricing" className="block pt-2">
                            <Button size="sm" className="w-full text-xs rounded-xl bg-sky-600 hover:bg-sky-500">
                              Subscribe
                            </Button>
                          </Link>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </Layout>
  );
}
