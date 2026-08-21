const { startVideoJobForModel, pollVideoOperation } = await import("@/lib/studio.server");
const { getVideoModels } = await import("@/lib/video-catalog.server");
const model = (await getVideoModels()).find((m) => m.id === "bq-video-1080p")!;
const segs = await startVideoJobForModel({
  model, seconds: 5, presenter: false,
  prompt: "A cinematic futuristic city at night, realistic lighting, smooth camera movement.",
});
console.log("segments", segs);
for (let i = 0; i < 40; i++) {
  await new Promise((r) => setTimeout(r, 10000));
  const r = await pollVideoOperation(segs[0]!.operation);
  console.log(i, r.status, r.status === "pending" ? `${r.phase} ${r.progress}%` : r.status === "ready" ? `${r.bytes.length} bytes` : r.message);
  if (r.status !== "pending") break;
}
