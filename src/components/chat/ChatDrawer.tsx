"use client";
import { useCallback, useRef, useState } from "react";
import { 
  Search, 
  MessageSquarePlus, 
  History, 
  Pin, 
  Clock,
  Trash2,
  X,
  Plug
} from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Lock, FolderPlus } from "lucide-react";
import { AddToProjectDialog } from "./AddToProjectDialog";
import { SecretChatSaveDialog } from "./SecretChatSaveDialog";
import { getFirebaseAuth } from "@/lib/firebase";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { Link } from "@tanstack/react-router";

interface ChatSummary {
  id: string;
  title: string;
  preview: string;
  createdAt: string;
  updatedAt: string;
  pinned: boolean;
  archived: boolean;
}

interface ChatDrawerProps {
  chats: ChatSummary[];
  activeId: string;
  onSelect: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
  onClose?: () => void;
  loading?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function ChatDrawer({ 
  chats, 
  activeId, 
  onSelect, 
  onNew, 
  onDelete, 
  onClose,
  loading,
  open,
  onOpenChange
}: ChatDrawerProps) {
  const [search, setSearch] = useState("");
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [actionChat, setActionChat] = useState<ChatSummary | null>(null);
  const [secretChatTarget, setSecretChatTarget] = useState<{ id: string; title: string; messages: any[] } | null>(null);
  const [projectChatTarget, setProjectChatTarget] = useState<string | null>(null);
  const [loadingChatMessages, setLoadingChatMessages] = useState(false);

  const handleTouchStart = (e: React.TouchEvent) => setTouchStartX(e.touches[0].clientX);
  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX === null) return;
    const diffX = e.changedTouches[0].clientX - touchStartX;
    if (diffX < -50) onClose?.();
    setTouchStartX(null);
  };

  const filtered = chats.filter(c => 
    c.title.toLowerCase().includes(search.toLowerCase()) || 
    c.preview.toLowerCase().includes(search.toLowerCase())
  );

  const pinned = filtered.filter(c => c.pinned && !c.archived);
  const recent = filtered.filter(c => !c.pinned && !c.archived);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="left" className="w-[85vw] sm:w-[350px] p-0 border-r border-white/5 bg-black">
        <div 
          className="flex h-full flex-col text-white touch-pan-y"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          <div className="p-4 flex items-center justify-between">
            <SheetHeader className="text-left">
              <SheetTitle className="text-4xl font-black tracking-tighter text-white">Chats</SheetTitle>
            </SheetHeader>
            <Button variant="ghost" size="icon" onClick={() => onOpenChange?.(false)} className="lg:hidden">
              <X className="size-5" />
            </Button>
          </div>

      <div className="px-4 pb-4">
        <Button 
          onClick={onNew}
          variant="hero" 
          className="w-full h-14 text-lg font-bold flex items-center justify-center gap-2 mb-4"
        >
          <MessageSquarePlus className="size-5" />
          New Chat
        </Button>
        <Link
          to="/settings"
          hash="connectors"
          onClick={() => onClose?.()}
          className="mb-4 flex h-12 w-full items-center gap-3 rounded-xl border border-primary/25 bg-primary/10 px-4 text-base font-semibold text-primary transition-colors hover:bg-primary/15"
        >
          <Plug className="size-5" />
          Connectors
          <span className="ml-auto text-xs font-medium text-muted-foreground">Services & devices</span>
        </Link>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input 
            placeholder="Search chats..." 
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-12 pl-10 bg-muted/20 border-border/40 text-lg"
          />
        </div>
      </div>

      <ScrollArea className="flex-1 px-2">
        <div className="space-y-6 pb-6">
          {pinned.length > 0 && (
            <div className="space-y-1">
              <h3 className="px-3 text-sm font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2 mb-2">
                <Pin className="size-3" /> Pinned
              </h3>
              {pinned.map(chat => (
                <ChatItem 
                  key={chat.id} 
                  chat={chat} 
                  active={activeId === chat.id}
                  onClick={() => {
                    onSelect(chat.id);
                    onClose?.();
                  }}
                  onOpenActions={() => setActionChat(chat)}
                />
              ))}
            </div>
          )}

          <div className="space-y-1">
            <h3 className="px-3 text-sm font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2 mb-2">
              <Clock className="size-3" /> Recent
            </h3>
            {loading ? (
              <div className="px-3 py-2 text-sm text-muted-foreground animate-pulse">Loading history...</div>
            ) : recent.length === 0 ? (
              <div className="px-3 py-2 text-base text-muted-foreground">No conversations found.</div>
            ) : (
              recent.map(chat => (
                <ChatItem 
                  key={chat.id} 
                  chat={chat} 
                  active={activeId === chat.id}
                  onClick={() => {
                    onSelect(chat.id);
                    onClose?.();
                  }}
                  onOpenActions={() => setActionChat(chat)}
                />
              ))
            )}
          </div>
        </div>
      </ScrollArea>
        </div>
      </SheetContent>
    
      {/* Three Strong Chat Actions Dialog */}
      <Dialog open={actionChat !== null} onOpenChange={(isOpen) => !isOpen && setActionChat(null)}>
        <DialogContent className="max-w-sm rounded-2xl p-5">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold truncate">
              {actionChat?.title || "Conversation Actions"}
            </DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-2.5 pt-2">
            <Button
              variant="destructive"
              className="w-full justify-start gap-2.5 h-11 rounded-xl text-sm font-medium"
              onClick={() => {
                if (actionChat) {
                  const id = actionChat.id;
                  setActionChat(null);
                  onDelete(id);
                }
              }}
            >
              <Trash2 className="size-4" />
              Delete chat
            </Button>

            <Button
              variant="outline"
              className="w-full justify-start gap-2.5 h-11 rounded-xl text-sm font-medium"
              disabled={loadingChatMessages}
              onClick={async () => {
                if (!actionChat) return;
                const target = actionChat;
                setLoadingChatMessages(true);
                try {
                  const user = getFirebaseAuth().currentUser;
                  if (!user) throw new Error("Sign in required.");
                  const token = await user.getIdToken();
                  const res = await fetch(`/api/native/chats?chatId=${encodeURIComponent(target.id)}`, {
                    headers: { Authorization: `Bearer ${token}` }
                  });
                  if (!res.ok) {
                    const payload = await res.json().catch(() => ({}));
                    throw new Error(payload.error || "Could not load the full conversation.");
                  }
                  const data = await res.json().catch(() => ({})) as {
                    chat?: { messagesJson?: string; title?: string };
                  };
                  let messages: any[] = [];
                  try {
                    const parsed = JSON.parse(data.chat?.messagesJson || "[]");
                    if (Array.isArray(parsed)) messages = parsed;
                  } catch {
                    throw new Error("The saved conversation could not be decoded safely.");
                  }
                  if (messages.length === 0) {
                    throw new Error("This conversation has no messages to encrypt.");
                  }
                  setSecretChatTarget({
                    id: target.id,
                    title: data.chat?.title || target.title,
                    messages,
                  });
                  setActionChat(null);
                } catch (err: any) {
                  toast.error(err?.message || "Could not prepare secret chat.");
                } finally {
                  setLoadingChatMessages(false);
                }
              }}
            >
              <Lock className="size-4 text-neon" />
              Encrypt chat (Secret Chat)
            </Button>

            <Button
              variant="secondary"
              className="w-full justify-start gap-2.5 h-11 rounded-xl text-sm font-medium"
              onClick={() => {
                if (actionChat) {
                  setProjectChatTarget(actionChat.id);
                  setActionChat(null);
                }
              }}
            >
              <FolderPlus className="size-4 text-primary" />
              Add to project
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Secret Chat Save Dialog */}
      {secretChatTarget && (
        <SecretChatSaveDialog
          open={secretChatTarget !== null}
          chatId={secretChatTarget.id}
          title={secretChatTarget.title}
          messages={secretChatTarget.messages}
          onOpenChange={(isOpen) => !isOpen && setSecretChatTarget(null)}
          onSaved={() => {
            if (secretChatTarget) onDelete(secretChatTarget.id);
            setSecretChatTarget(null);
          }}
        />
      )}

      {/* Add To Project Dialog */}
      {projectChatTarget && (
        <AddToProjectDialog
          chatId={projectChatTarget}
          open={projectChatTarget !== null}
          onClose={() => setProjectChatTarget(null)}
        />
      )}
    </Sheet>
  );
}

function ChatItem({
  chat,
  active,
  onClick,
  onOpenActions
}: {
  chat: ChatSummary;
  active: boolean;
  onClick: () => void;
  onOpenActions: () => void;
}) {
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTriggered = useRef(false);

  const startPress = () => {
    longPressTriggered.current = false;
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    longPressTimer.current = setTimeout(() => {
      longPressTriggered.current = true;
      onOpenActions();
    }, 550);
  };

  const cancelPress = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  return (
    <div
      className="group relative select-none"
      onContextMenu={(event) => {
        event.preventDefault();
        cancelPress();
        longPressTriggered.current = true;
        onOpenActions();
      }}
      onTouchStart={startPress}
      onTouchEnd={cancelPress}
      onTouchMove={cancelPress}
      onTouchCancel={cancelPress}
      onMouseDown={startPress}
      onMouseUp={cancelPress}
      onMouseLeave={cancelPress}
    >
      <button
        type="button"
        onClick={() => {
          if (longPressTriggered.current) {
            longPressTriggered.current = false;
            return;
          }
          onClick();
        }}
        aria-label={chat.title || "Open conversation"}
        className={cn(
          "w-full px-4 py-4 rounded-2xl text-left transition-all duration-200 border-2 border-transparent mb-2",
          active
            ? "bg-muted/40 border-neon/50 text-neon shadow-[0_0_20px_rgba(var(--neon-rgb),0.2)]"
            : "hover:bg-muted/20 text-silver hover:text-white hover:border-white/10"
        )}
      >
        <div className="flex flex-col gap-0.5">
          <span className="text-xl font-bold truncate leading-tight">{chat.title || "Untitled Chat"}</span>
          <span className="text-base text-muted-foreground truncate opacity-90 leading-normal">
            {chat.preview || "No messages yet"}
          </span>
          <span className="pt-1 text-[11px] text-muted-foreground/70">Hold for chat actions</span>
        </div>
      </button>
    </div>
  );
}
