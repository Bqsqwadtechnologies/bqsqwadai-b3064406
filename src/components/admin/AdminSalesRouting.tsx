import { useEffect, useState } from "react";
import { Mail, Save, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getFirebaseAuth } from "@/lib/firebase";
import { getContactSalesRouting, saveContactSalesRouting } from "@/lib/contact-sales-routing.functions";

async function idToken() {
  const user = getFirebaseAuth().currentUser;
  if (!user) throw new Error("Sign in with an administrator account first.");
  return user.getIdToken();
}

export function AdminSalesRouting() {
  const [recipients, setRecipients] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const load = async () => {
    setLoading(true); setMessage("");
    try {
      const result = await getContactSalesRouting({ data: { idToken: await idToken() } });
      setRecipients(result.recipients.join(", "));
      setMessage(result.configured ? "Admin-configured email routing is active." : "No dashboard recipients saved. The configured environment inbox will be used until you save recipients here.");
    } catch {
      setMessage("Could not load sales routing. Confirm you have Business management permission and retry.");
    } finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);
  const save = async () => {
    const list = [...new Set(recipients.split(/[,\n;]/).map((value) => value.trim().toLowerCase()).filter(Boolean))];
    if (!list.length || list.some((value) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))) {
      setMessage("Enter one or more valid email addresses separated by commas.");
      return;
    }
    setSaving(true); setMessage("");
    try {
      const result = await saveContactSalesRouting({ data: { idToken: await idToken(), recipients: list } });
      setRecipients(result.recipients.join(", "));
      setMessage("Contact Sales notifications will now be sent to the saved staff inboxes. The lead is still saved if email delivery is unavailable.");
    } catch {
      setMessage("Could not save recipients. Confirm your permissions and retry.");
    } finally { setSaving(false); }
  };
  return <section className="panel space-y-4 p-5">
    <div className="flex items-center gap-2"><Mail className="size-5 text-primary" /><h3 className="font-semibold">Contact Sales email routing</h3></div>
    <p className="text-sm text-muted-foreground">Choose which staff inboxes receive new website and Android Contact Sales requests. Leads are saved to the shared admin inbox first; email notification is best-effort and never deletes a saved lead.</p>
    <label className="block text-sm font-medium" htmlFor="sales-routing-recipients">Staff email addresses</label>
    <Input id="sales-routing-recipients" value={recipients} onChange={(e) => setRecipients(e.target.value)} placeholder="sales@company.com, admin@company.com" />
    <div className="flex flex-wrap gap-2"><Button onClick={() => void save()} disabled={saving || loading} className="gap-2"><Save className="size-4" />{saving ? "Saving…" : "Save recipients"}</Button><Button variant="outline" onClick={() => void load()} disabled={loading || saving} className="gap-2"><RefreshCw className="size-4" />{loading ? "Loading…" : "Refresh"}</Button></div>
    {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
  </section>;
}
