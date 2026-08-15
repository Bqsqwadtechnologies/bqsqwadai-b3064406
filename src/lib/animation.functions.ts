/**
 * Client-callable BQ Sqwad Animation server functions.
 *
 * Authorisation is enforced here on the server, never in the browser:
 *   • every call verifies the Firebase ID token;
 *   • official studio calls additionally require an administrator;
 *   • project and asset reads are always scoped to the signed-in owner.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const idToken = z.string().min(20);

async function requireUser(token: string) {
  const admin = await import("./firebase-admin.server");
  try {
    return await admin.verifyIdToken(token);
  } catch {
    throw new Error("Your session expired. Please sign in again.");
  }
}

async function requireAdmin(token: string) {
  const user = await requireUser(token);
  if (!user.isAdmin) {
    throw new Error("The BQ Sqwad Official Animation Studio is restricted to administrators.");
  }
  return user;
}

const sceneSchema = z.object({
  id: z.string().max(60),
  index: z.number().int().min(0).max(500),
  beat: z.string().max(60).default(""),
  characterIds: z.array(z.string().max(60)).max(20).default([]),
  locationId: z.string().max(60).default(""),
  timeOfDay: z.string().max(60).default(""),
  weather: z.string().max(60).default(""),
  dialogue: z.string().max(8000).default(""),
  narration: z.string().max(8000).default(""),
  movement: z.string().max(2000).default(""),
  expressions: z.string().max(2000).default(""),
  camera: z.string().max(2000).default(""),
  vehicles: z.string().max(2000).default(""),
  props: z.string().max(2000).default(""),
  music: z.string().max(1000).default(""),
  sfx: z.string().max(1000).default(""),
  effects: z.string().max(1000).default(""),
  seconds: z.number().min(1).max(600).default(5),
});

/** Everything the Animation dashboard needs in one call. */
export const getAnimationHome = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: idToken.optional() }).parse(data))
  .handler(async ({ data }) => {
    const engine = await import("./animation.server");
    const config = await engine.getAnimationConfig();
    const [locations, providers] = await Promise.all([
      engine.listLandlyLocations(),
      engine.providerStatuses(),
    ]);
    const animationProvider = providers.find((p) => p.id === "animation")!;
    if (!data.idToken) {
      return {
        signedIn: false as const,
        isAdmin: false,
        config,
        locations,
        provider: animationProvider,
        projects: [],
        renders: [],
      };
    }
    const user = await requireUser(data.idToken);
    const [projects, renders] = await Promise.all([
      engine.listProjects(user.uid, false),
      engine.listRenders(user.uid, 25),
    ]);
    return {
      signedIn: true as const,
      isAdmin: user.isAdmin,
      config,
      locations,
      provider: animationProvider,
      projects,
      renders,
    };
  });

export const saveAnimationProject = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken,
        id: z.string().max(60).optional(),
        official: z.boolean().default(false),
        title: z.string().trim().min(1).max(140),
        logline: z.string().trim().max(4000).default(""),
        characterIds: z.array(z.string().max(60)).max(20).default([]),
        locationId: z.string().max(60).default(""),
        language: z.string().max(40).default("English"),
        audience: z.string().max(60).default("Children"),
        seconds: z.number().int().min(1).max(600).default(10),
        story: z.string().max(50_000).default(""),
        scenes: z.array(sceneSchema).max(200).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = data.official ? await requireAdmin(data.idToken) : await requireUser(data.idToken);
    const engine = await import("./animation.server");
    const { idToken: _token, id, official, scenes, ...patch } = data;
    return engine.saveProject({
      ...(id ? { id } : {}),
      uid: user.uid,
      isAdmin: user.isAdmin,
      official,
      patch: { ...patch, ...(scenes ? { scenes } : {}) },
    });
  });

export const deleteAnimationProject = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken, id: z.string().min(1).max(60) }).parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const engine = await import("./animation.server");
    await engine.deleteProject(data.id, user.uid, user.isAdmin);
    return { ok: true as const };
  });

export const duplicateAnimationProject = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken, id: z.string().min(1).max(60) }).parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const engine = await import("./animation.server");
    return engine.duplicateProject(data.id, user.uid, user.isAdmin);
  });

/** Authoritative cost estimate. The browser never decides the price. */
export const estimateAnimationCost = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ seconds: z.number().int().min(1).max(600) }).parse(data),
  )
  .handler(async ({ data }) => {
    const engine = await import("./animation.server");
    return engine.estimateAnimation(data.seconds);
  });

/** Submits a render. Idempotent on `requestKey`, so a double click cannot double charge. */
export const generateAnimation = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken,
        projectId: z.string().min(1).max(60),
        seconds: z.number().int().min(1).max(600),
        requestKey: z.string().min(6).max(120),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const engine = await import("./animation.server");
    return engine.requestAnimationRender({
      uid: user.uid,
      isAdmin: user.isAdmin,
      projectId: data.projectId,
      seconds: data.seconds,
      requestKey: data.requestKey,
    });
  });

/* -------------------------------------------------------------------------- */
/* Official studio — administrators only                                       */
/* -------------------------------------------------------------------------- */

export const getOfficialStudio = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken }).parse(data))
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken);
    const engine = await import("./animation.server");
    const [characters, locations, projects, providers, config] = await Promise.all([
      engine.listOfficialCharacters(),
      engine.listLandlyLocations(),
      engine.listOfficialProjects(),
      engine.providerStatuses(),
      engine.getAnimationConfig(),
    ]);
    return { characters, locations, projects, providers, config };
  });

export const saveOfficialCharacterFn = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken,
        id: z.string().min(1).max(60),
        patch: z.record(z.string(), z.union([z.string().max(20_000), z.array(z.string().max(500))])),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdmin(data.idToken);
    const engine = await import("./animation.server");
    return engine.saveOfficialCharacter(data.id, data.patch, admin.uid);
  });

export const setOfficialCharacterStatus = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken,
        id: z.string().min(1).max(60),
        status: z.enum(["draft", "review", "approved", "active"]),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdmin(data.idToken);
    const engine = await import("./animation.server");
    return engine.setCharacterStatus(data.id, data.status, admin.uid);
  });

export const listOfficialCharacterVersions = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken, id: z.string().min(1).max(60) }).parse(data),
  )
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken);
    const engine = await import("./animation.server");
    return engine.listCharacterVersions(data.id);
  });

export const restoreOfficialCharacterVersion = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({ idToken, id: z.string().min(1).max(60), version: z.number().int().min(1) })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdmin(data.idToken);
    const engine = await import("./animation.server");
    return engine.restoreCharacterVersion(data.id, data.version, admin.uid);
  });

export const saveLandlyLocationFn = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken,
        id: z.string().max(60).optional(),
        name: z.string().trim().min(1).max(140),
        category: z.string().max(60).default("Location"),
        description: z.string().max(8000).default(""),
        architecture: z.string().max(4000).default(""),
        colors: z.string().max(2000).default(""),
        layout: z.string().max(4000).default(""),
        surroundings: z.string().max(4000).default(""),
        importantObjects: z.string().max(4000).default(""),
        storySignificance: z.string().max(4000).default(""),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdmin(data.idToken);
    const engine = await import("./animation.server");
    const { idToken: _t, ...patch } = data;
    return engine.saveLandlyLocation(patch, admin.uid);
  });

export const saveAnimationConfigFn = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken,
        enabled: z.boolean().optional(),
        mode: z.enum(["demo", "live"]).optional(),
        creditsPerSecond: z.number().int().min(1).max(1000).optional(),
        maxSeconds: z.number().int().min(5).max(600).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdmin(data.idToken);
    const engine = await import("./animation.server");
    const { idToken: _t, ...patch } = data;
    return engine.saveAnimationConfig(patch, admin.uid);
  });

/* -------------------------------------------------------------------------- */
/* Assets                                                                      */
/* -------------------------------------------------------------------------- */

export const listAnimationAssets = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken, official: z.boolean().default(false) }).parse(data),
  )
  .handler(async ({ data }) => {
    const user = data.official ? await requireAdmin(data.idToken) : await requireUser(data.idToken);
    const engine = await import("./animation.server");
    return engine.listAssets({ uid: user.uid, official: data.official });
  });

export const saveAnimationAsset = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken,
        official: z.boolean().default(false),
        id: z.string().max(60).optional(),
        folder: z.string().max(60).default("Images"),
        name: z.string().trim().min(1).max(200),
        kind: z.enum(["image", "document", "audio", "video", "other"]).default("other"),
        url: z.string().url().max(2000),
        characterId: z.string().max(60).default(""),
        locationId: z.string().max(60).default(""),
        tags: z.array(z.string().max(40)).max(20).default([]),
        consentConfirmed: z.boolean().default(false),
        notes: z.string().max(4000).default(""),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = data.official ? await requireAdmin(data.idToken) : await requireUser(data.idToken);
    const engine = await import("./animation.server");
    const { idToken: _t, official, ...asset } = data;
    return engine.saveAsset({ uid: user.uid, isAdmin: user.isAdmin, official, asset });
  });

export const deleteAnimationAsset = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken, id: z.string().min(1).max(60) }).parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const engine = await import("./animation.server");
    await engine.deleteAsset(data.id, user.uid, user.isAdmin);
    return { ok: true as const };
  });

export const storyboardFromPrompt = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken, prompt: z.string().min(5).max(10000) }).parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const engine = await import("./animation.server");
    return engine.storyToStoryboard({
      uid: user.uid,
      isAdmin: user.isAdmin,
      prompt: data.prompt,
    });
  });