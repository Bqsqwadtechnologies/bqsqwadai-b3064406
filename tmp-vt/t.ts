import { startVideoJobForModel, pollVideoOperation } from "@/lib/studio.server";
import { DEFAULT_VIDEO_MODELS } from "@/lib/video-models";
const model = DEFAULT_VIDEO_MODELS[0]!;
const segs = await startVideoJobForModel({
  model,
  prompt: "A cinematic futuristic city at night, realistic lighting, smooth camera movement.",
  seconds: 5,
  quality: "hd" as any,
  presenter: false,
});
console.log("segments", segs);
for (let i = 0; i < 40; i++) {
  const r = await pollVideoOperation(segs[0]!.operation);
  console.log(i, r.status, r.status === "ready" ? r.bytes.length : (r as any).message ?? "");
  if (r.status !== "pending") break;
  await new Promise((r) => setTimeout(r, 8000));
}
