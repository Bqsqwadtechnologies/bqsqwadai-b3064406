/**
 * Three-dot menu for the chat surface. Every entry performs a real action —
 * nothing here is decorative.
 */
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { MoreVertical } from "lucide-react";
import { toast } from "sonner";
import type { UIMessage } from "ai";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { VoiceDialog } from "@/components/account/VoiceDialog";

function transcript(messages: UIMessage[]): string {
  return messages
    .map((message) => {
      const text = message.parts
        .map((part) => (part.type === "text" ? (part as { text: string }).text : ""))
        .join("")
        .trim();
      if (!text) return "";
      return `${message.role === "user" ? "You" : "BQ Sqwad AI"}: ${text}`;
    })
    .filter(Boolean)
    .join("\n\n");
}

export function ChatOptionsMenu({
  messages,
  title,
  modelLabel,
  onClear,
  onDelete,
}: {
  messages: UIMessage[];
  title: string;
  modelLabel: string;
  onClear: () => void;
  onDelete: () => void;
}) {
  const [voiceOpen, setVoiceOpen] = useState(false);
  const empty = messages.length === 0;

  const exportChat = () => {
    const body = transcript(messages);
    if (!body) return toast.error("This conversation is empty.");
    const blob = new Blob([`# ${title}\n\n${body}\n`], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${title.replace(/[^\w-]+/g, "-").slice(0, 50) || "conversation"}.md`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Conversation exported.");
  };

  const shareChat = async () => {
    const body = transcript(messages);
    if (!body) return toast.error("This conversation is empty.");
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ title, text: body });
        return;
      }
      await navigator.clipboard.writeText(body);
      toast.success("Conversation copied to your clipboard.");
    } catch {
      /* user dismissed the share sheet */
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="Conversation options">
            <MoreVertical className="size-5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel>Conversation</DropdownMenuLabel>
          <DropdownMenuItem disabled>Model · {modelLabel}</DropdownMenuItem>
          <DropdownMenuItem disabled={empty} onSelect={exportChat}>
            Export conversation
          </DropdownMenuItem>
          <DropdownMenuItem disabled={empty} onSelect={() => void shareChat()}>
            Share conversation
          </DropdownMenuItem>
          <DropdownMenuItem disabled={empty} onSelect={onClear}>
            Clear conversation
          </DropdownMenuItem>
          <DropdownMenuItem disabled={empty} onSelect={onDelete}>
            Delete conversation
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuLabel>Preferences</DropdownMenuLabel>
          <DropdownMenuItem onSelect={() => setVoiceOpen(true)}>Voice &amp; speech</DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/settings" hash="memory">
              Memory &amp; personalization
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/settings">Chat settings &amp; data controls</Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/privacy">Privacy</Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/contact">Help &amp; support</Link>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <VoiceDialog open={voiceOpen} onOpenChange={setVoiceOpen} />
    </>
  );
}