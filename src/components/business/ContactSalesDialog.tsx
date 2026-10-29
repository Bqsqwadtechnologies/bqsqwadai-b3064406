import { useState } from "react";
import { Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { getFirebaseAuth } from "@/lib/firebase";
import { submitBusinessLead } from "@/lib/business.functions";
import { salesSubmit } from "@/lib/admin-tags-tasks.functions";

export function ContactSalesDialog({
  trigger,
  defaultMessage,
}: {
  trigger: React.ReactNode;
  defaultMessage?: string;
}) {
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [form, setForm] = useState({
    name: "",
    email: "",
    company: "",
    phone: "",
    teamSize: "",
    message: defaultMessage ?? "",
  });

  const update =
    (key: keyof typeof form) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((prev) => ({ ...prev, [key]: event.target.value }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSending(true);
    try {
      let idToken: string | undefined;
      try {
        idToken = (await getFirebaseAuth().currentUser?.getIdToken()) ?? undefined;
      } catch {
        idToken = undefined;
      }

      // Always keep the existing business-lead path (immutable integration).
      await submitBusinessLead({
        data: {
          ...(idToken ? { idToken } : {}),
          name: form.name,
          email: form.email,
          company: form.company,
          ...(form.phone ? { phone: form.phone } : {}),
          ...(form.teamSize ? { teamSize: form.teamSize } : {}),
          message: form.message,
        },
      });

      // When signed in, also create the Contact Sales pipeline document + task.
      if (idToken) {
        try {
          await salesSubmit({
            data: {
              idToken,
              company: form.company,
              needs: form.message,
              expectedUsage: form.teamSize || "Not specified",
              contact: [form.name, form.email, form.phone].filter(Boolean).join(" · "),
            },
          });
        } catch {
          // Pipeline failure must not undo a successful lead submission.
        }
      }

      toast.success("Thanks — our team will reach out within one business day.");
      setOpen(false);
      setForm({ name: "", email: "", company: "", phone: "", teamSize: "", message: "" });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not send your request.");
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Talk to BQ Sqwad AI sales</DialogTitle>
          <DialogDescription>
            Tell us about your organisation and we will design the right Business or Enterprise
            deployment with you.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="lead-name">Full name</Label>
              <Input id="lead-name" required value={form.name} onChange={update("name")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lead-email">Work email</Label>
              <Input
                id="lead-email"
                type="email"
                required
                value={form.email}
                onChange={update("email")}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lead-company">Organisation</Label>
              <Input id="lead-company" required value={form.company} onChange={update("company")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lead-phone">Phone (optional)</Label>
              <Input id="lead-phone" value={form.phone} onChange={update("phone")} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="lead-team">Team size (optional)</Label>
              <Input
                id="lead-team"
                placeholder="e.g. 25 staff, 4 branches"
                value={form.teamSize}
                onChange={update("teamSize")}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lead-message">What do you want AI to do?</Label>
            <Textarea
              id="lead-message"
              required
              rows={4}
              value={form.message}
              onChange={update("message")}
            />
          </div>
          <DialogFooter>
            <Button type="submit" variant="hero" disabled={sending}>
              {sending ? (
                <Loader2 className="mr-2 size-4 animate-spin" />
              ) : (
                <Send className="mr-2 size-4" />
              )}
              Send request
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
