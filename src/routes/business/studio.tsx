import { createFileRoute } from "@tanstack/react-router";
import { RequireAuth } from "@/components/RequireAuth";
import { BusinessToolStudio } from "@/components/business/BusinessToolStudio";
import { BusinessPlaybookConsole } from "@/components/business/BusinessPlaybookConsole";
import { BusinessExpiryBanner } from "@/components/business/BusinessExpiryBanner";
import { BusinessStorageMeter } from "@/components/business/BusinessStorageMeter";

export const Route = createFileRoute("/business/studio")({
  component: () => (
    <RequireAuth>
      <div className="mx-auto flex max-w-6xl flex-col gap-8 p-6">
        <BusinessExpiryBanner
          expiresAtIso={new Date(Date.now() + 12 * 86400000).toISOString()}
          serverNowIso={new Date().toISOString()}
        />
        <BusinessStorageMeter
          usedBytes={2_400_000_000}
          totalBytes={10_737_418_240}
          showAddonOffer={false}
          showRenewalOnly={false}
        />
        <BusinessToolStudio
          onConnect={() => {
            // The settings connector panel owns the authenticated Composio OAuth flow.
            window.location.assign("/settings#connectors");
          }}
        />
        <BusinessPlaybookConsole />
      </div>
    </RequireAuth>
  ),
});
