import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Layout, PageHeader } from "@/components/Layout";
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
  const [memory, setMemory] = useState(false);
  const [voice, setVoice] = useState(true);
  const [autoListen, setAutoListen] = useState(true);
  const [notifications, setNotifications] = useState(true);
  const [voiceId, setVoiceId] = useState(DEFAULT_VOICE_ID);
  const [voicePrefs, setVoicePrefs] = useState<VoiceSettings | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setFullName(profile?.fullName ?? "");
    setMemory(profile?.memoryEnabled === true);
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
    voiceId?: string;
    voiceLanguage?: string;
    voiceStyle?: ResponseStyle;
    voiceSpeed?: ResponseSpeed;
    voiceCaptions?: boolean;
    voiceFastMode?: boolean;
    voiceFloating?: boolean;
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
      <PageHeader
        eyebrow="Settings"
        title="Your preferences"
        description="Profile, voice, memory, privacy and data — all in one place."
      />
      <Section className="pt-10 pb-16">
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="panel space-y-5 p-6">
            <h2 className="text-sm font-semibold">Profile</h2>
            <div className="space-y-2">
              <Label htmlFor="sname">Display name</Label>
              <Input id="sname" value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Email</Label>
              <Input value={profile?.email ?? user?.email ?? ""} readOnly disabled />
            </div>
            <div className="space-y-2">
              <Label>User ID (permanent — cannot be changed)</Label>
              <div className="flex gap-2">
                <Input value={profile?.userId ?? "—"} readOnly disabled />
                <Button
                  variant="silver"
                  aria-label="Copy your User ID"
                  disabled={!profile?.userId}
                  onClick={async () => {
                    if (!profile?.userId) return;
                    await navigator.clipboard.writeText(profile.userId);
                    toast.success("User ID copied.");
                  }}
                >
                  <Copy className="size-4" />
                </Button>
              </div>
            </div>
            <Button
              variant="hero"
              onClick={() => void save({ fullName: fullName.trim() })}
              disabled={saving}
            >
              {saving && <Loader2 className="mr-2 size-4 animate-spin" />}
              Save profile
            </Button>
          </div>

          <div className="panel space-y-5 p-6">
            <h2 className="text-sm font-semibold">Voice, camera &amp; microphone</h2>
            <Row
              label="Spoken replies (text-to-speech)"
              hint="The assistant reads answers out loud."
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
            <div className="flex flex-wrap gap-2 pt-1">
              <Button asChild variant="silver" size="sm">
                <Link to="/camera">Live camera</Link>
              </Button>
              <Button asChild variant="silver" size="sm">
                <Link to="/voice">Live voice</Link>
              </Button>
            </div>
          </div>

          <div className="panel space-y-4 p-6 lg:col-span-2">
            <div>
              <h2 className="text-sm font-semibold">AI voice</h2>
              <p className="text-xs text-muted-foreground">
                Pick the voice BQ Sqwad AI speaks with in Live Voice, Live Camera and the Audio
                Translator. Every voice is included on every plan — free accounts too. Tap play to
                hear a preview.
              </p>
            </div>
            <VoicePicker value={voiceId} onChange={chooseVoice} lang="en" />
            {voicePrefs && (
              <div className="mt-5 grid gap-4 sm:grid-cols-3">
                <label className="space-y-1.5 text-xs text-muted-foreground">
                  Spoken language
                  <select
                    value={voicePrefs.language}
                    onChange={(event) => changeVoicePrefs({ language: event.target.value })}
                    className="w-full rounded-lg border border-border/60 bg-background/70 px-3 py-2 text-sm text-foreground"
                  >
                    {VOICE_LANGUAGES.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1.5 text-xs text-muted-foreground">
                  Reply style
                  <select
                    value={voicePrefs.style}
                    onChange={(event) =>
                      changeVoicePrefs({ style: event.target.value as ResponseStyle })
                    }
                    className="w-full rounded-lg border border-border/60 bg-background/70 px-3 py-2 text-sm text-foreground"
                  >
                    {RESPONSE_STYLES.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1.5 text-xs text-muted-foreground">
                  Speaking speed
                  <select
                    value={voicePrefs.speed}
                    onChange={(event) =>
                      changeVoicePrefs({ speed: event.target.value as ResponseSpeed })
                    }
                    className="w-full rounded-lg border border-border/60 bg-background/70 px-3 py-2 text-sm text-foreground"
                  >
                    {RESPONSE_SPEEDS.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            {voicePrefs && (
              <label className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={voicePrefs.captions}
                  onChange={(event) => changeVoicePrefs({ captions: event.target.checked })}
                />
                Show live captions of what the assistant says
              </label>
            )}
            {voicePrefs && (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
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
            <p className="text-xs text-muted-foreground">
              Speaking another language? Your chosen voice does its best in that language, and new
              accounts start with the closest native-sounding voice automatically.
            </p>
            <LatencyPanel />
          </div>

          <div className="panel space-y-5 p-6">
            <h2 className="text-sm font-semibold">Memory &amp; chat history</h2>
            <Row
              label="Let BQ Sqwad AI remember me"
              hint="Stores facts you approve so answers feel personal."
              checked={memory}
              onChange={(v) => {
                setMemory(v);
                void save({ memoryEnabled: v });
              }}
            />
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="silver" size="sm">
                <Link to="/chat">Open chat history</Link>
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  localStorage.removeItem("bq.chat.cache");
                  toast.success("Local chat cache cleared on this device.");
                }}
              >
                Clear local chat cache
              </Button>
            </div>
          </div>

          <div className="lg:col-span-2">
            <section className="panel space-y-6 p-6">
              <div className="space-y-1">
                <h2 className="text-sm font-semibold">Appearance & Theme</h2>
                <p className="text-xs text-muted-foreground">Customize your BQ Sqwad AI experience with themes and wallpapers.</p>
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

          <div className="panel space-y-4 p-6">
            <h2 className="text-sm font-semibold">About, products &amp; support</h2>
            <p className="text-xs text-muted-foreground">
              Everything that used to sit under the chat now lives here, so the chat screen stays
              clean.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="silver" size="sm">
                <Link to="/about">About BQ Sqwad AI</Link>
              </Button>
              <Button asChild variant="silver" size="sm">
                <Link to="/features">Features</Link>
              </Button>
              <Button asChild variant="silver" size="sm">
                <Link to="/products">All products</Link>
              </Button>
              <Button asChild variant="silver" size="sm">
                <Link to="/pricing">Pricing</Link>
              </Button>
              <Button asChild variant="silver" size="sm">
                <Link to="/credits">Credits</Link>
              </Button>
              <Button asChild variant="silver" size="sm">
                <Link to="/receipts">Usage receipts</Link>
              </Button>
              <Button asChild variant="silver" size="sm">
                <Link to="/contact">Contact us</Link>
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

          <div className="panel space-y-4 p-6">
            <h2 className="text-sm font-semibold">Privacy, data &amp; account</h2>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="silver" size="sm">
                <Link to="/privacy-policy">Privacy policy</Link>
              </Button>
              <Button asChild variant="silver" size="sm">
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
                Export my data
              </Button>
              <Button asChild variant="silver" size="sm">
                <Link to="/contact">Contact support</Link>
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Version {APP_VERSION} · BQ Sqwad Technologies
            </p>
            <Button variant="ghost" size="sm" onClick={() => void signOut()}>
              Sign out
            </Button>
          </div>
        </div>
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
  label: string;
  hint: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <p className="text-sm">{label}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />
    </div>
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
