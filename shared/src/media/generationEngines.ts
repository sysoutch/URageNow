// What can make pictures and 3D models. ComfyUI runs workflow files; A Real
// Generator is a separate program whose engines URage NOW starts itself.
export const generationEngineIds = ["comfyui", "a-real-generator"] as const;
export type GenerationEngineId = typeof generationEngineIds[number];

export const generationEngineLabels: Record<GenerationEngineId, string> = {
  comfyui: "ComfyUI",
  "a-real-generator": "A Real Generator"
};

export function isGenerationEngineId(value: unknown): value is GenerationEngineId {
  return typeof value === "string" && (generationEngineIds as readonly string[]).includes(value);
}

export type ARealGeneratorQuality = "fast" | "fine";

/** Same limits as the generator's own settings. */
export const aRealGeneratorLimits = {
  versions: { min: 1, max: 8 },
  triangles: { min: 1_000, max: 500_000 },
  textures: [1024, 2048, 4096]
} as const;

export interface ARealGeneratorSettings {
  /** Where the generator is. Empty means the one found on this PC. */
  folder: string;
  imageEngine: GenerationEngineId;
  model3dEngine: GenerationEngineId;
  /** Adds words to a prompt that show one whole object, which is what turns into a good model. */
  frameForModel: boolean;
  quality: ARealGeneratorQuality;
  /** How many times a model is painted; the one closest to the picture is kept. */
  versions: number;
  triangles: number;
  texture: number;
}

export interface ARealGeneratorActivity {
  kind: "image" | "model3d";
  step: string;
  /** Share of the whole job that is done, 0 to 1. */
  share: number;
}

export interface ARealGeneratorStatus {
  settings: ARealGeneratorSettings;
  /** The folder in use, or empty when there is none. */
  folder: string;
  canOpenApp: boolean;
  imageReady: boolean;
  model3dReady: boolean;
  /** File names that are still missing, per kind of work. */
  missing: { image: string[]; model3d: string[] };
  activity: ARealGeneratorActivity | null;
}
