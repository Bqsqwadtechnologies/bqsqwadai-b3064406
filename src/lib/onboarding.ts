/**
 * First-run onboarding survey contract (Prompt H Part 1).
 * Answers personalize the AI and are saved as memory.
 */

export type OnboardingPurpose =
  | "companion"
  | "coding"
  | "chatting"
  | "projects"
  | "team"
  | "live_streams"
  | "creativity"
  | "learning"
  | "science"
  | "truth_guard"
  | "editing_generating";

export type OnboardingRole =
  | "student"
  | "founder"
  | "co_founder"
  | "editor"
  | "scientist"
  | "developer"
  | "designer"
  | "writer"
  | "teacher"
  | "business_owner"
  | "marketer"
  | "content_creator"
  | "researcher"
  | "freelancer"
  | "church_leader"
  | "job_seeker"
  | "other";

export type OnboardingProfile = {
  age: number | null;
  dateOfBirth?: string | null;
  purposes: OnboardingPurpose[];
  role: OnboardingRole | null;
  roleOther?: string | null;
  theme: string;
  completedAt: string | null;
  version: number;
};

export const ONBOARDING_VERSION = 1;

export const PURPOSE_OPTIONS: { id: OnboardingPurpose; label: string; icon: string }[] = [
  { id: "companion", label: "Companion", icon: "heart" },
  { id: "coding", label: "Coding", icon: "code" },
  { id: "chatting", label: "Chatting", icon: "message" },
  { id: "projects", label: "Projects", icon: "folder" },
  { id: "team", label: "Team", icon: "users" },
  { id: "live_streams", label: "Live streams", icon: "radio" },
  { id: "creativity", label: "Creativity", icon: "palette" },
  { id: "learning", label: "Learning", icon: "book" },
  { id: "science", label: "Science", icon: "flask" },
  { id: "truth_guard", label: "Truth Guard", icon: "shield" },
  { id: "editing_generating", label: "Editing / Generating", icon: "wand" },
];

export const ROLE_OPTIONS: { id: OnboardingRole; label: string }[] = [
  { id: "student", label: "Student" },
  { id: "founder", label: "Founder" },
  { id: "co_founder", label: "Co-founder" },
  { id: "editor", label: "Editor" },
  { id: "scientist", label: "Scientist" },
  { id: "developer", label: "Developer" },
  { id: "designer", label: "Designer" },
  { id: "writer", label: "Writer / Author" },
  { id: "teacher", label: "Teacher / Educator" },
  { id: "business_owner", label: "Business owner" },
  { id: "marketer", label: "Marketer" },
  { id: "content_creator", label: "Content creator" },
  { id: "researcher", label: "Researcher" },
  { id: "freelancer", label: "Freelancer" },
  { id: "church_leader", label: "Church / Organization leader" },
  { id: "job_seeker", label: "Job seeker" },
  { id: "other", label: "Other" },
];

/** Default minimum age (admin-configurable; higher where law requires). */
export const DEFAULT_MIN_AGE = 13;

export function isUnderAge(age: number, minAge = DEFAULT_MIN_AGE): boolean {
  return !Number.isFinite(age) || age < minAge;
}

export function isUnder18(age: number): boolean {
  return Number.isFinite(age) && age < 18;
}
