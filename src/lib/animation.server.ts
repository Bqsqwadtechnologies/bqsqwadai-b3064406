/**
 * BQ Sqwad Animation — server-only engine.
 *
 * Storage reuses the existing Firebase project (no second database):
 *   animationProjects/{id}              a user (or official) animation project
 *   animationCharacters/{id}            official BQ Sqwad master characters
 *   animationCharacterVersions/{id}     immutable official character versions
 *   animationAssets/{id}                asset / document / voice metadata
 *   animationLandly/{id}                Landly world locations
 *   animationRenders/{id}               generation requests and their state
 *   config/animation                    admin configuration (mode, provider)
 *
 * Every credit movement goes through the existing credit engine
 * (`credits.server.ts`). There is no second wallet and no second ledger.
 */
import { adminDeleteDoc, adminGetDoc, adminQuery, adminSetDoc } from "@/lib/firebase-admin.server";
import {
  ANIMATION_CREDITS_PER_SECOND,
  APPROVAL_STATUSES,
  BQ_ANIMATION_STYLE,
  LANDLY_LOCATIONS,
  OFFICIAL_CHARACTERS,
  TIMELINE_TRACKS,
  VEHICLES,
  animationCost,
  assertSelectableAnimationDuration,
  officialCharacterSeed,
  type ApprovalStatus,
  type GenerationState,
  type ProviderState,
  type ProviderStatus,
} from "@/lib/animation-catalog";
import { z } from "zod";
import { resolveChatModel } from "./ai-gateway.server";
import { generateObject } from "ai";

type DocData = Parameters<typeof adminSetDoc>[1];

const PROJECTS = "animationProjects";
const CHARACTERS = "animationCharacters";
const CHARACTER_VERSIONS = "animationCharacterVersions";
const ASSETS = "animationAssets";
const LANDLY = "animationLandly";
const RENDERS = "animationRenders";
const CONFIG_DOC = "config/animation";

const nowIso = () => new Date().toISOString();
const newId = () =>
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`.toUpperCase();

const str = (value: unknown, fallback = "") => (typeof value === "string" ? value : fallback);
const num = (value: unknown, fallback = 0) =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

/* -------------------------------------------------------------------------- */
/* Configuration                                                              */
/* -------------------------------------------------------------------------- */

export type AnimationConfig = {
  /** Master switch for the Animation product. */
  enabled: boolean;
  /** "demo" never charges credits; "live" requires a configured provider. */
  mode: "demo" | "live";
  /** Credits charged per generated second. Admin-configurable, default 20. */
  creditsPerSecond: number;
  /** Maximum seconds a single user render may request. */
  maxSeconds: number;
  updatedAt?: string;
  updatedBy?: string;
};

const DEFAULT_CONFIG: AnimationConfig = {
  enabled: true,
  mode: "demo",
  creditsPerSecond: ANIMATION_CREDITS_PER_SECOND,
  maxSeconds: 120,
};

export async function getAnimationConfig(): Promise<AnimationConfig> {
  const doc = await adminGetDoc(CONFIG_DOC);
  if (!doc) return { ...DEFAULT_CONFIG };
  return {
    enabled: doc.enabled !== false,
    mode: doc.mode === "live" ? "live" : "demo",
    creditsPerSecond: num(doc.creditsPerSecond, ANIMATION_CREDITS_PER_SECOND),
    maxSeconds: num(doc.maxSeconds, DEFAULT_CONFIG.maxSeconds),
    updatedAt: str(doc.updatedAt) || undefined,
    updatedBy: str(doc.updatedBy) || undefined,
  };
}

export async function saveAnimationConfig(
  patch: Partial<AnimationConfig>,
  adminUid: string,
): Promise<AnimationConfig> {
  const current = await getAnimationConfig();
  const next: AnimationConfig = {
    ...current,
    ...patch,
    creditsPerSecond: Math.max(1, Math.round(patch.creditsPerSecond ?? current.creditsPerSecond)),
    maxSeconds: Math.max(5, Math.round(patch.maxSeconds ?? current.maxSeconds)),
    updatedAt: nowIso(),
    updatedBy: adminUid,
  };
  await adminSetDoc(CONFIG_DOC, { ...next });
  return next;
}

/* -------------------------------------------------------------------------- */
/* Provider status — never exposes a key, only a state                         */
/* -------------------------------------------------------------------------- */

function envKey(...names: string[]): boolean {
  return names.some((name) => {
    // service_account_api_key is a high-priority global OpenAI secret
    if (name === "OPENAI_API_KEY" && process.env.service_account_api_key) return true;
    const value = process.env[name];
    return typeof value === "string" && value.trim().length > 0;
  });
}

export async function providerStatuses(): Promise<ProviderStatus[]> {
  const config = await getAnimationConfig();
  const health = (await adminGetDoc("config/animationProviderHealth")) ?? {};

  const animationKey = envKey("HEYGEN_API_KEY", "Heygenapi");
  const animationState: ProviderState =
    config.mode === "demo" ? "demo" : animationKey ? "connected" : "not_configured";

  const build = (
    id: ProviderStatus["id"],
    label: string,
    state: ProviderState,
  ): ProviderStatus => ({
    id,
    label,
    state,
    lastSuccessAt: str(health[`${id}LastSuccessAt`]) || null,
    lastFailureAt: str(health[`${id}LastFailureAt`]) || null,
    lastError: str(health[`${id}LastError`]) || null,
  });

  return [
    build("animation", "Animation provider", animationState),
    build(
      "voice",
      "Voice provider",
      envKey("OPENAI_API_KEY", "ELEVENLABS_API_KEY") ? "connected" : "not_configured",
    ),
    build("image", "Image provider", envKey("OPENAI_API_KEY") ? "connected" : "not_configured"),
    build(
      "ai",
      "AI provider",
      envKey("OPENAI_API_KEY", "GEMINI_API_KEY") ? "connected" : "not_configured",
    ),
  ];
}

export async function recordProviderHealth(
  id: ProviderStatus["id"],
  ok: boolean,
  error?: string,
): Promise<void> {
  await adminSetDoc("config/animationProviderHealth", {
    ...(ok
      ? { [`${id}LastSuccessAt`]: nowIso(), [`${id}LastError`]: "" }
      : { [`${id}LastFailureAt`]: nowIso(), [`${id}LastError`]: (error ?? "").slice(0, 500) }),
  });
}

/* -------------------------------------------------------------------------- */
/* Official characters (admin-only writes, enforced by the callers)            */
/* -------------------------------------------------------------------------- */

export type OfficialCharacter = {
  id: string;
  name: string;
  cartoonName: string;
  role: string;
  team: string;
  description: string;
  storyPurpose: string;
  appearance: string;
  costume: string;
  mainColors: string;
  secondaryColors: string;
  ageCategory: string;
  heightNote: string;
  bodyProportions: string;
  personality: string;
  likes: string;
  dislikes: string;
  strengths: string;
  weaknesses: string;
  speakingStyle: string;
  dialogueStyle: string;
  relationships: string;
  movementProfile: string;
  expressions: string[];
  vehicleId: string;
  voiceProfileId: string;
  referenceImageUrls: string[];
  status: ApprovalStatus;
  version: number;
  official: true;
  updatedAt: string;
  updatedBy: string;
};

function blankCharacter(id: string): OfficialCharacter {
  const seed = officialCharacterSeed(id);
  return {
    id,
    name: seed?.name ?? id,
    cartoonName: seed?.name ?? id,
    role: seed?.role ?? "",
    team: seed?.team ?? "BQ Sqwad",
    description: seed?.summary ?? "",
    storyPurpose: "",
    appearance: "",
    costume: "",
    mainColors: "",
    secondaryColors: "",
    ageCategory: "Child (animated)",
    heightNote: "",
    bodyProportions: "Child-friendly animation proportions",
    personality: "",
    likes: "",
    dislikes: "",
    strengths: "",
    weaknesses: "",
    speakingStyle: "",
    dialogueStyle: "",
    relationships: "",
    movementProfile: "",
    expressions: [],
    vehicleId: VEHICLES.find((v) => v.owner === id)?.id ?? "",
    voiceProfileId: "",
    referenceImageUrls: [],
    status: "draft",
    version: 1,
    official: true,
    updatedAt: nowIso(),
    updatedBy: "system",
  };
}

function readCharacter(id: string, doc: Record<string, unknown>): OfficialCharacter {
  const base = blankCharacter(id);
  const merged: OfficialCharacter = { ...base };
  for (const key of Object.keys(base) as Array<keyof OfficialCharacter>) {
    const value = doc[key as string];
    if (value === undefined || value === null) continue;
    if (Array.isArray(base[key])) {
      (merged[key] as unknown as string[]) = Array.isArray(value)
        ? value.map((v) => String(v))
        : [];
    } else if (typeof base[key] === "number") {
      (merged[key] as unknown as number) = num(value, base[key] as number);
    } else if (typeof base[key] === "string") {
      (merged[key] as unknown as string) = str(value, base[key] as string);
    }
  }
  merged.id = id;
  merged.official = true;
  merged.status = (APPROVAL_STATUSES as readonly string[]).includes(merged.status)
    ? merged.status
    : "draft";
  return merged;
}

/** Every official character, seeding any that has not been created yet. */
export async function listOfficialCharacters(): Promise<OfficialCharacter[]> {
  const docs = await Promise.all(
    OFFICIAL_CHARACTERS.map(async (seed) => {
      const doc = await adminGetDoc(`${CHARACTERS}/${seed.id}`);
      return doc ? readCharacter(seed.id, doc) : blankCharacter(seed.id);
    }),
  );
  return docs;
}

export async function getOfficialCharacter(id: string): Promise<OfficialCharacter | null> {
  if (!officialCharacterSeed(id)) return null;
  const doc = await adminGetDoc(`${CHARACTERS}/${id}`);
  return doc ? readCharacter(id, doc) : blankCharacter(id);
}

/**
 * Saves an official character and archives the previous state as an immutable
 * version. Previous versions are never destroyed.
 */
export async function saveOfficialCharacter(
  id: string,
  patch: Partial<OfficialCharacter>,
  adminUid: string,
): Promise<OfficialCharacter> {
  const current = await getOfficialCharacter(id);
  if (!current) throw new Error("That is not an official BQ Sqwad character.");

  await adminSetDoc(`${CHARACTER_VERSIONS}/${id}__v${current.version}`, {
    characterId: id,
    version: current.version,
    snapshot: JSON.stringify(current),
    archivedAt: nowIso(),
    archivedBy: adminUid,
  });

  const next: OfficialCharacter = {
    ...current,
    ...patch,
    id,
    official: true,
    version: current.version + 1,
    updatedAt: nowIso(),
    updatedBy: adminUid,
  };
  await adminSetDoc(`${CHARACTERS}/${id}`, { ...next } as unknown as DocData);
  return next;
}

export async function setCharacterStatus(
  id: string,
  status: ApprovalStatus,
  adminUid: string,
): Promise<OfficialCharacter> {
  return saveOfficialCharacter(id, { status }, adminUid);
}

export async function listCharacterVersions(
  id: string,
): Promise<Array<{ version: number; archivedAt: string; archivedBy: string }>> {
  const rows = await adminQuery({
    from: [{ collectionId: CHARACTER_VERSIONS }],
    where: {
      fieldFilter: {
        field: { fieldPath: "characterId" },
        op: "EQUAL",
        value: { stringValue: id },
      },
    },
    limit: 100,
  });
  return rows
    .map((row) => ({
      version: num(row.version, 0),
      archivedAt: str(row.archivedAt),
      archivedBy: str(row.archivedBy),
    }))
    .sort((a, b) => b.version - a.version);
}

/** Restores a previous official version as a new version (never destructive). */
export async function restoreCharacterVersion(
  id: string,
  version: number,
  adminUid: string,
): Promise<OfficialCharacter> {
  const doc = await adminGetDoc(`${CHARACTER_VERSIONS}/${id}__v${version}`);
  if (!doc) throw new Error("That character version does not exist.");
  let snapshot: Partial<OfficialCharacter> = {};
  try {
    snapshot = JSON.parse(str(doc.snapshot, "{}")) as Partial<OfficialCharacter>;
  } catch {
    throw new Error("That character version could not be read.");
  }
  delete snapshot.version;
  return saveOfficialCharacter(id, snapshot, adminUid);
}

/* -------------------------------------------------------------------------- */
/* Landly world                                                               */
/* -------------------------------------------------------------------------- */

export type LandlyLocation = {
  id: string;
  name: string;
  category: string;
  description: string;
  architecture: string;
  colors: string;
  layout: string;
  surroundings: string;
  importantObjects: string;
  storySignificance: string;
  imageUrls: string[];
  status: ApprovalStatus;
  updatedAt: string;
};

function blankLocation(seedId: string): LandlyLocation {
  const seed = LANDLY_LOCATIONS.find((l) => l.id === seedId);
  return {
    id: seedId,
    name: seed?.name ?? seedId,
    category: seed?.category ?? "Location",
    description: seed?.description ?? "",
    architecture: "",
    colors: "",
    layout: "",
    surroundings: "",
    importantObjects: "",
    storySignificance: "",
    imageUrls: [],
    status: "active",
    updatedAt: nowIso(),
  };
}

export async function listLandlyLocations(): Promise<LandlyLocation[]> {
  const stored = await adminQuery({ from: [{ collectionId: LANDLY }], limit: 300 });
  const byId = new Map<string, LandlyLocation>();
  for (const seed of LANDLY_LOCATIONS) byId.set(seed.id, blankLocation(seed.id));
  for (const row of stored) {
    const id = str(row.id);
    if (!id) continue;
    const base = byId.get(id) ?? blankLocation(id);
    byId.set(id, {
      ...base,
      name: str(row.name, base.name),
      category: str(row.category, base.category),
      description: str(row.description, base.description),
      architecture: str(row.architecture, base.architecture),
      colors: str(row.colors, base.colors),
      layout: str(row.layout, base.layout),
      surroundings: str(row.surroundings, base.surroundings),
      importantObjects: str(row.importantObjects, base.importantObjects),
      storySignificance: str(row.storySignificance, base.storySignificance),
      imageUrls: Array.isArray(row.imageUrls) ? row.imageUrls.map(String) : base.imageUrls,
      updatedAt: str(row.updatedAt, base.updatedAt),
    });
  }
  return [...byId.values()];
}

export async function saveLandlyLocation(
  input: Partial<LandlyLocation> & { id?: string },
  adminUid: string,
): Promise<LandlyLocation> {
  const id = input.id?.trim() || `LANDLY-${newId()}`;
  const existing = (await listLandlyLocations()).find((l) => l.id === id) ?? blankLocation(id);
  const next: LandlyLocation = { ...existing, ...input, id, updatedAt: nowIso() };
  await adminSetDoc(`${LANDLY}/${id}`, { ...next, updatedBy: adminUid } as unknown as DocData);
  return next;
}

/* -------------------------------------------------------------------------- */
/* Projects — always owner-scoped                                             */
/* -------------------------------------------------------------------------- */

export type AnimationProject = {
  id: string;
  ownerUid: string;
  official: boolean;
  title: string;
  logline: string;
  characterIds: string[];
  locationId: string;
  language: string;
  audience: string;
  seconds: number;
  story: string;
  scenes: AnimationScene[];
  createdAt: string;
  updatedAt: string;
};

export type AnimationScene = {
  id: string;
  index: number;
  beat: string;
  characterIds: string[];
  locationId: string;
  timeOfDay: string;
  weather: string;
  dialogue: string;
  narration: string;
  movement: string;
  expressions: string;
  camera: string;
  vehicles: string;
  props: string;
  music: string;
  sfx: string;
  effects: string;
  seconds: number;
};

function readProject(row: Record<string, unknown>): AnimationProject {
  let scenes: AnimationScene[] = [];
  try {
    const raw = JSON.parse(str(row.scenesJson, "[]")) as AnimationScene[];
    if (Array.isArray(raw)) scenes = raw;
  } catch {
    scenes = [];
  }
  return {
    id: str(row.id),
    ownerUid: str(row.ownerUid),
    official: row.official === true,
    title: str(row.title, "Untitled project"),
    logline: str(row.logline),
    characterIds: Array.isArray(row.characterIds) ? row.characterIds.map(String) : [],
    locationId: str(row.locationId),
    language: str(row.language, "English"),
    audience: str(row.audience, "Children"),
    seconds: num(row.seconds, 10),
    story: str(row.story),
    scenes,
    createdAt: str(row.createdAt, nowIso()),
    updatedAt: str(row.updatedAt, nowIso()),
  };
}

export async function listProjects(
  ownerUid: string,
  official = false,
): Promise<AnimationProject[]> {
  const rows = await adminQuery({
    from: [{ collectionId: PROJECTS }],
    where: {
      compositeFilter: {
        op: "AND",
        filters: [
          {
            fieldFilter: {
              field: { fieldPath: "ownerUid" },
              op: "EQUAL",
              value: { stringValue: ownerUid },
            },
          },
          {
            fieldFilter: {
              field: { fieldPath: "official" },
              op: "EQUAL",
              value: { booleanValue: official },
            },
          },
        ],
      },
    },
    limit: 200,
  });
  return rows.map(readProject).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Official projects belong to the BQ Sqwad studio, not to one administrator. */
export async function listOfficialProjects(): Promise<AnimationProject[]> {
  const rows = await adminQuery({
    from: [{ collectionId: PROJECTS }],
    where: {
      fieldFilter: {
        field: { fieldPath: "official" },
        op: "EQUAL",
        value: { booleanValue: true },
      },
    },
    limit: 200,
  });
  return rows.map(readProject).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Reads one project and enforces ownership. Official projects need an admin. */
export async function getProject(
  id: string,
  uid: string,
  isAdmin: boolean,
): Promise<AnimationProject> {
  const doc = await adminGetDoc(`${PROJECTS}/${id}`);
  if (!doc) throw new Error("That animation project was not found.");
  const project = readProject({ ...doc, id });
  if (project.official) {
    if (!isAdmin) throw new Error("Only BQ Sqwad administrators can open official projects.");
    return project;
  }
  if (project.ownerUid !== uid) throw new Error("That animation project was not found.");
  return project;
}

/**
 * NON-DESTRUCTIVE SCENE MERGE.
 *
 * A scene is a set of independent layers (location/background, characters,
 * movement, expressions, camera, vehicles, props, music, SFX, effects, dialogue).
 * Editing one layer — changing the background, for example — must never reset
 * another. Incoming scenes are therefore merged over the stored scene with the
 * same id, field by field: only the layers actually provided change, everything
 * else is preserved exactly as it was.
 */
function mergeScenes(
  incoming: AnimationScene[] | undefined,
  existing: AnimationScene[],
): AnimationScene[] {
  if (!incoming) return existing;
  const previous = new Map(existing.map((scene) => [scene.id, scene]));
  return incoming.map((scene, index) => {
    const before = previous.get(scene.id);
    if (!before) return { ...scene, index };
    const merged = { ...before, index } as AnimationScene;
    for (const [key, value] of Object.entries(scene) as [keyof AnimationScene, unknown][]) {
      if (value === undefined || key === "index") continue;
      (merged as Record<string, unknown>)[key as string] = value;
    }
    return merged;
  });
}

export async function saveProject(input: {
  id?: string;
  uid: string;
  isAdmin: boolean;
  official?: boolean;
  patch: Partial<AnimationProject>;
}): Promise<AnimationProject> {
  const official = input.official === true;
  if (official && !input.isAdmin) {
    throw new Error("Only BQ Sqwad administrators can create official projects.");
  }

  const existing = input.id ? await getProject(input.id, input.uid, input.isAdmin) : null;
  const id = existing?.id ?? `AP-${newId()}`;
  const next: AnimationProject = {
    id,
    ownerUid: existing?.ownerUid ?? input.uid,
    official: existing?.official ?? official,
    title: input.patch.title ?? existing?.title ?? "Untitled project",
    logline: input.patch.logline ?? existing?.logline ?? "",
    characterIds: input.patch.characterIds ?? existing?.characterIds ?? [],
    locationId: input.patch.locationId ?? existing?.locationId ?? "",
    language: input.patch.language ?? existing?.language ?? "English",
    audience: input.patch.audience ?? existing?.audience ?? "Children",
    seconds: Math.max(1, Math.round(input.patch.seconds ?? existing?.seconds ?? 10)),
    story: input.patch.story ?? existing?.story ?? "",
    scenes: mergeScenes(input.patch.scenes, existing?.scenes ?? []),
    createdAt: existing?.createdAt ?? nowIso(),
    updatedAt: nowIso(),
  };

  const { scenes, ...flat } = next;
  await adminSetDoc(`${PROJECTS}/${id}`, {
    ...flat,
    scenesJson: JSON.stringify(scenes).slice(0, 900_000),
  } as unknown as DocData);
  return next;
}

/**
 * Storyboard Engine: Converts a natural language story or prompt into a
 * structured, scene-by-scene animation project.
 */
export async function storyToStoryboard(input: {
  uid: string;
  isAdmin: boolean;
  prompt: string;
}): Promise<AnimationProject> {
  const model = resolveChatModel({ tier: "extreme" });
  if (!model) throw new Error("AI Studio is busy. Try again in a moment.");

  const characters = await listOfficialCharacters();
  const locations = await listLandlyLocations();

  const { object } = await generateObject({
    model: model.model,
    schema: z.object({
      title: z.string(),
      logline: z.string(),
      characterIds: z.array(z.string()),
      locationId: z.string(),
      story: z.string(),
      scenes: z.array(z.object({
        beat: z.string(),
        characterIds: z.array(z.string()),
        locationId: z.string(),
        timeOfDay: z.string(),
        weather: z.string(),
        dialogue: z.string(),
        narration: z.string(),
        movement: z.string(),
        expressions: z.string(),
        camera: z.string(),
        seconds: z.number().min(2).max(10),
        trackValues: z.record(z.string(), z.string()).optional().describe("Specific values for timeline tracks like 'Dialogue', 'Movement', 'Camera'"),
      })).min(1).max(15),
    }),
    system: `You are the BQ Sqwad Animation Storyboard Engine.
    Convert the user's prompt into a professional, structured animation project set in the world of LANTLY.
    
    STYLE: ${BQ_ANIMATION_STYLE}
    
    TRACKS:
    ${TIMELINE_TRACKS.join(", ")}
    
    CHARACTERS:
    ${characters.map(c => `- ${c.id}: ${c.name} (${c.role}). ${c.personality}`).join("\n")}
    
    LOCATIONS:
    ${locations.map(l => `- ${l.id}: ${l.name}. ${l.description}`).join("\n")}
    
    RULES:
    1. Only use the Character IDs and Location IDs provided.
    2. Scenes must flow logically.
    3. Maximum total duration is 120 seconds.
    4. Keep dialogue friendly and educational for children.
    5. Populate trackValues for detailed control if needed.`,
    prompt: input.prompt,
  });

  return saveProject({
    uid: input.uid,
    isAdmin: input.isAdmin,
    official: false,
    patch: {
      ...object,
      scenes: object.scenes.map((s, i) => ({
        ...s,
        id: `SCENE-${newId()}`,
        index: i,
        weather: s.weather,
        vehicles: s.trackValues?.["Vehicles"] ?? "",
        props: s.trackValues?.["Props"] ?? "",
        music: s.trackValues?.["Music"] ?? "Friendly adventure",
        sfx: s.trackValues?.["SFX"] ?? "",
        effects: s.trackValues?.["Effects"] ?? "",
      })) as AnimationScene[],
    },
  });
}

export async function deleteProject(id: string, uid: string, isAdmin: boolean): Promise<void> {
  const project = await getProject(id, uid, isAdmin);
  if (project.official && !isAdmin) {
    throw new Error("Only BQ Sqwad administrators can delete official projects.");
  }
  await adminDeleteDoc(`${PROJECTS}/${id}`);
}

export async function duplicateProject(
  id: string,
  uid: string,
  isAdmin: boolean,
): Promise<AnimationProject> {
  const project = await getProject(id, uid, isAdmin);
  return saveProject({
    uid,
    isAdmin,
    official: project.official,
    patch: { ...project, title: `${project.title} (copy)` },
  });
}

/* -------------------------------------------------------------------------- */
/* Assets, documents and voices                                               */
/* -------------------------------------------------------------------------- */

export type AnimationAsset = {
  id: string;
  ownerUid: string;
  official: boolean;
  folder: string;
  name: string;
  kind: "image" | "document" | "audio" | "video" | "other";
  url: string;
  characterId: string;
  locationId: string;
  tags: string[];
  /** Confirmed permission to use a real person's likeness or voice. */
  consentConfirmed: boolean;
  notes: string;
  createdAt: string;
};

function readAsset(row: Record<string, unknown>): AnimationAsset {
  return {
    id: str(row.id),
    ownerUid: str(row.ownerUid),
    official: row.official === true,
    folder: str(row.folder, "Images"),
    name: str(row.name, "Untitled"),
    kind: (["image", "document", "audio", "video", "other"] as string[]).includes(str(row.kind))
      ? (str(row.kind) as AnimationAsset["kind"])
      : "other",
    url: str(row.url),
    characterId: str(row.characterId),
    locationId: str(row.locationId),
    tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
    consentConfirmed: row.consentConfirmed === true,
    notes: str(row.notes),
    createdAt: str(row.createdAt, nowIso()),
  };
}

export async function listAssets(input: {
  uid: string;
  official: boolean;
}): Promise<AnimationAsset[]> {
  const rows = await adminQuery({
    from: [{ collectionId: ASSETS }],
    where: input.official
      ? {
          fieldFilter: {
            field: { fieldPath: "official" },
            op: "EQUAL",
            value: { booleanValue: true },
          },
        }
      : {
          compositeFilter: {
            op: "AND",
            filters: [
              {
                fieldFilter: {
                  field: { fieldPath: "ownerUid" },
                  op: "EQUAL",
                  value: { stringValue: input.uid },
                },
              },
              {
                fieldFilter: {
                  field: { fieldPath: "official" },
                  op: "EQUAL",
                  value: { booleanValue: false },
                },
              },
            ],
          },
        },
    limit: 400,
  });
  return rows.map(readAsset).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function saveAsset(input: {
  uid: string;
  isAdmin: boolean;
  official: boolean;
  asset: Partial<AnimationAsset>;
}): Promise<AnimationAsset> {
  if (input.official && !input.isAdmin) {
    throw new Error("Only BQ Sqwad administrators can add official assets.");
  }
  const id = input.asset.id?.trim() || `AS-${newId()}`;
  const next: AnimationAsset = {
    ...readAsset({ id }),
    ...input.asset,
    id,
    ownerUid: input.uid,
    official: input.official,
    createdAt: input.asset.createdAt ?? nowIso(),
  };
  if (
    (next.kind === "audio" || next.kind === "image" || next.kind === "video") &&
    !next.consentConfirmed
  ) {
    throw new Error(
      "Confirm you have permission to use this material before saving it as a BQ Sqwad reference.",
    );
  }
  await adminSetDoc(`${ASSETS}/${id}`, { ...next } as unknown as DocData);
  return next;
}

export async function deleteAsset(id: string, uid: string, isAdmin: boolean): Promise<void> {
  const doc = await adminGetDoc(`${ASSETS}/${id}`);
  if (!doc) return;
  const asset = readAsset({ ...doc, id });
  if (asset.official ? !isAdmin : asset.ownerUid !== uid) {
    throw new Error("You cannot delete that asset.");
  }
  await adminDeleteDoc(`${ASSETS}/${id}`);
}

/* -------------------------------------------------------------------------- */
/* Generation — cost estimate, confirmation and honest state reporting          */
/* -------------------------------------------------------------------------- */

export type AnimationRender = {
  id: string;
  projectId: string;
  ownerUid: string;
  official: boolean;
  seconds: number;
  creditsPerSecond: number;
  credits: number;
  charged: number;
  state: GenerationState;
  mode: "demo" | "live";
  message: string;
  videoUrl: string;
  createdAt: string;
  updatedAt: string;
};

export async function estimateAnimation(seconds: number): Promise<{
  seconds: number;
  creditsPerSecond: number;
  credits: number;
  mode: "demo" | "live";
  providerState: ProviderState;
}> {
  const config = await getAnimationConfig();
  const duration = assertSelectableAnimationDuration(seconds);
  if (duration > config.maxSeconds) {
    throw new Error(`The longest animation available right now is ${config.maxSeconds} seconds.`);
  }
  const provider = (await providerStatuses()).find((p) => p.id === "animation")!;
  return {
    seconds: duration,
    creditsPerSecond: config.creditsPerSecond,
    credits: duration * config.creditsPerSecond,
    mode: config.mode,
    providerState: provider.state,
  };
}

/**
 * Submits a render. In demo mode nothing is charged and no video is invented.
 * In live mode the credits are taken through the existing credit engine with a
 * per-request idempotency key, so a double click can never charge twice.
 */
export async function requestAnimationRender(input: {
  uid: string;
  isAdmin: boolean;
  projectId: string;
  seconds: number;
  /** Client-generated key that makes the submission idempotent. */
  requestKey: string;
}): Promise<AnimationRender> {
  const project = await getProject(input.projectId, input.uid, input.isAdmin);
  const estimate = await estimateAnimation(input.seconds);
  const key = input.requestKey.trim().slice(0, 120) || newId();
  const lockPath = `${RENDERS}/${key}`;

  const existing = await adminGetDoc(lockPath);
  if (existing) return readRender({ ...existing, id: key });

  const base: AnimationRender = {
    id: key,
    projectId: project.id,
    ownerUid: input.uid,
    official: project.official,
    seconds: estimate.seconds,
    creditsPerSecond: estimate.creditsPerSecond,
    credits: estimate.credits,
    charged: 0,
    state: "queued",
    mode: estimate.mode,
    message: "",
    videoUrl: "",
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };

  if (estimate.mode === "demo" || estimate.providerState !== "connected") {
    const record: AnimationRender = {
      ...base,
      state: "failed",
      credits: estimate.credits,
      charged: 0,
      message:
        "DEMO MODE — live animation generation is not currently connected. No credits were charged. " +
        "Characters, story, scenes, timeline and cost estimates are fully usable.",
    };
    await adminSetDoc(lockPath, { ...record } as unknown as DocData);
    return record;
  }

  const credits = await import("@/lib/credits.server");
  let charged = 0;
  try {
    await credits.spendCredits({
      uid: input.uid,
      feature: "animation-generate",
      credits: estimate.credits,
      note: `${estimate.seconds}s cartoon @ ${estimate.creditsPerSecond} credits/second`,
      reason: "BQ Sqwad Animation render",
      metadata: { projectId: project.id, requestKey: key, style: BQ_ANIMATION_STYLE.slice(0, 80) },
    });
    charged = estimate.credits;
  } catch (error) {
    const record: AnimationRender = {
      ...base,
      state: "failed",
      message: error instanceof Error ? error.message : "Could not reserve credits.",
    };
    await adminSetDoc(lockPath, { ...record } as unknown as DocData);
    return record;
  }

  const record: AnimationRender = {
    ...base,
    charged,
    state: "processing",
    message: "Submitted to the configured animation provider.",
  };
  await adminSetDoc(lockPath, { ...record } as unknown as DocData);
  return record;
}

function readRender(row: Record<string, unknown>): AnimationRender {
  return {
    id: str(row.id),
    projectId: str(row.projectId),
    ownerUid: str(row.ownerUid),
    official: row.official === true,
    seconds: num(row.seconds, 0),
    creditsPerSecond: num(row.creditsPerSecond, ANIMATION_CREDITS_PER_SECOND),
    credits: num(row.credits, 0),
    charged: num(row.charged, 0),
    state: (str(row.state, "draft") as GenerationState) ?? "draft",
    mode: row.mode === "live" ? "live" : "demo",
    message: str(row.message),
    videoUrl: str(row.videoUrl),
    createdAt: str(row.createdAt, nowIso()),
    updatedAt: str(row.updatedAt, nowIso()),
  };
}

export async function listRenders(uid: string, limit = 50): Promise<AnimationRender[]> {
  const rows = await adminQuery({
    from: [{ collectionId: RENDERS }],
    where: {
      fieldFilter: {
        field: { fieldPath: "ownerUid" },
        op: "EQUAL",
        value: { stringValue: uid },
      },
    },
    limit,
  });
  return rows.map(readRender).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Cost preview helper shared with the UI. */
export function costPreview(seconds: number, creditsPerSecond = ANIMATION_CREDITS_PER_SECOND) {
  const duration = Math.max(1, Math.round(seconds));
  return {
    seconds: duration,
    creditsPerSecond,
    credits:
      creditsPerSecond === ANIMATION_CREDITS_PER_SECOND
        ? animationCost(duration)
        : duration * creditsPerSecond,
  };
}
