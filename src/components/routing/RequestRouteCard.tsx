/**
 * Renders the outcome of the central request router.
 *
 * It never performs the work itself: it verifies the subscription (companion,
 * learning) or the main credit balance (Studio, video) and then hands the user
 * to the existing section that owns that capability. The server re-checks every
 * entitlement and every credit before anything runs.
 */
import { Link } from "@tanstack/react-router";
import { ArrowRight, Coins, Lock, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCredits } from "@/lib/credits-context";
import { useEntitlements } from "@/hooks/useEntitlements";
import { ROUTE_MIN_CREDITS, type RequestRoute } from "@/lib/request-routing";
import { COMPANION_STEP_NAME } from "@/lib/entitlements";

type Destination = { to: string; label: string; title: string };

const DESTINATIONS: Record<RequestRoute["kind"], Destination> = {
  companion: { to: "/companion", label: "Open your companion", title: "AI Companion" },
  advice: { to: "/lifematters", label: "Open Advice", title: "Advice" },
  general: { to: "/chat", label: "Open main chat", title: "BQ Sqwad AI chat" },
  learning: { to: "/learning", label: "Open Learning", title: "Learning" },
  studio_image: { to: "/studio", label: "Open AI Studio", title: "AI Studio — image" },
  studio_music: { to: "/studio", label: "Open AI Studio", title: "AI Studio — music" },
  studio_video: {
    to: "/ai-video-generator",
    label: "Open AI Video Generator",
    title: "AI Video Generator",
  },
};

export function RequestRouteCard({ route }: { route: RequestRoute }) {
  const destination = DESTINATIONS[route.kind];
  const { total } = useCredits();
  const { entitlements } = useEntitlements();
  const needed = ROUTE_MIN_CREDITS[route.kind];
  const shortOnCredits = typeof needed === "number" && total !== null && total < needed;
  const companionTier = entitlements?.companion ?? "free";
  const companionIsFree = route.kind === "companion" && companionTier === "free";

  return (
    <div className="rounded-xl border border-neon/30 bg-neon/5 p-4 text-sm">
      <p className="mb-1 flex items-center gap-2 font-medium text-neon">
        <Sparkles className="size-4" />
        {destination.title}
      </p>
      <p className="text-muted-foreground">{route.reason}</p>

      {companionIsFree && (
        <p className="mt-3 flex items-start gap-2 text-xs text-muted-foreground">
          <Lock className="mt-0.5 size-3.5 shrink-0" />
          You are on {COMPANION_STEP_NAME.free}. Memory, voice and an avatar need a companion plan —
          the free companion is still yours to use right now.
        </p>
      )}

      {typeof needed === "number" && (
        <p className="mt-3 flex items-start gap-2 text-xs text-muted-foreground">
          <Coins className="mt-0.5 size-3.5 shrink-0" />
          {shortOnCredits
            ? `This usually costs around ${needed} credits and you have ${total}. A companion or Learning plan does not cover generation — it is always paid from your main credits.`
            : `Paid from your main credits (about ${needed}+ credits, depending on length and quality).`}
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <Button asChild size="sm" variant={shortOnCredits ? "outline" : "default"}>
          <Link to={destination.to}>
            {destination.label}
            <ArrowRight className="ml-1 size-3.5" />
          </Link>
        </Button>
        {shortOnCredits && (
          <Button asChild size="sm">
            <Link to="/credits">Top up credits</Link>
          </Button>
        )}
        {companionIsFree && (
          <Button asChild size="sm" variant="outline">
            <Link to="/subscribe">See companion plans</Link>
          </Button>
        )}
        {(route.kind === "learning" || route.kind === "advice") && (
          <Button asChild size="sm" variant="outline">
            <Link to="/subscribe">See plans</Link>
          </Button>
        )}
      </div>
    </div>
  );
}