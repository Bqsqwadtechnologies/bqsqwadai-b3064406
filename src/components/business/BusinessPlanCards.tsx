/** User-facing Business / Enterprise / Contact Sales plan cards (Prompt I). */
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export type BusinessPlanId = "business" | "enterprise" | "contact_sales";

const PLANS: {
  id: BusinessPlanId;
  title: string;
  subtitle: string;
  bullets: string[];
}[] = [
  {
    id: "business",
    title: "Business",
    subtitle:
      "AI customer-care agents that verify customers securely and work with your own systems.",
    bullets: [
      "Hosted chat and embeddable widget",
      "Secure verification (no OTP/PIN in chat)",
      "Connect your CRM and back-office APIs",
      "Playbooks for common support flows",
    ],
  },
  {
    id: "enterprise",
    title: "Enterprise",
    subtitle: "Unlimited agents, advanced approvals, audit trail and dedicated support.",
    bullets: [
      "Everything in Business",
      "Two-person approval for high-risk actions",
      "Immutable audit trail for compliance",
      "Custom limits with Contact Sales",
    ],
  },
  {
    id: "contact_sales",
    title: "Contact Sales",
    subtitle: "Custom deployment, integrations and pricing, set up by our team.",
    bullets: ["Tailored integrations", "Custom compliance", "Dedicated onboarding"],
  },
];

export function BusinessPlanCards({
  activePlanIds = [],
  onSelect,
  className,
}: {
  activePlanIds?: string[];
  onSelect?: (id: BusinessPlanId) => void;
  className?: string;
}) {
  return (
    <div className={cn("grid gap-4 md:grid-cols-3", className)}>
      {PLANS.map((plan) => {
        const active = activePlanIds.includes(plan.id);
        return (
          <div
            key={plan.id}
            className={cn(
              "bq-premium-card flex flex-col rounded-2xl border bg-card p-6 shadow-sm transition-all",
              active && "border-primary ring-2 ring-primary/20",
            )}
          >
            <h3 className="text-xl font-semibold tracking-tight">{plan.title}</h3>
            <p className="mt-2 text-sm text-muted-foreground">{plan.subtitle}</p>
            <ul className="mt-4 flex-1 space-y-2 text-sm">
              {plan.bullets.map((b) => (
                <li key={b} className="flex gap-2">
                  <span className="text-primary">•</span>
                  <span>{b}</span>
                </li>
              ))}
            </ul>
            <Button
              className="mt-6 w-full"
              variant={active ? "secondary" : "default"}
              onClick={() => onSelect?.(plan.id)}
            >
              {active
                ? "Included in your plan"
                : plan.id === "contact_sales"
                  ? "Contact sales"
                  : "Choose plan"}
            </Button>
          </div>
        );
      })}
    </div>
  );
}
