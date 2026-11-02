/** Persist first-run onboarding to profile + memory (Prompt H). */
import { adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";
import type { OnboardingProfile } from "@/lib/onboarding";
import { ONBOARDING_VERSION } from "@/lib/onboarding";
import { saveMemory } from "@/lib/memory.server";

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

  // Mirror onboarding choices into the canonical, owner-scoped memory collection.
  // The chat context loader reads aiMemories/{id} rows with ownerUid, not a nested profile path.
  if (profile.age != null) {
    await saveMemory(uid, { category: "personal", key: "Age", value: String(profile.age), source: "user", pinned: true });
  }
  if (profile.role) {
    await saveMemory(uid, {
      category: "work",
      key: "Role",
      value: `${profile.role}${profile.roleOther ? ` (${profile.roleOther})` : ""}`,
      source: "user",
      pinned: true,
    });
  }
  if (profile.purposes?.length) {
    await saveMemory(uid, {
      category: "preferences",
      key: "BQ Sqwad AI use",
      value: profile.purposes.join(", "),
      source: "user",
      pinned: true,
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
