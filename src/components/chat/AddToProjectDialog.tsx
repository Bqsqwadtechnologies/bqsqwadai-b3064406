import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getFirebaseAuth } from "@/lib/firebase";
import { attachChatToProject, getOrganizationWorkspace, listOrganizations } from "@/lib/organization.functions";

type Organization = Awaited<ReturnType<typeof listOrganizations>>["organizations"][number];
type Snapshot = Awaited<ReturnType<typeof getOrganizationWorkspace>>;

export function AddToProjectDialog({ chatId, open, onClose }: { chatId: string; open: boolean; onClose: () => void }) {
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [orgId, setOrgId] = useState("");
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [projectId, setProjectId] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const token = async () => {
    const user = getFirebaseAuth().currentUser;
    if (!user) throw new Error("Sign in required.");
    return user.getIdToken();
  };

  const loadOrganizations = useCallback(async () => {
    setLoading(true);
    try {
      const result = await listOrganizations({ data: { idToken: await token() } });
      setOrganizations(result.organizations);
      const firstId = result.organizations[0]?.id ?? "";
      setOrgId(firstId);
      if (firstId) {
        const data = await getOrganizationWorkspace({ data: { idToken: await token(), orgId: firstId } });
        setSnapshot(data);
        setProjectId(data.projects[0]?.id ?? "");
      } else {
        setSnapshot(null);
        setProjectId("");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load organization projects.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) void loadOrganizations();
  }, [open, loadOrganizations]);

  const changeOrganization = async (nextId: string) => {
    setOrgId(nextId);
    setSnapshot(null);
    setProjectId("");
    setLoading(true);
    try {
      const data = await getOrganizationWorkspace({ data: { idToken: await token(), orgId: nextId } });
      setSnapshot(data);
      setProjectId(data.projects[0]?.id ?? "");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load that organization's projects.");
    } finally {
      setLoading(false);
    }
  };

  const attach = async () => {
    if (!orgId || !projectId) return;
    setSaving(true);
    try {
      const result = await attachChatToProject({ data: { idToken: await token(), orgId, projectId, chatId } });
      toast.success("Conversation added to " + result.projectName + ".");
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not add this conversation to the project.");
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="add-chat-project-title" className="w-full max-w-lg space-y-4 rounded-2xl border border-border bg-background p-5 shadow-2xl">
        <div>
          <h2 id="add-chat-project-title" className="text-lg font-semibold">Add conversation to project</h2>
          <p className="mt-1 text-sm text-muted-foreground">This stores a secure reference to your existing conversation; it does not copy the transcript into the project.</p>
        </div>
        {organizations.length === 0 && !loading ? (
          <p className="rounded-lg border p-3 text-sm text-muted-foreground">Create or join an organization before attaching conversations to projects.</p>
        ) : (
          <>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">Organization</span>
              <select value={orgId} onChange={(event) => void changeOrganization(event.target.value)} disabled={loading || saving} className="h-10 w-full rounded-md border border-input bg-background px-3">
                {organizations.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
              </select>
            </label>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">Project</span>
              <select value={projectId} onChange={(event) => setProjectId(event.target.value)} disabled={loading || saving || !snapshot?.projects.length} className="h-10 w-full rounded-md border border-input bg-background px-3">
                {(snapshot?.projects ?? []).map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
              </select>
            </label>
            {snapshot && !snapshot.projects.length && <p className="text-xs text-muted-foreground">This organization has no projects yet. Create one in Organization AI first.</p>}
            {snapshot && !["owner", "org_admin", "department_admin", "manager"].includes(snapshot.me.role) && <p className="text-xs text-muted-foreground">Your organization role may not have permission to attach conversations to projects.</p>}
          </>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={() => void attach()} disabled={loading || saving || !orgId || !projectId}>{saving ? "Adding…" : "Add to project"}</Button>
        </div>
      </section>
    </div>
  );
}
