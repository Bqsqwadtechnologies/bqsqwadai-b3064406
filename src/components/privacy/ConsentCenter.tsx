/**
 * Privacy & Consent Center (client).
 *
 * Two surfaces, mounted once in the root layout:
 *  - <CookieConsentBanner /> — cookies explained, Accept all / Essential only.
 *    Signed-out visitors get a local record; signed-in users get it stored.
 *  - <ConsentGate /> — for signed-in users, a blocking dialog that collects the
 *    required Privacy Policy acceptance and then the optional AI-improvement
 *    choice. Nothing is ever implied: the user must press a button.
 */
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Cookie, ShieldCheck, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth-context";
import { getMyConsent, getPublicConsentCopy, saveMyConsent } from "@/lib/consent.functions";

const COOKIE_KEY = "bq.cookieChoice.v1";

type Copy = Awaited<ReturnType<typeof getPublicConsentCopy>>;
type Consent = Awaited<ReturnType<typeof getMyConsent>>["consent"];

export function CookieConsentBanner() {
  const { user } = useAuth();
  const [copy, setCopy] = useState<Copy | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    void (async () => {
      // Prefer the server's saved choice for signed-in users. localStorage may
      // be cleared or unavailable on another device, and must not cause a saved
      // cookie decision to be requested again on every visit.
      const localChoice = window.localStorage.getItem(COOKIE_KEY);
      if (localChoice) {
        // Keep a local decision durable on the server if an earlier save failed
        // or the visitor made the choice before signing in.
        if (user) {
          try {
            const idToken = await user.getIdToken();
            const saved = await getMyConsent({ data: { idToken } });
            if (cancelled) return;
            setCopy(saved.copy);
            if (!saved.consent.cookiesChoiceAt) {
              let parsed: { analytics?: boolean; preferences?: boolean } = {};
              try { parsed = JSON.parse(localChoice); } catch { /* invalid local value: use essential-only */ }
              await saveMyConsent({
                data: {
                  idToken,
                  cookies: {
                    analytics: parsed.analytics === true,
                    preferences: parsed.preferences === true,
                  },
                },
              });
            }
            return;
          } catch {
            // Keep the saved local choice; retry syncing it on the next visit.
            return;
          }
        }
        if (!cancelled) {
          void getPublicConsentCopy().then(setCopy).catch(() => undefined);
        }
        return;
      }

      if (user) {
        try {
          const idToken = await user.getIdToken();
          const saved = await getMyConsent({ data: { idToken } });
          if (cancelled) return;
          setCopy(saved.copy);
          if (saved.consent.cookiesChoiceAt) {
            window.localStorage.setItem(
              COOKIE_KEY,
              JSON.stringify({
                analytics: saved.consent.cookies.analytics,
                preferences: saved.consent.cookies.preferences,
                at: saved.consent.cookiesChoiceAt,
              }),
            );
            return;
          }
          setOpen(true);
          return;
        } catch {
          // Fall back to a local decision if the server is temporarily
          // unavailable; do not prevent the visitor from using the site.
        }
      }

      try {
        const publicCopy = await getPublicConsentCopy();
        if (!cancelled) setCopy(publicCopy);
      } catch {
        // The banner has safe default copy below.
      }
      if (!cancelled) setOpen(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const choose = async (analytics: boolean) => {
    setBusy(true);
    try {
      window.localStorage.setItem(
        COOKIE_KEY,
        JSON.stringify({ analytics, preferences: analytics, at: new Date().toISOString() }),
      );
      if (user) {
        const idToken = await user.getIdToken();
        await saveMyConsent({
          data: { idToken, cookies: { analytics, preferences: analytics } },
        });
      }
      setOpen(false);
    } catch {
      // The local choice is already stored — never block the app on this.
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-[9998] p-3 sm:p-4">
      <div className="panel mx-auto max-w-3xl space-y-3 p-4 shadow-2xl">
        <div className="flex items-start gap-3">
          <Cookie className="mt-0.5 size-5 shrink-0 text-primary" />
          <div>
            <p className="text-sm font-semibold">{copy?.cookieTitle ?? "Cookies"}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {copy?.cookieBody ??
                "Essential cookies keep you signed in and cannot be switched off. Optional cookies remember your preferences and give us anonymous analytics."}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="hero" disabled={busy} onClick={() => void choose(true)}>
            Accept all
          </Button>
          <Button size="sm" variant="silver" disabled={busy} onClick={() => void choose(false)}>
            Essential only
          </Button>
          <Link to="/privacy-policy" className="text-xs text-muted-foreground underline">
            Privacy Policy
          </Link>
        </div>
      </div>
    </div>
  );
}

export function ConsentGate() {
  const { user, refreshProfile } = useAuth();
  const [copy, setCopy] = useState<Copy | null>(null);
  const [consent, setConsent] = useState<Consent | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user) {
      setConsent(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const idToken = await user.getIdToken();
        const res = await getMyConsent({ data: { idToken } });
        if (cancelled) return;
        setCopy(res.copy);
        setConsent(res.consent);
      } catch {
        // Never lock a user out because the consent read failed.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  if (!user || !consent || !copy) return null;

  const needsPrivacy = consent.privacyVersion < copy.version || !consent.privacyAcceptedAt;
  const needsImprovementChoice = !needsPrivacy && consent.aiImprovement === null;
  if (!needsPrivacy && !needsImprovementChoice) return null;

  const save = async (payload: {
    idToken: string;
    privacyAccepted?: boolean;
    aiImprovement?: "accepted" | "rejected";
    cookies?: { analytics: boolean; preferences: boolean };
  }) => {
    setBusy(true);
    try {
      const next = await saveMyConsent({ data: payload });
      setConsent(next);
      await refreshProfile().catch(() => undefined);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Your choice could not be saved.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open>
      <DialogContent
        className="max-w-lg [&>button]:hidden"
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        {needsPrivacy ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <ShieldCheck className="size-5 text-primary" />
                {copy.privacyTitle}
              </DialogTitle>
              <DialogDescription className="text-left whitespace-pre-wrap">
                {copy.privacyBody}
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="hero"
                disabled={busy}
                onClick={() =>
                  void (async () => {
                    const idToken = await user.getIdToken();
                    await save({ idToken, privacyAccepted: true });
                  })()
                }
              >
                I accept the Privacy Policy
              </Button>
              <Link to="/privacy-policy" className="self-center text-xs underline">
                Read the full policy
              </Link>
            </div>
            <p className="text-xs text-muted-foreground">
              Acceptance is required to use BQ Sqwad AI. Cookies and AI improvement are handled
              separately.
            </p>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Sparkles className="size-5 text-primary" />
                {copy.improvementTitle}
              </DialogTitle>
              <DialogDescription className="text-left whitespace-pre-wrap">
                {copy.improvementBody}
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="hero"
                disabled={busy}
                onClick={() =>
                  void (async () => {
                    const idToken = await user.getIdToken();
                    await save({ idToken, aiImprovement: "accepted" });
                  })()
                }
              >
                Accept — help improve BQ Sqwad AI
              </Button>
              <Button
                variant="silver"
                disabled={busy}
                onClick={() =>
                  void (async () => {
                    const idToken = await user.getIdToken();
                    await save({ idToken, aiImprovement: "rejected" });
                  })()
                }
              >
                No thanks
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Optional and off unless you accept. You can change it any time in Settings → Privacy.
            </p>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
