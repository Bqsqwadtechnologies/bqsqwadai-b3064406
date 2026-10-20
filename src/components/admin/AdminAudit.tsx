import { useEffect, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { BellRing, ScrollText } from "lucide-react";
import { toast } from "sonner";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getFirebaseAuth } from "@/lib/firebase";
import { adminAcknowledgeAlert, adminListAudit } from "@/lib/admin-learning.functions";

type Data = Awaited<ReturnType<typeof adminListAudit>>;

async function token() {
  const current = getFirebaseAuth().currentUser;
  if (!current) throw new Error("Please sign in again.");
  return current.getIdToken();
}

export function AdminAudit() {
  const [data, setData] = useState<Data | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState<string | null>(null);

  const load = async (term = search) => {
    setLoading(true);
    try {
      const result = await adminListAudit({
        data: {
          idToken: await token(),
          limit: 200,
          ...(term.trim() ? { search: term.trim() } : {}),
        },
      });
      setData(result);
      setDenied(null);
    } catch (error) {
      setDenied(error instanceof Error ? error.message : "Access denied");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (denied) {
    return (
      <Section className="py-8">
        <div className="panel p-6 text-sm text-muted-foreground">{denied}</div>
      </Section>
    );
  }

  const acknowledge = async (id: string) => {
    try {
      await adminAcknowledgeAlert({ data: { idToken: await token(), id } });
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not acknowledge");
    }
  };

  const open = (data?.alerts ?? []).filter((a) => !a.acknowledged);

  return (
    <Section className="py-12">
      <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold">
        <ScrollText className="size-5 text-neon" /> Audit trail
      </h2>

      {open.length > 0 && (
        <div className="panel mb-4 p-0">
          <p className="flex items-center gap-2 border-b border-border/40 px-4 py-3 text-sm font-semibold">
            <BellRing className="size-4 text-destructive" /> Real-time alerts ({open.length})
          </p>
          <ul className="divide-y divide-border/40 text-sm">
            {open.map((a) => (
              <li key={a.id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate">{a.summary}</p>
                  <p className="text-xs text-muted-foreground">
                    {a.actorEmail} · {a.action} · {a.createdAt.slice(0, 19).replace("T", " ")}
                  </p>
                </div>
                <Button size="sm" variant="ghost" onClick={() => acknowledge(a.id)}>
                  Acknowledge
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <form
        className="mb-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void load();
        }}
      >
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by admin, action, target or IP"
          aria-label="Search the audit log"
        />
        <Button type="submit" variant="silver" size="sm" disabled={loading}>
          {loading && <Spinner className="mr-2 size-4 animate-pulse" />}
          Search
        </Button>
      </form>

      <div className="panel overflow-x-auto p-0">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="border-b border-border/60 text-xs text-muted-foreground uppercase">
            <tr>
              <th className="px-4 py-3">When</th>
              <th className="px-4 py-3">Admin</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Summary</th>
              <th className="px-4 py-3">IP</th>
            </tr>
          </thead>
          <tbody>
            {(data?.entries ?? []).map((e) => (
              <tr key={e.id} className="border-b border-border/40 last:border-0">
                <td className="px-4 py-3 text-xs whitespace-nowrap text-muted-foreground">
                  {e.createdAt.slice(0, 19).replace("T", " ")}
                </td>
                <td className="px-4 py-3">
                  <p>{e.actorEmail || e.actorUid}</p>
                  <p className="text-xs text-muted-foreground">{e.role}</p>
                </td>
                <td className="px-4 py-3">
                  <span
                    className={
                      e.severity === "alert"
                        ? "text-destructive"
                        : e.severity === "sensitive"
                          ? "text-neon"
                          : ""
                    }
                  >
                    {e.action}
                  </span>
                  <p className="text-xs text-muted-foreground">{e.target}</p>
                </td>
                <td className="px-4 py-3 text-xs">{e.summary}</td>
                <td className="px-4 py-3 text-xs text-muted-foreground">{e.ip ?? "—"}</td>
              </tr>
            ))}
            {!loading && (data?.entries ?? []).length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                  Nothing recorded yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Section>
  );
}
