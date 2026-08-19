import { useEffect, useState, useRef, useMemo } from "react";
import { useChat, DefaultChatTransport } from "@ai-sdk/react";
import { useComposerAttachments } from "@/hooks/use-composer-attachments";
import { AttachmentTray } from "@/components/chat/AttachmentTray";
import { DictationBar } from "@/components/chat/DictationBar";
import { PromptInput, PromptInputTextarea, PromptInputSubmit } from "@/components/ai-elements/prompt-input";
import { Button } from "@/components/ui/button";
import { Plus, Paperclip, Mic } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import { useNavigate } from "@tanstack/react-router";

// This is a partial mock of ChatWindow to illustrate the structure
export function ChatWindow({ chatId }: { chatId: string }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [input, setInput] = useState("");
  const [featuresOpen, setFeaturesOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const {
    attachments,
    remove: removeAttachment,
    retry: retryAttachment,
    readyParts,
  } = useComposerAttachments();

  const dictation = {
    state: 'idle',
    level: 0,
    seconds: 0,
    language: 'en',
    setLanguage: () => {},
    start: () => {},
    stop: () => {},
    transcribe: () => {},
    discard: () => {},
  };

  useEffect(() => {
    if (!window.visualViewport) return;
    const viewport = window.visualViewport;
    
    const handleViewportChange = () => {
      const container = document.getElementById('chat-composer-container');
      if (!container) return;
      
      const offset = window.innerHeight - viewport.height;
      container.style.bottom = offset > 0 ? `${offset}px` : '0px';
      container.style.paddingBottom = offset > 0 ? '4px' : 'calc(12px + env(safe-area-inset-bottom))';
      container.style.position = offset > 0 ? 'fixed' : 'sticky';
    };

    viewport.addEventListener('resize', handleViewportChange);
    viewport.addEventListener('scroll', handleViewportChange);

    return () => {
      viewport.removeEventListener('resize', handleViewportChange);
      viewport.removeEventListener('scroll', handleViewportChange);
    };
  }, []);

  return (
    <div className="flex flex-col h-dvh bg-black">
      <div className="flex-1 overflow-y-auto">
        {/* Messages */}
      </div>

      <div className="sticky bottom-0 z-30 w-full bg-black/95 px-3 pt-2 sm:px-4 md:px-6 transition-[padding,bottom] duration-200" style={{ paddingBottom: "calc(12px + env(safe-area-inset-bottom))" }} id="chat-composer-container">
        <div className="mx-auto w-full max-w-5xl">
          <PromptInput onSubmit={() => {}} className={cn("rounded-[32px] border-2 border-neon/40 bg-black shadow-lg transition-all duration-300")}>
            <div className="flex w-full flex-col">
              <AttachmentTray attachments={attachments} onRemove={removeAttachment} onRetry={retryAttachment} />
              <div className="flex items-end gap-3 p-3">
                <Button type="button" variant="ghost" size="icon" className="h-12 w-12 shrink-0 text-silver hover:text-white" onClick={() => setFeaturesOpen(true)}>
                  <Plus className="size-7" />
                </Button>
                <Button type="button" variant="ghost" size="icon" className="h-12 w-12 shrink-0 text-silver hover:text-white" onClick={() => fileInputRef.current?.click()}>
                  <Paperclip className="size-7" />
                </Button>
                <PromptInputTextarea
                  ref={textareaRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Message BQ Sqwad AI..."
                  className="min-h-[56px] max-h-[240px] flex-1 resize-none bg-transparent py-4 text-base font-medium text-white placeholder:text-silver/60 ring-0 focus-visible:ring-0"
                />
                <Button type="button" variant="ghost" size="icon" className="h-12 w-12 shrink-0 text-silver hover:text-white" onClick={() => dictation.start()}>
                  <Mic className="size-7" />
                </Button>
              </div>
            </div>
          </PromptInput>
        </div>
      </div>
    </div>
  );
}
