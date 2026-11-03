import { useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Upload, RefreshCcw } from "lucide-react";
import { useAppConfig } from "./useAppConfig";
import { getFirebaseAuth, firebaseAuthErrorMessage } from "@/lib/firebase";
import { adminBrandingLogoUpload } from "@/lib/alerts.functions";
import { TransparentLogo } from "@/components/TransparentLogo";

export function AdminBranding() {
  const { config, update, isLoading } = useAppConfig();
  const [uploading, setUploading] = useState(false);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      toast.error("Please upload a PNG, JPEG, or WebP image.");
      e.target.value = "";
      return;
    }
    setUploading(true);
    try {
      if (file.size <= 0 || file.size > 5 * 1024 * 1024) throw new Error("Choose an image up to 5 MB.");
      const user = getFirebaseAuth().currentUser;
      if (!user) throw new Error("Please sign in again.");
      const slot = await adminBrandingLogoUpload({
        data: { idToken: await user.getIdToken(), contentType: file.type as "image/png" | "image/jpeg" | "image/webp", size: file.size },
      });
      const response = await fetch(slot.uploadUrl, {
        method: "PUT",
        headers: { "content-type": file.type },
        body: file,
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(payload?.error || `Upload failed (${response.status}).`);
      }
      const logoUrl = slot.fileUrl;
      update({ logoUrl, notificationLogoUrl: logoUrl }, {
        onSuccess: () => toast.success("Logo saved. Website and Android push notifications will use the latest uploaded logo."),
        onError: (error) => toast.error(firebaseAuthErrorMessage(error)),
      });
    } catch (error) {
      toast.error(firebaseAuthErrorMessage(error));
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleReset = () => update({ logoUrl: null, notificationLogoUrl: null }, {
    onSuccess: () => toast.success("Logo reset to default"),
    onError: (error) => toast.error(firebaseAuthErrorMessage(error)),
  });

  return (
    <Card className="panel">
      <CardHeader><CardTitle>Logo & Visual Identity</CardTitle></CardHeader>
      <CardContent className="space-y-6">
        <div className="flex flex-col md:flex-row gap-8 items-start">
          <div className="space-y-4 flex-1">
            <div className="space-y-2">
              <Label className="text-base font-bold text-foreground">App & Push Notification Logo</Label>
              <div className="h-40 w-full bg-background/70 border border-border rounded-xl flex items-center justify-center p-4">
                {config?.logoUrl ? <TransparentLogo src={config.logoUrl.replace(/^https:\/\/bqsqwadai\.com/, "")} width={512} height={512} alt="BQ Sqwad AI notification logo" className="max-h-full max-w-full object-contain" /> : <div className="text-muted-foreground text-sm flex flex-col items-center gap-2"><Bot className="size-12 opacity-20" /><span>Default Logo Active</span></div>}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <div className="relative">
                <Input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleLogoUpload} className="absolute inset-0 opacity-0 cursor-pointer" disabled={uploading || isLoading} />
                <Button variant="hero" size="sm" className="gap-2" disabled={uploading || isLoading}>{uploading ? <Spinner className="size-4 animate-pulse" /> : <Upload className="size-4" />}Change Logo</Button>
              </div>
              <Button variant="silver" size="sm" onClick={handleReset} className="gap-2" disabled={isLoading || (!config?.logoUrl && !config?.notificationLogoUrl)}><RefreshCcw className="size-4" />Reset to Default</Button>
            </div>
            <p className="text-xs text-muted-foreground">Recommended: 512×512 transparent PNG, up to 5 MB. This logo is saved to cloud storage and used for website and Android push notifications.</p>
          </div>
          <div className="w-full md:w-64 space-y-4">
            <div className="panel p-4 bg-muted/30">
              <h4 className="text-sm font-semibold mb-2">Visual Preview</h4>
              <div className="space-y-3">
                <div className="flex items-center gap-2 p-2 rounded-xl bg-background border border-border">
                  <div className="size-6 bg-primary/10 rounded-lg flex items-center justify-center">{config?.logoUrl ? <TransparentLogo src={config.logoUrl.replace(/^https:\/\/bqsqwadai\.com/, "")} width={16} height={16} alt="" className="size-4 object-contain" /> : <Bot className="size-4" />}</div>
                  <span className="text-xs font-bold">{config?.name || "BQ Sqwad AI"}</span>
                </div>
                <div className="text-xs text-muted-foreground italic">Example of logo in navigation bar</div>
              </div>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function Bot({ className }: { className?: string }) {
  return <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}><path d="M12 8V4H8" /><rect width="16" height="12" x="4" y="8" rx="2" /><path d="M2 14h2" /><path d="M20 14h2" /><path d="M15 13v2" /><path d="M9 13v2" /></svg>;
}
