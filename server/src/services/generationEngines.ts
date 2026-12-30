// Decides which engine makes a picture or a model. A Real Generator turns a
// sentence into a picture and one picture into a model; everything else
// (edits, layers, MultiView, texturing a mesh) needs a ComfyUI workflow.
import type { GenerationEngineId } from "@urage/shared/media/generationEngines";
import { readGeneratorSettings } from "./aRealGenerator/settings.js";
import type { GenerateImageInput } from "./imageGeneration.js";
import type { GenerateModelInput } from "./model3d.js";

type ImageChoice = Pick<GenerateImageInput, "engine" | "imageInput" | "workflowPathOverride" | "workflowInputOverrides">;
type ModelChoice = Pick<GenerateModelInput, "engine" | "meshInput" | "workflowPathOverride" | "multiViewImageInputs">;

export async function resolveImageEngine(input: ImageChoice): Promise<GenerationEngineId> {
  const needsWorkflow = Boolean(input.imageInput?.trim() || input.workflowPathOverride?.trim())
    || Object.keys(input.workflowInputOverrides ?? {}).length > 0;
  return needsWorkflow ? "comfyui" : input.engine ?? (await readGeneratorSettings()).imageEngine;
}

/** The saved engine is for this PC; a job sent to the remote worker uses it only when it says so. */
export async function resolveModel3dEngine(input: ModelChoice, executionTarget?: "local" | "remote"): Promise<GenerationEngineId> {
  const needsWorkflow = Boolean(input.meshInput?.trim() || input.workflowPathOverride?.trim())
    || Object.values(input.multiViewImageInputs ?? {}).some(Boolean);
  if (needsWorkflow) {
    return "comfyui";
  }
  return input.engine ?? (executionTarget === "remote" ? "comfyui" : (await readGeneratorSettings()).model3dEngine);
}
