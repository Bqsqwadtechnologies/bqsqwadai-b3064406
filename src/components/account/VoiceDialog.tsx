/**
 * AI voice picker in the three-dot menu. The choice is saved to the account
 * profile when signed in, and to this device otherwise, so every voice feature
 * (Live Voice, Live Camera, translator) uses the same voice.
 */
import { useEffect, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { Volume2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { VoicePicker } from "@/components/voice/VoicePicker";
import { useAuth } from "@/lib/auth-context";
import { getFirebaseAuth } from "@/lib/firebase";
import { updateMyProfile } from "@/lib/account.functions";
import { readLocalVoice, writeLocalVoice } from "@/lib/voice-preference";
import { DEFAULT_VOICE_ID, voiceById } from "@/lib/voices";

export function VoiceDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (next: boolean) => void;
}) {
  const { profile, refreshProfile } = useAuth();
  const [voiceId, setVoiceId] = useState(DEFAULT_VOICE_ID);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setVoiceId(voiceById(profile?.voiceId)?.id ?? readLocalVoice());
  }, [profile?.voiceId, open]);

  const choose = async (next: string) => {
    setVoiceId(next);
    writeLocalVoice(next);
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    setSaving(true);
    try {
      await updateMyProfile({ data: { idToken: await current.getIdToken(), voiceId: next } });
      await refreshProfile();
    } catch {
      toast.error("Saved on this device, but we could not sync it to your account.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Volume2 className="size-4 text-neon" /> AI voice type
          </DialogTitle>
          <DialogDescription>
            Pick the voice BQ Sqwad AI speaks with everywhere. Tap play to preview.
          </DialogDescription>
        </DialogHeader>
        <VoicePicker value={voiceId} onChange={(v) => void choose(v)} lang="en" />
        <DialogFooter>
          <Button variant="hero" onClick={() => onOpenChange(false)}>
            {saving && <Spinner className="mr-2 size-4 animate-pulse" />}
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
