const KEY = "bq-sqwad-ai-birthday";

export function getAiBirthday(accountCreatedAt?: Date): Date {
  if (accountCreatedAt && !Number.isNaN(accountCreatedAt.getTime())) return accountCreatedAt;
  if (typeof window === "undefined") return new Date();
  const stored = window.localStorage.getItem(KEY);
  if (stored) {
    const parsed = new Date(stored);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  const now = new Date();
  window.localStorage.setItem(KEY, now.toISOString());
  return now;
}

export function formatAiAge(birthday: Date, now: Date = new Date()): string {
  const days = Math.max(0, Math.floor((now.getTime() - birthday.getTime()) / 86_400_000)) + 1;
  if (days < 31) return `${days} day${days === 1 ? "" : "s"} old`;
  if (days < 365) {
    const months = Math.floor(days / 30);
    return `${months} month${months === 1 ? "" : "s"} old`;
  }
  const years = Math.floor(days / 365);
  return `${years} year${years === 1 ? "" : "s"} old`;
}
