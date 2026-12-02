"use client";

import { Button } from "@/components/ui/button";
import { ButtonGroup, ButtonGroupText } from "@/components/ui/button-group";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { cjk } from "@streamdown/cjk";
import { code } from "@streamdown/code";
import { math } from "@streamdown/math";
import { mermaid } from "@streamdown/mermaid";
import type { UIMessage } from "ai";
import { 
  ChevronLeftIcon, 
  ChevronRightIcon, 
  Paperclip, 
  AlertTriangle, 
  Copy, 
  MessageSquarePlus, 
  Check, 
  ThumbsUp, 
  ThumbsDown, 
  Volume2, 
  Pause,
  Share2,
  FileText,
  RotateCcw
} from "lucide-react";
import type { ComponentProps, HTMLAttributes, ReactElement } from "react";
import { createContext, memo, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Streamdown } from "streamdown";
import { toast } from "sonner";
import { cancelSpeech, speakText } from "@/lib/speech";
import { readLocalVoiceSettings, speedRate } from "@/lib/voice-settings";

export type MessageProps = HTMLAttributes<HTMLDivElement> & {
  from: UIMessage["role"];
};

export const Message = ({ className, from, ...props }: MessageProps) => (
  <div
    className={cn(
      "group flex w-full flex-col gap-1.5",
      from === "user" ? "is-user ml-auto justify-end items-end" : "is-assistant items-start",
      className,
    )}
    {...props}
  />
);

export type MessageContentProps = HTMLAttributes<HTMLDivElement> & {
  attachments?: Array<{ name: string; contentType: string; url?: string }>;
};

export const MessageContent = ({
  children,
  className,
  attachments,
  ...props
}: MessageContentProps) => (
  <div
    className={cn(
      "is-user:dark flex w-fit min-w-0 max-w-[85%] flex-col gap-2 overflow-hidden break-words [overflow-wrap:anywhere] [word-break:break-word] whitespace-pre-wrap text-[0.95rem] leading-relaxed",
      "group-[.is-user]:ml-auto group-[.is-user]:rounded-2xl group-[.is-user]:bg-white group-[.is-user]:px-5 group-[.is-user]:py-3 group-[.is-user]:text-black shadow-lg",
      "group-[.is-assistant]:bg-transparent group-[.is-assistant]:text-white group-[.is-assistant]:px-0 group-[.is-assistant]:w-full group-[.is-assistant]:max-w-none group-[.is-assistant]:font-medium",
      className,
    )}
    {...props}
  >
    {Array.isArray(attachments) && attachments.length > 0 && (
      // Uploaded files sit ABOVE the text and are the only part of a message
      // allowed to scroll sideways; the text below keeps normal wrapping.
      <div className="-mx-1 mb-4 flex max-w-full snap-x gap-3 overflow-x-auto overflow-y-hidden px-1 pb-1 scrollbar-hide">
        {attachments.map((file, i) => {
          const isImage = file.contentType?.startsWith("image/");
          return (
            <div
              key={`${file.name}-${i}`}
              className={cn(
                "relative shrink-0 snap-start overflow-hidden rounded-xl border border-neon/30 bg-black/40 p-1.5",
                isImage ? "size-32" : "flex h-14 max-w-[220px] items-center gap-3 px-4 text-sm font-semibold",
              )}
            >

              {isImage && file.url ? (
                <img
                  src={file.url}
                  alt={file.name}
                  className="size-full object-cover"
                  loading="lazy"
                />
              ) : (
                <>
                  <div className="flex size-8 items-center justify-center rounded-lg bg-neon/20 text-neon">
                    <Paperclip size={18} />
                  </div>

                  <div className="flex flex-col truncate">
                    <span className="truncate font-medium text-silver">{file.name}</span>
                    <span className="text-[10px] text-muted-foreground uppercase">
                      {file.contentType?.split("/")[1] || "file"}
                    </span>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    )}
    {children}
  </div>
);

export type MessageActionsProps = ComponentProps<"div">;

export const MessageActions = ({ className, children, ...props }: MessageActionsProps) => (
  <div className={cn("flex items-center gap-1", className)} {...props}>
    {children}
  </div>
);

export type MessageActionProps = ComponentProps<typeof Button> & {
  tooltip?: string;
  label?: string;
};

export const MessageAction = ({
  tooltip,
  children,
  label,
  variant = "ghost",
  size = "icon-sm",
  ...props
}: MessageActionProps) => {
  const button = (
    <Button size={size} type="button" variant={variant} {...props}>
      {children}
      <span className="sr-only">{label || tooltip}</span>
    </Button>
  );

  if (tooltip) {
    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>{button}</TooltipTrigger>
          <TooltipContent>
            <p>{tooltip}</p>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }

  return button;
};

interface MessageBranchContextType {
  currentBranch: number;
  totalBranches: number;
  goToPrevious: () => void;
  goToNext: () => void;
  branches: ReactElement[];
  setBranches: (branches: ReactElement[]) => void;
}

const MessageBranchContext = createContext<MessageBranchContextType | null>(null);

const useMessageBranch = () => {
  const context = useContext(MessageBranchContext);

  if (!context) {
    throw new Error("MessageBranch components must be used within MessageBranch");
  }

  return context;
};

export type MessageBranchProps = HTMLAttributes<HTMLDivElement> & {
  defaultBranch?: number;
  onBranchChange?: (branchIndex: number) => void;
};

export const MessageBranch = ({
  defaultBranch = 0,
  onBranchChange,
  className,
  ...props
}: MessageBranchProps) => {
  const [currentBranch, setCurrentBranch] = useState(defaultBranch);
  const [branches, setBranches] = useState<ReactElement[]>([]);

  const handleBranchChange = useCallback(
    (newBranch: number) => {
      setCurrentBranch(newBranch);
      onBranchChange?.(newBranch);
    },
    [onBranchChange],
  );

  const goToPrevious = useCallback(() => {
    const newBranch = currentBranch > 0 ? currentBranch - 1 : branches.length - 1;
    handleBranchChange(newBranch);
  }, [currentBranch, branches.length, handleBranchChange]);

  const goToNext = useCallback(() => {
    const newBranch = currentBranch < branches.length - 1 ? currentBranch + 1 : 0;
    handleBranchChange(newBranch);
  }, [currentBranch, branches.length, handleBranchChange]);

  const contextValue = useMemo<MessageBranchContextType>(
    () => ({
      branches,
      currentBranch,
      goToNext,
      goToPrevious,
      setBranches,
      totalBranches: branches.length,
    }),
    [branches, currentBranch, goToNext, goToPrevious],
  );

  return (
    <MessageBranchContext.Provider value={contextValue}>
      <div className={cn("grid w-full gap-2 [&>div]:pb-0", className)} {...props} />
    </MessageBranchContext.Provider>
  );
};

export type MessageBranchContentProps = HTMLAttributes<HTMLDivElement>;

export const MessageBranchContent = ({ children, ...props }: MessageBranchContentProps) => {
  const { currentBranch, setBranches, branches } = useMessageBranch();
  const childrenArray = useMemo(
    () => (Array.isArray(children) ? children : [children]),
    [children],
  );

  // Use useEffect to update branches when they change
  useEffect(() => {
    if (branches.length !== childrenArray.length) {
      setBranches(childrenArray);
    }
  }, [childrenArray, branches, setBranches]);

  return childrenArray.map((branch, index) => (
    <div
      className={cn(
        "grid gap-2 overflow-hidden [&>div]:pb-0",
        index === currentBranch ? "block" : "hidden",
      )}
      key={branch.key}
      {...props}
    >
      {branch}
    </div>
  ));
};

export type MessageBranchSelectorProps = ComponentProps<typeof ButtonGroup>;

export const MessageBranchSelector = ({ className, ...props }: MessageBranchSelectorProps) => {
  const { totalBranches } = useMessageBranch();

  // Don't render if there's only one branch
  if (totalBranches <= 1) {
    return null;
  }

  return (
    <ButtonGroup
      className={cn(
        "[&>*:not(:first-child)]:rounded-l-md [&>*:not(:last-child)]:rounded-r-md",
        className,
      )}
      orientation="horizontal"
      {...props}
    />
  );
};

export type MessageBranchPreviousProps = ComponentProps<typeof Button>;

export const MessageBranchPrevious = ({ children, ...props }: MessageBranchPreviousProps) => {
  const { goToPrevious, totalBranches } = useMessageBranch();

  return (
    <Button
      aria-label="Previous branch"
      disabled={totalBranches <= 1}
      onClick={goToPrevious}
      size="lg"

      type="button"
      variant="ghost"
      {...props}
    >
      {children ?? <ChevronLeftIcon size={20} />}
    </Button>
  );
};

export type MessageBranchNextProps = ComponentProps<typeof Button>;

export const MessageBranchNext = ({ children, ...props }: MessageBranchNextProps) => {
  const { goToNext, totalBranches } = useMessageBranch();

  return (
    <Button
      aria-label="Next branch"
      disabled={totalBranches <= 1}
      onClick={goToNext}
      size="lg"
      type="button"
      variant="ghost"
      {...props}
    >
      {children ?? <ChevronRightIcon size={20} />}
    </Button>
  );
};

export type MessageBranchPageProps = HTMLAttributes<HTMLSpanElement>;

export const MessageBranchPage = ({ className, ...props }: MessageBranchPageProps) => {
  const { currentBranch, totalBranches } = useMessageBranch();

  return (
    <ButtonGroupText
      className={cn("border-none bg-transparent text-muted-foreground shadow-none text-base font-bold", className)}
      {...props}
    >
      {currentBranch + 1} of {totalBranches}
    </ButtonGroupText>
  );
};

export type MessageResponseProps = ComponentProps<typeof Streamdown>;

const streamdownPlugins = { cjk, code, math, mermaid };

export const MessageResponse = memo(
  ({ className, ...props }: MessageResponseProps) => (
    <Streamdown
      className={cn(
        "size-full min-w-0 break-words text-base text-white/95 group-[.is-user]:text-black [&_pre]:max-w-full [&_pre]:overflow-x-auto [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto [&>*:first-child]:mt-0 [&>*:last-child]:mb-0",
        className,
      )}
      plugins={streamdownPlugins}
      {...props}
    />
  ),
  (prevProps, nextProps) =>
    prevProps.children === nextProps.children && prevProps.isAnimating === nextProps.isAnimating,
);

MessageResponse.displayName = "MessageResponse";

export type MessageToolbarProps = ComponentProps<"div"> & {
  messageId?: string;
  chatId?: string;
  content?: string;
  onReport?: () => void;
  onCopy?: () => void;
  onVoice?: () => void;
  onText?: () => void;
  isSpeaking?: boolean;
  onShare?: () => void;
  onRegenerate?: () => void;
  disabled?: boolean;
  role?: "user" | "assistant" | string;
};

export const MessageToolbar = ({ 
  className, 
  children, 
  messageId,
  chatId,
  content,
  onReport, 
  onCopy, 
  onVoice,
  onText,
  isSpeaking,
  onShare,
  onRegenerate,
  disabled = false,
  role,
  ...props 
}: MessageToolbarProps) => {
  const [copied, setCopied] = useState(false);
  const [selfSpeaking, setSelfSpeaking] = useState(false);
  const speaking = isSpeaking ?? selfSpeaking;
  const handleVoice = useCallback(() => {
    if (onVoice) return onVoice();
    if (selfSpeaking) {
      cancelSpeech();
      setSelfSpeaking(false);
      return;
    }
    const text = (content ?? "").trim();
    if (!text) return;
    const saved = readLocalVoiceSettings();
    setSelfSpeaking(true);
    speakText(text, { voiceId: saved.voiceId, lang: saved.language, rate: speedRate(saved.speed) })
      .catch(() => toast.error("Could not play the voice. Please try again."))
      .finally(() => setSelfSpeaking(false));
  }, [onVoice, selfSpeaking, content]);
  const [feedback, setFeedback] = useState<"like" | "dislike" | null>(null);
  const [loadingFeedback, setLoadingFeedback] = useState(false);
  const [feedbackReason, setFeedbackReason] = useState("");
  const [showFeedbackComment, setShowFeedbackComment] = useState(false);

  useEffect(() => {
    if (messageId) {
      import("@/lib/feedback.functions").then(({ getMyMessageFeedback }) => {
        import("@/lib/firebase").then(({ getFirebaseAuth }) => {
          const auth = getFirebaseAuth();
          if (auth.currentUser) {
            auth.currentUser.getIdToken().then(idToken => {
              getMyMessageFeedback({ data: { idToken, messageId } })
                .then(res => {
                  if (res?.type) setFeedback(res.type);
                  if (res?.reason) setFeedbackReason(res.reason);
                })
                .catch(() => {});
            });
          }
        });
      });
    }
  }, [messageId]);

  const handleCopy = useCallback(() => {
    if (onCopy) {
      onCopy();
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } else if (content) {
      navigator.clipboard.writeText(content).then(() => {
        setCopied(true);
        toast.success("Copied to clipboard");
        setTimeout(() => setCopied(false), 2000);
      }).catch(() => toast.error("Unable to copy message."));
    }
  }, [onCopy, content]);

  const handleFeedback = useCallback(async (type: "like" | "dislike") => {
    if (!messageId || !chatId || loadingFeedback) return;
    
    const nextType = feedback === type ? null : type;
    setLoadingFeedback(true);
    
    try {
      const { saveMyMessageFeedback } = await import("@/lib/feedback.functions");
      const { getFirebaseAuth } = await import("@/lib/firebase");
      const idToken = await getFirebaseAuth().currentUser?.getIdToken();
      if (!idToken) throw new Error("Unauthorized");

      await saveMyMessageFeedback({ 
        data: { idToken, chatId, messageId, type: nextType } 
      });
      setFeedback(nextType);
      setShowFeedbackComment(Boolean(nextType));
      if (nextType) toast.success("Feedback recorded.");
    } catch (e) {
      toast.error("Unable to submit feedback.");
    } finally {
      setLoadingFeedback(false);
    }
  }, [messageId, chatId, feedback, loadingFeedback]);

  const submitFeedbackComment = useCallback(async () => {
    if (!messageId || !chatId || !feedback || loadingFeedback) return;
    setLoadingFeedback(true);
    try {
      const { saveMyMessageFeedback } = await import("@/lib/feedback.functions");
      const { getFirebaseAuth } = await import("@/lib/firebase");
      const idToken = await getFirebaseAuth().currentUser?.getIdToken();
      if (!idToken) throw new Error("Unauthorized");
      await saveMyMessageFeedback({
        data: { idToken, chatId, messageId, type: feedback, reason: feedbackReason.trim().slice(0, 500) },
      });
      setShowFeedbackComment(false);
      toast.success("Your written feedback was sent to the BQ Sqwad AI team.");
    } catch {
      toast.error("Unable to send the written feedback.");
    } finally {
      setLoadingFeedback(false);
    }
  }, [messageId, chatId, feedback, feedbackReason, loadingFeedback]);

  const handleShare = useCallback(async () => {
    if (onShare) {
      onShare();
      return;
    }
    if (!content) return;

    if (navigator.share) {
      try {
        await navigator.share({
          text: content,
        });
      } catch (e) {
        // User cancelled or failure
      }
    } else {
      // Fallback
      navigator.clipboard.writeText(content).then(() => {
        toast.success("Link copied to clipboard");
      }).catch(() => toast.error("Sharing is not supported on this device."));
    }
  }, [onShare, content]);

  if (role === "user") {
    return (
      <div className={cn("mt-1 flex items-center justify-end gap-1.5 opacity-90", className)} {...props}>
        <MessageAction 
          tooltip={copied ? "Copied" : "Copy"} 
          size="icon-sm" 
          onClick={handleCopy} 
          className={cn("h-7 px-2 text-silver hover:bg-white/10 hover:text-white rounded-md flex items-center gap-1.5 text-xs font-medium", copied && "text-neon")}
        >
          {copied ? <Check size={14} /> : <Copy size={14} />}
          <span>Copy</span>
        </MessageAction>
        <MessageAction 
          tooltip="Share" 
          size="icon-sm" 
          onClick={handleShare} 
          className="h-7 px-2 text-silver hover:bg-white/10 hover:text-white rounded-md flex items-center gap-1.5 text-xs font-medium"
        >
          <Share2 size={14} />
          <span>Share</span>
        </MessageAction>
      </div>
    );
  }

  return (
    <div className={cn("mt-1.5 flex w-full flex-wrap items-center gap-1.5 sm:gap-2 opacity-100", className)} {...props}>
      <div className="flex items-center gap-1 sm:gap-2">
        <MessageAction 
          tooltip={copied ? "Copied" : "Copy"} 
          size="icon-sm" 
          onClick={handleCopy} 
          className={cn("h-9 min-w-[36px] px-3 text-silver hover:bg-white/10 hover:text-white rounded-lg flex items-center gap-2 text-sm font-bold", copied && "text-neon")}
        >
          {copied ? <Check size={18} /> : <Copy size={18} />}
          <span className="hidden sm:inline">Copy</span>
        </MessageAction>
 
        <MessageAction 
          tooltip="Like" 
          size="icon-sm" 
          disabled={loadingFeedback}
          onClick={() => handleFeedback("like")} 
          className={cn("h-9 min-w-[36px] px-3 text-silver hover:bg-white/10 hover:text-white rounded-lg flex items-center gap-2 text-sm font-bold", feedback === "like" && "text-neon bg-white/5")}
        >
          <ThumbsUp size={18} />
          <span className="hidden sm:inline">Like</span>
        </MessageAction>
 
        <MessageAction 
          tooltip="Dislike" 
          size="icon-sm" 
          disabled={loadingFeedback}
          onClick={() => handleFeedback("dislike")} 
          className={cn("h-9 min-w-[36px] px-3 text-silver hover:bg-white/10 hover:text-white rounded-lg flex items-center gap-2 text-sm font-bold", feedback === "dislike" && "text-destructive bg-white/5")}
        >
          <ThumbsDown size={18} />
          <span className="hidden sm:inline">Dislike</span>
        </MessageAction>

        {onRegenerate && (
          <MessageAction
            tooltip="Regenerate response"
            size="icon-sm"
            disabled={disabled}
            onClick={onRegenerate}
            className="h-9 min-w-[36px] px-3 text-silver hover:bg-white/10 hover:text-white rounded-lg flex items-center gap-2 text-sm font-bold"
          >
            <RotateCcw size={18} />
            <span className="hidden sm:inline">Regenerate</span>
          </MessageAction>
        )}

        {(onVoice || content) && (
          <MessageAction 
            tooltip={speaking ? "Stop" : "Voice"} 
            size="icon-sm" 
            onClick={handleVoice} 
            className={cn("h-7 px-2 text-silver hover:bg-white/10 hover:text-white rounded-md flex items-center gap-1.5 text-xs font-medium", speaking && "text-neon animate-pulse")}
          >
            {speaking ? <Pause size={16} /> : <Volume2 size={16} />}
            <span className="hidden sm:inline">Voice</span>
          </MessageAction>
        )}

        {onText && (
          <MessageAction 
            tooltip="Text Action" 
            size="icon-sm" 
            onClick={onText} 
            className="h-7 px-2 text-silver hover:bg-white/10 hover:text-white rounded-md flex items-center gap-1.5 text-xs font-medium"
          >
            <FileText size={16} />
            <span className="hidden sm:inline">Text</span>
          </MessageAction>
        )}

        <MessageAction 
          tooltip="Share" 
          size="icon-sm" 
          onClick={handleShare} 
          className="h-7 px-2 text-silver hover:bg-white/10 hover:text-white rounded-md flex items-center gap-1.5 text-xs font-medium"
        >
          <Share2 size={16} />
          <span className="hidden sm:inline">Share</span>
        </MessageAction>
      </div>

      <div className="ml-auto flex items-center gap-2">
        {children}
        {onReport && (
          <MessageAction
            tooltip="Report"
            size="icon-sm"
            onClick={onReport}
            className="h-9 w-9 text-silver hover:text-destructive font-medium"
          >
            <AlertTriangle size={16} />
          </MessageAction>
        )}
      </div>
      {showFeedbackComment && feedback && (
        <div className="mt-2 w-full max-w-xl space-y-2 rounded-xl border border-border/70 bg-card/60 p-3">
          <p className="text-sm font-medium">{feedback === "like" ? "What worked well? (optional)" : "What should we improve? (optional)"}</p>
          <Textarea
            value={feedbackReason}
            onChange={(event) => setFeedbackReason(event.target.value.slice(0, 500))}
            rows={2}
            maxLength={500}
            placeholder="Add a short comment for the BQ Sqwad AI team…"
            aria-label="Written feedback"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setShowFeedbackComment(false)} disabled={loadingFeedback}>Not now</Button>
            <Button type="button" size="sm" onClick={() => void submitFeedbackComment()} disabled={loadingFeedback}>
              {loadingFeedback ? "Sending…" : "Send feedback"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};


