/**
 * Full-screen first-run onboarding survey (Prompt H).
 * One question per screen, progress indicator, cannot be skipped (except age gate block).
 */
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DEFAULT_MIN_AGE,
  isUnder18,
  isUnderAge,
  ONBOARDING_VERSION,
  PURPOSE_OPTIONS,
  ROLE_OPTIONS,
  type OnboardingProfile,
  type OnboardingPurpose,
  type OnboardingRole,
} from "@/lib/onboarding";
import { cn } from "@/lib/utils";

const STEPS = ["age", "purposes", "role", "theme", "done"] as const;

export function OnboardingSurvey({
  onComplete,
  minAge = DEFAULT_MIN_AGE,
}: {
  onComplete: (profile: OnboardingProfile) => void;
  minAge?: number;
}) {
  const [step, setStep] = useState(0);
  const [age, setAge] = useState<string>("");
  const [blocked, setBlocked] = useState(false);
  const [purposes, setPurposes] = useState<OnboardingPurpose[]>([]);
  const [role, setRole] = useState<OnboardingRole | null>(null);
  const [roleOther, setRoleOther] = useState("");
  const [theme, setTheme] = useState("system");

  const progress = ((step + 1) / STEPS.length) * 100;

  const finish = () => {
    const ageNum = Number(age);
    onComplete({
      age: Number.isFinite(ageNum) ? ageNum : null,
      purposes,
      role,
      roleOther: role === "other" ? roleOther : null,
      theme,
      completedAt: new Date().toISOString(),
      version: ONBOARDING_VERSION,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background">
      <div className="h-1 w-full bg-muted">
        <div className="h-full bg-primary transition-all" style={{ width: `${progress}%` }} />
      </div>
      <div className="mx-auto flex w-full max-w-lg flex-1 flex-col px-6 py-10">
        {STEPS[step] === "age" && (
          <>
            <h1 className="text-2xl font-bold">How old are you?</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Required. This helps keep BQ Sqwad AI safe and age-appropriate.
            </p>
            {blocked ? (
              <p className="mt-8 text-sm text-destructive">
                You must be at least {minAge} to use BQ Sqwad AI. Thank you for your understanding.
              </p>
            ) : (
              <>
                <label htmlFor="onboarding-age" className="mt-8 block text-sm font-medium text-foreground">
                  Select your age
                </label>
                <input
                  id="onboarding-age"
                  name="age"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  enterKeyHint="done"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  required
                  value={age}
                  onChange={(event) => {
                    setAge(event.target.value.replace(/[^0-9]/g, "").slice(0, 3));
                    setBlocked(false);
                  }}
                  placeholder="Tap here and type your age"
                  aria-label="Type your age in years"
                  className="mt-2 h-14 w-full touch-manipulation rounded-xl border border-input bg-background px-4 text-base text-foreground shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <Button
                  className="mt-6"
                  disabled={!age || !Number.isInteger(Number(age)) || Number(age) < 1 || Number(age) > 120}
                  onClick={() => {
                    const n = Number(age);
                    if (isUnderAge(n, minAge)) {
                      setBlocked(true);
                      return;
                    }
                    setStep(1);
                  }}
                >
                  Continue
                </Button>
                {isUnder18(Number(age)) && Number(age) >= minAge ? (
                  <p className="mt-3 text-xs text-muted-foreground">
                    Under 18: safer content settings will apply.
                  </p>
                ) : null}
              </>
            )}
          </>
        )}

        {STEPS[step] === "purposes" && (
          <>
            <h1 className="text-2xl font-bold">What do you want to use BQ Sqwad AI for?</h1>
            <p className="mt-2 text-sm text-muted-foreground">Select all that apply.</p>
            <div className="mt-6 grid grid-cols-2 gap-2">
              {PURPOSE_OPTIONS.map((opt) => {
                const selected = purposes.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    className={cn(
                      "rounded-xl border px-3 py-4 text-left text-sm font-medium transition",
                      selected ? "border-primary bg-primary/10" : "border-border hover:bg-muted/50",
                    )}
                    onClick={() =>
                      setPurposes((prev) =>
                        selected ? prev.filter((p) => p !== opt.id) : [...prev, opt.id],
                      )
                    }
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <Button className="mt-6" disabled={purposes.length === 0} onClick={() => setStep(2)}>
              Continue
            </Button>
          </>
        )}

        {STEPS[step] === "role" && (
          <>
            <h1 className="text-2xl font-bold">Who are you?</h1>
            <p className="mt-2 text-sm text-muted-foreground">Pick the role that fits best.</p>
            <div className="mt-6 grid max-h-[50vh] grid-cols-2 gap-2 overflow-y-auto">
              {ROLE_OPTIONS.map((opt) => {
                const selected = role === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    className={cn(
                      "rounded-xl border px-3 py-3 text-left text-sm font-medium transition",
                      selected ? "border-primary bg-primary/10" : "border-border hover:bg-muted/50",
                    )}
                    onClick={() => setRole(opt.id)}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            {role === "other" ? (
              <Input
                className="mt-3"
                placeholder="Tell us briefly"
                value={roleOther}
                onChange={(e) => setRoleOther(e.target.value)}
              />
            ) : null}
            <Button className="mt-6" disabled={!role} onClick={() => setStep(3)}>
              Continue
            </Button>
          </>
        )}

        {STEPS[step] === "theme" && (
          <>
            <h1 className="text-2xl font-bold">Choose your look</h1>
            <p className="mt-2 text-sm text-muted-foreground">White (System) is recommended.</p>
            <div className="mt-6 space-y-2">
              {[
                { id: "system", label: "White (System) · Recommended" },
                { id: "light", label: "Light" },
                { id: "dark", label: "Dark" },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={cn(
                    "flex w-full items-center rounded-xl border px-4 py-3 text-left text-sm font-medium",
                    theme === t.id ? "border-primary bg-primary/10" : "border-border",
                  )}
                  onClick={() => setTheme(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <Button className="mt-6" onClick={() => setStep(4)}>
              Continue
            </Button>
          </>
        )}

        {STEPS[step] === "done" && (
          <>
            <h1 className="text-2xl font-bold">You're all set</h1>
            <p className="mt-4 text-sm text-muted-foreground">
              BQ Sqwad AI remembers what you tell it, so every chat starts with context. You can
              see, edit or delete your memory at any time in Settings.
            </p>
            <Button className="mt-8" onClick={finish}>
              Start using BQ Sqwad AI
            </Button>
          </>
        )}
      </div>
    </div>
  );
}


/** Mount once for each authenticated account; Android uses the same native endpoint. */
export function OnboardingGate() {
  const { user } = useAuth();
  const [required, setRequired] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setRequired(false);
    setError(null);
    if (!user || user.isAnonymous) return () => { active = false; };

    void (async () => {
      try {
        const token = await user.getIdToken();
        const response = await fetch("/api/native/onboarding", {
          headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
          cache: "no-store",
        });
        if (!response.ok) throw new Error("onboarding_status_unavailable");
        const data = await response.json() as { needsOnboarding?: boolean };
        if (active) setRequired(data.needsOnboarding === true);
      } catch {
        // A transient status failure must not lock an existing account out.
      }
    })();

    return () => { active = false; };
  }, [user?.uid]);

  if (!required || !user) return null;

  const complete = async (profile: OnboardingProfile) => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const token = await user.getIdToken();
      const response = await fetch("/api/native/onboarding", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(profile),
      });
      const data = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Could not save onboarding.");
      setRequired(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save onboarding. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100]">
      <OnboardingSurvey onComplete={(profile) => void complete(profile)} />
      {error && (
        <div role="alert" className="absolute bottom-4 left-4 right-4 mx-auto max-w-lg rounded-xl border border-destructive/30 bg-background p-3 text-sm text-destructive shadow-xl">
          {error}
        </div>
      )}
      {saving && (
        <div className="absolute inset-0 z-[101] flex items-center justify-center bg-background/70 text-sm font-medium" aria-live="polite">
          Saving your preferences…
        </div>
      )}
    </div>
  );
}
