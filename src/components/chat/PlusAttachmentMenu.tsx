/**
 * "+" menu replacing the left paperclip (Prompt G 3.2).
 * Camera · Photos · Files · Connectors · Create image · Create file
 */
import {
  Camera,
  Image as ImageIcon,
  File,
  Plug,
  Sparkles,
  FilePlus,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";

export type PlusAction =
  | "camera"
  | "photos"
  | "files"
  | "connectors"
  | "create_image"
  | "create_file";

const ITEMS: { id: PlusAction; label: string; icon: typeof Camera }[] = [
  { id: "camera", label: "Camera", icon: Camera },
  { id: "photos", label: "Photos", icon: ImageIcon },
  { id: "files", label: "Files", icon: File },
  { id: "connectors", label: "Connectors", icon: Plug },
  { id: "create_image", label: "Generate image", icon: Sparkles },
  { id: "create_file", label: "Create file", icon: FilePlus },
];

export function PlusAttachmentMenu({
  onAction,
  disabled,
}: {
  onAction: (action: PlusAction) => void;
  disabled?: boolean;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          disabled={disabled}
          className="size-9 shrink-0 rounded-full"
          aria-label="Add attachment or create"
        >
          <Plus className="size-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-48">
        {ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <DropdownMenuItem
              key={item.id}
              onClick={() => onAction(item.id)}
              className="gap-2"
            >
              <Icon className="size-4" />
              {item.label}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
