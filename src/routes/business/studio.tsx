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
        {/* Never display invented business entitlement or storage figures.
            These panels remain explicit about unavailable server records. */}
        <BusinessExpiryBanner expiresAtIso={null} />
        <BusinessStorageMeter
          usedBytes={null}
          totalBytes={null}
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
