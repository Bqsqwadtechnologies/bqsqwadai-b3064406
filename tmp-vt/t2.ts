import { pollVideoOperation } from "@/lib/studio.server";
const r = await pollVideoOperation("heygen:video:54caff2f1506406ba40353d278ca4c08");
if (r.status !== "ready") { console.log("not ready", r); process.exit(1); }
const { joinMp4 } = await import("@/lib/mp4-concat.server");
const joined = joinMp4([r.bytes]);
console.log("joined", joined ? { len: joined.bytes.length, seconds: joined.seconds, hasAudio: joined.hasAudio } : null);
const { uploadGeneratedFile } = await import("@/lib/studio.server");
try {
  const up = await uploadGeneratedFile({ uid: "diag-test-uid", fileName: "diag.mp4", contentType: "video/mp4", bytes: (joined?.bytes ?? r.bytes) });
  console.log("upload ok", up.url.slice(0, 80));
} catch (e) { console.log("upload FAILED", e); }
