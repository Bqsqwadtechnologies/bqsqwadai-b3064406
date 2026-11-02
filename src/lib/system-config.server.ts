/**
 * BQ Sqwad AI — the ONE authoritative runtime configuration service.
 *
 * Everything that an administrator may change at runtime is read through this
 * module: the Admin Control Center, the public pricing surfaces, the Studio
 * cost calculators and the server-side generation handlers.
 *
 *   ADMIN CONTROL → this service → Firestore → BACKEND → PUBLIC UI → CHARGE
 *
 * There is deliberately no second configuration layer and no hard-coded live
 * rate anywhere else: the constants in `generation-pricing.ts` are defaults and
 * fallbacks only.
 *
 * Storage (existing documents, no new database):
 *   config/pricing    → money prices, features, limits and `generation` costs
 *   config/animation  → Animation Studio mode/enabled/rate
 */
import { getPricing, savePricing } from "@/lib/credits.server";
import { adminSetDoc } from "@/lib/firebase-admin.server";
import {
  normaliseGenerationPricing,
  DEFAULT_GENERATION_PRICING,
  type GenerationPricing,
} from "@/lib/generation-pricing";
import { getAnimationConfig, saveAnimationConfig } from "@/lib/animation.server";

export type ConfigActor = { uid: string; email: string | null };

/**
 * Live generation credit costs. The cartoon rate comes from the Animation
 * Studio configuration document, which is the one place it is stored, so the
 * calculator, the pricing page and the render charge can never disagree.
 */
export async function getGenerationPricing(force = false): Promise<GenerationPricing> {
  const [pricing, animation] = await Promise.all([
    getPricing(force),
    getAnimationConfig().catch(() => null),
  ]);
  const base = normaliseGenerationPricing(pricing.generation);
  if (!animation) return base;
  return {
    ...base,
    animation: {
      creditsPerSecond: animation.creditsPerSecond,
      maxSeconds: animation.maxSeconds,
    },
  };
}

/** Live cartoon rate — used by the Animation render charge and its calculator. */
export async function getAnimationRate(): Promise<number> {
  return (await getGenerationPricing()).animation.creditsPerSecond;
}

export type BrandingConfig = {
  name: string;
  shortDescription: string;
  fullDescription: string;
  logoUrl: string | null;
  faviconUrl: string | null;
  updatedAt: string | null;
};

export type PublicConfiguration = {
  /** Branding and identity settings. */
  branding: BrandingConfig;
  /** Credit costs of every active generator. */
  generation: GenerationPricing;
  currency: string;
  /** One-time credit add-ons currently available for purchase. */
  packages: { id: string; name: string; credits: number; price: number; enabled: boolean; validityDays?: number }[];
  /** Money-priced subscription plans that are currently on sale. */
  subscriptions: {
    id: string;
    name: string;
    tier: string;
    period: string;
    credits: number;
    price: number;
    featured: boolean;
    description: string | null;
  }[];
  /** Per-operation feature credit costs that are enabled. */
  features: { id: string; label: string; credits: number; category: string }[];
  /** Feature availability the public app may honour (server still enforces). */
  features_enabled: {
    animation: boolean;
    camera: boolean;
    voice: boolean;
    search: boolean;
    vision: boolean;
    document: boolean;
  };
  dailyFreeChatRequests: number;
  updatedAt: string | null;
};

const DEFAULT_BRANDING: BrandingConfig = {
  name: "BQ Sqwad AI",
  shortDescription: "Your intelligent personal AI assistant.",
  fullDescription: "BQ Sqwad AI helps you learn, create, communicate and organize your life.",
  logoUrl: null,
  faviconUrl: null,
  updatedAt: null,
};

export async function getBranding(force = false): Promise<BrandingConfig> {
  const { adminGetDoc } = await import("./firebase-admin.server");
  const doc = await adminGetDoc("config/branding").catch(() => null);
  if (!doc) return DEFAULT_BRANDING;
  return {
    name: String(doc.name || DEFAULT_BRANDING.name),
    shortDescription: String(doc.shortDescription || DEFAULT_BRANDING.shortDescription),
    fullDescription: String(doc.fullDescription || DEFAULT_BRANDING.fullDescription),
    logoUrl: doc.logoUrl ? String(doc.logoUrl) : null,
    faviconUrl: doc.faviconUrl ? String(doc.faviconUrl) : null,
    updatedAt: doc.updatedAt ? String(doc.updatedAt) : null,
  };
}


/**
 * Everything the public application is allowed to know. Deliberately excludes
 * provider settings, secrets, promo codes, metering internals and any
 * admin-only configuration.
 */
export async function getPublicConfiguration(): Promise<PublicConfiguration> {
  const [pricing, animation, branding] = await Promise.all([
    getPricing(),
    getAnimationConfig().catch(() => null),
    getBranding(),
  ]);
  const generation = await getGenerationPricing();
  return {
    branding,
    generation,
    currency: pricing.currency,
    packages: (pricing.packages ?? [])
      .filter((pack) => pack.enabled)
      .map((pack) => ({
        id: pack.id,
        name: pack.name,
        credits: pack.credits,
        price: pack.price,
        enabled: pack.enabled,
        validityDays: 0,
      })),
    subscriptions: (pricing.subscriptions ?? [])
      .filter((plan) => plan.enabled)
      .map((plan) => ({
        id: plan.id,
        name: plan.name,
        tier: plan.tier,
        period: plan.period,
        credits: plan.credits,
        price: plan.price,
        featured: plan.featured === true,
        description: plan.description ?? null,
      })),
    features: (pricing.features ?? [])
      .filter((f) => f.enabled)
      .map((f) => ({ id: f.id, label: f.label, credits: f.credits, category: f.category })),
    features_enabled: {
      animation: animation ? animation.enabled : true,
      camera: pricing.camera?.enabled !== false,
      voice: (pricing as any).features_enabled?.voice !== false,
      search: (pricing as any).features_enabled?.search !== false,
      vision: (pricing as any).features_enabled?.vision !== false,
      document: (pricing as any).features_enabled?.document !== false,
    },
    dailyFreeChatRequests: pricing.dailyLimits?.dailyFreeChatRequests ?? 5,
    updatedAt: pricing.updatedAt ?? null,
  };
}

/** Admin view: the public configuration plus the editable raw values. */
export async function getAdminConfiguration() {
  const [pricing, animation, generation, branding] = await Promise.all([
    getPricing(true),
    getAnimationConfig().catch(() => null),
    getGenerationPricing(true),
    getBranding(true),
  ]);
  return {
    branding,
    generation,
    animationStudio: animation ?? { enabled: true, mode: "demo" as const },
    currency: pricing.currency,
    updatedAt: pricing.updatedAt ?? null,
    /** Optimistic-concurrency token: a save is rejected if this moved on. */
    version: pricing.updatedAt ?? "",
    defaults: DEFAULT_GENERATION_PRICING,
  };
}


export type GenerationPricingPatch = {
  video?: Partial<GenerationPricing["video"]>;
  videoEdit?: Partial<GenerationPricing["videoEdit"]>;
  animation?: Partial<GenerationPricing["animation"]>;
  image?: Partial<GenerationPricing["image"]>;
  music?: Partial<GenerationPricing["music"]>;
  camera?: Partial<GenerationPricing["camera"]>;
};

/**
 * Writes generation credit costs. The write is confirmed by re-reading the
 * document, so the Admin UI only ever reports success on a real write. Every
 * change is audited with its old and new value.
 */
export async function updateGenerationPricing(input: {
  patch: GenerationPricingPatch;
  actor: ConfigActor;
  /** `updatedAt` the admin screen last saw. Mismatch = another admin saved. */
  expectedVersion?: string;
}): Promise<GenerationPricing> {
  const pricing = await getPricing(true);
  if (
    input.expectedVersion &&
    pricing.updatedAt &&
    input.expectedVersion !== pricing.updatedAt
  ) {
    throw new Error(
      "Another administrator changed this configuration while you were editing. Reload and apply your change again.",
    );
  }

  const current = normaliseGenerationPricing(pricing.generation);
  const next = normaliseGenerationPricing({
    video: { ...current.video, ...(input.patch.video ?? {}) },
    videoEdit: { ...current.videoEdit, ...(input.patch.videoEdit ?? {}) },
    animation: { ...current.animation, ...(input.patch.animation ?? {}) },
    image: { ...current.image, ...(input.patch.image ?? {}) },
    music: { ...current.music, ...(input.patch.music ?? {}) },
    camera: { ...current.camera, ...(input.patch.camera ?? {}) },
  });

  // The cartoon rate lives in the Animation Studio document — keep that single
  // source of truth in step rather than storing a second copy here.
  if (input.patch.animation) {
    await saveAnimationConfig(
      {
        creditsPerSecond: next.animation.creditsPerSecond,
        maxSeconds: next.animation.maxSeconds,
      },
      input.actor.uid,
    );
  }

  await savePricing({ ...pricing, generation: next });

  // Mirror fixed-operation prices into the Worker charge gate. This keeps the
  // website calculators, Android app and server deductions on one live admin value.
  const workerPrices: Record<string, number> = {
    image_generation: next.image.standard,
    image_edit: next.image.standard,
    video_generation: next.video.rates.standard,
    video_edit: next.videoEdit.rates.standard,
    animation_generation: next.animation.creditsPerSecond,
    music_generation: next.music.standard,
    live_camera: next.camera.standard,
  };
  await Promise.all(Object.entries(workerPrices).map(([feature, creditCost]) =>
    adminSetDoc("adminAdvancedOptions/capability_" + feature, {
      name: feature,
      creditCost,
      enabled: true,
      updatedAt: new Date().toISOString(),
      updatedBy: input.actor.uid,
    } as never),
  ));

  // Confirm the write actually landed before anyone reports "Saved".
  const confirmed = await getGenerationPricing(true);

  const { logAudit } = await import("./audit.server");
  await logAudit({
    actorUid: input.actor.uid,
    actorEmail: input.actor.email,
    action: "admin.generation_pricing",
    target: "config/pricing#generation",
    metadata: {
      before: current as unknown as Record<string, unknown>,
      after: confirmed as unknown as Record<string, unknown>,
    },
  });

  return confirmed;
}
