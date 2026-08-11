import { planSegments } from "@/lib/veo.server";
import { startVeoClip, pollVeoClip } from "@/lib/veo.server";
import { buildVideoInstruction } from "@/lib/video-audio.server";
import { joinMp4 } from "@/lib/mp4-concat.server";
import { writeFileSync } from "node:fs";

const brief =
  'A futuristic silver robot presenter on a neon-lit beach at sunset says: "BQ Sqwad AI grows with you" with upbeat electronic music';
const built = buildVideoInstruction(brief);
const plan = planSegments(built.instruction, 10);
console.log("plan", plan.map((p) => p.seconds).join("+"));
const ops: Array<{ operation: string }> = [];
for (const shot of plan) {
  ops.push(await startVeoClip({ prompt: shot.prompt, resolution: "720p", seconds: shot.seconds }));
}
const clips: Uint8Array[] = [];
for (const op of ops) {
  for (let i = 0; i < 90; i += 1) {
    const r = await pollVeoClip(op.operation);
    if (r.status === "ready") { clips.push(r.bytes); break; }
    if (r.status === "failed") { console.log("FAILED", r.message); process.exit(1); }
    await new Promise((r2) => setTimeout(r2, 6000));
  }
}
const joined = joinMp4(clips);
console.log("clips", clips.map((c) => c.length), "joined", joined?.seconds, joined?.hasAudio);
if (joined) writeFileSync("/tmp/e2e.mp4", joined.bytes);
