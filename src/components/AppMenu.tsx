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
  /** Optional: move / link this conversation into a project workspace. */
  onAddToProject?: () => void;
  /** Optional: convert or copy into a secret (ciphertext-only) chat. */
  onAddToSecretChat?: () => void;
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
  const [menuOpen, setMenuOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);

  const emptyConversation = (conversation?.messages.length ?? 0) === 0;

  const exportBody = () => {
    if (!conversation) return "";
    const body = transcript(conversation.messages);
    if (!body) toast.error("This conversation is empty.");
    return body;
  };

  const saveBlob = (name: string, blob: Blob) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const exportMarkdown = () => {
    const body = exportBody();
    if (!body || !conversation) return;
    const branded = `# BQ SQWAD TECHNOLOGIES
## BQ Sqwad AI
### ${conversation.title}

${new Date().toLocaleString()}

---

${body}
`;
    const name = conversation.title.replace(/[^\w-]+/g, "-").slice(0, 50) || "conversation";
    saveBlob(`${name}.md`, new Blob([branded], { type: "text/markdown;charset=utf-8" }));
    toast.success("Markdown conversation exported.");
  };

  const exportText = () => {
    const body = exportBody();
    if (!body || !conversation) return;
    const branded = `BQ SQWAD TECHNOLOGIES
BQ Sqwad AI
${conversation.title}
${new Date().toLocaleString()}

========================================

${body}
`;
    const name = conversation.title.replace(/[^\w-]+/g, "-").slice(0, 50) || "conversation";
    saveBlob(`${name}.txt`, new Blob([branded], { type: "text/plain;charset=utf-8" }));
    toast.success("Text conversation exported.");
  };

  const exportWord = () => {
    const body = exportBody();
    if (!body || !conversation) return;
    const escapeRtf = (value: string) => {
      let result = "";
      for (const char of value) {
        if (char === "\\") result += "\\\\";
        else if (char === "{") result += "\\{";
        else if (char === "}") result += "\\}";
        else if (char === "\n") result += "\\par ";
        else {
          const point = char.codePointAt(0) ?? 0;
          if (point <= 127) result += char;
          else {
            const units = point > 0xffff
              ? [0xd800 + ((point - 0x10000) >> 10), 0xdc00 + ((point - 0x10000) & 0x3ff)]
              : [point];
            result += units.map((unit) => `\\u${unit > 32767 ? unit - 65536 : unit}?`).join("");
          }
        }
      }
      return result;
    };
    const rtf = String.raw`{\rtf1\ansi\deff0{\fonttbl{\f0 Aptos;}}\f0\fs24
\b BQ SQWAD TECHNOLOGIES\b0\par
\b BQ Sqwad AI\b0\par
\b ${escapeRtf(conversation.title)}\b0\par
${escapeRtf(new Date().toLocaleString())}\par\par
${escapeRtf(body)}
}`;
    const name = conversation.title.replace(/[^\w-]+/g, "-").slice(0, 50) || "conversation";
    saveBlob(`${name}.rtf`, new Blob([rtf], { type: "application/rtf" }));
    toast.success("Word-compatible document exported.");
  };
  const exportPdf = () => {
    const body = exportBody();
    if (!body || !conversation) return;
    const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[char] ?? char);
    const printWindow = window.open("", "_blank");
    if (!printWindow) return toast.error("Allow pop-ups to print or save this conversation as PDF.");
    printWindow.document.write(`<!doctype html><html><head><title>${escapeHtml(conversation.title)}</title><style>
      body{font:14px/1.65 Arial,sans-serif;color:#172033;margin:40px}
      header{border-bottom:2px solid #246bce;padding-bottom:18px;margin-bottom:24px}
      .brand{font-size:11px;letter-spacing:2px;color:#246bce;font-weight:700}
      h1{font-size:24px;margin:8px 0} .date{color:#667085;font-size:12px}
      main{white-space:pre-wrap;overflow-wrap:anywhere}
      footer{margin-top:32px;border-top:1px solid #d0d5dd;padding-top:12px;color:#667085;font-size:11px}
      @media print{body{margin:18mm}}
    </style></head><body><header><div class="brand">BQ SQWAD TECHNOLOGIES</div><h1>BQ Sqwad AI</h1><strong>${escapeHtml(conversation.title)}</strong><div class="date">${escapeHtml(new Date().toLocaleString())}</div></header><main>${escapeHtml(body)}</main><footer>Exported from BQ Sqwad AI</footer></body></html>`);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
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

  const handleAddToProject = () => {
    if (conversation?.onAddToProject) {
      conversation.onAddToProject();
      return;
    }
    // Honest fallback: projects live under Organization / Studio; do not fake success.
    toast.message("Open Organization AI to add this conversation to a project.");
    void navigate({ to: "/organization" as any });
  };

  const handleAddToSecretChat = () => {
    if (conversation?.onAddToSecretChat) {
      conversation.onAddToSecretChat();
      return;
    }
    // Crypto helpers exist (secret-chat-crypto.ts); full unlock / recovery UI is not yet mounted.
    toast.message("Save a conversation as a secret chat, then unlock it from Secret Chats.");
    void navigate({ to: "/secret-chats" as any });
  };

  return (
    <>
      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen} modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            type="button"
            aria-label="More options"
            aria-haspopup="menu"
            className="touch-manipulation h-10 w-10 rounded-xl border border-border/60 bg-card/70 text-muted-foreground shadow-sm transition-all hover:border-primary/40 hover:bg-primary/5 hover:text-foreground"
          >
            {triggerIcon || <MoreVertical className="size-5" />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="z-[1000] max-h-[min(80dvh,36rem)] w-[min(20rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl border border-border/70 bg-card/95 p-2 shadow-2xl backdrop-blur-2xl"
        >
          {conversation && user && (
            <>
              <DropdownMenuLabel>Conversation</DropdownMenuLabel>
              <DropdownMenuItem disabled>Model · {conversation.modelLabel}</DropdownMenuItem>
              <DropdownMenuItem disabled={emptyConversation} onSelect={exportMarkdown}>
                Download Markdown
              </DropdownMenuItem>
              <DropdownMenuItem disabled={emptyConversation} onSelect={exportText}>
                Download text
              </DropdownMenuItem>
              <DropdownMenuItem disabled={emptyConversation} onSelect={exportWord}>
                Download Word-compatible document
              </DropdownMenuItem>
              <DropdownMenuItem disabled={emptyConversation} onSelect={exportPdf}>
                Print / Save as PDF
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
              <DropdownMenuItem disabled={emptyConversation} onSelect={handleAddToProject}>
                Add to project
              </DropdownMenuItem>
              <DropdownMenuItem disabled={emptyConversation} onSelect={handleAddToSecretChat}>
                Add to secret chat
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

          {!user && (
            <>
              <DropdownMenuItem
                asChild
                className="my-1 h-12 rounded-xl bg-primary px-3 text-base font-bold text-primary-foreground focus:bg-primary/90 focus:text-primary-foreground"
              >
                <Link to="/signup" className="flex w-full items-center justify-center">
                  Sign up · Create free account
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem
                asChild
                className="h-11 rounded-xl border border-border px-3 text-sm font-semibold"
              >
                <Link to="/login" className="flex w-full items-center justify-center">
                  Sign in
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}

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
            <Link to="/secret-chats" className="flex items-center gap-2">
              Secret Chats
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
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <VoiceDialog open={voiceOpen} onOpenChange={setVoiceOpen} />
      <PasswordDialog open={passwordOpen} onOpenChange={setPasswordOpen} />
    </>
  );
}
