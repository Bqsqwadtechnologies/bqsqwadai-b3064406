/** Persist first-run onboarding to profile + memory (Prompt H). */
import { adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";
import type { OnboardingProfile } from "@/lib/onboarding";
import { ONBOARDING_VERSION } from "@/lib/onboarding";

export async function getOnboarding(uid: string): Promise<OnboardingProfile | null> {
  const doc = await adminGetDoc(`users/${uid}/profile/onboarding`);
  if (!doc) return null;
  return {
    age: typeof doc.age === "number" ? doc.age : null,
    dateOfBirth: typeof doc.dateOfBirth === "string" ? doc.dateOfBirth : null,
    purposes: Array.isArray(doc.purposes) ? (doc.purposes as OnboardingProfile["purposes"]) : [],
    role: (doc.role as OnboardingProfile["role"]) ?? null,
    roleOther: typeof doc.roleOther === "string" ? doc.roleOther : null,
    theme: typeof doc.theme === "string" ? doc.theme : "system",
    completedAt: typeof doc.completedAt === "string" ? doc.completedAt : null,
    version: typeof doc.version === "number" ? doc.version : ONBOARDING_VERSION,
  };
}

export async function saveOnboarding(uid: string, profile: OnboardingProfile): Promise<void> {
  const now = new Date().toISOString();
  const payload = {
    ...profile,
    completedAt: profile.completedAt || now,
    version: profile.version || ONBOARDING_VERSION,
    updatedAt: now,
  };
  await adminSetDoc(`users/${uid}/profile/onboarding`, payload as unknown as Record<string, unknown>);

  // Mirror as pinned memory facts (never from secret chats).
  const facts: string[] = [];
  if (profile.age != null) facts.push(`User age: ${profile.age}`);
  if (profile.role) facts.push(`User role: ${profile.role}${profile.roleOther ? ` (${profile.roleOther})` : ""}`);
  if (profile.purposes?.length) facts.push(`Uses BQ Sqwad AI for: ${profile.purposes.join(", ")}`);
  for (const [i, text] of facts.entries()) {
    await adminSetDoc(`users/${uid}/aiMemories/onboarding_${i}`, {
      text,
      pinned: true,
      source: "onboarding",
      createdAt: now,
    });
  }

  if (profile.theme) {
    await adminSetDoc(`users/${uid}`, { preferredTheme: profile.theme, updatedAt: now });
  }
}

export async function needsOnboarding(uid: string): Promise<boolean> {
  const existing = await getOnboarding(uid);
  return !existing?.completedAt;
}
