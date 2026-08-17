import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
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
import { PasswordDialog } from "@/components/account/PasswordDialog";
import { VoiceDialog } from "@/components/account/VoiceDialog";
import { useAuth } from "@/lib/auth-context";

export const APP_VERSION = "1.0.0";

export type ConversationActions = {
  messages: UIMessage[];
  title: string;
  modelLabel: string;
  onClear: () => void;
  onDelete: () => void;
};

function transcript(messages: UIMessage[]): string {
  return messages
    .map((message) => {
      const text = message.parts
        .map((part) => (part.type === "text" ? (part as { text: string }).text : ""))
        .join("")
        .trim();
      if (!text) return "";
      return `${message.role === "user" ? "User" : "BQ Sqwad AI"}: ${text}`;
    })
    .filter(Boolean)
    .join("\n\n");
}

/**
 * Three-dot overflow menu holding every secondary destination and setting.
 * On the chat surface it also carries the conversation controls (export,
 * share, clear, delete) so the chat area itself stays clean.
 */
export function AppMenu({ conversation }: { conversation?: ConversationActions } = {}) {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);

  const emptyConversation = (conversation?.messages.length ?? 0) === 0;

  const exportConversation = () => {
    if (!conversation) return;
    const body = transcript(conversation.messages);
    if (!body) return toast.error("This conversation is empty.");
    const blob = new Blob([`# ${conversation.title}\n\n${body}\n`], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${conversation.title.replace(/[^\w-]+/g, "-").slice(0, 50) || "conversation"}.md`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Conversation exported.");
  };

  const shareConversation = async () => {
    if (!conversation) return;
    const body = transcript(conversation.messages);
    if (!body) return toast.error("This conversation is empty.");
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ title: conversation.title, text: body });
        return;
      }
      await navigator.clipboard.writeText(body);
      toast.success("Conversation copied to your clipboard.");
    } catch {
      /* the user dismissed the share sheet */
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="More options">
            <MoreVertical className="size-5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          {conversation && (
            <>
              <DropdownMenuLabel>Conversation</DropdownMenuLabel>
              <DropdownMenuItem disabled>Model · {conversation.modelLabel}</DropdownMenuItem>
              <DropdownMenuItem disabled={emptyConversation} onSelect={exportConversation}>
                Export conversation
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={emptyConversation}
                onSelect={() => void shareConversation()}
              >
                Share conversation
              </DropdownMenuItem>
              <DropdownMenuItem disabled={emptyConversation} onSelect={conversation.onClear}>
                Clear conversation
              </DropdownMenuItem>
              <DropdownMenuItem disabled={emptyConversation} onSelect={conversation.onDelete}>
                Delete conversation
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuLabel>Products</DropdownMenuLabel>
          <DropdownMenuItem asChild>
            <Link to="/products">Product Hub</Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/chat">General AI</Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/business">Business</Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/learning">Learning AI</Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/companion">Loneliness AI</Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/frontier">Frontier Lab (Experimental)</Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/studio">AI Studio</Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/animation">Animation</Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuLabel>BQ Sqwad AI</DropdownMenuLabel>
          {user && (
            <>
              <DropdownMenuItem onSelect={() => setVoiceOpen(true)}>AI voice type</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setPasswordOpen(true)}>
                Password &amp; security
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/dashboard">Dashboard</Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/profile">Profile</Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/credits">Credits &amp; billing</Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/referrals">Referral program</Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/receipts">Usage receipts</Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/subscribe">Subscriptions &amp; plans</Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/truthguard">TruthGuard AI</Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/lifematters">Life Mathis</Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem asChild>
            <Link to="/settings">All settings</Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/translator">Audio translator</Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/about">About BQ Sqwad AI</Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/features">Features</Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/pricing">Pricing &amp; credits</Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link to="/contact">Help &amp; contact support</Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/contact">Feedback / report a problem</Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/privacy-policy">Privacy policy</Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/terms">Terms of service</Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled>Version {APP_VERSION} · up to date</DropdownMenuItem>
          {user && (
            <DropdownMenuItem
              onSelect={async () => {
                await signOut();
                await navigate({ to: "/login", replace: true });
              }}
            >
              Sign out
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <VoiceDialog open={voiceOpen} onOpenChange={setVoiceOpen} />
      <PasswordDialog open={passwordOpen} onOpenChange={setPasswordOpen} />
    </>
  );
}
