import { useEffect, useState } from "react";
import { getBusinessStudioMetrics } from "@/lib/business-workspace.functions";
import { getFirebaseAuth } from "@/lib/firebase";
import { useAuth } from "@/lib/auth-context";
import { BusinessExpiryBanner } from "@/components/business/BusinessExpiryBanner";
import { BusinessStorageMeter } from "@/components/business/BusinessStorageMeter";

type StudioMetrics = Awaited<ReturnType<typeof getBusinessStudioMetrics>>;

/** Loads real server-owned Business subscription and storage records. */
export function BusinessStudioMetrics() {
  const { user } = useAuth();
  const [metrics, setMetrics] = useState<StudioMetrics | null>(null);

  useEffect(() => {
    let current = true;
    setMetrics(null);
    if (!user?.uid) return () => { current = false; };
    void (async () => {
      try {
        const signedIn = getFirebaseAuth().currentUser;
        if (!signedIn || signedIn.uid !== user.uid) return;
        const idToken = await signedIn.getIdToken();
        const result = await getBusinessStudioMetrics({ data: { idToken } });
        if (current) setMetrics(result);
      } catch (error) {
        console.error("Business Studio metrics unavailable", error);
        if (current) setMetrics(null);
      }
    })();
    return () => { current = false; };
  }, [user?.uid]);

  return (
    <>
      <BusinessExpiryBanner
        expiresAtIso={metrics?.access.expiresAt ?? null}
        serverNowIso={metrics?.serverNowIso}
      />
      <BusinessStorageMeter
        usedBytes={metrics?.storage.usedBytes ?? null}
        totalBytes={metrics?.storage.totalBytes ?? null}
        showAddonOffer={metrics?.storage.showAddonOffer ?? false}
        showRenewalOnly={metrics ? metrics.storage.showRenewalOnly : false}
      />
    </>
  );
}
