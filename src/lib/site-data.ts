import {
  Bot,
  Mic,
  Cake,
  Brain,
  Camera,
  Compass,
  Languages,
  GraduationCap,
  PenLine,
  Code2,
  BellRing,
  CloudCog,
  CalendarDays,
  ListChecks,
  Zap,
  Smartphone,
  ShieldCheck,
  Sparkles,
  type LucideIcon,
} from "lucide-react";

export interface Feature {
  icon: LucideIcon;
  title: string;
  description: string;
}

export const features: Feature[] = [
  {
    icon: Bot,
    title: "AI Chat",
    description: "Natural, fast conversations for anything on your mind.",
  },
  {
    icon: Mic,
    title: "Voice Conversations",
    description: "Talk hands-free with a lifelike, low-latency voice.",
  },
  {
    icon: Cake,
    title: "AI Birthday",
    description: "Your AI has a birthday and grows older alongside you.",
  },
  {
    icon: Brain,
    title: "Memory (with permission)",
    description: "Remembers what matters — only when you allow it.",
  },
  {
    icon: Camera,
    title: "Live Camera Assistant",
    description: "Point your camera and get instant visual understanding.",
  },
  {
    icon: Compass,
    title: "Smart Navigation",
    description: "Directions and guidance that adapt to your day.",
  },
  {
    icon: Languages,
    title: "Translation",
    description: "Real-time translation across dozens of languages.",
  },
  {
    icon: GraduationCap,
    title: "Homework Help",
    description: "Step-by-step explanations that actually teach.",
  },
  {
    icon: PenLine,
    title: "Creative Writing",
    description: "Stories, scripts, lyrics and ideas on demand.",
  },
  {
    icon: Code2,
    title: "Coding Assistant",
    description: "Write, debug and explain code in any language.",
  },
  {
    icon: BellRing,
    title: "Smart Reminders",
    description: "Context-aware nudges at exactly the right moment.",
  },
  {
    icon: CloudCog,
    title: "Cloud Sync",
    description: "Your chats and memory, synced securely everywhere.",
  },
  {
    icon: CalendarDays,
    title: "Calendar Assistance",
    description: "Schedule, reschedule and prepare automatically.",
  },
  {
    icon: ListChecks,
    title: "Daily Planning",
    description: "A realistic plan for your day, built in seconds.",
  },
];

export const premiumFeatures: Feature[] = [
  {
    icon: Brain,
    title: "Advanced AI Memory",
    description: "Deeper long-term recall across every conversation.",
  },
  { icon: Camera, title: "Live Camera AI", description: "Continuous real-time vision assistance." },
  {
    icon: Compass,
    title: "Smart Navigation",
    description: "Premium routing with live context awareness.",
  },
  {
    icon: Zap,
    title: "Faster AI Responses",
    description: "Priority compute for near-instant answers.",
  },
  {
    icon: ShieldCheck,
    title: "Cloud Backup",
    description: "Encrypted backups of your AI's world.",
  },
  {
    icon: Mic,
    title: "Voice Assistant",
    description: "Premium natural voices and interruption handling.",
  },
  {
    icon: Smartphone,
    title: "Multi-device Sync",
    description: "Phone, tablet, desktop — one continuous mind.",
  },
];

export const plans = [
  {
    name: "Free",
    price: "$0",
    period: "forever",
    description: "Everything you need to meet your AI.",
    features: ["AI Chat", "Basic voice replies", "AI Birthday", "Daily planning", "3 devices"],
    cta: "Create Free Account",
    featured: false,
  },
  {
    name: "Premium",
    price: "$12",
    period: "per month",
    description: "The full BQ Sqwad AI companion experience.",
    features: [
      "Advanced AI Memory",
      "Live Camera AI",
      "Smart Navigation",
      "Faster responses",
      "Cloud backup & sync",
      "Premium voice assistant",
    ],
    cta: "Go Premium",
    featured: true,
  },
  {
    name: "Business",
    price: "$39",
    period: "per seat / month",
    description: "For teams building with AI every day.",
    features: [
      "Everything in Premium",
      "Team workspaces",
      "Shared memory spaces",
      "Admin & permissions",
      "Priority support",
      "Usage analytics",
    ],
    cta: "Contact Sales",
    featured: false,
  },
];

export const whyChoose: Feature[] = [
  {
    icon: Bot,
    title: "Intelligent Conversations",
    description: "Answers that reason, not just autocomplete.",
  },
  {
    icon: Sparkles,
    title: "Personalized Experience",
    description: "Learns your style and adapts over time.",
  },
  {
    icon: ShieldCheck,
    title: "Privacy First",
    description: "Every sensitive capability is permission-gated.",
  },
  {
    icon: Mic,
    title: "Voice Assistance",
    description: "Natural spoken conversations, hands-free.",
  },
  {
    icon: Camera,
    title: "Live Camera Assistance",
    description: "Understands what your camera sees, on request.",
  },
  {
    icon: Compass,
    title: "Smart Navigation",
    description: "Guidance that fits your schedule and location.",
  },
  { icon: Cake, title: "AI Birthday", description: "An AI that grows older together with you." },
  {
    icon: Zap,
    title: "Fast Responses",
    description: "Optimized for near-instant, low-latency answers.",
  },
  {
    icon: Languages,
    title: "Multi-language Support",
    description: "Speak and write in dozens of languages.",
  },
  {
    icon: CloudCog,
    title: "Cloud Synchronization",
    description: "Securely synced chats, notes and memory.",
  },
  {
    icon: Smartphone,
    title: "Cross-device Experience",
    description: "Phone, tablet and desktop stay in step.",
  },
  {
    icon: ListChecks,
    title: "Continuous Improvement",
    description: "Gets better with every safe, private update.",
  },
];

export const faqs = [
  {
    q: "What is BQ Sqwad AI?",
    a: "BQ Sqwad AI is an intelligent personal AI assistant that helps you learn, create, communicate, organize your life and become more productive — with personalized assistance that respects your privacy and permissions.",
  },
  {
    q: "How does the AI Birthday work?",
    a: "Each AI account has its own birthday. Your AI begins counting its age from the day you create your account, so it can tell you things like \u201cI'm 1 day old\u201d, \u201cI'm 30 days old\u201d or \u201cI'm 1 year old\u201d.",
  },
  {
    q: "Does the AI remember my information?",
    a: "Only with your permission. Memory is opt-in, viewable and can be edited or deleted at any time from your profile.",
  },
  {
    q: "Is my data private?",
    a: "Yes. Your conversations are encrypted, never sold, and every sensitive capability — memory, camera, location — requires explicit permission.",
  },
  {
    q: "Can I use it on multiple devices?",
    a: "Cloud Sync keeps your chats available across phone, tablet and desktop. Premium adds full multi-device sync and encrypted backup.",
  },
  {
    q: "Can I cancel Premium anytime?",
    a: "Absolutely. Plans are month to month, and you keep access until the end of your billing period.",
  },
];
