/**
 * A50 first-run tour of a BQ-Codron workspace. Same steps on the Android app
 * (`core/CodronTour.kt`). Each step opens its tab so people see what it means.
 */
export const CODRON_TOUR_VERSION = 1;
export const CODRON_TOUR_KEY = `bq-codron-tour-v${CODRON_TOUR_VERSION}`;

export type TourStep = { tab: string; title: string; body: string };

export const CODRON_TOUR: TourStep[] = [
  {
    tab: "agent",
    title: "Tell BQ-Codron what to build",
    body: "Describe your website, app, game or tool in plain words. BQ-Codron plans it, writes the code, runs it and fixes errors, and tells you what it did.",
  },
  {
    tab: "code",
    title: "Your files",
    body: "Every file BQ-Codron writes is here. Open one to read or edit it, search across files, and leave comments for your team.",
  },
  {
    tab: "preview",
    title: "Try it live",
    body: "See your app running while it's being built, on a desktop, tablet or phone size.",
  },
  {
    tab: "changes",
    title: "Review changes",
    body: "Check what changed in each file and keep or undo it. Versions lets you go back to any earlier point.",
  },
  {
    tab: "publish",
    title: "Put it on the web",
    body: "Publish with one tap and share the link. See visitors, errors they hit and how your site looks in search results.",
  },
];

/** Whether to show the tour: only once per device, and never for viewers who can't build. */
export function shouldShowTour(seen: string | null, canChat: boolean): boolean {
  return canChat && seen !== "done";
}

export function clampStep(i: number): number {
  return Math.max(0, Math.min(CODRON_TOUR.length - 1, Math.floor(i)));
}
