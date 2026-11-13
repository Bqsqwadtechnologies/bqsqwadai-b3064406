import { useCallback, useEffect, useState } from "react";
import {
  Camera,
  Coins,
  FlaskConical,
  Loader2,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  adminAdjustCredits,
  adminFindUsers,
  adminReverseTransaction,
  adminSaveCameraQuality,
  adminTestMode,
  adminUserCredits,
} from "@/lib/admin-credits.functions";
import {
  DEFAULT_CAMERA_QUALITY_POLICY,
  QUALITY_ORDER,
  type CameraQualityPolicy,
} from "@/lib/camera-quality";
import { QUALITY_LABEL, formatCredits, type QualityLevel } from "@/lib/quality-pricing";

type Users = Awaited<ReturnType<typeof adminFindUsers>>;
type Detail = Awaited<ReturnType<typeof adminUserCredits>>;

async function token() {
  const current = getFirebaseAuth().currentUser;
  if (!current) throw new Error("You are signed out.");
  return current.getIdToken();
}

/**
 * Secure administrator credit console.
 *
 * Nothing here calculates or applies a balance in the browser: every action is
 * a server function that re-verifies the administrator, demands a reason and
 * appends an immutable ledger entry plus an audit record.
 */
export function AdminCreditControl({
  initialPolicy,
  initialTestMode,
}: {
  initialPolicy?: CameraQualityPolicy;
  initialTestMode?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<Users>([]);
  const [searching, setSearching] = useState(false);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [busy, setBusy] = useState(false);

  const [amount, setAmount] = useState("100");
  const [reason, setReason] = useState("");

  const [testMode, setTestMode] = useState(initialTestMode ?? false);
  const [policy, setPolicy] = useState<CameraQualityPolicy>(
    initialPolicy ?? DEFAULT_CAMERA_QUALITY_POLICY,
  );
  const [savingPolicy, setSavingPolicy] = useState(false);

  useEffect(() => {
    if (initialPolicy) setPolicy(initialPolicy);
  }, [initialPolicy]);
  useEffect(() => {
    if (typeof initialTestMode === "boolean") setTestMode(initialTestMode);
  }, [initialTestMode]);

  const search = useCallback(async () => {
    if (query.trim().length < 2) {
      toast.error("Enter at least 2 characters — email, Firebase UID, BQ ID, UUID, customer ID, phone or name.");
      return;
    }
    setSearching(true);
    try {
      setUsers(await adminFindUsers({ data: { idToken: await token(), query: query.trim() } }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Search failed.");
    } finally {
      setSearching(false);
    }
  }, [query]);

  const open = useCallback(async (uid: string) => {
    setBusy(true);
    try {
      setDetail(await adminUserCredits({ data: { idToken: await token(), uid } }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load that account.");
    } finally {
      setBusy(false);
    }
  }, []);

  const adjust = async (action: "grant" | "remove") => {
    const credits = Number(amount);
    if (!detail?.profile) return;
    if (!Number.isFinite(credits) || credits < 1) {
      toast.error("Enter a credit amount of 1 or more.");
      return;
    }
    if (reason.trim().length < 4) {
      toast.error("A reason is required for every adjustment.");
      return;
    }
    setBusy(true);
    try {
      await adminAdjustCredits({
        data: {
          idToken: await token(),
          uid: detail.profile.uid,
          action,
          credits: Math.round(credits),
          reason: reason.trim(),
          idempotencyKey: `${detail.profile.uid}-${action}-${Math.round(credits)}-${Date.now()}`,
        },
      });
      toast.success(`${action === "grant" ? "Added" : "Removed"} ${Math.round(credits)} credits.`);
      setReason("");
      await open(detail.profile.uid);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Adjustment failed.");
    } finally {
      setBusy(false);
    }
  };

  const reverse = async (transactionId: string) => {
    const why = window.prompt("Why is this transaction being reversed?")?.trim() ?? "";
    if (why.length < 4) {
      toast.error("A reason is required to reverse a transaction.");
      return;
    }
    setBusy(true);
    try {
      await adminReverseTransaction({
        data: { idToken: await token(), transactionId, reason: why },
      });
      toast.success("Transaction reversed.");
      if (detail?.profile) await open(detail.profile.uid);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Reversal failed.");
    } finally {
      setBusy(false);
    }
  };

  const toggleTestMode = async (enabled: boolean) => {
    try {
      const next = await adminTestMode({ data: { idToken: await token(), enabled } });
      setTestMode(next.enabled);
      toast.success(
        next.enabled
          ? "Admin Test Mode on — normal credit billing and balance deductions are enabled for your admin account."
          : "Admin Test Mode off.",
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not change test mode.");
    }
  };

  const savePolicy = async () => {
    setSavingPolicy(true);
    try {
      const saved = await adminSaveCameraQuality({ data: { idToken: await token(), policy } });
      setPolicy(saved);
      toast.success("Smart Camera policy saved.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the policy.");
    } finally {
      setSavingPolicy(false);
    }
  };

  return (
    <>
      <Section title="Credit management" className="pt-0">
        <p className="mb-4 flex items-center gap-2 text-xs text-muted-foreground">
          <ShieldCheck className="size-4 text-neon" />
          Search for a user, tap <strong>Manage</strong>, enter the number of credits, add a reason,
          then tap <strong>Gift credits</strong>. Every adjustment is verified on the server and audited.
        </p>

        <div className="panel p-4">
          <div className="flex flex-wrap gap-2">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void search();
              }}
              placeholder="Search email, Firebase UID, BQ ID, UUID, customer ID, account ID, phone or name"
              aria-label="Search users"
              className="max-w-sm"
            />
            <Button size="sm" variant="hero" onClick={() => void search()} disabled={searching}>
              {searching ? (
                <Loader2 className="mr-2 size-4 animate-spin" />
              ) : (
                <Search className="mr-2 size-4" />
              )}
              Search
            </Button>
          </div>

          {users.length > 0 && (
            <ul className="mt-4 divide-y divide-border/40 text-sm">
              {users.map((u) => {
                const activeSubscription = u.subExpiresAt && Date.parse(u.subExpiresAt) > Date.now()
                  ? u.subCredits
                  : 0;
                const availableCredits = u.credits + activeSubscription;
                const expiredSubscription = Math.max(0, u.subCredits - activeSubscription);
                return (
                  <li key={u.uid} className="flex flex-wrap items-center gap-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{u.email || u.uid}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {u.fullName || "—"} · BQ ID: {u.userId || "—"} · UID: {u.uid} · {u.subscriptionPlan}
                        {u.suspended ? " · suspended" : ""}
                      </p>
                    </div>
                    <div className="text-right text-xs">
                      <p className="font-semibold">{formatCredits(availableCredits)} available</p>
                      <p className="text-muted-foreground">
                        {formatCredits(u.credits)} permanent
                        {activeSubscription > 0 ? ` · ${formatCredits(activeSubscription)} active subscription` : ""}
                        {expiredSubscription > 0 ? ` · ${formatCredits(expiredSubscription)} expired subscription` : ""}
                      </p>
                    </div>
                    <Button size="sm" variant="silver" onClick={() => void open(u.uid)}>
                      Manage
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="panel mt-4 p-4">
          <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold">
            <Coins className="size-4 text-neon" /> Gift credits
          </h3>
          <p className="mb-3 text-xs text-muted-foreground">
            {detail?.profile
              ? `Selected account: ${detail.profile.email || detail.profile.uid} · Current balance: ${formatCredits(detail.balance.total)} credits`
              : "Search for a user and tap Manage. The Add credits and Remove credits buttons will become active for that account."}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-muted-foreground">
              Number of credits
              <Input
                type="number"
                min="1"
                max="1000000"
                step="1"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                inputMode="numeric"
                aria-label="Number of credits to gift"
                className="mt-1"
              />
            </label>
            <label className="block text-xs font-medium text-muted-foreground">
              Gift reason (required)
              <Input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Customer support gift"
                aria-label="Reason for the credit gift"
                className="mt-1"
              />
            </label>
            <Button
              className="h-12 w-full self-end text-sm font-bold"
              size="lg"
              variant="hero"
              disabled={busy || !detail?.profile}
              onClick={() => void adjust("grant")}
            >
              <Coins className="mr-2 size-4" /> ADD CREDITS
            </Button>
            <Button
              className="h-12 w-full self-end text-sm font-bold"
              size="lg"
              variant="silver"
              disabled={busy || !detail?.profile}
              onClick={() => void adjust("remove")}
            >
              REMOVE CREDITS
            </Button>
          </div>
          {!detail?.profile && <p className="mt-2 text-xs text-muted-foreground">Both buttons are visible now and activate after you select a user with Manage.</p>}
        </div>

        {detail?.profile && (
          <div className="panel mt-4 p-4">
            <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold">
              <Coins className="size-4 text-neon" /> {detail.profile.email || detail.profile.uid}
            </h3>
            <p className="mb-4 text-xs text-muted-foreground">
              uid {detail.profile.uid} · BQ ID {detail.profile.userId || "—"} · UUID {detail.profile.externalId || "—"} · customer {detail.profile.customerId || "—"} · account {detail.profile.accountId || "—"} · plan{" "}
              {detail.balance.plan}
            </p>

            <div className="grid gap-3 sm:grid-cols-3">
              <Stat label="Permanent" value={formatCredits(detail.balance.permanent)} />
              <Stat label="Subscription" value={formatCredits(detail.balance.subscription)} />
              <Stat label="Total" value={formatCredits(detail.balance.total)} />
            </div>



            <h4 className="mt-6 mb-2 text-sm font-semibold">Transaction history</h4>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="border-b border-border/60 text-xs text-muted-foreground uppercase">
                  <tr>
                    <th className="py-2 pr-3">When</th>
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3">Feature</th>
                    <th className="py-2 pr-3">Credits</th>
                    <th className="py-2 pr-3">Balance</th>
                    <th className="py-2 pr-3">Reason / admin</th>
                    <th className="py-2">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.transactions.map((t) => (
                    <tr key={t.id} className="border-b border-border/40 last:border-0">
                      <td className="py-2 pr-3 text-xs text-muted-foreground">
                        {t.createdAt.slice(0, 19).replace("T", " ")}
                      </td>
                      <td className="py-2 pr-3 text-xs">{t.type.replace(/_/g, " ")}</td>
                      <td className="py-2 pr-3 text-xs">{t.feature}</td>
                      <td
                        className={`py-2 pr-3 font-medium ${t.credits < 0 ? "text-destructive" : "text-neon"}`}
                      >
                        {t.credits > 0 ? "+" : ""}
                        {formatCredits(t.credits)}
                      </td>
                      <td className="py-2 pr-3 text-xs">{formatCredits(t.balanceAfter)}</td>
                      <td className="py-2 pr-3 text-xs text-muted-foreground">
                        {t.reason || t.note || "—"}
                        {t.adminEmail ? ` · ${t.adminEmail}` : ""}
                      </td>
                      <td className="py-2">
                        {t.reversed ? (
                          <span className="text-xs text-muted-foreground">Reversed</span>
                        ) : t.credits === 0 || t.type === "admin_reversal" ? (
                          <span className="text-xs text-muted-foreground">—</span>
                        ) : (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busy}
                            onClick={() => void reverse(t.id)}
                          >
                            <RotateCcw className="mr-1 size-3.5" />
                            Reverse
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {detail.transactions.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-sm text-muted-foreground">
                        No credit activity yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Section>

      <Section title="Admin Test Mode" className="pt-0">
        <div className="panel flex flex-wrap items-center gap-4 p-4">
          <FlaskConical className="size-5 text-neon" />
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-medium">Test normal credit billing on the administrator account</p>
            <p className="text-xs text-muted-foreground">
              Admin accounts normally have unlimited access and are not deducted. Turn this mode ON to disable that bypass and test real token-based credit deductions against your admin balance. Turn it OFF to restore unlimited admin access.
            </p>
          </div>
          <Switch
            checked={testMode}
            aria-label="Admin test mode"
            onCheckedChange={(value) => void toggleTestMode(value)}
          />
        </div>
      </Section>

      <Section title="Smart Live Camera quality" className="pt-0">
        <div className="panel space-y-4 p-4">
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Camera className="size-4 text-neon" />
            The assistant measures clarity, light and movement, then asks the user for permission
            before moving up a quality tier. Per-second prices live in Quality pricing → Live
            Camera.
          </p>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex items-center justify-between gap-3 text-sm">
              Smart quality suggestions
              <Switch
                checked={policy.smartEnabled}
                aria-label="Smart quality suggestions"
                onCheckedChange={(smartEnabled) => setPolicy({ ...policy, smartEnabled })}
              />
            </label>
            <label className="flex items-center justify-between gap-3 text-sm">
              Always ask permission first
              <Switch
                checked={policy.askBeforeUpgrade}
                aria-label="Ask permission before upgrading"
                onCheckedChange={(askBeforeUpgrade) => setPolicy({ ...policy, askBeforeUpgrade })}
              />
            </label>
            <QualitySelect
              label="Starting quality"
              value={policy.defaultQuality}
              onChange={(defaultQuality) => setPolicy({ ...policy, defaultQuality })}
            />
            <QualitySelect
              label="Highest allowed quality"
              value={policy.maxQuality}
              onChange={(maxQuality) => setPolicy({ ...policy, maxQuality })}
            />
            <NumberField
              label="Clarity floor (0.005 – 0.5)"
              value={policy.sharpnessFloor}
              step={0.005}
              onChange={(sharpnessFloor) => setPolicy({ ...policy, sharpnessFloor })}
            />
            <NumberField
              label="Low-light floor (0.01 – 0.6)"
              value={policy.darkFloor}
              step={0.01}
              onChange={(darkFloor) => setPolicy({ ...policy, darkFloor })}
            />
            <NumberField
              label="Over-bright ceiling (0.5 – 0.995)"
              value={policy.brightCeiling}
              step={0.005}
              onChange={(brightCeiling) => setPolicy({ ...policy, brightCeiling })}
            />
            <NumberField
              label="Seconds of camera time the user must still afford"
              value={policy.minSecondsAffordable}
              step={5}
              onChange={(minSecondsAffordable) =>
                setPolicy({ ...policy, minSecondsAffordable: Math.round(minSecondsAffordable) })
              }
            />
            <NumberField
              label="Minimum seconds between suggestions"
              value={policy.cooldownSeconds}
              step={5}
              onChange={(cooldownSeconds) =>
                setPolicy({ ...policy, cooldownSeconds: Math.round(cooldownSeconds) })
              }
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="hero"
              disabled={savingPolicy}
              onClick={() => void savePolicy()}
            >
              {savingPolicy ? (
                <Loader2 className="mr-2 size-4 animate-spin" />
              ) : (
                <Save className="mr-2 size-4" />
              )}
              Save policy
            </Button>
            <Button
              size="sm"
              variant="silver"
              onClick={() => setPolicy(DEFAULT_CAMERA_QUALITY_POLICY)}
            >
              Reset to defaults
            </Button>
          </div>
        </div>
      </Section>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border/50 p-3">
      <p className="font-display text-xl font-bold">{value}</p>
      <p className="text-xs tracking-wide text-muted-foreground uppercase">{label}</p>
    </div>
  );
}

function QualitySelect({
  label,
  value,
  onChange,
}: {
  label: string;
  value: QualityLevel;
  onChange: (value: QualityLevel) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3 text-sm">
      {label}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as QualityLevel)}
        className="rounded-md border border-border/60 bg-background/70 px-2 py-1 text-xs"
      >
        {QUALITY_ORDER.map((q) => (
          <option key={q} value={q}>
            {QUALITY_LABEL[q]}
          </option>
        ))}
      </select>
    </label>
  );
}

function NumberField({
  label,
  value,
  step,
  onChange,
}: {
  label: string;
  value: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3 text-sm">
      <span className="min-w-0 flex-1">{label}</span>
      <Input
        type="number"
        step={step}
        value={value}
        aria-label={label}
        onChange={(e) => {
          const next = Number(e.target.value);
          if (Number.isFinite(next)) onChange(next);
        }}
        className="max-w-[120px]"
      />
    </label>
  );
}
