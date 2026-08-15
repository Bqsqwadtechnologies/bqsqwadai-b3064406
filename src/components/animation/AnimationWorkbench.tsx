"use client";

import { useEffect, useState } from "react";
import { useSearch } from "@tanstack/react-router";
import { toast } from "sonner";
import { getFirebaseAuth } from "@/lib/firebase";
import { storyboardFromPrompt, getAnimationHome } from "@/lib/animation.functions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Clapperboard, Sparkles, Plus, Play, Trash2, History, Info } from "lucide-react";

export function AnimationWorkbench() {
  // Use generic for search to avoid strict route-tree dependency in workbench
  const search = useSearch({ from: "/animation" }) as any;
  const prompt = search.prompt as string | undefined;

  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<any>(null);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);

  useEffect(() => {
    async function init() {
      try {
        const auth = getFirebaseAuth();
        const user = auth.currentUser;
        const idToken = user ? await user.getIdToken() : undefined;
        
        const home = await getAnimationHome({ data: { idToken } });
        setData(home);

        if (prompt && user && !loading) {
          handleStoryboard(prompt);
        }
      } catch (err) {
        console.error("Failed to load Animation Studio:", err);
      }
    }
    void init();
  }, [prompt]);

  const handleStoryboard = async (text: string) => {
    setLoading(true);
    try {
      const auth = getFirebaseAuth();
      const user = auth.currentUser;
      if (!user) {
        toast.error("Please sign in to use the Animation Studio.");
        return;
      }
      const idToken = await user.getIdToken();
      const project = await storyboardFromPrompt({ data: { idToken, prompt: text } });
      
      setActiveProjectId(project.id);
      toast.success("Storyboard generated successfully!");
      
      // Refresh home to show new project
      const home = await getAnimationHome({ data: { idToken } });
      setData(home);
    } catch (err: any) {
      toast.error(err.message || "Failed to generate storyboard.");
    } finally {
      setLoading(false);
    }
  };

  const activeProject = data?.projects?.find((p: any) => p.id === activeProjectId) || data?.projects?.[0];

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
      {/* Sidebar - Projects & Renders */}
      <div className="space-y-6 lg:col-span-1">
        <Card className="border-border/60 bg-black/40 p-4">
          <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold text-neon">
            <History className="size-4" /> Recent Projects
          </h3>
          <div className="space-y-2">
            {data?.projects?.map((p: any) => (
              <button
                key={p.id}
                onClick={() => setActiveProjectId(p.id)}
                className={`w-full rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                  activeProjectId === p.id ? "bg-neon/10 text-neon" : "hover:bg-white/5 text-muted-foreground"
                }`}
              >
                <div className="truncate font-medium">{p.title}</div>
                <div className="text-[10px] opacity-60">{p.scenes?.length || 0} scenes</div>
              </button>
            ))}
            {!data?.projects?.length && (
              <div className="py-4 text-center text-xs text-muted-foreground">No projects yet</div>
            )}
            <Button variant="outline" size="sm" className="w-full gap-2 border-neon/30 text-neon hover:bg-neon/10">
              <Plus className="size-3" /> New Project
            </Button>
          </div>
        </Card>

        <Card className="border-border/60 bg-black/40 p-4">
          <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold text-neon">
            <Play className="size-4" /> Production Queue
          </h3>
          <div className="space-y-3">
            {data?.renders?.map((r: any) => (
              <div key={r.id} className="rounded-lg border border-border/40 bg-white/5 p-2 text-[10px]">
                <div className="mb-1 flex items-center justify-between">
                  <span className="font-medium uppercase text-neon">{r.state}</span>
                  <span className="opacity-60">{new Date(r.createdAt).toLocaleDateString()}</span>
                </div>
                <div className="truncate opacity-80">Render ID: {r.id}</div>
              </div>
            ))}
            {!data?.renders?.length && (
              <div className="py-4 text-center text-xs text-muted-foreground">No recent renders</div>
            )}
          </div>
        </Card>
      </div>

      {/* Main Workbench */}
      <div className="lg:col-span-3">
        {loading ? (
          <Card className="flex h-[500px] flex-col items-center justify-center space-y-4 border-neon/20 bg-black/60 text-center p-8">
            <div className="relative">
              <div className="size-20 animate-spin rounded-full border-b-2 border-neon"></div>
              <Sparkles className="absolute inset-0 m-auto size-8 animate-pulse text-neon" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">Generating Storyboard...</h2>
              <p className="mx-auto max-w-sm text-sm text-muted-foreground mt-2">
                Our Storyboard Engine is planning your mission, selecting characters, and setting up Landly locations.
              </p>
            </div>
          </Card>
        ) : activeProject ? (
          <div className="space-y-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-white">{activeProject.title}</h1>
                <p className="text-sm text-muted-foreground italic">{activeProject.logline}</p>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" className="gap-2 border-neon/30 text-neon hover:bg-neon/10">
                  <Plus className="size-4" /> Scene
                </Button>
                <Button size="sm" className="gap-2 bg-neon text-black hover:bg-neon/90">
                  <Play className="size-4" /> Render Cartoon
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {activeProject.scenes?.map((scene: any, idx: number) => (
                <Card key={scene.id} className="overflow-hidden border-border/60 bg-black/40">
                  <div className="border-b border-border/40 bg-white/5 px-4 py-2 flex justify-between items-center">
                    <span className="text-[10px] font-bold text-neon uppercase tracking-wider">
                      Scene {idx + 1}: {scene.beat}
                    </span>
                    <span className="text-[10px] text-muted-foreground">{scene.seconds}s</span>
                  </div>
                  <div className="p-4 space-y-3">
                    <div className="grid grid-cols-2 gap-2 text-[10px]">
                      <div>
                        <span className="text-muted-foreground block">Location</span>
                        <span className="text-white font-medium">{scene.locationId}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground block">Characters</span>
                        <span className="text-white font-medium truncate">{scene.characterIds.join(", ")}</span>
                      </div>
                    </div>
                    
                    <div className="rounded bg-white/5 p-2 text-xs">
                      <div className="mb-1 font-semibold text-neon/80 text-[10px] uppercase">Dialogue</div>
                      <p className="text-white italic">"{scene.dialogue}"</p>
                    </div>

                    <div className="space-y-2 text-[10px]">
                      <div>
                        <span className="text-muted-foreground font-semibold uppercase mr-2">Action:</span>
                        <span className="text-white/90">{scene.movement}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground font-semibold uppercase mr-2">Camera:</span>
                        <span className="text-white/90">{scene.camera}</span>
                      </div>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          </div>
        ) : (
          <Card className="flex h-[500px] flex-col items-center justify-center space-y-6 border-dashed border-neon/20 bg-black/20 text-center p-8">
            <div className="rounded-full bg-neon/10 p-6">
              <Clapperboard className="size-16 text-neon/40" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-white">Welcome to the Animation Studio</h2>
              <p className="mx-auto max-w-sm text-sm text-muted-foreground mt-2">
                Use the BQ AI Orchestrator to describe a mission or a story, and the Storyboard Engine will plan it scene-by-scene.
              </p>
            </div>
            <div className="flex flex-col gap-3 w-full max-w-xs">
              <Button onClick={() => handleStoryboard("Star and Ella rescue a kitten from a tree in Landly Park.")} className="bg-neon text-black hover:bg-neon/90 gap-2">
                <Sparkles className="size-4" /> Try a Mission
              </Button>
              <Button variant="ghost" className="text-muted-foreground gap-2">
                <Info className="size-4" /> How it works
              </Button>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
