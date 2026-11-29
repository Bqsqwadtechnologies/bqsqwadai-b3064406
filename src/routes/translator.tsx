import { createFileRoute, Navigate } from "@tanstack/react-router";

export const Route = createFileRoute("/translator")({
  component: () => <Navigate to="/chat" replace />,
});
