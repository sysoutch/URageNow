import path from "node:path";
import { appConfig } from "../../config/appConfig.js";
import {
  aRealGeneratorLimits,
  isGenerationEngineId,
  type ARealGeneratorSettings
} from "@urage/shared/media/generationEngines";
import { readJsonFile, writeJsonFile } from "@urage/shared/runtime/jsonFileStore";

const defaults: ARealGeneratorSettings = {
  folder: "",
  imageEngine: "comfyui",
  model3dEngine: "comfyui",
  frameForModel: false,
  quality: "fast",
  versions: 4,
  triangles: 50_000,
  texture: 2048
};

const settingsPath = path.join(path.resolve(appConfig.dataDirectory), "a-real-generator.json");
let saving: Promise<unknown> = Promise.resolve();

function wholeNumber(value: unknown, limits: { min: number; max: number }, fallback: number): number {
  const parsed = typeof value === "number" || typeof value === "string" && value.trim() ? Number(value) : Number.NaN;
  return Number.isFinite(parsed) ? Math.min(limits.max, Math.max(limits.min, Math.round(parsed))) : fallback;
}

/** Takes over what is valid in `input` and keeps `current` for the rest. */
function merge(current: ARealGeneratorSettings, input: Record<string, unknown>): ARealGeneratorSettings {
  const texture = Number(input.texture);
  return {
    folder: typeof input.folder === "string" ? input.folder.trim() : current.folder,
    imageEngine: isGenerationEngineId(input.imageEngine) ? input.imageEngine : current.imageEngine,
    model3dEngine: isGenerationEngineId(input.model3dEngine) ? input.model3dEngine : current.model3dEngine,
    frameForModel: typeof input.frameForModel === "boolean" ? input.frameForModel : current.frameForModel,
    quality: input.quality === "fast" || input.quality === "fine" ? input.quality : current.quality,
    versions: wholeNumber(input.versions, aRealGeneratorLimits.versions, current.versions),
    triangles: wholeNumber(input.triangles, aRealGeneratorLimits.triangles, current.triangles),
    texture: (aRealGeneratorLimits.textures as readonly number[]).includes(texture) ? texture : current.texture
  };
}

export async function readGeneratorSettings(): Promise<ARealGeneratorSettings> {
  return merge(defaults, await readJsonFile<Record<string, unknown>>(settingsPath, () => ({})));
}

export function saveGeneratorSettings(input: Record<string, unknown>): Promise<ARealGeneratorSettings> {
  const task = saving.then(async () => {
    const next = merge(await readGeneratorSettings(), input);
    await writeJsonFile(settingsPath, next);
    return next;
  });
  saving = task.catch(() => undefined);
  return task;
}
