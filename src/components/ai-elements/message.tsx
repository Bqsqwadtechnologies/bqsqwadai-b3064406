"use client";

import { Button } from "@/components/ui/button";
import { ButtonGroup, ButtonGroupText } from "@/components/ui/button-group";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { cjk } from "@streamdown/cjk";
import { code } from "@streamdown/code";
import { math } from "@streamdown/math";
import { mermaid } from "@streamdown/mermaid";
import type { UIMessage } from "ai";
import { ChevronLeftIcon, ChevronRightIcon, Paperclip, AlertTriangle, Copy, MessageSquarePlus, Check } from "lucide-react";
import type { ComponentProps, HTMLAttributes, ReactElement } from "react";
import { createContext, memo, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Streamdown } from "streamdown";

export type MessageProps = HTMLAttributes<HTMLDivElement> & {
  from: UIMessage["role"];
};

export const Message = ({ className, from, ...props }: MessageProps) => (
  <div
    className={cn(
      "group flex w-full max-w-[95%] flex-col gap-2",
      from === "user" ? "is-user ml-auto justify-end" : "is-assistant",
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
      "is-user:dark flex w-fit min-w-0 max-w-full flex-col gap-2 overflow-hidden text-lg sm:text-xl leading-relaxed",
      "group-[.is-user]:ml-auto group-[.is-user]:rounded-2xl group-[.is-user]:bg-[var(--user-bubble,var(--secondary))] group-[.is-user]:px-6 group-[.is-user]:py-4 group-[.is-user]:text-white shadow-lg",
      "group-[.is-assistant]:bg-[var(--ai-bubble,transparent)] group-[.is-assistant]:text-white group-[.is-assistant]:px-1 group-[.is-assistant]:drop-shadow-sm",
      className,
    )}

    {...props}
  >
    {Array.isArray(attachments) && attachments.length > 0 && (
      <div className="flex flex-wrap gap-3 mb-4">
        {attachments.map((file, i) => {
          const isImage = file.contentType?.startsWith("image/");
          return (
            <div
              key={`${file.name}-${i}`}
              className={cn(
                "relative overflow-hidden rounded-xl border border-neon/30 bg-black/40 p-1.5",
                isImage ? "size-32" : "flex h-14 items-center gap-3 px-4 text-sm font-semibold",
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
      className={cn("size-full [&>*:first-child]:mt-0 [&>*:last-child]:mb-0", className)}
      plugins={streamdownPlugins}
      {...props}
    />
  ),
  (prevProps, nextProps) =>
    prevProps.children === nextProps.children && nextProps.isAnimating === prevProps.isAnimating,
);

MessageResponse.displayName = "MessageResponse";

export type MessageToolbarProps = ComponentProps<"div"> & {
  onReport?: () => void;
  onCopy?: () => void;
  onCopyConversation?: () => void;
};

export const MessageToolbar = ({ className, children, onReport, onCopy, onCopyConversation, ...props }: MessageToolbarProps) => {
  const [copied, setCopied] = useState(false);
  const [convCopied, setConvCopied] = useState(false);

  const handleCopy = useCallback(() => {
    if (onCopy) {
      onCopy();
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }, [onCopy]);

  const handleCopyConversation = useCallback(() => {
    if (onCopyConversation) {
      onCopyConversation();
      setConvCopied(true);
      setTimeout(() => setConvCopied(false), 2000);
    }
  }, [onCopyConversation]);

  return (
    <div className={cn("mt-6 flex w-full items-center justify-between gap-6", className)} {...props}>
      <div className="flex items-center gap-2">
        {children}
        {onCopy && (
          <MessageAction 
            tooltip={copied ? "Copied!" : "Copy text"} 
            size="lg" 
            onClick={handleCopy} 
            className={cn("size-10 text-muted-foreground transition-colors", copied ? "text-neon" : "hover:text-neon")}
          >
            {copied ? <Check size={20} /> : <Copy size={20} />}
          </MessageAction>
        )}
        {onCopyConversation && (
          <MessageAction 
            tooltip={convCopied ? "Copied!" : "Copy conversation"} 
            size="lg" 
            onClick={handleCopyConversation} 
            className={cn("size-10 text-muted-foreground transition-colors", convCopied ? "text-neon" : "hover:text-neon")}
          >
            {convCopied ? <Check size={20} /> : <MessageSquarePlus size={20} />}
          </MessageAction>
        )}
      </div>
      {onReport && (
        <MessageAction
          tooltip="Report response"
          size="lg"
          onClick={onReport}
          className="size-10 text-muted-foreground hover:text-destructive"
        >
          <AlertTriangle size={20} />
        </MessageAction>
      )}
    </div>
  );
};


