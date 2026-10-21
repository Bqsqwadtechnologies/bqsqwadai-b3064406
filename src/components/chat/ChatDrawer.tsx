"use client";
import { useCallback, useState } from "react";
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";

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
                  onDelete={() => onDelete(chat.id)}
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
                  onDelete={() => onDelete(chat.id)}
                />
              ))
            )}
          </div>
        </div>
      </ScrollArea>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function ChatItem({ 
  chat, 
  active, 
  onClick, 
  onDelete 
}: { 
  chat: ChatSummary; 
  active: boolean; 
  onClick: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="group relative">
      <button
        onClick={onClick}
        className={cn(
          "w-full px-4 py-4 rounded-2xl text-left transition-all duration-200 border-2 border-transparent mb-2",
          active 
            ? "bg-muted/40 border-neon/50 text-neon shadow-[0_0_20px_rgba(var(--neon-rgb),0.2)]" 
            : "hover:bg-muted/20 text-silver hover:text-white hover:border-white/10"
        )}
      >
        <div className="flex flex-col gap-0.5 pr-8">
          <span className="text-xl font-bold truncate leading-tight">{chat.title || "Untitled Chat"}</span>
          <span className="text-base text-muted-foreground truncate opacity-90 leading-normal">
            {chat.preview || "No messages yet"}
          </span>
        </div>
      </button>
      <Button
        variant="ghost"
        size="icon"
        onClick={(e) => {
          e.stopPropagation();
          onDelete();
        }}
        className="absolute right-2 top-1/2 -translate-y-1/2 size-8 opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-opacity"
      >
        <Trash2 className="size-4" />
      </Button>
    </div>
  );
}
