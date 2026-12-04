import { describe, expect, it } from "vitest";
import { calculateTeamMessagePrice, sanitizeTeamAttachments } from "./team-message-pricing";

const UID = "user123";
const ownUrl = (name: string, uid = UID) =>
  "https://firebasestorage.googleapis.com/v0/b/bqsqwadai.firebasestorage.app/o/" +
  encodeURIComponent(`users/${uid}/uploads/team-audio/team1/${name}`) +
  "?alt=media&token=abc";

describe("team message pricing", () => {
  it("bills text per line with a one-line minimum", () => {
    expect(calculateTeamMessagePrice({ text: "hello" })).toBe(0.00003);
    expect(calculateTeamMessagePrice({ text: "a\nb\nc" })).toBe(0.00009);
    expect(calculateTeamMessagePrice({ text: "  " })).toBe(0);
  });
  it("bills voice notes per started 30 seconds", () => {
    expect(calculateTeamMessagePrice({ attachments: [{ mimeType: "audio/webm", durationSec: 10 }] })).toBe(0.00001);
    expect(calculateTeamMessagePrice({ attachments: [{ mimeType: "audio/webm", durationSec: 61 }] })).toBe(0.00003);
  });
  it("bills photos, videos and files at their exact rates", () => {
    expect(calculateTeamMessagePrice({ attachments: [{ mimeType: "image/png" }] })).toBe(0.00002);
    expect(calculateTeamMessagePrice({ attachments: [{ mimeType: "video/mp4", durationSec: 125 }] })).toBe(0.00009);
    expect(calculateTeamMessagePrice({ attachments: [{ mimeType: "application/pdf" }] })).toBe(0.00004);
  });
  it("only accepts the sender's own uploads", () => {
    expect(sanitizeTeamAttachments([{ mimeType: "audio/webm", url: ownUrl("a.webm"), durationSec: 9.44 }], UID)[0]?.durationSec).toBe(9.4);
    expect(() => sanitizeTeamAttachments([{ mimeType: "audio/webm", url: "https://evil.example/a.webm" }], UID)).toThrow();
    expect(() => sanitizeTeamAttachments([{ mimeType: "audio/webm", url: ownUrl("a.webm", "other") }], UID)).toThrow();
    expect(sanitizeTeamAttachments(undefined, UID)).toEqual([]);
  });
});
