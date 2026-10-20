import { useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Send, Bot, Sparkles, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { updateAppConfig } from "@/lib/app-config.functions";
import { getAuth } from "firebase/auth";

export function AdminAssistant() {
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [proposal, setProposal] = useState<{ field: string, value: any, description: string } | null>(null);

  const handleCommand = async () => {
    if (!input.trim()) return;
    setLoading(true);
    
    try {
      // In a real implementation, this would call an AI endpoint to classify the intent
      // For this demo, we'll simulate intent detection
      const text = input.toLowerCase();
      
      if (text.includes("name") || text.includes("rename")) {
        const newName = input.match(/"([^"]+)"/) || input.match(/to\s+([A-Z][a-zA-Z\s]+)/);
        if (newName) {
          setProposal({
            field: "name",
            value: newName[1],
            description: `Change the application name to "${newName[1]}"`
          });
        }
      } else if (text.includes("description")) {
        setProposal({
          field: "shortDescription",
          value: input.replace(/change description to/i, "").trim(),
          description: "Update the application's short description"
        });
      } else {
        toast.info("I'm not sure how to do that yet. Try 'Change name to \"New Name\"'");
      }
    } catch (err) {
      toast.error("Failed to process command");
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async () => {
    if (!proposal) return;
    setLoading(true);
    
    try {
      const user = getAuth().currentUser;
      const idToken = await user?.getIdToken();
      
      if (!idToken) throw new Error("No auth token");

      await updateAppConfig({
        data: {
          idToken,
          config: { [proposal.field]: proposal.value }
        }
      });
      
      toast.success("Action executed successfully");
      setProposal(null);
      setInput("");
    } catch (err) {
      toast.error("Failed to execute action");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="panel border-primary/20 bg-primary/5">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm flex items-center gap-2">
          <Bot className="size-4 text-primary" />
          Admin Assistant
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {!proposal ? (
          <div className="flex gap-2">
            <Input
              value={input}
              onChange={e => setInput(e.target.value)}
              placeholder="E.g. Change app name to 'Sqwad Pro'..."
              onKeyDown={e => e.key === 'Enter' && handleCommand()}
              disabled={loading}
              className="bg-background"
            />
            <Button onClick={handleCommand} disabled={loading} size="icon">
              {loading ? <Spinner className="size-4 animate-pulse" /> : <Send className="size-4" />}
            </Button>
          </div>
        ) : (
          <div className="panel p-4 bg-background border-primary/30 space-y-4">
            <div className="flex items-start gap-3">
              <Sparkles className="size-5 text-primary shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium">Proposed Change</p>
                <p className="text-sm text-muted-foreground">{proposal.description}</p>
              </div>
            </div>
            
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setProposal(null)}>Cancel</Button>
              <Button size="sm" onClick={handleConfirm} disabled={loading} className="gap-2">
                {loading && <Spinner className="size-3 animate-pulse" />}
                Confirm & Execute
              </Button>
            </div>
          </div>
        )}
        <p className="text-[10px] text-muted-foreground flex items-center gap-1">
          <AlertCircle className="size-3" />
          The assistant only executes predefined administrative actions.
        </p>
      </CardContent>
    </Card>
  );
}
