import { useState, useEffect } from "react";
import { Spinner } from "@/components/ui/spinner";
import { useAppConfig } from "./useAppConfig";
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Save, Upload } from "lucide-react";

export function AdminAppConfig() {
  const { config, update, isLoading } = useAppConfig();
  const [form, setForm] = useState({
    name: "",
    shortDescription: "",
    fullDescription: "",
    logoUrl: "",
    faviconUrl: "",
  });

  useEffect(() => {
    if (config) {
      setForm({
        name: config.name || "",
        shortDescription: config.shortDescription || "",
        fullDescription: config.fullDescription || "",
        logoUrl: config.logoUrl || "",
        faviconUrl: config.faviconUrl || "",
      });
    }
  }, [config]);

  const dirty = Boolean(
    config && (
      form.name !== (config.name || "") ||
      form.shortDescription !== (config.shortDescription || "") ||
      form.fullDescription !== (config.fullDescription || "") ||
      form.logoUrl !== (config.logoUrl || "") ||
      form.faviconUrl !== (config.faviconUrl || "")
    )
  );

  const handleSave = () => {
    update(form, {
      onSuccess: () => toast.success("Configuration saved successfully"),
      onError: (err) => toast.error(`Failed to save: ${err}`),
    });
  };

  if (isLoading && !config) {
    return (
      <div className="flex justify-center p-8">
        <Spinner className="animate-pulse text-primary" />
      </div>
    );
  }

  return (
    <Card className="panel">
      <CardHeader>
        <CardTitle>Application Configuration</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="app-name" className="text-base font-bold text-white">App Name</Label>
          <Input 
            id="app-name"
            value={form.name} 
            onChange={e => setForm({...form, name: e.target.value})} 
            className="h-12 text-base border-white/20 bg-black/40 focus:border-neon/60"
          />
        </div>
        
        <div className="space-y-2">
          <Label htmlFor="short-desc" className="text-base font-bold text-white">Short Description</Label>
          <Input 
            id="short-desc"
            value={form.shortDescription} 
            onChange={e => setForm({...form, shortDescription: e.target.value})} 
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="full-desc" className="text-base font-bold text-white">Full Description</Label>
          <Textarea 
            id="full-desc"
            value={form.fullDescription} 
            onChange={e => setForm({...form, fullDescription: e.target.value})} 
            rows={4}
            className="text-base border-white/20 bg-black/40 focus:border-neon/60"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="logo-url" className="text-base font-bold text-white">Logo URL</Label>
            <div className="flex gap-2">
              <Input 
                id="logo-url"
                value={form.logoUrl} 
                onChange={e => setForm({...form, logoUrl: e.target.value})} 
              />
              {form.logoUrl && <img src={form.logoUrl} className="h-10 w-10 object-contain rounded border" />}
            </div>
          </div>
          
          <div className="space-y-2">
            <Label htmlFor="favicon-url" className="text-base font-bold text-white">Favicon URL</Label>
            <div className="flex gap-2">
              <Input 
                id="favicon-url"
                value={form.faviconUrl} 
                onChange={e => setForm({...form, faviconUrl: e.target.value})} 
              />
              {form.faviconUrl && <img src={form.faviconUrl} className="h-8 w-8 object-contain" />}
            </div>
          </div>
        </div>
      </CardContent>
      <CardFooter className="flex flex-col items-end gap-3 border-t pt-4">
        {dirty && (
          <p className="text-xs text-amber-500 font-medium">
            You have unsaved changes.
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button 
            variant="ghost" 
            onClick={() => setForm({
              name: config?.name || "",
              shortDescription: config?.shortDescription || "",
              fullDescription: config?.fullDescription || "",
              logoUrl: config?.logoUrl || "",
              faviconUrl: config?.faviconUrl || "",
            })}
            disabled={!dirty || isLoading}
          >
            Discard
          </Button>
          <Button onClick={handleSave} disabled={!dirty || isLoading} className="gap-2">
            {isLoading ? <Spinner className="animate-pulse size-4" /> : <Save className="size-4" />}
            Save Changes
          </Button>
        </div>
      </CardFooter>
    </Card>
  );
}
