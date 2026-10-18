/**
 * Account alerts (server only): in-app notification + web push.
 *
 * Every rule (on/off, thresholds, wording window) is admin-configured in
 * config/alerts — nothing here is a fixed business value except safe defaults
 * used until the admin saves settings. Each alert is de-duplicated through
 * alertsSent/{uid}__{key} so a user is never spammed.
 */
import { adminGetDoc, adminListDocs, adminQuery, adminSetDoc } from "@/lib/firebase-admin.server";
import { notifyTaskComplete } from "@/lib/notifications.server";

export type AlertType = "signin" | "low_credits" | "low_payg" | "announcement" | "plan_expiry" | "daily_usage";

export type AlertConfig = {
  enabled: Record<AlertType, boolean>;
  lowCreditThreshold: number;
  lowPaygMinutes: number;
  expiryWarnDays: number;
  repeatHours: number;
  updatedAt: string;
};

const DEFAULTS: AlertConfig = {
  enabled: { signin: true, low_credits: true, low_payg: true, announcement: true, plan_expiry: true, daily_usage: true },
  lowCreditThreshold: 10,
  lowPaygMinutes: 15,
  expiryWarnDays: 3,
  repeatHours: 12,
  updatedAt: "",
};

export async function getAlertConfig(): Promise<AlertConfig> {
  const d = (await adminGetDoc("config/alerts").catch(() => null)) as Partial<AlertConfig> | null;
  return {
    ...DEFAULTS,
    ...(d ?? {}),
    enabled: { ...DEFAULTS.enabled, ...((d?.enabled as Record<AlertType, boolean>) ?? {}) },
  } as AlertConfig;
}

export async function saveAlertConfig(c: Omit<AlertConfig, "updatedAt">) {
  await adminSetDoc("config/alerts", { ...c, updatedAt: new Date().toISOString() } as never, false);
}

/** Sends one alert unless the same key fired within `repeatHours`. */
export async function sendAlert(input: { uid: string; type: AlertType; key: string; title: string; body: string; link: string; force?: boolean }) {
  const cfg = await getAlertConfig();
  if (!input.force && !cfg.enabled[input.type]) return { sent: false as const, reason: "disabled" };
  const marker = `alertsSent/${input.uid}__${input.key.replace(/[^\w-]/g, "_").slice(0, 120)}`;
  if (!input.force) {
    const prev = await adminGetDoc(marker).catch(() => null);
    if (prev?.at && Date.now() - Date.parse(String(prev.at)) < cfg.repeatHours * 3_600_000) return { sent: false as const, reason: "recent" };
  }
  await adminSetDoc(marker, { at: new Date().toISOString(), type: input.type } as never, false).catch(() => undefined);
  const r = await notifyTaskComplete({ uid: input.uid, kind: "system", title: input.title, body: input.body, link: input.link });
  return { sent: true as const, pushed: r.pushed };
}

/** Called after any credit spend. */
export async function checkLowCredits(uid: string, total: number) {
  const cfg = await getAlertConfig();
  if (total > cfg.lowCreditThreshold) return;
  await sendAlert({
    uid, type: "low_credits", key: "low_credits",
    title: total <= 0 ? "You're out of credits" : "Your credits are running low",
    body: `You have ${Math.max(0, Math.round(total * 100) / 100)} credits left. Top up to keep using BQ Sqwad AI without interruption.`,
    link: "/credits",
  });
}

/** Called by the live-stream meter and other pay-as-you-go charges. */
export async function checkLowPayg(orgId: string, info: { balance: number; currency: string; minutesLeft: number | null; live?: boolean }) {
  const cfg = await getAlertConfig();
  const low = info.balance <= 0 || (info.minutesLeft !== null && info.minutesLeft <= cfg.lowPaygMinutes);
  if (!low) return;
  const org = await adminGetDoc(`organizations/${orgId}`).catch(() => null);
  const owner = org?.ownerUid ? String(org.ownerUid) : "";
  if (!owner) return;
  await sendAlert({
    uid: owner, type: "low_payg", key: `low_payg_${orgId}`,
    title: info.live ? "Live stream: balance running low" : "Studio balance running low",
    body: `Balance ${info.balance.toFixed(2)} ${info.currency}${info.minutesLeft !== null ? ` — about ${info.minutesLeft} min of streaming left` : ""}. Deposit funds to avoid interruption.`,
    link: "/organization/studio",
  });
}

/** New-device sign-in alert. Returns whether the device was new. */
export async function recordSignIn(uid: string, ip: string | null, ua: string, isAdmin: boolean) {
  const path = `signInDevices/${uid}`;
  const d = await adminGetDoc(path).catch(() => null);
  const known = Array.isArray(d?.devices) ? (d!.devices as unknown[]).map(String) : [];
  const enc = new TextEncoder().encode(`${ua}|${isAdmin ? ip ?? "" : ""}`);
  const fp = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", enc))).slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
  if (known.includes(fp)) return { newDevice: false };
  await adminSetDoc(path, { devices: [...known, fp].slice(-20), updatedAt: new Date().toISOString() } as never, false);
  if (known.length === 0) return { newDevice: true }; // first ever device: no alarm
  const browser = /Edg/.test(ua) ? "Edge" : /Chrome/.test(ua) ? "Chrome" : /Firefox/.test(ua) ? "Firefox" : /Safari/.test(ua) ? "Safari" : "a browser";
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Windows/.test(ua) ? "Windows" : /Mac/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "a device";
  await sendAlert({
    uid, type: "signin", key: `signin_${fp}`, force: isAdmin,
    title: isAdmin ? "Admin sign-in from a new device" : "New sign-in to your account",
    body: `Signed in with ${browser} on ${os}${ip ? ` (IP ${ip})` : ""} at ${new Date().toUTCString()}. If this wasn't you, change your password now.`,
    link: "/settings",
  });
  return { newDevice: true };
}

async function usersWithDevices(): Promise<string[]> {
  const rows = await adminListDocs("pushTokens").catch(() => []);
  return [...new Set(rows.map((r) => String(r.uid ?? "")).filter(Boolean))];
}

/** Announcement → every user with a registered device. */
export async function broadcastAnnouncement(id: string, title: string, body: string) {
  const cfg = await getAlertConfig();
  if (!cfg.enabled.announcement) return { users: 0 };
  const uids = await usersWithDevices();
  for (const uid of uids) await sendAlert({ uid, type: "announcement", key: `ann_${id}`, title, body, link: "/" }).catch(() => undefined);
  return { users: uids.length };
}

/** Daily job: plan expiry warnings + yesterday's usage summary (credits and pay-as-you-go). */
export async function runDailyAlerts() {
  const cfg = await getAlertConfig();
  const day = new Date().toISOString().slice(0, 10);
  const since = new Date(Date.now() - 86_400_000).toISOString();
  let expiry = 0, usage = 0;

  if (cfg.enabled.plan_expiry) {
    const horizon = new Date(Date.now() + cfg.expiryWarnDays * 86_400_000).toISOString();
    const rows = await adminQuery({
      from: [{ collectionId: "users" }],
      where: { compositeFilter: { op: "AND", filters: [
        { fieldFilter: { field: { fieldPath: "subExpiresAt" }, op: "GREATER_THAN_OR_EQUAL", value: { stringValue: since } } },
        { fieldFilter: { field: { fieldPath: "subExpiresAt" }, op: "LESS_THAN_OR_EQUAL", value: { stringValue: horizon } } },
      ] } },
      limit: 1000,
    } as never).catch(() => []);
    for (const u of rows) {
      const exp = String(u.subExpiresAt);
      const expired = Date.parse(exp) <= Date.now();
      const days = Math.max(0, Math.ceil((Date.parse(exp) - Date.now()) / 86_400_000));
      const r = await sendAlert({
        uid: String(u.id), type: "plan_expiry", key: `expiry_${expired ? "done" : "warn"}_${exp.slice(0, 10)}`,
        title: expired ? "Your plan has expired" : `Your plan expires in ${days} day${days === 1 ? "" : "s"}`,
        body: expired ? "Renew now to restore your plan features and credits." : `Renew before ${new Date(exp).toDateString()} to keep your plan features.`,
        link: "/pricing",
      }).catch(() => null);
      if (r?.sent) expiry++;
    }
  }

  if (cfg.enabled.daily_usage) {
    const tx = await adminQuery({
      from: [{ collectionId: "creditTransactions" }],
      where: { fieldFilter: { field: { fieldPath: "createdAt" }, op: "GREATER_THAN_OR_EQUAL", value: { stringValue: since } } },
      limit: 10000,
    } as never).catch(() => []);
    const per = new Map<string, number>();
    for (const t of tx) {
      const type = String(t.type ?? "");
      if (type !== "spend" && type !== "usage") continue;
      const uid = String(t.uid ?? ""); if (!uid) continue;
      per.set(uid, (per.get(uid) ?? 0) + Math.abs(Number(t.credits ?? t.amount ?? 0) || 0));
    }
    for (const [uid, used] of per) {
      if (used <= 0) continue;
      const r = await sendAlert({ uid, type: "daily_usage", key: `usage_${day}`, title: "Your daily usage", body: `You used ${Math.round(used * 100) / 100} credits in the last 24 hours.`, link: "/ai-usage" }).catch(() => null);
      if (r?.sent) usage++;
    }

    const pl = await adminQuery({
      from: [{ collectionId: "studioPaygLedger" }],
      where: { fieldFilter: { field: { fieldPath: "createdAt" }, op: "GREATER_THAN_OR_EQUAL", value: { stringValue: since } } },
      limit: 10000,
    } as never).catch(() => []);
    const perOrg = new Map<string, number>();
    for (const e of pl) if (e.kind === "charge") perOrg.set(String(e.orgId), (perOrg.get(String(e.orgId)) ?? 0) + Math.abs(Number(e.amount ?? 0)));
    const currency = String((await adminGetDoc("config/studioPayg").catch(() => null))?.currency ?? "");
    for (const [orgId, spent] of perOrg) {
      const org = await adminGetDoc(`organizations/${orgId}`).catch(() => null);
      const owner = org?.ownerUid ? String(org.ownerUid) : ""; if (!owner) continue;
      const acct = await adminGetDoc(`studioPaygAccounts/${orgId}`).catch(() => null);
      const r = await sendAlert({ uid: owner, type: "daily_usage", key: `payg_usage_${orgId}_${day}`, title: "Studio daily usage", body: `Pay-as-you-go spent ${spent.toFixed(2)} ${currency} in the last 24 hours. Balance: ${Number(acct?.balance ?? 0).toFixed(2)} ${currency}.`, link: "/organization/studio" }).catch(() => null);
      if (r?.sent) usage++;
    }
  }
  return { expiry, usage };
}
