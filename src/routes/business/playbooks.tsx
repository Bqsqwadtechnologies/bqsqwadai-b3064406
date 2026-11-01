import { createFileRoute } from "@tanstack/react-router";
import { BusinessPlaybookConsole } from "@/components/business/BusinessPlaybookConsole";
import { RequireAuth } from "@/components/RequireAuth";

export const Route = createFileRoute("/business/playbooks")({
  component: () => (
    <RequireAuth>
      <BusinessPlaybookConsole workspaceId="default" />
    </RequireAuth>
  ),
});
