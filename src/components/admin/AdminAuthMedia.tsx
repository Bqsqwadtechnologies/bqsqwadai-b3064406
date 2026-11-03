import { useCallback, useEffect, useState } from "react";
import { Save, Upload, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { getFirebaseAuth } from "@/lib/firebase";
import { adminAuthMediaUpload, adminSaveAuthMedia, getAuthMedia, type AuthMedia } from "@/lib/alerts.functions";

async function tok() {
  const u = getFirebaseAuth().currentUser;
  if (!u) throw new Error("Please sign in again.");
  return u.getIdToken();
}

/** Admin: video / image shown behind the sign-in and sign-up screens. */
export function AdminAuthMedia() {
  const [m, setM] = useState<AuthMedia | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { setM(await getAuthMedia()); } catch (e) { toast.error(e instanceof Error ? e.message : "Could not load."); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  if (!m) return <Spinner className="size-10" />;

  const upload = async (kind: "video" | "poster", file: File) => {
    setBusy(kind);
    try {
      const slot = await adminAuthMediaUpload({ data: { idToken: await tok(), kind, contentType: file.type, size: file.size } });
      const res = await fetch(slot.uploadUrl, { method: "PUT", headers: { "content-type": file.type }, body: file });
      if (!res.ok) {
        const payload = await res.json().catch(() => null) as { error?: string } | null;
        throw new Error(payload?.error || `Upload failed (${res.status}).`);
      }
      setM((cur) => cur && { ...cur, [kind === "video" ? "videoUrl" : "posterUrl"]: slot.fileUrl });
      toast.success("Uploaded — press Save to publish it.");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Upload failed"); } finally { setBusy(null); }
  };

  return (
    <Section title="Sign-in & sign-up screen" description="Upload a video (and an optional still image for slow connections) to play behind the sign-in and sign-up forms. The logo and form always stay on top and readable.">
      <div className="space-y-5">
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
            <h3 className="font-semibold">Background video</h3>
            {m.videoUrl ? <video src={m.videoUrl} poster={m.posterUrl || undefined} className="aspect-video w-full rounded-xl bg-background object-cover" muted loop autoPlay playsInline /> : <p className="text-sm text-muted-foreground">No video uploaded.</p>}
            <div className="flex flex-wrap gap-2">
              <label className="inline-flex">
                <input type="file" accept="video/mp4,video/webm,video/quicktime" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload("video", f); e.target.value = ""; }} />
                <span className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-2 text-sm">{busy === "video" ? <Spinner className="size-4" /> : <Upload className="size-4" />}Upload video (MP4/WebM, up to 200 MB)</span>
              </label>
              {m.videoUrl && <Button variant="ghost" size="sm" onClick={() => setM({ ...m, videoUrl: "" })}><Trash2 className="mr-1 size-4" />Remove</Button>}
            </div>
          </div>
          <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
            <h3 className="font-semibold">Still image (optional)</h3>
            {m.posterUrl ? <img src={m.posterUrl} alt="Sign-in background" className="aspect-video w-full rounded-xl object-cover" /> : <p className="text-sm text-muted-foreground">No image uploaded.</p>}
            <div className="flex flex-wrap gap-2">
              <label className="inline-flex">
                <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload("poster", f); e.target.value = ""; }} />
                <span className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-2 text-sm">{busy === "poster" ? <Spinner className="size-4" /> : <Upload className="size-4" />}Upload image</span>
              </label>
              {m.posterUrl && <Button variant="ghost" size="sm" onClick={() => setM({ ...m, posterUrl: "" })}><Trash2 className="mr-1 size-4" />Remove</Button>}
            </div>
          </div>
        </div>
        <div className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2">
          <label className="flex items-center gap-2 text-sm"><Switch checked={m.enabled} onCheckedChange={(v) => setM({ ...m, enabled: v })} />Show on the screens</label>
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-2"><Switch checked={m.showOnSignIn} onCheckedChange={(v) => setM({ ...m, showOnSignIn: v })} />Sign in</label>
            <label className="flex items-center gap-2"><Switch checked={m.showOnSignUp} onCheckedChange={(v) => setM({ ...m, showOnSignUp: v })} />Sign up</label>
          </div>
          <Input value={m.headline} maxLength={120} onChange={(e) => setM({ ...m, headline: e.target.value })} placeholder="Headline over the video (optional)" />
          <Input value={m.subline} maxLength={240} onChange={(e) => setM({ ...m, subline: e.target.value })} placeholder="Short line under the headline (optional)" />
          <label className="space-y-1 text-sm sm:col-span-2"><span className="text-muted-foreground">Darken the video so the form stays readable: {m.overlay}%</span>
            <input type="range" min={0} max={90} value={m.overlay} onChange={(e) => setM({ ...m, overlay: Number(e.target.value) })} className="w-full accent-primary" /></label>
        </div>
        <Button variant="hero" disabled={!!busy} onClick={async () => {
          try { const { updatedAt: _u, ...rest } = m; await adminSaveAuthMedia({ data: { idToken: await tok(), ...rest } }); toast.success("Sign-in screen updated"); }
          catch (e) { toast.error(e instanceof Error ? e.message : "Save failed"); }
        }}><Save className="mr-2 size-4" />Save</Button>
      </div>
    </Section>
  );
}
