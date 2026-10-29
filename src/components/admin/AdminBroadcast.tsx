import { useState } from "react";
import { Loader2, Megaphone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { getFirebaseAuth } from "@/lib/firebase";
import { adminCreateBroadcast } from "@/lib/admin-broadcast.functions";

export function AdminBroadcast() {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [requireAck, setRequireAck] = useState(true);
  const [busy, setBusy] = useState(false);

  const send = async () => {
    if (title.trim().length < 2 || body.trim().length < 2) {
      toast.error("Title and message are required.");
      return;
    }
    setBusy(true);
    try {
      const user = getFirebaseAuth().currentUser;
      if (!user) throw new Error("Sign in again.");
      const idToken = await user.getIdToken();
      const res = await adminCreateBroadcast({
        data: {
          idToken,
          title: title.trim(),
          body: body.trim(),
          requireAcknowledge: requireAck,
          link: "/chat",
        },
      });
      toast.success(`Broadcast queued for ${res.sent} users.`);
      setTitle("");
      setBody("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not send.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-border/60 p-5">
      <div className="flex items-center gap-2">
        <Megaphone className="size-5 text-primary" />
        <h3 className="font-semibold">Broadcast to all users</h3>
      </div>
      <p className="text-sm text-muted-foreground">
        Message is delivered to every account. If "require acknowledge" is on, users must tap
        the notice before they can use chat.
      </p>
      <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" />
      <Textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={5}
        placeholder="Message body"
      />
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={requireAck}
          onChange={(e) => setRequireAck(e.target.checked)}
        />
        Require acknowledge before chat
      </label>
      <Button disabled={busy} onClick={() => void send()} className="gap-2">
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Megaphone className="size-4" />}
        Send broadcast
      </Button>
    </div>
  );
}
