/**
 * Subtle lock affordance for premium capabilities gated behind an add-on
 * tier. Never claims to enforce anything itself — the real gate is always
 * server-side (see `hasCapability` in learning.server.ts); this is purely a
 * pointer to the Premium Upgrades section.
 */
import { Lock } from "lucide-react";
import { CAPABILITY_ANCHOR_ID } from "@/components/learning/PremiumUpgrades";

export function CapabilityLock({ label }: { label: string }) {
  const scrollToUpgrades = () => {
    document
      .getElementById(CAPABILITY_ANCHOR_ID)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <button
      type="button"
      onClick={scrollToUpgrades}
      className="inline-flex items-center gap-1.5 rounded-full border border-border/60 px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:border-neon/40 hover:text-foreground"
      title="Locked — enforced on our servers. Upgrade to unlock."
    >
      <Lock className="size-3" />
      {label} · Upgrade to unlock
    </button>
  );
}
