const { getVideoModels } = await import("@/lib/video-catalog.server");
const m = await getVideoModels();
console.log(m.filter(x=>x.active).map(x=>`${x.id}/${x.provider}/${x.active}`));
const { getGenerationPricing } = await import("@/lib/system-config.server");
console.log("pricing", JSON.stringify((await getGenerationPricing()).video));
const hg = await import("@/lib/heygen.server");
console.log("configured", hg.heygenConfigured(), "enabled", (await hg.getHeygenSettings()).enabled);
