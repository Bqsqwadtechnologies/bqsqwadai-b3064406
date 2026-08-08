import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { getMyEntitlements } from "@/lib/entitlements.functions";
import type { FeatureId } from "@/lib/entitlements";

type Snapshot = Awaited<ReturnType<typeof getMyEntitlements>>;

/**
 * Loads the signed-in user's entitlements once per session and exposes a `can()`
 * helper for showing or locking UI. Server functions re-check every capability,
 * so a stale snapshot can only affect presentation.
 */
export function useEntitlements() {
  const { user } = useAuth();
  const [data, setData] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!user) {
      setData(null);
      setLoading(false);
      return;
    }
    try {
      const idToken = await user.getIdToken();
      setData(await getMyEntitlements({ data: { idToken } }));
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const can = useCallback(
    (feature: FeatureId) => Boolean(data?.features.includes(feature)),
    [data],
  );

  return { entitlements: data, loading, can, refresh: load };
}
