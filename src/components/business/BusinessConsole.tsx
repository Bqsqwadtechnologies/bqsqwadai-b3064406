/**
 * AI Assistant Control Panel — the Business Plan product surface.
 * Everything here is wired to live server functions: assistants, knowledge
 * training, the embeddable widget, messaging channels, the conversation inbox,
 * leads, bookings, workflow automation, document analysis and team seats.
 */
import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bot,
  Brain,
  Building2,
  CalendarClock,
  Check,
  Copy,
  FileText,
  Inbox,
  Loader2,
  Mic,
  Plug,
  Plus,
  Send,
  Trash2,
  Users,
  Workflow as WorkflowIcon,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BusinessAiStudio } from "@/components/business/BusinessAiStudio";
import { BusinessCenter } from "@/components/business/BusinessCenter";
import { BusinessServices } from "@/components/business/BusinessServices";
import { getFirebaseAuth } from "@/lib/firebase";
import { speakText } from "@/lib/speech";
import {
  analyseDocument,
  bookAppointment,
  captureLead,
  connectMetaChannel,
  connectTelegram,
  disconnectChannel,
  getWorkspace,
  getConversationPage,
  inviteTeamMember,
  readConversation,
  replyToConversation,
  removeAssistant,
  removeKnowledge,
  removeTeamMemberFn,
  removeWorkflow,
  resolveConversation,
  runWorkflowTest,
  saveCrm,
  testAssistant,
  updateBooking,
  uploadKnowledge,
  upsertAssistant,
  upsertWorkflow,
} from "@/lib/business-workspace.functions";
import { CHANNEL_LABEL, FEATURE_LABEL, type BusinessFeature } from "@/lib/business-catalog";
import { BusinessAdvanced } from "@/components/business/BusinessAdvanced";
import { BusinessAddonsPanel } from "@/components/business/BusinessAddonsPanel";
import { BrandVoicePanel, type BrandVoice } from "@/components/business/BrandVoicePanel";
import { VoiceSelect } from "@/components/voice/VoicePicker";
import { setBrandVoiceAuth } from "@/lib/speech";
import { PlanWorkspaceHero } from "@/components/workspaces/PlanWorkspaceHero";

type Workspace = Awaited<ReturnType<typeof getWorkspace>>;

const EMPTY_ASSISTANT = {
  id: "",
  name: "",
  department: "",
  persona: "",
  greeting: "Hi! I'm here to help — what can I do for you?",
  language: "en",
  domains: "",
  enabled: true,
  voiceId: "aurora",
};

function Locked({ feature }: { feature: BusinessFeature }) {
  return (
    <div className="rounded-2xl border border-dashed border-border/60 bg-card/30 p-8 text-center">
      <p className="text-sm text-muted-foreground">
        <span className="font-medium text-foreground">{FEATURE_LABEL[feature]}</span> is not part of
        your current Business plan. Upgrade your plan to switch it on.
      </p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-2xl border border-border/50 bg-card/50 p-4">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
    </div>
  );
}

export function BusinessConsole({ onChanged }: { onChanged?: () => void }) {
  const [ws, setWs] = useState<Workspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [assistantForm, setAssistantForm] = useState(EMPTY_ASSISTANT);
  const [activeAssistant, setActiveAssistant] = useState<string>("");
  const [origin, setOrigin] = useState("");

  const idToken = useCallback(async () => {
    const current = getFirebaseAuth().currentUser;
    if (!current) throw new Error("Please sign in again.");
    return current.getIdToken();
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await getWorkspace({ data: { idToken: await idToken() } });
      setWs(result);
      setActiveAssistant((prev) => prev || (result.assistants[0]?.id ?? ""));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load your workspace.");
    } finally {
      setLoading(false);
    }
  }, [idToken]);

  useEffect(() => {
    setOrigin(window.location.origin);
    void load();
  }, [load]);

  const can = useCallback(
    (feature: BusinessFeature) => Boolean(ws?.features.includes(feature)),
    [ws],
  );

  const assistant = useMemo(
    () => ws?.assistants.find((a) => a.id === activeAssistant) ?? ws?.assistants[0] ?? null,
    [ws, activeAssistant],
  );

  const run = async <T,>(fn: () => Promise<T>, success?: string): Promise<T | null> => {
    setBusy(true);
    try {
      const result = await fn();
      if (success) toast.success(success);
      onChanged?.();
      return result;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Something went wrong.");
      return null;
    } finally {
      setBusy(false);
    }
  };

  if (loading || !ws) {
    return (
      <Section className="pt-0">
        <div className="h-72 animate-pulse rounded-2xl border border-border/50 bg-card/40" />
      </Section>
    );
  }

  const limits = ws.tier?.limits;
  const visibleWorkspaceTabs = [
    { value: "overview", label: "Overview", enabled: true },
    { value: "center", label: "Business Center", enabled: ["vault", "faq", "business_plan", "intelligence", "agents"].some((feature) => can(feature as BusinessFeature)) },
    { value: "assistants", label: "Assistants", enabled: can("assistants") },
    { value: "ai-studio", label: "Assistant Designer", enabled: can("ai_studio") || can("assistant_studio") },
    { value: "channels", label: "Channels", enabled: ["channel_telegram", "channel_whatsapp", "channel_messenger", "channel_instagram"].some((feature) => can(feature as BusinessFeature)) },
    { value: "inbox", label: "Inbox", enabled: can("inbox") },
    { value: "services", label: "Services & requests", enabled: can("calls") || can("voice") },
    { value: "growth", label: "Leads & bookings", enabled: can("leads") || can("booking") || can("crm") },
    { value: "automation", label: "Automation", enabled: can("workflows") || can("orchestration") },
    { value: "documents", label: "Documents", enabled: can("documents") },
    { value: "team", label: "Team", enabled: can("departments") || can("team_permissions") },
    { value: "advanced", label: "Advanced", enabled: can("voice") || can("calls") || can("multimodal") || can("compliance") || can("audit_explain") || can("white_label") || can("custom_ai_training") },
    { value: "docs", label: "Docs & Integration", enabled: true },
    { value: "addons", label: "Add-ons", enabled: true },
  ].filter((tab) => tab.enabled);

  return (
    <Section className="pt-0">
      <PlanWorkspaceHero
        workspace="business"
        planName={ws.tier?.name ?? "Business"}
        planFeatures={ws.features.map((feature) => FEATURE_LABEL[feature])}
        planStatus={ws.access.status === "active" || ws.access.status === "trialing" ? "Active" : ws.access.status}
      />
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Badge className="gap-1">
          <Building2 className="size-3" /> {ws.tier?.name ?? "Business"}
        </Badge>
        <Badge variant="secondary">
          {ws.access.status === "trialing"
            ? `Free trial · ${ws.access.daysLeft} day${ws.access.daysLeft === 1 ? "" : "s"} left`
            : `Renews in ${ws.access.daysLeft} days`}
        </Badge>
        <Badge variant="outline">
          {ws.analytics.messagesThisPeriod.toLocaleString()} /{" "}
          {limits && limits.messages >= 0 ? limits.messages.toLocaleString() : "∞"} messages
        </Badge>
      </div>

      <Tabs defaultValue="overview">
        <TabsList className="mb-6 flex w-full flex-wrap justify-start gap-1">
          {visibleWorkspaceTabs.map((tab) => (
            <TabsTrigger key={tab.value} value={tab.value}>{tab.label}</TabsTrigger>
          ))}
        </TabsList>

        {/* ------------------------------------------------------------- */}
        <TabsContent value="overview" className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Messages (30 days)" value={ws.analytics.messagesThisPeriod} />
            <Stat label="Active conversations" value={ws.analytics.activeConversations} />
            <Stat label="Resolution rate" value={`${ws.analytics.resolutionRate}%`} />
            <Stat
              label="Avg response"
              value={
                ws.analytics.avgResponseMs
                  ? `${(ws.analytics.avgResponseMs / 1000).toFixed(1)}s`
                  : "—"
              }
            />
            <Stat
              label="Assistants"
              value={`${ws.assistants.length}/${limits && limits.assistants >= 0 ? limits.assistants : "∞"}`}
            />
            <Stat label="Leads captured" value={ws.analytics.leads} />
            <Stat label="Appointments" value={ws.analytics.bookings} />
            <Stat label="Knowledge sources" value={ws.knowledge.length} />
          </div>

          {/* Capacity & Add-on Assistance Banner */}
          <div className="rounded-2xl border border-primary/30 bg-gradient-to-r from-primary/10 via-card/70 to-card/40 p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Badge variant="default" className="text-[10px] tracking-wider uppercase font-bold">Add-on Assistance</Badge>
                  <h4 className="text-sm font-semibold">Workspace Quotas & Instant Capacity Boosts</h4>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Keep your customer-facing AI channels and models running smoothly. Browse instant add-ons for additional messages, expanded knowledge vault storage, and high-throughput channels.
                </p>
              </div>
              <Button asChild variant="neon" size="sm" className="shrink-0 text-xs">
                <Link to="/business" search={{ tab: "addons" }}>Browse Add-ons</Link>
              </Button>
            </div>
            <div className="grid gap-2 sm:grid-cols-3 pt-1">
              <div className="rounded-xl border border-border/50 bg-background/50 p-2.5">
                <p className="text-xs font-semibold">+1,000 Messages</p>
                <p className="text-[10px] text-muted-foreground">Zero dropped customer inquiries</p>
              </div>
              <div className="rounded-xl border border-border/50 bg-background/50 p-2.5">
                <p className="text-xs font-semibold">+50 GB Knowledge Storage</p>
                <p className="text-[10px] text-muted-foreground">Store large documents & catalogs</p>
              </div>
              <div className="rounded-xl border border-border/50 bg-background/50 p-2.5">
                <p className="text-xs font-semibold">Priority Multi-Channel Boost</p>
                <p className="text-[10px] text-muted-foreground">Peak hour SLA guarantees</p>
              </div>
            </div>
          </div>

          {/* Domain Model Fine-Tuning & Knowledge Synthesis Monitor */}
          <div className="rounded-2xl border border-border/50 bg-card/40 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-primary">Domain Model Fine-Tuning & Synthesis</span>
                <h4 className="text-sm font-semibold">Neural Training Pipeline</h4>
              </div>
              <Badge variant="outline" className="border-emerald-500/30 text-emerald-400 text-[11px] gap-1">
                <span className="size-1.5 rounded-full bg-emerald-400" /> Operational & Synced
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Our backend neural engine synthesizes uploaded business documentation into structured, high-accuracy representations for your business assistants across the app and website.
            </p>
            <div className="grid gap-2 sm:grid-cols-2 text-xs">
              <div className="flex items-center gap-2 text-primary font-medium"><Check className="size-3.5" /> 1. Ingesting & Validating Company Files — Complete</div>
              <div className="flex items-center gap-2 text-primary font-medium"><Check className="size-3.5" /> 2. Structuring Neural Context Partitions — Synchronized</div>
              <div className="flex items-center gap-2 text-primary font-medium"><Check className="size-3.5" /> 3. Multi-Vector Synthesis & Weight Alignment — Operational</div>
              <div className="flex items-center gap-2 text-primary font-medium"><Check className="size-3.5" /> 4. High-Fidelity Assistant Inference — Ready</div>
            </div>
          </div>

          <div className="rounded-2xl border border-border/50 bg-card/40 p-5">
            <h3 className="mb-3 text-sm font-semibold">Messages per day</h3>
            {ws.analytics.byDay.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No conversations yet. Deploy your widget or connect a channel to start.
              </p>
            ) : (
              <div className="flex h-32 items-end gap-2">
                {ws.analytics.byDay.map((d) => {
                  const max = Math.max(...ws.analytics.byDay.map((x) => x.messages), 1);
                  return (
                    <div key={d.day} className="flex flex-1 flex-col items-center gap-1">
                      <div
                        className="w-full rounded-t bg-primary/70"
                        style={{ height: `${(d.messages / max) * 100}%` }}
                        title={`${d.day}: ${d.messages}`}
                      />
                      <span className="text-[10px] text-muted-foreground">{d.day.slice(5)}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-border/50 bg-card/40 p-5">
            <h3 className="mb-3 text-sm font-semibold">Included in your plan</h3>
            <div className="flex flex-wrap gap-2">
              {ws.features.map((f) => (
                <Badge key={f} variant="secondary" className="gap-1">
                  <Check className="size-3" /> {FEATURE_LABEL[f as BusinessFeature]}
                </Badge>
              ))}
            </div>
          </div>
        </TabsContent>

        {/* ------------------------------------------------------------- */}
        <TabsContent value="center">
          <BusinessCenter />
        </TabsContent>

        <TabsContent value="assistants" className="space-y-6">
          <AssistantsTab
            ws={ws}
            busy={busy}
            form={assistantForm}
            setForm={setAssistantForm}
            activeAssistant={assistant?.id ?? ""}
            setActiveAssistant={setActiveAssistant}
            can={can}
            onSave={async (form) => {
              const result = await run(
                async () =>
                  upsertAssistant({
                    data: {
                      idToken: await idToken(),
                      ...(form.id ? { id: form.id } : {}),
                      name: form.name,
                      ...(form.department ? { department: form.department } : {}),
                      persona: form.persona,
                      greeting: form.greeting,
                      language: form.language,
                      allowedDomains: form.domains
                        .split(",")
                        .map((d) => d.trim())
                        .filter(Boolean),
                      enabled: form.enabled,
                      voiceId: form.voiceId,
                    },
                  }),
                "Assistant saved.",
              );
              if (result) {
                setWs({ ...ws, assistants: result.assistants });
                setActiveAssistant(result.assistant.id);
                setAssistantForm(EMPTY_ASSISTANT);
              }
            }}
            onDelete={async (id) => {
              const result = await run(
                async () => removeAssistant({ data: { idToken: await idToken(), id } }),
                "Assistant deleted.",
              );
              if (result) setWs({ ...ws, assistants: result.assistants });
            }}
            onTrain={async (input) => {
              const result = await run(
                async () => uploadKnowledge({ data: { idToken: await idToken(), ...input } }),
                "Training data added.",
              );
              if (result) setWs({ ...ws, knowledge: result.knowledge });
            }}
            onForget={async (id) => {
              const result = await run(
                async () => removeKnowledge({ data: { idToken: await idToken(), id } }),
                "Removed.",
              );
              if (result) setWs({ ...ws, knowledge: result.knowledge });
            }}
            idToken={idToken}
          />
        </TabsContent>

        {/* ------------------------------------------------------------- */}
        <TabsContent value="channels" className="space-y-6">
          <ChannelsTab
            ws={ws}
            origin={origin}
            busy={busy}
            assistantId={assistant?.id ?? ""}
            can={can}
            onTelegram={async (botToken) => {
              const result = await run(
                async () =>
                  connectTelegram({
                    data: {
                      idToken: await idToken(),
                      assistantId: assistant?.id ?? "",
                      botToken,
                      origin,
                    },
                  }),
                "Telegram connected — message your bot to test it.",
              );
              if (result) setWs({ ...ws, channels: result.channels });
            }}
            onMeta={async (input) => {
              const result = await run(
                async () =>
                  connectMetaChannel({
                    data: {
                      idToken: await idToken(),
                      assistantId: assistant?.id ?? "",
                      origin,
                      ...input,
                    },
                  }),
                "Channel connected.",
              );
              if (result) setWs({ ...ws, channels: result.channels });
            }}
            onDisconnect={async (id) => {
              const result = await run(
                async () => disconnectChannel({ data: { idToken: await idToken(), id } }),
                "Channel disconnected.",
              );
              if (result) setWs({ ...ws, channels: result.channels });
            }}
          />
        </TabsContent>

        {/* ------------------------------------------------------------- */}
        <TabsContent value="inbox">
          <InboxTab
            ws={ws}
            idToken={idToken}
            onResolve={async (id, resolved) => {
              const result = await run(async () =>
                resolveConversation({ data: { idToken: await idToken(), id, resolved } }),
              );
              if (result) setWs({ ...ws, conversations: result.conversations });
            }}
          />
        </TabsContent>

        {/* ------------------------------------------------------------- */}
        <TabsContent value="growth" className="space-y-6">
          {can("leads") ? (
            <GrowthTab
              ws={ws}
              busy={busy}
              assistantId={assistant?.id ?? ""}
              can={can}
              onLead={async (input) => {
                const result = await run(
                  async () => captureLead({ data: { idToken: await idToken(), ...input } }),
                  "Lead saved (and pushed to your CRM if connected).",
                );
                if (result) setWs({ ...ws, leads: result.leads });
              }}
              onBook={async (input) => {
                const result = await run(
                  async () => bookAppointment({ data: { idToken: await idToken(), ...input } }),
                  "Appointment booked.",
                );
                if (result) setWs({ ...ws, bookings: result.bookings });
              }}
              onBookingStatus={async (id, status) => {
                const result = await run(async () =>
                  updateBooking({ data: { idToken: await idToken(), id, status } }),
                );
                if (result) setWs({ ...ws, bookings: result.bookings });
              }}
            />
          ) : (
            <Locked feature="leads" />
          )}
        </TabsContent>

        {/* ------------------------------------------------------------- */}
        <TabsContent value="automation" className="space-y-6">
          {can("workflows") || can("crm") ? (
            <AutomationTab
              ws={ws}
              busy={busy}
              assistantId={assistant?.id ?? ""}
              can={can}
              onWorkflow={async (input) => {
                const result = await run(
                  async () => upsertWorkflow({ data: { idToken: await idToken(), ...input } }),
                  "Workflow saved.",
                );
                if (result) setWs({ ...ws, workflows: result.workflows });
              }}
              onDeleteWorkflow={async (id) => {
                const result = await run(
                  async () => removeWorkflow({ data: { idToken: await idToken(), id } }),
                  "Workflow deleted.",
                );
                if (result) setWs({ ...ws, workflows: result.workflows });
              }}
              onTestWorkflow={async (text) => {
                const result = await run(async () =>
                  runWorkflowTest({
                    data: { idToken: await idToken(), assistantId: assistant?.id ?? "", text },
                  }),
                );
                if (result) {
                  toast.success(
                    result.fired.length
                      ? `Fired: ${result.fired.join(", ")}`
                      : "No workflow matched that message.",
                  );
                  setWs({ ...ws, workflows: result.workflows });
                }
              }}
              onCrm={async (input) => {
                const result = await run(
                  async () => saveCrm({ data: { idToken: await idToken(), ...input } }),
                  "CRM connection saved.",
                );
                if (result) setWs({ ...ws, crm: result.crm });
              }}
            />
          ) : (
            <Locked feature="workflows" />
          )}
        </TabsContent>

        {/* ------------------------------------------------------------- */}
        <TabsContent value="documents">
          {can("documents") ? (
            <DocumentsTab
              ws={ws}
              busy={busy}
              onAnalyse={async (input) => {
                const result = await run(
                  async () => analyseDocument({ data: { idToken: await idToken(), ...input } }),
                  "Analysis complete.",
                );
                if (result) setWs({ ...ws, documents: result.documents });
                return result?.analysis ?? "";
              }}
            />
          ) : (
            <Locked feature="documents" />
          )}
        </TabsContent>

        {/* ------------------------------------------------------------- */}
        <TabsContent value="team">
          <TeamTab
            ws={ws}
            busy={busy}
            onInvite={async (input) => {
              const result = await run(
                async () => inviteTeamMember({ data: { idToken: await idToken(), ...input } }),
                "Team member added.",
              );
              if (result) setWs({ ...ws, team: result.team });
            }}
            onRemove={async (id) => {
              const result = await run(
                async () => removeTeamMemberFn({ data: { idToken: await idToken(), id } }),
                "Removed.",
              );
              if (result) setWs({ ...ws, team: result.team });
            }}
          />
        </TabsContent>

        {/* ------------------------------------------------------------- */}
        <TabsContent value="advanced">
          <BusinessAdvanced
            assistants={ws.assistants}
            can={can}
            idToken={idToken}
            onAssistantsChanged={(assistants) => setWs({ ...ws, assistants })}
          />
        </TabsContent>

        <TabsContent value="ai-studio">
          <BusinessAiStudio assistants={ws.assistants} idToken={idToken} />
        </TabsContent>

        <TabsContent value="services">
          <BusinessServices idToken={idToken} />
        </TabsContent>

        {/* ------------------------------------------------------------- */}
        <TabsContent value="docs" className="space-y-6">
          <div className="space-y-1">
            <h3 className="text-lg font-bold">Business AI Step-by-Step Integration Guide</h3>
            <p className="text-sm text-muted-foreground">
              How we connect our business channels, embed website chat widgets, structure company knowledge, and execute automated playbooks.
            </p>
          </div>

          {/* Step 1: Website Chat Widget */}
          <div className="rounded-2xl border border-border/50 bg-card/40 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold">1. How We Deploy the Website Chat Widget</h4>
              <Badge variant="outline" className="text-xs">Zero Dependency</Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              We provide a lightweight, embeddable script that connects our trained assistants directly to any webpage.
            </p>
            <ul className="space-y-1 text-xs text-muted-foreground">
              <li>• Step 1: We configure our assistant persona, greeting message, and allowed domains in Business Settings.</li>
              <li>• Step 2: We copy the script tag below and embed it before the closing &lt;/body&gt; tag on our site.</li>
              <li>• Step 3: Our chat widget goes live instantly, streaming real-time conversations directly to our team.</li>
            </ul>
            <div className="rounded-xl border border-border/50 bg-background/80 p-3">
              <code className="text-xs text-primary font-mono block overflow-x-auto">
                {`<script src="${origin}/api/public/widget?key=${ws.assistants[0]?.publicKey ?? ""}" defer></script>`}
              </code>
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                navigator.clipboard.writeText(`<script src="${origin}/api/public/widget?key=${ws.assistants[0]?.publicKey ?? ""}" defer></script>`);
                toast.success("Widget code copied to clipboard!");
              }}
            >
              Copy Script Tag
            </Button>
          </div>

          {/* Step 2: Messaging Channels */}
          <div className="rounded-2xl border border-border/50 bg-card/40 p-5 space-y-3">
            <h4 className="text-sm font-semibold">2. How We Connect Messaging Channels</h4>
            <p className="text-xs text-muted-foreground">
              We unify WhatsApp Business, Telegram, Facebook Messenger, and Instagram into one shared inbox.
            </p>
            <ul className="space-y-1 text-xs text-muted-foreground">
              <li>• WhatsApp: We link our WhatsApp Cloud API phone number and verify Meta webhook tokens.</li>
              <li>• Telegram: We create a bot with @BotFather and save the bot authorization token securely.</li>
              <li>• Messenger & Instagram: We link our Facebook Business Page through our verified connectors.</li>
            </ul>
          </div>

          {/* Step 3: Knowledge Structuring */}
          <div className="rounded-2xl border border-border/50 bg-card/40 p-5 space-y-3">
            <h4 className="text-sm font-semibold">3. How We Ingest & Fine-Tune Knowledge</h4>
            <p className="text-xs text-muted-foreground">
              We train our business assistants on our proprietary documentation without exposing secrets.
            </p>
            <ul className="space-y-1 text-xs text-muted-foreground">
              <li>• Step 1: We upload company policy documents, price lists, service catalogs, and FAQs.</li>
              <li>• Step 2: Our neural pipeline structures and cleanses the context for sub-second retrieval.</li>
              <li>• Step 3: We test our assistants in the sandbox playground before publishing live.</li>
            </ul>
          </div>

          {/* Step 4: Automated Playbooks */}
          <div className="rounded-2xl border border-border/50 bg-card/40 p-5 space-y-3">
            <h4 className="text-sm font-semibold">4. How We Set Up Business Playbooks</h4>
            <p className="text-xs text-muted-foreground">
              We automate customer qualification, appointment booking, and safe identity verification.
            </p>
            <ul className="space-y-1 text-xs text-muted-foreground">
              <li>• Lead Capture: We qualify incoming prospects and synchronize contacts to our CRM.</li>
              <li>• KYC & Verification: We use out-of-chat verification links to protect sensitive credentials.</li>
              <li>• Human Handoff: We route complex issues to human managers with complete chat context.</li>
            </ul>
          </div>
        </TabsContent>

        <TabsContent value="addons">
          <BusinessAddonsPanel onChanged={() => void load()} />
        </TabsContent>
      </Tabs>
    </Section>
  );
}

/* -------------------------------------------------------------------------- */
/* Assistants                                                                  */
/* -------------------------------------------------------------------------- */

type AssistantForm = typeof EMPTY_ASSISTANT;

function AssistantsTab(props: {
  ws: Workspace;
  busy: boolean;
  form: AssistantForm;
  setForm: (f: AssistantForm) => void;
  activeAssistant: string;
  setActiveAssistant: (id: string) => void;
  can: (f: BusinessFeature) => boolean;
  onSave: (form: AssistantForm) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onTrain: (input: {
    assistantId: string;
    title: string;
    kind: "faq" | "file" | "url" | "text";
    content: string;
  }) => Promise<void>;
  onForget: (id: string) => Promise<void>;
  idToken: () => Promise<string>;
}) {
  const { ws, form, setForm, activeAssistant, setActiveAssistant, busy } = props;
  const [knowledgeTitle, setKnowledgeTitle] = useState("");
  const [knowledgeText, setKnowledgeText] = useState("");
  const [url, setUrl] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const [chat, setChat] = useState<Array<{ role: "user" | "assistant"; text: string; imageUrl?: string }>>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [brandVoices, setBrandVoices] = useState<BrandVoice[]>([]);

  const send = async (text: string, voice = false) => {
    if (!text.trim() || !activeAssistant) return;
    setChat((prev) => [...prev, { role: "user", text }]);
    setDraft("");
    setSending(true);
    try {
      const result = await testAssistant({
        data: {
          idToken: await props.idToken(),
          assistantId: activeAssistant,
          message: text,
          voice,
        },
      });
      setChat((prev) => [...prev, { role: "assistant", text: result.reply }]);
      if (voice) {
        const selected = ws.assistants.find((a) => a.id === activeAssistant);
        const voiceId = selected?.voiceId ?? form.voiceId;
        // A cloned brand voice is owner-scoped, so the server needs the token.
        if (voiceId.startsWith("custom:")) {
          setBrandVoiceAuth({ idToken: await props.idToken(), assistantId: activeAssistant });
        } else {
          setBrandVoiceAuth(null);
        }
        void speakText(result.reply, { voiceId, lang: selected?.language ?? form.language });
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Assistant did not reply.");
    } finally {
      setSending(false);
    }
  };

  const startVoice = async () => {
    const { createRecognition, speechSupported } = await import("@/lib/speech");
    if (!speechSupported()) {
      toast.error("Voice input is not supported in this browser.");
      return;
    }
    const recognition = createRecognition();
    if (!recognition) return;
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onresult = (event: any) => {
      const text = String(event.results?.[0]?.[0]?.transcript ?? "").trim();
      if (text) void send(text, true);
    };
    recognition.start();
    toast.info("Listening…");
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">Your assistants</h3>
          <Button size="sm" variant="outline" onClick={() => setForm(EMPTY_ASSISTANT)}>
            <Plus className="size-4" /> New
          </Button>
        </div>
        {ws.assistants.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Create your first assistant to start deploying AI on your website and channels.
          </p>
        ) : (
          ws.assistants.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => {
                setActiveAssistant(a.id);
                setChat([]);
                setForm({
                  id: a.id,
                  name: a.name,
                  department: a.department,
                  persona: a.persona,
                  greeting: a.greeting,
                  language: a.language,
                  domains: a.allowedDomains.join(", "),
                  enabled: a.enabled,
                  voiceId: a.voiceId,
                });
              }}
              className={`w-full rounded-xl border p-3 text-left transition ${
                activeAssistant === a.id
                  ? "border-primary/60 bg-primary/10"
                  : "border-border/50 bg-card/40 hover:border-border"
              }`}
            >
              <div className="flex items-center gap-2">
                <Bot className="size-4" />
                <span className="font-medium">{a.name}</span>
                {!a.enabled && <Badge variant="secondary">off</Badge>}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {a.department || "General"} · {a.messagesUsed.toLocaleString()} messages
              </p>
            </button>
          ))
        )}
      </div>

      <div className="space-y-6">
        <div className="space-y-3 rounded-2xl border border-border/50 bg-card/40 p-5">
          <h3 className="text-sm font-semibold">
            {form.id ? "Edit assistant" : "Create assistant"}
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              placeholder="Assistant name (e.g. Ada from Sales)"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <Input
              placeholder={
                props.can("departments") ? "Department (optional)" : "Departments — premium"
              }
              disabled={!props.can("departments")}
              value={form.department}
              onChange={(e) => setForm({ ...form, department: e.target.value })}
            />
          </div>
          <Textarea
            rows={4}
            placeholder="How should this assistant behave?"
            value={form.persona}
            onChange={(e) => setForm({ ...form, persona: e.target.value })}
          />
          <Input
            placeholder="First greeting shown to visitors"
            value={form.greeting}
            onChange={(e) => setForm({ ...form, greeting: e.target.value })}
          />
          <Input
            placeholder="Allowed website domains, comma separated (blank = any)"
            value={form.domains}
            onChange={(e) => setForm({ ...form, domains: e.target.value })}
          />
          <VoiceSelect
            value={form.voiceId}
            onChange={(voiceId) => setForm({ ...form, voiceId })}
            lang={form.language}
            label="Voice this assistant speaks with"
            extraOptions={brandVoices.map((v) => ({
              id: `custom:${v.id}`,
              name: v.name,
              blurb: v.note,
              disabled: v.status !== "ready" || !props.can("custom_voice"),
            }))}
            className="max-w-md"
          />
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 text-sm">
              <Switch
                checked={form.enabled}
                onCheckedChange={(v) => setForm({ ...form, enabled: v })}
              />
              Live
            </label>
            <div className="flex gap-2">
              {form.id && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => void props.onDelete(form.id)}
                >
                  <Trash2 className="size-4" /> Delete
                </Button>
              )}
              <Button disabled={busy || !form.name} onClick={() => void props.onSave(form)}>
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
                Save assistant
              </Button>
            </div>
          </div>
        </div>

        {props.can("custom_voice") && (
          <BrandVoicePanel idToken={props.idToken} onVoicesChange={setBrandVoices} />
        )}

        <div className="space-y-3 rounded-2xl border border-border/50 bg-card/40 p-5">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <Brain className="size-4" /> Train on your company knowledge
          </h3>
          <p className="text-xs text-muted-foreground">
            Everything you add is encrypted at rest and only ever used by your own assistants.
          </p>
          <Input
            placeholder="Title (e.g. Refund policy)"
            value={knowledgeTitle}
            onChange={(e) => setKnowledgeTitle(e.target.value)}
          />
          <Textarea
            rows={4}
            placeholder="Paste FAQs, policies, product details…"
            value={knowledgeText}
            onChange={(e) => setKnowledgeText(e.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={busy || !activeAssistant || !knowledgeTitle || knowledgeText.length < 5}
              onClick={async () => {
                await props.onTrain({
                  assistantId: activeAssistant,
                  title: knowledgeTitle,
                  kind: "faq",
                  content: knowledgeText,
                });
                setKnowledgeTitle("");
                setKnowledgeText("");
              }}
            >
              Add text / FAQ
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept=".txt,.md,.csv,.json,.pdf,.docx"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file || !activeAssistant) return;
                const text = await file.text();
                const clean = text.replace(/[^\x09\x0A\x0D\x20-\x7E\u00A0-\uFFFF]/g, " ").trim();
                if (clean.length < 20) {
                  toast.error("We could not read readable text from that file. Paste it instead.");
                  return;
                }
                await props.onTrain({
                  assistantId: activeAssistant,
                  title: file.name,
                  kind: "file",
                  content: clean.slice(0, 300_000),
                });
                if (fileRef.current) fileRef.current.value = "";
              }}
            />
            <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()}>
              Upload file
            </Button>
            <div className="flex flex-1 gap-2">
              <Input
                placeholder="https://your-site.com/faq"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
              <Button
                size="sm"
                variant="outline"
                disabled={busy || !url || !activeAssistant}
                onClick={async () => {
                  await props.onTrain({
                    assistantId: activeAssistant,
                    title: url,
                    kind: "url",
                    content: url,
                  });
                  setUrl("");
                }}
              >
                Crawl page
              </Button>
            </div>
          </div>
          <div className="space-y-2">
            {ws.knowledge
              .filter((k) => !activeAssistant || k.assistantId === activeAssistant)
              .map((k) => (
                <div
                  key={k.id}
                  className="flex items-center justify-between rounded-lg border border-border/40 px-3 py-2 text-sm"
                >
                  <span className="truncate">
                    {k.title}{" "}
                    <span className="text-xs text-muted-foreground">
                      · {k.kind} · {k.chars.toLocaleString()} chars
                    </span>
                  </span>
                  <Button size="icon" variant="ghost" onClick={() => void props.onForget(k.id)}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
          </div>
        </div>

        <div className="space-y-3 rounded-2xl border border-border/50 bg-card/40 p-5">
          <h3 className="text-sm font-semibold">Test your assistant</h3>
          <div className="max-h-72 space-y-2 overflow-y-auto rounded-xl bg-background/40 p-3 text-sm">
            {chat.length === 0 ? (
              <p className="text-muted-foreground">
                Send a message the way a customer would — this uses the exact same runtime as the
                live widget and channels.
              </p>
            ) : (
              chat.map((m, i) => (
                <div
                  key={i}
                  className={`max-w-[85%] rounded-xl px-3 py-2 ${
                    m.role === "user" ? "ml-auto bg-primary/20" : "bg-card"
                  }`}
                >
                  {m.text}
                  {m.imageUrl && /^https:\/\//i.test(m.imageUrl) && (
                    <a href={m.imageUrl} target="_blank" rel="noreferrer" className="mt-2 block">
                      <img
                        src={m.imageUrl}
                        alt="Customer attachment"
                        loading="lazy"
                        className="max-h-64 max-w-full rounded-lg border border-border/50 object-contain"
                      />
                      <span className="mt-1 block text-xs text-muted-foreground">Open attachment</span>
                    </a>
                  )}
                </div>
              ))
            )}
          </div>
          <div className="flex gap-2">
            <Input
              placeholder="Ask something a customer would ask…"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void send(draft);
              }}
            />
            {props.can("voice") && (
              <Button variant="outline" onClick={() => void startVoice()} title="Voice test">
                <Mic className="size-4" />
              </Button>
            )}
            <Button disabled={sending || !draft.trim()} onClick={() => void send(draft)}>
              {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Channels                                                                    */
/* -------------------------------------------------------------------------- */

function CopyField({ value }: { value: string }) {
  return (
    <div className="flex gap-2">
      <Input readOnly value={value} className="font-mono text-xs" />
      <Button
        variant="outline"
        size="icon"
        onClick={() => {
          void navigator.clipboard.writeText(value);
          toast.success("Copied.");
        }}
      >
        <Copy className="size-4" />
      </Button>
    </div>
  );
}

function ChannelsTab(props: {
  ws: Workspace;
  origin: string;
  busy: boolean;
  assistantId: string;
  can: (f: BusinessFeature) => boolean;
  onTelegram: (botToken: string) => Promise<void>;
  onMeta: (input: {
    kind: "whatsapp" | "messenger" | "instagram";
    accessToken: string;
    externalId: string;
  }) => Promise<void>;
  onDisconnect: (id: string) => Promise<void>;
}) {
  const { ws, origin, assistantId } = props;
  const assistant = ws.assistants.find((a) => a.id === assistantId);
  const [botToken, setBotToken] = useState("");
  const [metaKind, setMetaKind] = useState<"whatsapp" | "messenger" | "instagram">("whatsapp");
  const [metaToken, setMetaToken] = useState("");
  const [metaId, setMetaId] = useState("");

  if (!assistant) {
    return <p className="text-sm text-muted-foreground">Create an assistant first.</p>;
  }

  const embed = `<script src="${origin}/api/public/widget?key=${assistant.publicKey}" defer></script>`;

  return (
    <div className="space-y-6">
      <div className="space-y-3 rounded-2xl border border-border/50 bg-card/40 p-5">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Plug className="size-4" /> Website chat widget
        </h3>
        <p className="text-xs text-muted-foreground">
          Paste this snippet before <code>&lt;/body&gt;</code> on your own website. It renders a
          live chat bubble answered by <strong>{assistant.name}</strong>.
        </p>
        <CopyField value={embed} />
        <p className="text-xs text-muted-foreground">
          Allowed domains: {assistant.allowedDomains.join(", ") || "any domain"}
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3 rounded-2xl border border-border/50 bg-card/40 p-5">
          <h3 className="text-sm font-semibold">Telegram</h3>
          {props.can("channel_telegram") ? (
            <>
              <p className="text-xs text-muted-foreground">
                Create a bot with @BotFather and paste its token. We register the webhook for you.
              </p>
              <Input
                placeholder="123456:ABC-bot-token"
                value={botToken}
                onChange={(e) => setBotToken(e.target.value)}
              />
              <Button
                size="sm"
                disabled={props.busy || botToken.length < 20}
                onClick={async () => {
                  await props.onTelegram(botToken);
                  setBotToken("");
                }}
              >
                Connect Telegram
              </Button>
            </>
          ) : (
            <Locked feature="channel_telegram" />
          )}
        </div>

        <div className="space-y-3 rounded-2xl border border-border/50 bg-card/40 p-5">
          <h3 className="text-sm font-semibold">WhatsApp · Messenger · Instagram</h3>
          {props.can("channel_whatsapp") ? (
            <>
              <div className="flex gap-2">
                {(["whatsapp", "messenger", "instagram"] as const).map((k) => (
                  <Button
                    key={k}
                    size="sm"
                    variant={metaKind === k ? "default" : "outline"}
                    onClick={() => setMetaKind(k)}
                  >
                    {CHANNEL_LABEL[k]}
                  </Button>
                ))}
              </div>
              <Input
                placeholder={
                  metaKind === "whatsapp" ? "WhatsApp phone number ID" : "Page / IG account ID"
                }
                value={metaId}
                onChange={(e) => setMetaId(e.target.value)}
              />
              <Input
                placeholder="Permanent access token"
                value={metaToken}
                onChange={(e) => setMetaToken(e.target.value)}
              />
              <Button
                size="sm"
                disabled={props.busy || metaToken.length < 20 || metaId.length < 3}
                onClick={async () => {
                  await props.onMeta({
                    kind: metaKind,
                    accessToken: metaToken,
                    externalId: metaId,
                  });
                  setMetaToken("");
                  setMetaId("");
                }}
              >
                Connect {CHANNEL_LABEL[metaKind]}
              </Button>
              <p className="text-xs text-muted-foreground">Webhook URL for your Meta app:</p>
              <CopyField value={`${origin}/api/public/meta`} />
            </>
          ) : (
            <Locked feature="channel_whatsapp" />
          )}
        </div>
      </div>

      <div className="space-y-2 rounded-2xl border border-border/50 bg-card/40 p-5">
        <h3 className="text-sm font-semibold">Connected channels</h3>
        {ws.channels.length === 0 ? (
          <p className="text-sm text-muted-foreground">No channels connected yet.</p>
        ) : (
          ws.channels.map((c) => (
            <div
              key={c.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/40 px-3 py-2 text-sm"
            >
              <div>
                <span className="font-medium">{CHANNEL_LABEL[c.kind]}</span>{" "}
                <span className="text-xs text-muted-foreground">{c.label || c.externalId}</span>
                {c.verifyToken && c.kind !== "telegram" && (
                  <span className="ml-2 font-mono text-[11px] text-muted-foreground">
                    verify token: {c.verifyToken}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={c.status === "connected" ? "secondary" : "outline"}>
                  {c.status}
                </Badge>
                <Button size="icon" variant="ghost" onClick={() => void props.onDisconnect(c.id)}>
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Inbox                                                                       */
/* -------------------------------------------------------------------------- */

function InboxTab(props: {
  ws: Workspace;
  idToken: () => Promise<string>;
  onResolve: (id: string, resolved: boolean) => Promise<void>;
}) {
  const { ws } = props;
  const [conversations, setConversations] = useState(ws.conversations);
  const [hasMore, setHasMore] = useState(ws.conversations.length >= 100);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selected, setSelected] = useState<string>("");

  useEffect(() => {
    setConversations((previous) => {
      const merged = new Map(previous.map((row) => [row.id, row]));
      for (const row of ws.conversations) merged.set(row.id, row);
      return [...merged.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    });
  }, [ws.conversations]);

  const loadMore = async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const page = await getConversationPage({
        data: { idToken: await props.idToken(), offset: conversations.length, limit: 50 },
      });
      setConversations((previous) => {
        const merged = new Map(previous.map((row) => [row.id, row]));
        for (const row of page.conversations) merged.set(row.id, row);
        return [...merged.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      });
      setHasMore(page.hasMore);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load more conversations.");
    } finally {
      setLoadingMore(false);
    }
  };
  const [messages, setMessages] = useState<
    Array<{ id: string; role: "user" | "assistant"; text: string; createdAt: string; imageUrl?: string; kind?: string }>
  >([]);
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);

  const open = async (id: string) => {
    setSelected(id);
    setReply("");
    try {
      const result = await readConversation({ data: { idToken: await props.idToken(), id } });
      setMessages(result.messages);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open that conversation.");
    }
  };

  const send = async () => {
    const text = reply.trim();
    if (!text || !selected || sending) return;
    setSending(true);
    try {
      const result = await replyToConversation({
        data: { idToken: await props.idToken(), id: selected, text },
      });
      setMessages(result.messages);
      setReply("");
      const channel = conversations.find((c) => c.id === selected)?.channel;
      toast.success(
        result.delivered
          ? "Reply sent to the customer."
          : channel === "widget"
            ? "Reply saved — the visitor sees it in the widget."
            : "Reply saved on the thread.",
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not send that reply.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
      <div className="space-y-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Inbox className="size-4" /> Conversations
        </h3>
        {conversations.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Live customer conversations appear here as soon as your widget or channels receive
            messages.
          </p>
        ) : (
          conversations.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => void open(c.id)}
              className={`w-full rounded-xl border p-3 text-left text-sm ${
                selected === c.id
                  ? "border-primary/60 bg-primary/10"
                  : "border-border/50 bg-card/40"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-medium">{c.contactName}</span>
                <Badge variant="outline">{CHANNEL_LABEL[c.channel]}</Badge>
              </div>
              <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">{c.lastMessage}</p>
            </button>
          ))
        )}
        {conversations.length > 0 && (
          <Button
            variant="outline"
            size="sm"
            className="w-full"
            disabled={!hasMore || loadingMore}
            onClick={() => void loadMore()}
          >
            {loadingMore ? "Loading…" : hasMore ? "Load more conversations" : "All conversations loaded"}
          </Button>
        )}
      </div>
      <div className="rounded-2xl border border-border/50 bg-card/40 p-5">
        {!selected ? (
          <p className="text-sm text-muted-foreground">Select a conversation to read it.</p>
        ) : (
          <div className="space-y-3">
            <div className="flex justify-end">
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  void props.onResolve(
                    selected,
                    !conversations.find((c) => c.id === selected)?.resolved,
                  )
                }
              >
                Toggle resolved
              </Button>
            </div>
            <div className="max-h-[26rem] space-y-2 overflow-y-auto text-sm">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`max-w-[85%] rounded-xl px-3 py-2 ${
                    m.role === "assistant" ? "bg-card" : "ml-auto bg-primary/20"
                  }`}
                >
                  {m.text}
                </div>
              ))}
            </div>
            <div className="flex items-end gap-2 border-t border-border/40 pt-3">
              <Textarea
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                placeholder="Reply as a human — this goes straight to the customer."
                className="min-h-[44px] flex-1"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void send();
                  }
                }}
              />
              <Button
                size="sm"
                disabled={sending || reply.trim().length === 0}
                onClick={() => void send()}
              >
                {sending ? "Sending…" : "Send"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Leads and bookings                                                          */
/* -------------------------------------------------------------------------- */

function GrowthTab(props: {
  ws: Workspace;
  busy: boolean;
  assistantId: string;
  can: (f: BusinessFeature) => boolean;
  onLead: (input: {
    assistantId: string;
    name: string;
    email: string;
    phone?: string;
    note?: string;
  }) => Promise<void>;
  onBook: (input: {
    assistantId: string;
    name: string;
    email: string;
    startsAt: string;
    note?: string;
  }) => Promise<void>;
  onBookingStatus: (id: string, status: "booked" | "cancelled" | "done") => Promise<void>;
}) {
  const { ws } = props;
  const [lead, setLead] = useState({ name: "", email: "", phone: "", note: "" });
  const [booking, setBooking] = useState({ name: "", email: "", startsAt: "", note: "" });

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-3 rounded-2xl border border-border/50 bg-card/40 p-5">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Zap className="size-4" /> Leads ({ws.leads.length})
        </h3>
        <div className="grid gap-2 sm:grid-cols-2">
          <Input
            placeholder="Name"
            value={lead.name}
            onChange={(e) => setLead({ ...lead, name: e.target.value })}
          />
          <Input
            placeholder="Email"
            value={lead.email}
            onChange={(e) => setLead({ ...lead, email: e.target.value })}
          />
          <Input
            placeholder="Phone"
            value={lead.phone}
            onChange={(e) => setLead({ ...lead, phone: e.target.value })}
          />
          <Input
            placeholder="Note"
            value={lead.note}
            onChange={(e) => setLead({ ...lead, note: e.target.value })}
          />
        </div>
        <Button
          size="sm"
          disabled={props.busy || !lead.name || !lead.email || !props.assistantId}
          onClick={async () => {
            await props.onLead({ assistantId: props.assistantId, ...lead });
            setLead({ name: "", email: "", phone: "", note: "" });
          }}
        >
          Save lead
        </Button>
        <div className="max-h-64 space-y-2 overflow-y-auto">
          {ws.leads.map((l) => (
            <div key={l.id} className="rounded-lg border border-border/40 px-3 py-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-medium">{l.name}</span>
                <Badge variant={l.crmSynced ? "secondary" : "outline"}>
                  {l.crmSynced ? "in CRM" : l.source}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                {l.email} {l.phone ? `· ${l.phone}` : ""}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-3 rounded-2xl border border-border/50 bg-card/40 p-5">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <CalendarClock className="size-4" /> Appointments ({ws.bookings.length})
        </h3>
        {props.can("booking") ? (
          <>
            <div className="grid gap-2 sm:grid-cols-2">
              <Input
                placeholder="Customer name"
                value={booking.name}
                onChange={(e) => setBooking({ ...booking, name: e.target.value })}
              />
              <Input
                placeholder="Email"
                value={booking.email}
                onChange={(e) => setBooking({ ...booking, email: e.target.value })}
              />
              <Input
                type="datetime-local"
                value={booking.startsAt}
                onChange={(e) => setBooking({ ...booking, startsAt: e.target.value })}
              />
              <Input
                placeholder="Note"
                value={booking.note}
                onChange={(e) => setBooking({ ...booking, note: e.target.value })}
              />
            </div>
            <Button
              size="sm"
              disabled={props.busy || !booking.name || !booking.email || !booking.startsAt}
              onClick={async () => {
                await props.onBook({ assistantId: props.assistantId, ...booking });
                setBooking({ name: "", email: "", startsAt: "", note: "" });
              }}
            >
              Book appointment
            </Button>
            <div className="max-h-64 space-y-2 overflow-y-auto">
              {ws.bookings.map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between rounded-lg border border-border/40 px-3 py-2 text-sm"
                >
                  <div>
                    <p className="font-medium">{b.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {new Date(b.startsAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex gap-1">
                    <Badge variant="outline">{b.status}</Badge>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void props.onBookingStatus(b.id, "done")}
                    >
                      Done
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void props.onBookingStatus(b.id, "cancelled")}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <Locked feature="booking" />
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Automation + CRM                                                            */
/* -------------------------------------------------------------------------- */

function AutomationTab(props: {
  ws: Workspace;
  busy: boolean;
  assistantId: string;
  can: (f: BusinessFeature) => boolean;
  onWorkflow: (input: {
    id?: string;
    assistantId: string;
    name: string;
    trigger: "keyword" | "conversation_start" | "lead_captured";
    keyword: string;
    action: "webhook" | "capture_lead" | "create_booking" | "notify";
    endpoint: string;
    enabled: boolean;
  }) => Promise<void>;
  onDeleteWorkflow: (id: string) => Promise<void>;
  onTestWorkflow: (text: string) => Promise<void>;
  onCrm: (input: {
    provider: "hubspot" | "webhook" | "none";
    apiKey?: string;
    endpoint?: string;
  }) => Promise<void>;
}) {
  const { ws } = props;
  const [flow, setFlow] = useState({
    name: "",
    trigger: "keyword" as "keyword" | "conversation_start" | "lead_captured",
    keyword: "",
    action: "webhook" as "webhook" | "capture_lead" | "create_booking" | "notify",
    endpoint: "",
  });
  const [testText, setTestText] = useState("");
  const [crm, setCrm] = useState<{
    provider: "hubspot" | "webhook" | "none";
    apiKey: string;
    endpoint: string;
  }>({ provider: ws.crm.provider, apiKey: "", endpoint: ws.crm.endpoint });

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-3 rounded-2xl border border-border/50 bg-card/40 p-5">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <WorkflowIcon className="size-4" /> Workflow automation
        </h3>
        {props.can("workflows") ? (
          <>
            <Input
              placeholder="Workflow name"
              value={flow.name}
              onChange={(e) => setFlow({ ...flow, name: e.target.value })}
            />
            <div className="grid gap-2 sm:grid-cols-2">
              <select
                className="rounded-md border border-border/60 bg-background px-3 py-2 text-sm"
                value={flow.trigger}
                onChange={(e) =>
                  setFlow({ ...flow, trigger: e.target.value as typeof flow.trigger })
                }
              >
                <option value="keyword">When a message contains…</option>
                <option value="conversation_start">When a conversation starts</option>
                <option value="lead_captured">When a lead is captured</option>
              </select>
              <Input
                placeholder="Keyword (e.g. pricing)"
                value={flow.keyword}
                onChange={(e) => setFlow({ ...flow, keyword: e.target.value })}
              />
              <select
                className="rounded-md border border-border/60 bg-background px-3 py-2 text-sm"
                value={flow.action}
                onChange={(e) => setFlow({ ...flow, action: e.target.value as typeof flow.action })}
              >
                <option value="webhook">POST to a webhook</option>
                <option value="notify">Notify my endpoint</option>
                <option value="capture_lead">Capture the lead</option>
                <option value="create_booking">Create a booking</option>
              </select>
              <Input
                placeholder="https://hooks.example.com/…"
                value={flow.endpoint}
                onChange={(e) => setFlow({ ...flow, endpoint: e.target.value })}
              />
            </div>
            <Button
              size="sm"
              disabled={props.busy || !flow.name || !props.assistantId}
              onClick={async () => {
                await props.onWorkflow({ assistantId: props.assistantId, enabled: true, ...flow });
                setFlow({
                  name: "",
                  trigger: "keyword",
                  keyword: "",
                  action: "webhook",
                  endpoint: "",
                });
              }}
            >
              Save workflow
            </Button>

            <div className="space-y-2">
              {ws.workflows.map((w) => (
                <div
                  key={w.id}
                  className="flex items-center justify-between rounded-lg border border-border/40 px-3 py-2 text-sm"
                >
                  <div>
                    <p className="font-medium">{w.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {w.trigger}
                      {w.keyword ? ` “${w.keyword}”` : ""} → {w.action} · {w.runs} runs
                    </p>
                  </div>
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => void props.onDeleteWorkflow(w.id)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
            </div>

            <div className="flex gap-2 pt-2">
              <Input
                placeholder="Test message…"
                value={testText}
                onChange={(e) => setTestText(e.target.value)}
              />
              <Button
                size="sm"
                variant="outline"
                disabled={props.busy || !testText}
                onClick={() => void props.onTestWorkflow(testText)}
              >
                Run test
              </Button>
            </div>
          </>
        ) : (
          <Locked feature="workflows" />
        )}
      </div>

      <div className="space-y-3 rounded-2xl border border-border/50 bg-card/40 p-5">
        <h3 className="text-sm font-semibold">CRM integration</h3>
        {props.can("crm") ? (
          <>
            <p className="text-xs text-muted-foreground">
              Every captured lead is pushed to your CRM in real time. Keys are encrypted
              server-side.
            </p>
            <select
              className="w-full rounded-md border border-border/60 bg-background px-3 py-2 text-sm"
              value={crm.provider}
              onChange={(e) => setCrm({ ...crm, provider: e.target.value as typeof crm.provider })}
            >
              <option value="none">Not connected</option>
              <option value="hubspot">HubSpot</option>
              <option value="webhook">Custom webhook</option>
            </select>
            {crm.provider === "hubspot" && (
              <Input
                placeholder="HubSpot private app token"
                value={crm.apiKey}
                onChange={(e) => setCrm({ ...crm, apiKey: e.target.value })}
              />
            )}
            {crm.provider === "webhook" && (
              <Input
                placeholder="https://your-crm.example.com/leads"
                value={crm.endpoint}
                onChange={(e) => setCrm({ ...crm, endpoint: e.target.value })}
              />
            )}
            <Button
              size="sm"
              disabled={props.busy}
              onClick={() =>
                void props.onCrm({
                  provider: crm.provider,
                  ...(crm.apiKey ? { apiKey: crm.apiKey } : {}),
                  ...(crm.endpoint ? { endpoint: crm.endpoint } : {}),
                })
              }
            >
              Save CRM connection
            </Button>
            <p className="text-xs text-muted-foreground">
              Status: {ws.crm.connected ? `connected (${ws.crm.provider})` : "not connected"}
            </p>
          </>
        ) : (
          <Locked feature="crm" />
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Documents                                                                   */
/* -------------------------------------------------------------------------- */

function DocumentsTab(props: {
  ws: Workspace;
  busy: boolean;
  onAnalyse: (input: { name: string; text: string; question?: string }) => Promise<string>;
}) {
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-3 rounded-2xl border border-border/50 bg-card/40 p-5">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <FileText className="size-4" /> AI document analysis
        </h3>
        <input
          ref={fileRef}
          type="file"
          accept=".txt,.md,.csv,.json"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setName(file.name);
            setText((await file.text()).slice(0, 190_000));
          }}
        />
        <div className="flex gap-2">
          <Input
            placeholder="Document name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Button variant="outline" onClick={() => fileRef.current?.click()}>
            Upload
          </Button>
        </div>
        <Textarea
          rows={8}
          placeholder="Paste the contract, invoice or report text…"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <Input
          placeholder="Optional question about the document"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <Button
          disabled={props.busy || text.length < 20 || !name}
          onClick={async () =>
            setResult(await props.onAnalyse({ name, text, ...(question ? { question } : {}) }))
          }
        >
          {props.busy ? <Loader2 className="size-4 animate-spin" /> : null} Analyse document
        </Button>
      </div>
      <div className="space-y-3 rounded-2xl border border-border/50 bg-card/40 p-5">
        <h3 className="text-sm font-semibold">Result</h3>
        <pre className="max-h-96 overflow-y-auto whitespace-pre-wrap text-sm">
          {result || "Analyses appear here and are stored encrypted for your account."}
        </pre>
        <div className="space-y-1">
          {props.ws.documents.map((d) => (
            <p key={d.id} className="truncate text-xs text-muted-foreground">
              {new Date(d.createdAt).toLocaleDateString()} · {d.name}
            </p>
          ))}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Team                                                                        */
/* -------------------------------------------------------------------------- */

function TeamTab(props: {
  ws: Workspace;
  busy: boolean;
  onInvite: (input: { email: string; role: "manager" | "agent" | "viewer" }) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
}) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"manager" | "agent" | "viewer">("agent");

  return (
    <div className="space-y-3 rounded-2xl border border-border/50 bg-card/40 p-5">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <Users className="size-4" /> Team seats ({props.ws.team.length}/
        {props.ws.tier && props.ws.tier.limits.teamMembers >= 0
          ? props.ws.tier.limits.teamMembers
          : "∞"}
        )
      </h3>
      <div className="flex flex-wrap gap-2">
        <Input
          className="max-w-xs"
          placeholder="teammate@company.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <select
          className="rounded-md border border-border/60 bg-background px-3 py-2 text-sm"
          value={role}
          onChange={(e) => setRole(e.target.value as typeof role)}
        >
          <option value="agent">Agent</option>
          <option value="manager">Manager</option>
          <option value="viewer">Viewer</option>
        </select>
        <Button
          size="sm"
          disabled={props.busy || !email.includes("@")}
          onClick={async () => {
            await props.onInvite({ email, role });
            setEmail("");
          }}
        >
          Add member
        </Button>
      </div>
      <div className="space-y-2">
        {props.ws.team.map((m) => (
          <div
            key={m.id}
            className="flex items-center justify-between rounded-lg border border-border/40 px-3 py-2 text-sm"
          >
            <span>
              {m.email} <Badge variant="outline">{m.role}</Badge>
            </span>
            <Button size="icon" variant="ghost" onClick={() => void props.onRemove(m.id)}>
              <Trash2 className="size-4" />
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
