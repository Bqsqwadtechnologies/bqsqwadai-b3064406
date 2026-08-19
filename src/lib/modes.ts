import { 
  Bot, 
  Mic, 
  Camera, 
  Briefcase, 
  Wand2, 
  Compass, 
  GraduationCap, 
  Heart,
  FlaskConical,
  Sparkles,
  type LucideIcon
} from "lucide-react";

export type AiMode = 
  | "general" 
  | "live-voice" 
  | "live-camera" 
  | "business" 
  | "studio" 
  | "lifematters" 
  | "learning" 
  | "companion"
  | "frontier";

export interface ModeConfig {
  id: AiMode;
  label: string;
  icon: LucideIcon;
  to?: string;
  isPersona?: boolean;
}

export const AI_MODES: ModeConfig[] = [
  { id: "general", label: "General AI", icon: Sparkles },
  { id: "live-voice", label: "AI Live", icon: Mic, to: "/voice" },
  { id: "live-camera", label: "Live Camera", icon: Camera, to: "/camera" },
  { id: "business", label: "Business", icon: Briefcase, to: "/business" },
  { id: "studio", label: "Studio", icon: Wand2, to: "/studio" },
  { id: "lifematters", label: "AI Life Mathis", icon: Compass, to: "/lifematters", isPersona: true },
  { id: "learning", label: "Learning", icon: GraduationCap, to: "/learning" },
  { id: "companion", label: "Loneliness AI", icon: Heart, to: "/companion", isPersona: true },
  { id: "frontier", label: "Frontier Lab", icon: FlaskConical, to: "/frontier", isPersona: true },
];
