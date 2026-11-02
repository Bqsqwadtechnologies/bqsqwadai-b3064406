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

export const APP_VERSION = "1.0.1";

export type ConversationActions = {
  messages: UIMessage[];
  title: string;
  modelLabel: string;
  onClear: () => void;
  onDelete: () => void;
  onRename?: (title: string) => void;
};

export function transcript(messages: UIMessage[]): string {
  return messages
    .map((message) => {
      const text = message.parts
        .map((part) => {
          if (part.type === "text") return (part as { text: string }).text;
          if (part.type === "file") return `[Attachment: ${(part as any).data?.name || "File"}]`;
          return "";
        })
        .join("")
        .trim();
      if (!text) return "";
      return `${message.role === "user" ? "User" : "BQ Sqwad AI"}: ${text}`;
    })
    .filter(Boolean)
    .join("\n\n");
}

export function AppMenu({
  conversation,
  onSignOut,
  triggerIcon,
}: {
  conversation?: ConversationActions;
  onSignOut?: () => Promise<void>;
  triggerIcon?: React.ReactNode;
} = {}) {
  const { user, isAdmin, signOut } = useAuth();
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
      /* dismissed */
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label="More options"
            className="h-10 w-10 rounded-xl border border-border/60 bg-card/70 text-muted-foreground shadow-sm transition-all hover:border-primary/40 hover:bg-primary/5 hover:text-foreground"
          >
            {triggerIcon || <MoreVertical className="size-5" />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="w-[min(20rem,calc(100vw-1.5rem))] rounded-2xl border border-border/70 bg-card/95 p-2 shadow-2xl backdrop-blur-2xl"
        >
          {conversation && user && (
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
              <DropdownMenuItem disabled={emptyConversation || !conversation.onRename} onSelect={() => {
                const next = window.prompt("Rename conversation", conversation.title)?.trim();
                if (next) conversation.onRename?.(next.slice(0, 120));
              }}>
                Rename conversation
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

          <DropdownMenuLabel className="px-3 py-3 text-[0.68rem] font-bold uppercase tracking-[0.2em] text-muted-foreground">
            App Options
          </DropdownMenuLabel>

          {(isAdmin || user?.email === "isaacoshiomole0@gmail.com") && (
            <DropdownMenuItem
              asChild
              className="h-10 rounded-xl px-3 text-sm font-semibold text-primary focus:bg-primary/10 focus:text-primary"
            >
              <Link to="/admin" className="flex items-center gap-2">
                Admin Dashboard
              </Link>
            </DropdownMenuItem>
          )}

          <DropdownMenuItem
            asChild
            className="h-10 rounded-xl px-3 text-sm font-medium transition-colors focus:bg-primary/10"
          >
            <Link to="/teams" className="flex items-center gap-2">
              Teams
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem
            asChild
            className="h-10 rounded-xl px-3 text-sm font-medium transition-colors focus:bg-primary/10"
          >
            <Link to="/tasks" className="flex items-center gap-2">
              My tasks
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem
            asChild
            className="h-10 rounded-xl px-3 text-sm font-medium transition-colors focus:bg-primary/10"
          >
            <Link to="/settings" className="flex items-center gap-2">
              Settings
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem
            asChild
            className="h-10 rounded-xl px-3 text-sm font-medium transition-colors focus:bg-primary/10"
          >
            <Link to="/connectors" className="flex items-center gap-2">
              Connectors
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem
            asChild
            className="h-10 rounded-xl px-3 text-sm font-medium transition-colors focus:bg-primary/10"
          >
            <Link to="/studio" className="flex items-center gap-2">
              Workspace / Studio
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem
            asChild
            className="h-10 rounded-xl px-3 text-sm font-medium transition-colors focus:bg-primary/10"
          >
            <Link to="/organization" className="flex items-center gap-2">
              Organization AI
            </Link>
          </DropdownMenuItem>

          {user && (
            <>
              <DropdownMenuItem
                asChild
                className="h-10 rounded-xl px-3 text-sm font-medium transition-colors focus:bg-primary/10"
              >
                <Link to="/profile" className="flex items-center gap-2">
                  Account
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem
                asChild
                className="h-10 rounded-xl px-3 text-sm font-medium transition-colors focus:bg-primary/10"
              >
                <Link to="/settings" className="flex items-center gap-2">
                  Memory
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem
                asChild
                className="h-10 rounded-xl px-3 text-sm font-medium transition-colors focus:bg-primary/10"
              >
                <Link to="/credits" className="flex items-center gap-2">
                  Balance & Credits
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem
                asChild
                className="h-10 rounded-xl px-3 text-sm font-medium transition-colors focus:bg-primary/10"
              >
                <Link to="/referrals" className="flex items-center gap-2">
                  Referral dashboard
                </Link>
              </DropdownMenuItem>
            </>
          )}

          <DropdownMenuSeparator />

          <DropdownMenuLabel className="px-3 py-3 text-xs font-black uppercase tracking-[0.25em] text-white">
            Help & Support
          </DropdownMenuLabel>
          <DropdownMenuItem asChild className="h-11 px-3 text-base">
            <Link to="/guide">How it works</Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild className="h-11 px-3 text-base">
            <Link to="/about">About</Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild className="h-11 px-3 text-base">
            <Link to="/contact">Support</Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild className="h-11 px-3 text-base">
            <Link to="/terms">Terms & Conditions</Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild className="h-11 px-3 text-base">
            <Link to="/privacy-policy">Privacy Policy</Link>
          </DropdownMenuItem>

          <DropdownMenuSeparator />

          <DropdownMenuItem disabled className="px-3 text-xs text-muted-foreground">
            Version {APP_VERSION} · Stable
          </DropdownMenuItem>

          {user ? (
            <DropdownMenuItem
              className="h-11 px-3 text-[1.0625rem] font-semibold text-destructive focus:text-destructive"
              onSelect={async () => {
                if (onSignOut) await onSignOut();
                else {
                  await signOut();
                  await navigate({ to: "/chat", replace: true });
                }
              }}
            >
              Sign out
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              asChild
              className="h-11 px-3 text-[1.0625rem] font-semibold text-neon focus:text-neon"
            >
              <Link to="/login">Sign in</Link>
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <VoiceDialog open={voiceOpen} onOpenChange={setVoiceOpen} />
      <PasswordDialog open={passwordOpen} onOpenChange={setPasswordOpen} />
    </>
  );
}
