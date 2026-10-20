import { useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Upload, Trash2, Check, RefreshCcw } from "lucide-react";
import { useAppConfig } from "./useAppConfig";

export function AdminBranding() {
  const { config, update, isLoading } = useAppConfig();
  const [uploading, setUploading] = useState(false);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error("Please upload an image file");
      return;
    }

    setUploading(true);
    try {
      // In a real implementation, this would upload to Firebase Storage
      // For now, we'll simulate it or use a placeholder if needed
      // Mocking the upload process
      await new Promise(resolve => setTimeout(resolve, 1500));
      
      // Assume the upload returns a URL
      const mockUrl = URL.createObjectURL(file); 
      
      update({ logoUrl: mockUrl }, {
        onSuccess: () => toast.success("Logo updated successfully"),
        onError: () => toast.error("Failed to update logo")
      });
    } catch (err) {
      toast.error("Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const handleReset = () => {
    update({ logoUrl: null }, {
      onSuccess: () => toast.success("Logo reset to default"),
    });
  };

  return (
    <Card className="panel">
      <CardHeader>
        <CardTitle>Logo & Visual Identity</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex flex-col md:flex-row gap-8 items-start">
          <div className="space-y-4 flex-1">
            <div className="space-y-2">
              <Label className="text-base font-bold text-white">Current App Logo</Label>
              <div className="h-40 w-full bg-black/50 border border-border/50 rounded-lg flex items-center justify-center p-4">
                {config?.logoUrl ? (
                  <img src={config.logoUrl} alt="App Logo" className="max-h-full max-w-full object-contain" />
                ) : (
                  <div className="text-muted-foreground text-sm flex flex-col items-center gap-2">
                    <Bot className="size-12 opacity-20" />
                    <span>Default Logo Active</span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <div className="relative">
                <Input
                  type="file"
                  accept="image/*"
                  onChange={handleLogoUpload}
                  className="absolute inset-0 opacity-0 cursor-pointer"
                  disabled={uploading || isLoading}
                />
                <Button variant="hero" size="sm" className="gap-2" disabled={uploading || isLoading}>
                  {uploading ? <Spinner className="size-4 animate-pulse" /> : <Upload className="size-4" />}
                  Change Logo
                </Button>
              </div>
              <Button variant="silver" size="sm" onClick={handleReset} className="gap-2" disabled={isLoading || !config?.logoUrl}>
                <RefreshCcw className="size-4" />
                Reset to Default
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Recommended: 512x512px transparent PNG. The logo will be scaled automatically.
            </p>
          </div>

          <div className="w-full md:w-64 space-y-4">
            <div className="panel p-4 bg-muted/30">
              <h4 className="text-sm font-semibold mb-2">Visual Preview</h4>
              <div className="space-y-3">
                <div className="flex items-center gap-2 p-2 rounded bg-background border">
                  <div className="size-6 bg-primary/20 rounded flex items-center justify-center">
                    {config?.logoUrl ? <img src={config.logoUrl} className="size-4" /> : <Bot className="size-4" />}
                  </div>
                  <span className="text-xs font-bold">{config?.name || "BQ Sqwad AI"}</span>
                </div>
                <div className="text-[10px] text-muted-foreground italic">
                  Example of logo in navigation bar
                </div>
              </div>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// Simple internal Bot icon since we can't easily import from lucide-react in a standalone snippet if not already there
function Bot({ className }: { className?: string }) {
  return (
    <svg 
      xmlns="http://www.w3.org/2000/svg" 
      width="24" 
      height="24" 
      viewBox="0 0 24 24" 
      fill="none" 
      stroke="currentColor" 
      strokeWidth="2" 
      strokeLinecap="round" 
      strokeLinejoin="round" 
      className={className}
    >
      <path d="M12 8V4H8" />
      <rect width="16" height="12" x="4" y="8" rx="2" />
      <path d="M2 14h2" />
      <path d="M20 14h2" />
      <path d="M15 13v2" />
      <path d="M9 13v2" />
    </svg>
  );
}
