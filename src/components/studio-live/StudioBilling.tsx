/** Studio billing: plan vs pay-as-you-go, balance, history and Paystack deposits. Prices come from the admin. */
import { useCallback, useEffect, useState } from "react";
import { Loader2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getFirebaseAuth } from "@/lib/firebase";
import { confirmStudioDeposit, createStudioDeposit, getStudioLedger, setStudioBillingMode } from "@/lib/live-studio.functions";
import { PAYG_METERS, parseDepositRequired } from "@/lib/studio-schema";

async function tok() {
  const u = getFirebaseAuth().currentUser;
  if (!u) throw new Error("Please sign in again.");
  return u.getIdToken();
}

export type PaygView = { available: boolean; mode: "plan" | "payg"; balance: number; currency: string; minDeposit: number; depositPresets?: number[]; rates: { meter: string; unitPrice: number }[]; testMode: boolean };
type Row = { id?: string; kind: string; amount: number; balanceAfter: number; note?: string; meter?: string; createdAt?: string };

/** Shows the deposit dialog whenever a studio action fails for lack of balance. */
export function useDepositPrompt() {
  const [need, setNeed] = useState<ReturnType<typeof parseDepositRequired>>(null);
  const handle = (e: unknown) => {
    const m = e instanceof Error ? e.message : "";
    const p = parseDepositRequired(m);
    if (p) { setNeed(p); return true; }
    return false;
  };
  return { need, setNeed, handle };
}

export function DepositDialog({ orgId, open, onOpenChange, payg, reason }: { orgId: string; open: boolean; onOpenChange: (v: boolean) => void; payg: PaygView; reason?: string }) {
  const [amount, setAmount] = useState<number>(payg.minDeposit || 0);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setAmount(Math.max(payg.minDeposit, 0)); }, [open, payg.minDeposit]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Deposit funds</DialogTitle>
          <DialogDescription>{reason || "Top up your studio balance. You'll be taken to Paystack to pay securely."}</DialogDescription>
        </DialogHeader>
        <p className="text-sm">Current balance: <b>{payg.balance.toFixed(2)} {payg.currency}</b></p>
        {(payg.depositPresets ?? []).length > 0 && (
          <div className="flex flex-wrap gap-2">
            {(payg.depositPresets ?? []).filter((v) => v >= payg.minDeposit).map((v) => (
              <Button key={v} type="button" size="sm" variant={amount === v ? "hero" : "outline"} onClick={() => setAmount(v)}>{payg.currency === "USD" ? "$" : ""}{v}{payg.currency === "USD" ? "" : ` ${payg.currency}`}</Button>
            ))}
          </div>
        )}
        <label className="space-y-1 text-sm">
          <span className="text-muted-foreground">Or enter an amount ({payg.currency}) · minimum {payg.minDeposit}</span>
          <Input type="number" min={payg.minDeposit} step="0.01" value={amount} onChange={(e) => setAmount(Number(e.target.value))} />
        </label>
        <Button variant="hero" disabled={busy || !(amount > 0) || amount < payg.minDeposit} onClick={async () => {
          setBusy(true);
          try {
            const r = await createStudioDeposit({ data: { idToken: await tok(), orgId, amount, origin: window.location.origin } });
            window.location.href = r.url;
          } catch (e) { toast.error(e instanceof Error ? e.message : "Could not start payment."); setBusy(false); }
        }}>{busy ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Wallet className="mr-2 size-4" />}Continue to Paystack</Button>
      </DialogContent>
    </Dialog>
  );
}

export function BillingSection({ orgId, payg, isOwner, planName, planActive, refresh }: { orgId: string; payg: PaygView; isOwner: boolean; planName: string; planActive: boolean; refresh: () => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadLedger = useCallback(async () => {
    if (!isOwner) return;
    try { const r = await getStudioLedger({ data: { idToken: await tok(), orgId } }); setRows(r.rows as Row[]); } catch { setRows([]); }
  }, [orgId, isOwner]);
  useEffect(() => { void loadLedger(); }, [loadLedger]);

  // Returning from Paystack: confirm the deposit once.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const ref = q.get("deposit") ?? q.get("reference");
    if (!ref || !ref.startsWith("BQPAYG-")) return;
    (async () => {
      try {
        const r = await confirmStudioDeposit({ data: { idToken: await tok(), reference: ref } });
        if (r.status === "fulfilled") toast.success("Deposit received — balance updated.");
        else toast.message(`Payment status: ${r.status}. It will update when Paystack confirms.`);
        refresh(); void loadLedger();
      } catch (e) { toast.error(e instanceof Error ? e.message : "Could not confirm payment."); }
      window.history.replaceState(null, "", window.location.pathname);
    })();
  }, [refresh, loadLedger]);

  const switchMode = async (mode: "plan" | "payg") => {
    setBusy(true);
    try { await setStudioBillingMode({ data: { idToken: await tok(), orgId, mode } }); toast.success(mode === "payg" ? "Switched to pay-as-you-go" : "Switched to your plan"); refresh(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } finally { setBusy(false); }
  };

  const label = (m: string) => PAYG_METERS.find((x) => x.id === m)?.label ?? m;

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
        <h3 className="mb-3 text-base font-semibold">How this studio is billed</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <button disabled={!isOwner || busy} onClick={() => switchMode("plan")} className={`rounded-xl border p-4 text-left ${payg.mode === "plan" ? "border-primary bg-primary/10" : "border-border"}`}>
            <p className="font-semibold">Organization plan</p>
            <p className="text-sm text-muted-foreground">{planName ? `${planName}${planActive ? "" : " (not active)"}` : "No plan yet"} — features and limits come from your plan.</p>
          </button>
          <button disabled={!isOwner || busy || !payg.available} onClick={() => switchMode("payg")} className={`rounded-xl border p-4 text-left disabled:opacity-60 ${payg.mode === "payg" ? "border-primary bg-primary/10" : "border-border"}`}>
            <p className="font-semibold">Pay-as-you-go</p>
            <p className="text-sm text-muted-foreground">{payg.available ? "Use a prepaid balance. You pay only for what you use." : "Not available yet — the administrator hasn't turned it on."}</p>
          </button>
        </div>
        {!isOwner && <p className="mt-2 text-xs text-muted-foreground">Only the Organization Owner can change billing.</p>}
        {payg.testMode && <Badge className="mt-3" variant="secondary">Test Mode (admin only): your admin actions are not charged</Badge>}
      </section>

      {payg.available && (
        <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm text-muted-foreground">Balance</p>
              <p className="text-3xl font-semibold">{payg.balance.toFixed(2)} <span className="text-base text-muted-foreground">{payg.currency}</span></p>
            </div>
            {isOwner && <Button variant="hero" onClick={() => setOpen(true)}><Wallet className="mr-2 size-4" />Deposit funds</Button>}
          </div>
          <h4 className="mt-5 mb-2 text-sm font-semibold">Prices</h4>
          {payg.rates.length === 0 ? <p className="text-sm text-muted-foreground">No usage is priced right now — everything is free.</p> : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {payg.rates.map((r) => <li key={r.meter} className="flex justify-between rounded-lg border border-border p-2 text-sm"><span>{label(r.meter)}</span><b>{r.unitPrice} {payg.currency}</b></li>)}
            </ul>
          )}
        </section>
      )}

      {isOwner && (
        <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
          <h3 className="mb-3 text-base font-semibold">History</h3>
          {rows === null ? <Loader2 className="size-4 animate-spin" /> : rows.length === 0 ? <p className="text-sm text-muted-foreground">No transactions yet.</p> : (
            <ul className="divide-y divide-border text-sm">
              {rows.map((r, i) => (
                <li key={r.id ?? i} className="flex flex-wrap items-center gap-2 py-2">
                  <Badge variant="secondary">{r.kind}</Badge>
                  <span className="min-w-0 flex-1 truncate">{r.meter ? label(r.meter) : r.note || ""}</span>
                  <span className={r.amount < 0 ? "text-destructive" : ""}>{r.amount > 0 ? "+" : ""}{r.amount} {payg.currency}</span>
                  <span className="text-xs text-muted-foreground">bal {r.balanceAfter} · {r.createdAt ? new Date(r.createdAt).toLocaleString() : ""}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <DepositDialog orgId={orgId} open={open} onOpenChange={setOpen} payg={payg} />
    </div>
  );
}
