import { useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { verifyBusinessVerificationLink } from "@/lib/business-services.functions";

type VerificationResult = Awaited<ReturnType<typeof verifyBusinessVerificationLink>>;
const STEP_COPY = {
  phone_ownership: { title: "Phone ownership", description: "Confirm control of your phone number on the business's official verification page." },
  bvn_nin: { title: "BVN / NIN verification", description: "Complete the requested identity check directly with the business's official verification provider." },
  document: { title: "Identity document", description: "Submit the requested document directly on the business's official verification page." },
  face: { title: "Face verification", description: "Complete the face check directly on the business's official verification page." },
} as const;

export const Route = createFileRoute("/verify/$token")({ component: VerifyPage });

function VerifyPage() {
  const { token } = Route.useParams();
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const verificationStarted = useRef(false);

  useEffect(() => {
    if (verificationStarted.current) return;
    verificationStarted.current = true;
    let active = true;
    void verifyBusinessVerificationLink({ data: { token } })
      .then((value) => { if (active) setResult(value); })
      .catch(() => { if (active) setError("This link is invalid, expired, or has already been used. Ask the business for a new link."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  if (loading) return <main className="mx-auto grid min-h-[60vh] max-w-md place-content-center p-6 text-center"><p className="text-sm text-muted-foreground">Checking your secure verification link…</p></main>;
  if (error || !result) return <main className="mx-auto grid min-h-[60vh] max-w-md content-center gap-3 p-6"><h1 className="text-xl font-semibold">Verification link unavailable</h1><p className="text-sm text-muted-foreground">{error ?? "Request a new link from the business."}</p><a className="text-sm underline" href="/">Return to BQ Sqwad AI</a></main>;

  const step = STEP_COPY[result.step];
  return <main className="mx-auto grid min-h-[60vh] max-w-md content-center gap-4 p-6">
    <div className="rounded-2xl border bg-card p-6">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Secure business verification</p>
      <h1 className="mt-2 text-2xl font-semibold">{step.title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{step.description}</p>
      <p className="mt-4 text-sm">Requested by <strong>{result.businessName}</strong>.</p>
      <p className="mt-3 text-xs text-muted-foreground">Your identity details are submitted directly to the business's official provider. BQ Sqwad AI does not collect or store your OTP, BVN, NIN, document images, or face data on this page.</p>
      <Button className="mt-5 w-full" onClick={() => window.location.assign(result.officialLink)}>Continue to official verification</Button>
    </div>
  </main>;
}
