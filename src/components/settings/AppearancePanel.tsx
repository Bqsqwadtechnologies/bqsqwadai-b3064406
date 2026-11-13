import { useState, useRef } from 'react';
import { useThemeStore, DEFAULT_THEME, type AppTheme } from '@/lib/theme-store';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Input } from '@/components/ui/input';

import { toast } from 'sonner';
import { 
  Palette, 
  Image as ImageIcon, 
  RefreshCcw, 
  Upload, 
  Check, 
  Maximize2,
  Type,
  Layout as LayoutIcon,
  Moon,
  Sun,
  Monitor,
  X
} from 'lucide-react';

import { useAuth } from '@/lib/auth-context';
import { getFirebaseAuth } from '@/lib/firebase';
import { updateMyProfile, saveChatBackgroundToAccount } from '@/lib/account.functions';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { getBucket } from '@/lib/firebase';

async function prepareWallpaperUpload(file: File): Promise<File> {
  // Normalize every uploaded wallpaper to JPEG, not only oversized files.
  // This keeps HEIC/PNG/WebP source formats from being unreadable by older
  // Android BitmapFactory versions after cross-device account sync.
  const limit = 4.7 * 1024 * 1024;
  if (typeof createImageBitmap !== "function") {
    if (file.type === "image/jpeg" && file.size < limit) return file;
    throw new Error("This browser cannot prepare the selected photo. Please choose a JPEG image smaller than 5 MB.");
  }
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 2560 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not prepare this photo for upload.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.9, 0.84, 0.78, 0.7, 0.62]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (blob && blob.size < limit) {
        const base = file.name.replace(/\.[^.]+$/, "") || "chat-background";
        return new File([blob], `${base}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
      }
    }
    throw new Error("This photo is still too large after optimization. Please choose another image.");
  } finally {
    bitmap.close();
  }
}

const PRESET_THEMES = [
  { 
    id: 'dark', 
    name: 'Dark (Default)', 
    icon: Moon,
    theme: { ...DEFAULT_THEME, id: 'dark', background: '#070A10', primary: '#5BA9FF', secondary: '#0D1119', bubble: '#0D1119', userBubble: '#5BA9FF', aiBubble: '#0D1119', button: '#5BA9FF' } 
  },
  { 
    id: 'light', 
    name: 'Light', 
    icon: Sun,
    theme: {
      ...DEFAULT_THEME,
      id: 'light',
      background: 'oklch(0.99 0.005 255)',
      primary: '#1565C0',
      secondary: 'oklch(0.95 0.006 255)',
      bubble: 'oklch(0.95 0.006 255)',
      userBubble: '#1565C0',
      aiBubble: 'oklch(0.95 0.006 255)',
      overlay: 0.1,
    }
  },
  {
    id: 'amoled',
    name: 'AMOLED',
    icon: Monitor,
    theme: {
      ...DEFAULT_THEME,
      id: 'amoled',
      background: '#000000',
      secondary: '#000000',
      bubble: '#0f172a',
    }
  },
  {
    id: 'blue',
    name: 'Ocean Blue',
    icon: Palette,
    theme: {
      ...DEFAULT_THEME,
      id: 'blue',
      background: '#031216',
      primary: '#64B5F6',
      secondary: '#071C21',
      bubble: '#071C21',
      userBubble: '#64B5F6',
      aiBubble: '#071C21',
      button: '#64B5F6',
    }
  },
  {
    id: 'purple',
    name: 'Cyber Purple',
    icon: Palette,
    theme: {
      ...DEFAULT_THEME,
      id: 'purple',
      background: '#090713',
      primary: '#CE93D8',
      secondary: '#120D1E',
      bubble: '#120D1E',
      userBubble: '#CE93D8',
      aiBubble: '#120D1E',
      button: '#CE93D8',
    }
  },
  {
    id: 'green',
    name: 'Forest Green',
    icon: Palette,
    theme: {
      ...DEFAULT_THEME,
      id: 'green',
      background: '#031216',
      primary: '#A5D6A7',
      secondary: '#071C21',
      bubble: '#071C21',
      userBubble: '#A5D6A7',
      aiBubble: '#071C21',
      button: '#A5D6A7',
    }
  },
  {
    id: 'system',
    name: 'System',
    icon: Monitor,
    theme: { ...DEFAULT_THEME, id: 'system', background: '#F7F9FC', primary: '#1565C0', secondary: '#FFFFFF', bubble: '#FFFFFF', userBubble: '#1565C0', aiBubble: '#FFFFFF', button: '#1565C0' }
  },
  {
    id: 'midnight',
    name: 'Midnight',
    icon: Moon,
    theme: { ...DEFAULT_THEME, id: 'midnight', background: '#040711', primary: '#9FA8DA', secondary: '#080D1B', bubble: '#080D1B', userBubble: '#9FA8DA', aiBubble: '#080D1B', button: '#9FA8DA' }
  },
  {
    id: 'ocean',
    name: 'Ocean',
    icon: Palette,
    theme: { ...DEFAULT_THEME, id: 'ocean', background: '#031216', primary: '#64B5F6', secondary: '#071C21', bubble: '#071C21', userBubble: '#64B5F6', aiBubble: '#071C21', button: '#64B5F6' }
  },
  {
    id: 'aurora',
    name: 'Aurora',
    icon: Palette,
    theme: { ...DEFAULT_THEME, id: 'aurora', background: '#090713', primary: '#CE93D8', secondary: '#120D1E', bubble: '#120D1E', userBubble: '#CE93D8', aiBubble: '#120D1E', button: '#CE93D8' }
  },
  {
    id: 'sunset',
    name: 'Sunset',
    icon: Palette,
    theme: { ...DEFAULT_THEME, id: 'sunset', background: '#0E1016', primary: '#FFD180', secondary: '#151A24', bubble: '#151A24', userBubble: '#FFD180', aiBubble: '#151A24', button: '#FFD180' }
  }
];

const PRESET_WALLPAPERS = [
  { id: 'abstract', name: 'Abstract', url: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=2000' },
  { id: 'futuristic', name: 'Futuristic', url: 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?q=80&w=2000' },
  { id: 'space', name: 'Space', url: 'https://images.unsplash.com/photo-1446776811953-b23d57bd21aa?q=80&w=2000' },
  { id: 'nature', name: 'Nature', url: 'https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?q=80&w=2000' },
  { id: 'minimal', name: 'Minimal', url: 'https://images.unsplash.com/photo-1494438639946-1ebd1d20bf85?q=80&w=2000' },
];

export function AppearancePanel() {
  const { theme, setTheme, resetTheme } = useThemeStore();
  const { refreshProfile } = useAuth();
  const [activeTab, setActiveTab] = useState<'theme' | 'wallpaper' | 'custom'>('theme');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);

  const saveToCloud = async (patch: Partial<AppTheme>): Promise<boolean> => {
    const current = getFirebaseAuth().currentUser;
    if (!current) return false;

    setSaving(true);
    try {
      const idToken = await current.getIdToken();
      const nextTheme = { ...theme, ...patch } as AppTheme;
      await updateMyProfile({ data: { idToken, theme: nextTheme as any } });

      // Keep the native app's appearance controls on the same account-level
      // preference contract. The native settings endpoint also projects these
      // values into users/{uid}.theme for the website.
      const modeByTheme: Record<string, string> = {
        light: "light", system: "system", dark: "dark", amoled: "amoled",
        blue: "ocean", purple: "aurora", green: "ocean",
        midnight: "midnight", ocean: "ocean", aurora: "aurora", sunset: "sunset",
      };
      const accentByColor: Array<[string, string]> = [
        ["#2196f3", "blue"], ["#3b82f6", "blue"], ["#1565c0", "blue"], ["#64b5f6", "blue"],
        ["#5c6bc0", "indigo"], ["#3949ab", "indigo"], ["#9fa8da", "indigo"],
        ["#7e57c2", "violet"], ["#a855f7", "violet"], ["#ce93d8", "violet"], ["#6a1b9a", "violet"],
        ["#26a69a", "teal"], ["#00695c", "teal"], ["#80cbc4", "teal"],
        ["#43a047", "emerald"], ["#22c55e", "emerald"], ["#a5d6a7", "emerald"], ["#2e7d32", "emerald"],
        ["#ffa000", "amber"], ["#ffd180", "amber"], ["#8a4b00", "amber"],
        ["#78909c", "graphite"], ["#b0bec5", "graphite"], ["#455a64", "graphite"], ["#5ba9ff", "signature"],
      ];
      const primary = String(nextTheme.primary || "").toLowerCase();
      const accent = accentByColor.find(([hex]) => primary === hex)?.[1] ?? "signature";
      const background = String(nextTheme.background || "").toLowerCase();
      const backgroundMatch = /^#([0-9a-f]{6})$/i.exec(background);
      const backgroundRgb = backgroundMatch ? Number.parseInt(backgroundMatch[1], 16) : 0xffffff;
      const backgroundLuminance = (0.2126 * ((backgroundRgb >> 16) & 255) + 0.7152 * ((backgroundRgb >> 8) & 255) + 0.0722 * (backgroundRgb & 255)) / 255;
      const mode = modeByTheme[nextTheme.id] ??
        (nextTheme.id === "custom" ? (background === "#000000" ? "amoled" : backgroundLuminance < 0.5 ? "dark" : "light") : "light");
      const response = await fetch("/api/native/settings", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ settings: { theme_mode: mode, accent_palette: accent } }),
      });
      if (!response.ok) throw new Error("Appearance saved, but cross-platform sync failed.");
      await refreshProfile();
      return true;
    } catch (error) {
      console.error('Failed to sync theme', error);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error("Choose an image file.");
      input.value = "";
      return;
    }
    if (file.size <= 0) {
      toast.error("The selected image is empty. Choose another photo.");
      input.value = "";
      return;
    }
    const current = getFirebaseAuth().currentUser;
    if (!current) {
      toast.error("Sign in to save a wallpaper to your account.");
      input.value = "";
      return;
    }
    setSaving(true);
    try {
      const uploadFile = await prepareWallpaperUpload(file);
      const safeName = uploadFile.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-100) || "wallpaper.jpg";
      const objectRef = ref(getBucket(), `avatars/${current.uid}/wallpapers/${Date.now()}-${safeName}`);
      await uploadBytes(objectRef, uploadFile, { contentType: uploadFile.type });
      const url = await getDownloadURL(objectRef);
      const idToken = await current.getIdToken();
      const result = await saveChatBackgroundToAccount({
        data: {
          idToken,
          uploadId: crypto.randomUUID(),
          url,
          brightness: theme.brightness,
        },
      });
      setTheme({ wallpaper: url });
      await refreshProfile();
      toast.success(`Wallpaper saved and synced with Android. ${result.creditsCharged} credits used.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Wallpaper upload failed.");
    } finally {
      setSaving(false);
      input.value = "";
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-3 p-2 bg-muted/40 rounded-2xl w-fit">
        <Button 
          variant={activeTab === 'theme' ? 'hero' : 'ghost'} 
          size="xl" 
          onClick={() => setActiveTab('theme')}
          className="h-14 px-8 text-lg font-bold"
        >
          <Palette className="mr-3 size-6" /> Themes
        </Button>
        <Button 
          variant={activeTab === 'wallpaper' ? 'hero' : 'ghost'} 
          size="xl" 
          onClick={() => setActiveTab('wallpaper')}
          className="h-14 px-8 text-lg font-bold"
        >
          <ImageIcon className="mr-3 size-6" /> Wallpapers
        </Button>
        <Button 
          variant={activeTab === 'custom' ? 'hero' : 'ghost'} 
          size="xl" 
          onClick={() => setActiveTab('custom')}
          className="h-14 px-8 text-lg font-bold"
        >
          <LayoutIcon className="mr-3 size-6" /> Customize
        </Button>
      </div>


      {activeTab === 'theme' && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {PRESET_THEMES.map((preset) => (
            <button
              key={preset.id}
              onClick={() => {
                setTheme(preset.theme);
                saveToCloud(preset.theme);
              }}
              className={`p-6 rounded-2xl border-2 transition text-left relative group ${
                theme.id === preset.id ? 'border-neon ring-2 ring-neon/20' : 'border-white/10 hover:border-neon/40'
              }`}
              style={{ background: preset.theme.background, color: preset.theme.id === 'light' ? '#000' : '#fff' }}
            >
              <preset.icon className="size-6 mb-3" />
              <p className="text-base font-black uppercase tracking-tight">{preset.name}</p>
              {theme.id === preset.id && (
                <div className="absolute top-2 right-2 bg-neon rounded-full p-0.5">
                  <Check className="size-3 text-black" />
                </div>
              )}
            </button>
          ))}
        </div>
      )}

      {activeTab === 'wallpaper' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <button
              onClick={() => fileInputRef.current?.click()}
              className="aspect-video rounded-xl border border-dashed border-border/60 hover:border-neon/40 flex flex-col items-center justify-center gap-2 transition bg-muted/20"
            >
              <Upload className="size-5 text-muted-foreground" />
              <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Upload device</span>
              <input 
                type="file" 
                ref={fileInputRef} 
                className="hidden" 
                accept="image/*"
                onChange={handleFileUpload} 
              />
            </button>
            {PRESET_WALLPAPERS.map((wp) => (
              <button
                key={wp.id}
                onClick={() => {
                  setTheme({ wallpaper: wp.url });
                  saveToCloud({ wallpaper: wp.url });
                }}
                className={`aspect-video rounded-xl border overflow-hidden relative group transition ${
                  theme.wallpaper === wp.url ? 'border-neon ring-1 ring-neon/50' : 'border-border/60'
                }`}
              >
                <img src={wp.url} alt={wp.name} className="size-full object-cover transition group-hover:scale-110" />
                <div className="absolute inset-0 bg-black/40 flex items-end p-2 opacity-0 group-hover:opacity-100 transition">
                  <span className="text-[10px] text-white uppercase font-bold">{wp.name}</span>
                </div>
                {theme.wallpaper === wp.url && (
                  <div className="absolute top-1 right-1 bg-neon rounded-full p-0.5">
                    <Check className="size-2 text-black" />
                  </div>
                )}
              </button>
            ))}
            <button
              onClick={() => {
                setTheme({ wallpaper: null });
                saveToCloud({ wallpaper: null });
              }}
              className="aspect-video rounded-xl border border-border/60 flex flex-col items-center justify-center gap-2 transition hover:bg-muted/40"
            >
              <X className="size-4" />
              <span className="text-[10px] text-muted-foreground uppercase">None</span>
            </button>
          </div>

          {theme.wallpaper && (
            <div className="space-y-4 p-4 rounded-2xl border border-border/60 bg-muted/20">
              <h3 className="text-lg font-bold uppercase tracking-widest text-white flex items-center gap-3">
                <Maximize2 className="size-4" /> Wallpaper Controls
              </h3>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-3">
                  <div className="flex justify-between items-center">
                    <Label className="text-lg font-black uppercase tracking-[0.1em] text-white">Opacity</Label>
                    <span className="text-lg font-black text-white/60 tabular-nums">{Math.round(theme.opacity * 100)}%</span>
                  </div>
                  <Slider 
                    value={[theme.opacity]} 
                    min={0} max={1} step={0.01} 
                    onValueChange={([v]) => setTheme({ opacity: v })} 
                    className="py-4"
                  />
                </div>
                <div className="space-y-3">
                  <div className="flex justify-between items-center">
                    <Label className="text-lg font-black uppercase tracking-[0.1em] text-white">Blur</Label>
                    <span className="text-lg font-black text-white/60 tabular-nums">{theme.blur}px</span>
                  </div>
                  <Slider 
                    value={[theme.blur]} 
                    min={0} max={20} step={1} 
                    onValueChange={([v]) => setTheme({ blur: v })} 
                    className="py-4"
                  />
                </div>
                <div className="space-y-3">
                  <div className="flex justify-between items-center">
                    <Label className="text-lg font-black uppercase tracking-[0.1em] text-white">Brightness</Label>
                    <span className="text-lg font-black text-white/60 tabular-nums">{Math.round(theme.brightness * 100)}%</span>
                  </div>
                  <Slider 
                    value={[theme.brightness]} 
                    min={0.1} max={2} step={0.01} 
                    onValueChange={([v]) => setTheme({ brightness: v })} 
                    className="py-4"
                  />
                </div>
                <div className="space-y-3">
                  <div className="flex justify-between items-center">
                    <Label className="text-lg font-black uppercase tracking-[0.1em] text-white">Overlay</Label>
                    <span className="text-lg font-black text-white/60 tabular-nums">{Math.round(theme.overlay * 100)}%</span>
                  </div>
                  <Slider 
                    value={[theme.overlay]} 
                    min={0} max={1} step={0.01} 
                    onValueChange={([v]) => setTheme({ overlay: v })} 
                    className="py-4"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'custom' && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <ColorInput 
              label="Background" 
              value={theme.background} 
              onChange={(v) => setTheme({ background: v, id: 'custom' })} 
            />
            <ColorInput 
              label="Accent Color" 
              value={theme.primary} 
              onChange={(v) => setTheme({ primary: v, id: 'custom' })} 
            />
            <ColorInput 
              label="User Message" 
              value={theme.userBubble} 
              onChange={(v) => setTheme({ userBubble: v, id: 'custom' })} 
            />
            <ColorInput 
              label="AI Message" 
              value={theme.aiBubble} 
              onChange={(v) => setTheme({ aiBubble: v, id: 'custom' })} 
            />
            <ColorInput 
              label="Buttons" 
              value={theme.button} 
              onChange={(v) => setTheme({ button: v, id: 'custom' })} 
            />
            <ColorInput 
              label="Chat Background" 
              value={theme.bubble} 
              onChange={(v) => setTheme({ bubble: v, id: 'custom' })} 
            />
          </div>
          
          <div className="flex flex-wrap gap-2 pt-2">
             <Button 
               variant="hero" 
               size="xl" 
               onClick={() => saveToCloud({})}
               disabled={saving}
               className="h-12 px-8"
             >
               {saving && <RefreshCcw className="mr-2 size-4 animate-spin" />}
               Save to Account
             </Button>

             <Button 
               variant="ghost" 
               size="xl" 
               className="h-12 px-6"

               onClick={() => {
                 resetTheme();
                 toast.success("Theme reset to defaults");
               }}
             >
               <RefreshCcw className="mr-2 size-4" /> Reset Defaults
             </Button>
          </div>
        </div>
      )}

      {/* Live Preview Card */}
      <div className="mt-8 border border-border/60 rounded-3xl overflow-hidden bg-background">
        <div className="bg-muted/40 px-4 py-2 border-b border-border/60 flex items-center justify-between">
          <span className="text-xs uppercase font-bold tracking-wider text-muted-foreground">Live Preview</span>
          <div className="flex gap-1">
             <div className="size-2 rounded-full bg-red-500/50" />
             <div className="size-2 rounded-full bg-amber-500/50" />
             <div className="size-2 rounded-full bg-green-500/50" />
          </div>
        </div>
        <div className="p-6 space-y-4 min-h-[200px] relative overflow-hidden" style={{ background: theme.background }}>
           {theme.wallpaper && (
             <div className="absolute inset-0 pointer-events-none" style={{ 
               backgroundImage: `url(${theme.wallpaper})`,
               backgroundSize: 'cover',
               backgroundPosition: 'center',
               opacity: theme.opacity,
               filter: `blur(${theme.blur}px) brightness(${theme.brightness})`
             }} />
           )}
           {theme.overlay > 0 && (
             <div className="absolute inset-0 pointer-events-none" style={{ 
               backgroundColor: theme.id === 'light' ? 'white' : 'black',
               opacity: theme.overlay
             }} />
           )}
           
           <div className="relative z-10 space-y-3">
             <div className="flex justify-end">
               <div className="max-w-[80%] p-3 rounded-2xl rounded-tr-sm text-sm" style={{ background: theme.userBubble, color: '#fff' }}>
                 How does the custom theme look?
               </div>
             </div>
             <div className="flex justify-start">
               <div className="max-w-[80%] p-3 rounded-2xl rounded-tl-sm text-sm border border-white/10" style={{ background: theme.aiBubble, color: theme.id === 'light' ? '#000' : '#fff' }}>
                 It looks professional and highly customizable. Every adjustment updates the interface in real-time.
               </div>
             </div>
             <Button size="sm" style={{ background: theme.button, color: '#fff' }}>
               Sample Action
             </Button>
           </div>
        </div>
      </div>
    </div>
  );
}

function ColorInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{label}</Label>
      <div className="flex gap-2 items-center">
        <div className="size-10 rounded-lg border border-border/60 shrink-0" style={{ background: value }} />
        <Input 
          type="text" 
          value={value} 
          onChange={(e) => onChange(e.target.value)} 
          className="h-10 text-sm font-mono"
        />

        <input 
          type="color" 
          value={value.startsWith('oklch') ? '#3b82f6' : value} 
          onChange={(e) => onChange(e.target.value)}
          className="size-8 opacity-0 absolute pointer-events-none"
          id={`color-${label}`}
        />
        <button 
          type="button"
          onClick={() => document.getElementById(`color-${label}`)?.click()}
          className="size-10 rounded-lg border border-border/60 flex items-center justify-center hover:bg-muted/40 transition"
        >
          <Palette className="size-3 text-muted-foreground" />
        </button>
      </div>
    </div>
  );
}
