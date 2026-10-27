import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Layout } from "@/components/Layout";
import { Section } from "@/components/sections/Section";
import { RequireAuth } from "@/components/RequireAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/lib/auth-context";
import { getFirebaseAuth } from "@/lib/firebase";
import { updateMyProfile } from "@/lib/account.functions";
import { APP_VERSION } from "@/components/AppMenu";
import { VoicePicker } from "@/components/voice/VoicePicker";
import { SubscriptionsPanel } from "@/components/settings/SubscriptionsPanel";
import { MemoryPanel } from "@/components/settings/MemoryPanel";
import { DeviceActivityPanel } from "@/components/settings/DeviceActivityPanel";
import { AppearancePanel } from "@/components/settings/AppearancePanel";
import { FileBoxPanel } from "@/components/settings/FileBoxPanel";
import { ConnectorsPanel } from "@/components/settings/ConnectorsPanel";

import { LatencyPanel } from "@/components/voice/LatencyPanel";


import {
  floatingCapability,
  promptInstall,
  setFloatingEnabled,
  subscribeFloating,
  watchInstallability,
} from "@/lib/floating-mode";
import { DEFAULT_VOICE_ID, voiceById } from "@/lib/voices";
import { readLocalVoice, writeLocalVoice } from "@/lib/voice-preference";
import {
  RESPONSE_SPEEDS,
  RESPONSE_STYLES,
  VOICE_LANGUAGES,
  resolveVoiceSettings,
  writeLocalVoiceSettings,
  type ResponseSpeed,
  type ResponseStyle,
  type VoiceSettings,
} from "@/lib/voice-settings";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { name: "robots", content: "noindex, nofollow" },
      { title: "Settings — BQ Sqwad AI" },
      {
        name: "description",
        content:
          "Manage your BQ Sqwad AI profile, voice, camera, memory, privacy and data controls in one place.",
      },
      { property: "og:title", content: "Settings — BQ Sqwad AI" },
      { property: "og:description", content: "Profile, voice, memory, privacy and data controls." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SettingsPage,
});

const LOCAL_KEYS = {
  voice: "bq.settings.voice",
  autoListen: "bq.settings.autoListen",
  notifications: "bq.settings.notifications",
};

const PERSONAL_RESPONSE_STYLES = ["Balanced", "Friendly", "Concise", "Professional", "Creative", "Tutor"] as const;
type PersonalResponseStyle = (typeof PERSONAL_RESPONSE_STYLES)[number];

function normalizePersonalResponseStyle(value: unknown): PersonalResponseStyle {
  return PERSONAL_RESPONSE_STYLES.find((style) => style === value) ?? "Balanced";
}

function SettingsPage() {
  return (
    <Layout>
      <RequireAuth>
        <SettingsContent />
      </RequireAuth>
    </Layout>
  );
}

function SettingsContent() {
  const { user, profile, refreshProfile, signOut } = useAuth();
  const [fullName, setFullName] = useState("");
  const [aboutMe, setAboutMe] = useState("");
  const [interests, setInterests] = useState("");
  const [goals, setGoals] = useState("");
  const [personalPreferences, setPersonalPreferences] = useState("");
  const [aiInstructions, setAiInstructions] = useState("");
  const [responseStyle, setResponseStyle] = useState<PersonalResponseStyle>("Balanced");
  const [memory, setMemory] = useState(false);
  const [voice, setVoice] = useState(true);
  const [autoListen, setAutoListen] = useState(true);
  const [notifications, setNotifications] = useState(true);
  const [improveAi, setImproveAi] = useState(false);
  const [voiceId, setVoiceId] = useState(DEFAULT_VOICE_ID);
  const [voicePrefs, setVoicePrefs] = useState<VoiceSettings | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setFullName(profile?.fullName ?? "");
    const personal = ((profile as unknown as Record<string, unknown> | null)?.personalInformation || {}) as Record<string, unknown>;
    setAboutMe(typeof personal.aboutMe === "string" ? personal.aboutMe : "");
    setInterests(typeof personal.interests === "string" ? personal.interests : "");
    setGoals(typeof personal.goals === "string" ? personal.goals : "");
    setPersonalPreferences(typeof personal.preferences === "string" ? personal.preferences : "");
    setAiInstructions(typeof personal.instructions === "string" ? personal.instructions : "");
    setResponseStyle(normalizePersonalResponseStyle(personal.responseStyle));
    setMemory(profile?.memoryEnabled === true);
    setImproveAi(profile?.improveAiEnabled === true);
    // The account voice wins; new accounts inherit whatever this device used.
    setVoiceId(voiceById(profile?.voiceId)?.id ?? readLocalVoice());
    // One authoritative voice configuration: the account wins, this device is
    // the fallback, and both are kept in sync.
    setVoicePrefs(resolveVoiceSettings(profile as Record<string, unknown> | null));
  }, [profile]);

  useEffect(() => {
    setVoice(localStorage.getItem(LOCAL_KEYS.voice) !== "off");
    setAutoListen(localStorage.getItem(LOCAL_KEYS.autoListen) !== "off");
    setNotifications(localStorage.getItem(LOCAL_KEYS.notifications) !== "off");
  }, []);

  const setLocal = (key: string, value: boolean) => localStorage.setItem(key, value ? "on" : "off");

  /** Voice choice is stored on the profile so it follows the user everywhere. */
  const chooseVoice = (next: string) => {
    setVoiceId(next);
    writeLocalVoice(next);
    if (getFirebaseAuth().currentUser) void save({ voiceId: next });
  };

  /** Voice engine preferences follow the account across every device. */
  const changeVoicePrefs = (patch: Partial<VoiceSettings>) => {
    setVoicePrefs((prev) => ({ ...(prev ?? resolveVoiceSettings(null)), ...patch }));
    writeLocalVoiceSettings(patch);
    if (!getFirebaseAuth().currentUser) return;
    void save({
      ...(patch.language !== undefined ? { voiceLanguage: patch.language } : {}),
      ...(patch.style !== undefined ? { voiceStyle: patch.style } : {}),
      ...(patch.speed !== undefined ? { voiceSpeed: patch.speed } : {}),
      ...(patch.captions !== undefined ? { voiceCaptions: patch.captions } : {}),
      ...(patch.fastMode !== undefined ? { voiceFastMode: patch.fastMode } : {}),
      ...(patch.floating !== undefined ? { voiceFloating: patch.floating } : {}),
    });
  };

  const save = async (patch: {
    fullName?: string;
    memoryEnabled?: boolean;
    improveAiEnabled?: boolean;
    voiceId?: string;
    voiceLanguage?: string;
    voiceStyle?: ResponseStyle;
    voiceSpeed?: ResponseSpeed;
    voiceCaptions?: boolean;
    voiceFastMode?: boolean;
    voiceFloating?: boolean;
    personalInformation?: {
      aboutMe?: string;
      interests?: string;
      goals?: string;
      preferences?: string;
      instructions?: string;
      responseStyle?: PersonalResponseStyle;
    };
  }) => {
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    setSaving(true);
    try {
      const idToken = await current.getIdToken();
      await updateMyProfile({ data: { idToken, ...patch } });
      await refreshProfile();
      toast.success("Settings saved.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save settings.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <section className="relative overflow-hidden border-b border-border/60 bg-gradient-to-br from-primary/10 via-background to-background">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl">
              <p className="mb-3 text-xs font-bold uppercase tracking-[0.24em] text-primary">BQ Sqwad Technologies · Account centre</p>
              <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-5xl">Settings & preferences</h1>
              <p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground sm:text-base">Your account, AI behaviour, voice, privacy and appearance — thoughtfully organised in one place.</p>
            </div>
            <div className="flex items-center gap-3 rounded-2xl border border-border/70 bg-card/80 px-4 py-3 shadow-sm backdrop-blur">
              <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-sm font-bold text-primary">{(profile?.fullName || user?.email || "BQ").trim().charAt(0).toUpperCase()}</span>
              <span className="min-w-0"><span className="block text-sm font-semibold text-foreground">{profile?.fullName || "Your account"}</span><span className="block max-w-56 truncate text-xs text-muted-foreground">{profile?.email ?? user?.email ?? "Account preferences"}</span></span>
            </div>
          </div>
          <div className="mt-7 flex flex-wrap gap-2 text-xs font-medium text-muted-foreground">
            <span className="rounded-full border border-border/70 bg-card/70 px-3 py-1.5">Account & security</span>
            <span className="rounded-full border border-border/70 bg-card/70 px-3 py-1.5">Voice & AI</span>
            <span className="rounded-full border border-border/70 bg-card/70 px-3 py-1.5">Memory & privacy</span>
            <span className="rounded-full border border-border/70 bg-card/70 px-3 py-1.5">Appearance</span>
          </div>
        </div>
      </section>
      <Section className="pt-7 pb-16 sm:pt-10">
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="panel space-y-6 rounded-3xl border border-border/70 bg-card/75 p-5 shadow-[0_18px_55px_-38px_rgba(0,0,0,0.65)] backdrop-blur-xl transition-colors hover:border-primary/35 sm:p-7">
            <h2 className="text-2xl font-semibold tracking-tight text-foreground mb-2">Profile</h2>
            <div className="space-y-6">
              <div className="space-y-3">
                <Label htmlFor="sname" className="text-xl font-bold text-white tracking-tight">Display Name</Label>
                <Input id="sname" value={fullName} onChange={(e) => setFullName(e.target.value)} className="text-xl h-14 px-5" />
                <p className="text-base text-muted-foreground">The name BQ Sqwad AI will use to address you.</p>
              </div>
              <div className="space-y-3">
                <Label className="text-xl font-bold text-white tracking-tight">Email</Label>
                <Input value={profile?.email ?? user?.email ?? ""} readOnly disabled className="text-xl h-14 px-5 bg-muted/20" />
                <p className="text-base text-muted-foreground">Your registered account email address.</p>
              </div>
              <div className="space-y-3">
                <Label className="text-xl font-bold text-white tracking-tight">User ID</Label>
                <div className="flex gap-2">
                  <Input value={profile?.userId ?? "—"} readOnly disabled className="text-xl h-14 px-5 bg-muted/20 flex-1" />
                  <Button
                    variant="silver"
                    aria-label="Copy your User ID"
                    className="h-14 px-6"
                    disabled={!profile?.userId}
                    onClick={async () => {
                      if (!profile?.userId) return;
                      await navigator.clipboard.writeText(profile.userId);
                      toast.success("User ID copied.");
                    }}
                  >
                    <Copy className="size-6" />
                  </Button>
                </div>
                <p className="text-base text-muted-foreground">A permanent identifier for strict account data isolation.</p>
              </div>
            </div>
            <Button
              variant="hero"
              className="w-full sm:w-auto h-14 px-10 text-lg font-bold"
              onClick={() => void save({ fullName: fullName.trim() })}
              disabled={saving}
            >
              {saving && <Loader2 className="mr-2 size-6 animate-spin" />}
              Save Changes
            </Button>
          </div>


          <div className="panel space-y-5 rounded-3xl border border-border/70 bg-card/75 p-5 shadow-sm sm:p-7">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight text-foreground">Personal information for your AI</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Add only what you want BQ Sqwad AI to know about you. This profile is saved to your account and can follow you between the website and Android app. It personalizes responses and is not automatically submitted for AI training. You can edit or clear it at any time.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="personal-about">About me</Label>
                <textarea id="personal-about" value={aboutMe} onChange={(e) => setAboutMe(e.target.value)} maxLength={2000} rows={4} placeholder="A short introduction, your background, or what you do…" className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="personal-interests">Interests</Label>
                <textarea id="personal-interests" value={interests} onChange={(e) => setInterests(e.target.value)} maxLength={1200} rows={4} placeholder="Topics, hobbies, and subjects you enjoy…" className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="personal-goals">Goals</Label>
                <textarea id="personal-goals" value={goals} onChange={(e) => setGoals(e.target.value)} maxLength={1200} rows={3} placeholder="What you are learning or working toward…" className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="personal-preferences">How you prefer AI to help</Label>
                <textarea id="personal-preferences" value={personalPreferences} onChange={(e) => setPersonalPreferences(e.target.value)} maxLength={1200} rows={3} placeholder="Preferred tone, detail level, or learning style…" className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="personal-response-style">Preferred AI response style</Label>
                <select id="personal-response-style" value={responseStyle} onChange={(e) => setResponseStyle(normalizePersonalResponseStyle(e.target.value))} className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm">
                  {PERSONAL_RESPONSE_STYLES.map((style) => <option key={style} value={style}>{style}</option>)}
                </select>
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="personal-instructions">Important context or instructions (optional)</Label>
                <textarea id="personal-instructions" value={aiInstructions} onChange={(e) => setAiInstructions(e.target.value)} maxLength={1200} rows={3} placeholder="Things you want the assistant to keep in mind…" className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm" />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="hero"
                className="h-12 px-7"
                disabled={saving}
                onClick={() => void save({ personalInformation: {
                  aboutMe: aboutMe.trim(),
                  interests: interests.trim(),
                  goals: goals.trim(),
                  preferences: personalPreferences.trim(),
                  instructions: aiInstructions.trim(),
                  responseStyle,
                } })}
              >
                {saving && <Loader2 className="mr-2 size-5 animate-spin" />}
                Save personal information
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-12 px-5"
                disabled={saving}
                onClick={() => {
                  setAboutMe(""); setInterests(""); setGoals(""); setPersonalPreferences(""); setAiInstructions(""); setResponseStyle("Balanced");
                  void save({ personalInformation: { aboutMe: "", interests: "", goals: "", preferences: "", instructions: "", responseStyle: "Balanced" } });
                }}
              >
                Clear saved information
              </Button>
            </div>
          </div>

          <div className="panel space-y-6 rounded-3xl border border-border/70 bg-card/75 p-5 shadow-[0_18px_55px_-38px_rgba(0,0,0,0.65)] backdrop-blur-xl transition-colors hover:border-primary/35 sm:p-7">
            <h2 className="text-2xl font-semibold tracking-tight text-foreground mb-2">Voice, camera & microphone</h2>
            <div className="space-y-4">
              <Row
                label={<span className="text-xl font-bold text-white">Spoken replies (text-to-speech)</span>}
                hint={<span className="text-base text-muted-foreground font-medium">The assistant reads answers out loud.</span>}
                checked={voice}
                onChange={(v) => {
                  setVoice(v);
                  setLocal(LOCAL_KEYS.voice, v);
                }}
              />
              <Row
                label="Continuous listening"
                hint="Keep the microphone open during live camera and voice sessions."
                checked={autoListen}
                onChange={(v) => {
                  setAutoListen(v);
                  setLocal(LOCAL_KEYS.autoListen, v);
                }}
              />
              <Row
                label="Notifications"
                hint="Announcements and credit alerts inside the app."
                checked={notifications}
                onChange={(v) => {
                  setNotifications(v);
                  setLocal(LOCAL_KEYS.notifications, v);
                }}
              />
            </div>
            <div className="flex flex-wrap gap-4 pt-2">
              <Button asChild variant="silver" size="xl" className="h-12 px-8 flex-1 sm:flex-none">
                <Link to="/camera">Live camera</Link>
              </Button>
              <Button asChild variant="silver" size="xl" className="h-12 px-8 flex-1 sm:flex-none">
                <Link to="/voice">Live voice</Link>
              </Button>

            </div>
          </div>


          <div className="panel space-y-7 rounded-3xl border border-border/70 bg-card/75 p-5 shadow-[0_18px_55px_-38px_rgba(0,0,0,0.65)] backdrop-blur-xl transition-colors hover:border-primary/35 lg:col-span-2 sm:p-7">
            <div className="space-y-2">
              <h2 className="text-2xl font-semibold tracking-tight text-foreground">AI Voice Settings</h2>
              <p className="text-lg text-muted-foreground leading-relaxed">
                Pick the voice BQ Sqwad AI speaks with in Live Voice, Live Camera and the Audio
                Translator. Every voice is included on every plan — free accounts too. Tap play to
                hear a preview.
              </p>
            </div>
            <VoicePicker value={voiceId} onChange={chooseVoice} lang="en" />

            {voicePrefs && (
              <div className="grid gap-6 sm:grid-cols-3">
                <div className="space-y-3">
                  <Label className="text-sm font-black uppercase tracking-[0.2em] text-white/60">Spoken language</Label>

                  <select
                    value={voicePrefs.language}
                    onChange={(event) => changeVoicePrefs({ language: event.target.value })}
                    className="h-12 w-full rounded-lg border border-border/60 bg-background/70 px-4 py-2 text-lg text-foreground"
                  >

                    {VOICE_LANGUAGES.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-3">
                  <Label className="text-sm font-black uppercase tracking-[0.2em] text-white/60">Reply style</Label>

                  <select
                    value={voicePrefs.style}
                    onChange={(event) =>
                      changeVoicePrefs({ style: event.target.value as ResponseStyle })
                    }
                    className="h-12 w-full rounded-lg border border-border/60 bg-background/70 px-4 py-2 text-lg text-foreground"
                  >

                    {RESPONSE_STYLES.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-3">
                  <Label className="text-sm font-black uppercase tracking-[0.2em] text-white/60">Speaking speed</Label>

                  <select
                    value={voicePrefs.speed}
                    onChange={(event) =>
                      changeVoicePrefs({ speed: event.target.value as ResponseSpeed })
                    }
                    className="h-12 w-full rounded-lg border border-border/60 bg-background/70 px-4 py-2 text-lg text-foreground"
                  >

                    {RESPONSE_SPEEDS.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

            )}
            <div className="pt-2">
              <LatencyPanel />
            </div>

            {voicePrefs && (
              <label className="mt-6 flex items-center gap-4 py-2">
                <input
                  type="checkbox"
                  className="size-6 rounded border-gray-300 text-primary focus:ring-primary"

                  checked={voicePrefs.captions}
                  onChange={(event) => changeVoicePrefs({ captions: event.target.checked })}
                />
                <span className="text-lg font-bold text-white">Show live captions of what the assistant says</span>
              </label>
            )}
            {voicePrefs && (
              <div className="mt-6 grid gap-6 sm:grid-cols-2">
                <Row
                  label="Fast Response Mode"
                  hint="The assistant answers the moment you stop speaking and starts talking on its first words instead of waiting for the full reply. Recommended."
                  checked={voicePrefs.fastMode}
                  onChange={(v) => changeVoicePrefs({ fastMode: v })}
                />
                <FloatingRow
                  enabled={voicePrefs.floating}
                  onChange={(v) => {
                    setFloatingEnabled(v);
                    changeVoicePrefs({ floating: v });
                  }}
                />
              </div>
            )}
            <div className="pt-2">
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed pt-2">
              Speaking another language? Your chosen voice does its best in that language, and new
              accounts start with the closest native-sounding voice automatically.
            </p>


            <LatencyPanel />
          </div>

          <div className="panel space-y-6 rounded-3xl border border-border/70 bg-card/75 p-5 shadow-[0_18px_55px_-38px_rgba(0,0,0,0.65)] backdrop-blur-xl transition-colors hover:border-primary/35 sm:p-7">
            <h2 className="text-2xl font-semibold tracking-tight text-foreground">Memory & Chat History</h2>
            <div className="space-y-6">
              <Row
                label="Personalized Memory"
                hint="Let BQ Sqwad AI remember facts you approve so answers feel personal."
                checked={memory}
                onChange={(v) => {
                  setMemory(v);
                  void save({ memoryEnabled: v });
                }}
              />

              <div className="flex flex-wrap gap-4 pt-4">
                <Button asChild variant="silver" size="xl" className="h-14 px-8 text-lg">
                  <Link to="/chat">Open Chat History</Link>
                </Button>

                <Button
                  variant="ghost"
                  size="xl"
                  className="h-14 px-8 text-lg"
                  onClick={() => {
                    localStorage.removeItem("bq.chat.cache");
                    toast.success("Local chat cache cleared.");
                  }}
                >
                  Clear Local Cache
                </Button>
              </div>
            </div>
          </div>
          
          <div className="panel space-y-6 rounded-3xl border border-border/70 bg-card/75 p-5 shadow-[0_18px_55px_-38px_rgba(0,0,0,0.65)] backdrop-blur-xl transition-colors hover:border-primary/35 sm:p-7">
            <h2 className="text-2xl font-semibold tracking-tight text-foreground">Privacy & Data</h2>
            <div className="space-y-6">
              <Row
                label="Improve BQ Sqwad AI"
                hint="Help improve future AI responses by allowing eligible, privacy-filtered conversation data to be used for AI improvement. Personally identifying information is redacted before processing."
                checked={improveAi}
                onChange={(v) => {
                  setImproveAi(v);
                  void save({ improveAiEnabled: v });
                }}
              />
              <p className="text-sm text-muted-foreground leading-relaxed">
                When enabled, your eligible conversations enter an intermediate pipeline where names, emails, and sensitive data are redacted before anonymized data is used for model improvement. You can request deletion of contributed data by contacting support.
              </p>
            </div>
          </div>

          <div className="lg:col-span-2">
            <section className="panel space-y-8 p-8">
              <div className="space-y-2">
                <h2 className="text-3xl font-bold tracking-tight">Appearance &amp; Theme</h2>
                <p className="text-sm text-muted-foreground leading-relaxed">Customize your BQ Sqwad AI experience with themes and wallpapers.</p>
              </div>

              <AppearancePanel />
            </section>
          </div>

          <div className="lg:col-span-2">

            <MemoryPanel enabled={memory} />
          </div>

          <div className="lg:col-span-2">
            <DeviceActivityPanel />
          </div>

          <div className="lg:col-span-2">
            <SubscriptionsPanel />
          </div>

          <div className="lg:col-span-2">
            <FileBoxPanel />
          </div>

          <div className="panel space-y-6 rounded-3xl border border-border/70 bg-card/75 p-5 shadow-[0_18px_55px_-38px_rgba(0,0,0,0.65)] backdrop-blur-xl transition-colors hover:border-primary/35 sm:p-7">
            <h2 className="text-2xl font-semibold tracking-tight text-foreground">Support & Information</h2>
            <p className="text-lg text-muted-foreground leading-relaxed">
              Access product information, features, and professional support options.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button asChild variant="silver" size="xl" className="flex-1 min-w-[180px]">
                <Link to="/about">About</Link>
              </Button>
              <Button asChild variant="silver" size="xl" className="flex-1 min-w-[180px]">
                <Link to="/features">Features</Link>
              </Button>
              <Button asChild variant="silver" size="xl" className="flex-1 min-w-[180px]">
                <Link to="/products">Product Hub</Link>
              </Button>
              <Button asChild variant="silver" size="xl" className="flex-1 min-w-[180px]">
                <Link to="/pricing">Pricing</Link>
              </Button>
              <Button asChild variant="silver" size="xl" className="flex-1 min-w-[180px]">
                <Link to="/credits">Credits</Link>
              </Button>
              <Button asChild variant="silver" size="xl" className="flex-1 min-w-[180px]">
                <Link to="/receipts">Receipts</Link>
              </Button>
              <Button asChild variant="silver" size="xl" className="flex-1 min-w-[180px]">
                <Link to="/contact">Support</Link>
              </Button>
            </div>

            <p className="text-xs text-muted-foreground">
              Support:{" "}
              <a href="mailto:hello@bqsqwadai.com" className="text-primary hover:underline">
                hello@bqsqwadai.com
              </a>{" "}
              · © {new Date().getFullYear()} BQ Sqwad Technologies. All rights reserved.
            </p>
          </div>

          <div className="panel space-y-6 rounded-3xl border border-border/70 bg-card/75 p-5 shadow-[0_18px_55px_-38px_rgba(0,0,0,0.65)] backdrop-blur-xl transition-colors hover:border-primary/35 sm:p-7">
            <h2 className="text-2xl font-bold tracking-tight">Privacy, data &amp; account</h2>
            <div className="flex flex-wrap gap-3">
              <Button asChild variant="silver" size="xl" className="flex-1 min-w-[180px]">
                <Link to="/privacy-policy">Privacy policy</Link>
              </Button>
              <Button asChild variant="silver" size="xl" className="flex-1 min-w-[180px]">
                <Link to="/terms">Terms of service</Link>
              </Button>

              <Button
                variant="silver"
                size="sm"
                onClick={() => {
                  const blob = new Blob(
                    [JSON.stringify({ profile, exportedAt: new Date().toISOString() }, null, 2)],
                    { type: "application/json" },
                  );
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = "bq-sqwad-ai-account.json";
                  a.click();
                  URL.revokeObjectURL(url);
                }}
              >
                Export data
              </Button>
              <Button asChild variant="silver" size="xl" className="flex-1 min-w-[180px]">
                <Link to="/contact">Support</Link>
              </Button>
            </div>

            <p className="text-sm text-muted-foreground pt-4">
              Version {APP_VERSION} · BQ Sqwad Technologies
            </p>
            {user && !user.isAnonymous && (
              <div className="flex flex-wrap gap-3">
                <Button variant="ghost" size="xl" onClick={() => void signOut()} className="h-12 px-6">
                  Sign out
                </Button>
              </div>
            )}
          </div>

        </div>
      </Section>
      <Section className="pt-0 pb-16">
        <ConnectorsPanel />
      </Section>
    </>
  );
}

function Row({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string | React.ReactNode;
  hint: string | React.ReactNode;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-start justify-between gap-6 py-4 cursor-pointer hover:bg-white/5 px-3 rounded-2xl transition-colors">
      <div className="space-y-1">
        <div className="text-2xl font-black leading-tight text-white">{label}</div>
        <div className="text-lg text-white/80 leading-relaxed font-medium">{hint}</div>
      </div>
      <Switch 
        checked={checked} 
        onCheckedChange={onChange} 
        aria-label={typeof label === 'string' ? label : undefined} 
        className="scale-125 mt-1" 
      />
    </label>
  );
}

/**
 * Floating assistant opt-in. It states plainly what this platform can do, and
 * offers installing the app where that unlocks the fuller experience.
 */
function FloatingRow({
  enabled,
  onChange,
}: {
  enabled: boolean;
  onChange: (next: boolean) => void;
}) {
  const [capability, setCapability] = useState(() => floatingCapability());

  useEffect(() => {
    const stopWatching = watchInstallability();
    const unsubscribe = subscribeFloating(() => setCapability(floatingCapability()));
    setCapability(floatingCapability());
    return () => {
      stopWatching();
      unsubscribe();
    };
  }, []);

  return (
    <div className="space-y-2">
      <Row
        label="Floating assistant"
        hint="Shrink a live voice or camera session into a small movable orb so it keeps listening while you use the rest of the app."
        checked={enabled}
        onChange={onChange}
      />
      <p className="text-[11px] text-muted-foreground">{capability.explanation}</p>
      {capability.installable && !capability.installed && (
        <Button variant="silver" size="sm" onClick={() => void promptInstall()}>
          Install BQ Sqwad AI
        </Button>
      )}
    </div>
  );
}
