// How the generator's programs are called and how their progress is read.
// Mirrors crates/core/src/engines.rs of A Real Generator; file names are
// relative because the engines cannot open paths with letters such as ä.
import type { ARealGeneratorQuality } from "@urage/shared/media/generationEngines";
import type { GeneratorInstall } from "./install.js";

export interface EngineCommand {
  what: string;
  program: string;
  args: string[];
  libraries: string[];
  /** What the user can do when the graphics card is too small for it. */
  lighter?: string;
}

export interface ModelRecipe {
  quality: ARealGeneratorQuality;
  versions: number;
  triangles: number;
  texture: number;
}

export type EngineRun = ARealGeneratorQuality | "paint";
type Stage = readonly [stage: number, from: number, to: number];

/** Z-Image-Turbo is made for few steps and no extra guidance. */
export const pictureSteps = 8;
export const pictureGuidance = 1;
export const pictureModelName = "Z-Image-Turbo (A Real Generator)";

const framingWords = "A single object, fully in view and centered, seen slightly from above at a three-quarter angle. "
  + "Plain light grey studio background, soft even lighting, no strong shadows, sharp focus, no text.";
const engineQuality: Record<ARealGeneratorQuality, string> = { fast: "512", fine: "1024" };

/** Where each stage begins and ends, as shares of the running time the generator measured. */
const stageShares: Record<EngineRun, readonly Stage[]> = {
  fast: [[2, 0.12, 0.49], [4, 0.55, 0.71], [10, 0.76, 0.94]],
  fine: [[2, 0.03, 0.13], [4, 0.15, 0.19], [8, 0.20, 0.51], [10, 0.63, 0.91]],
  paint: [[10, 0.45, 0.85]]
};

export function pictureCommand(install: GeneratorInstall, input: {
  prompt: string;
  frameForModel: boolean;
  width: number;
  height: number;
  seed: number;
}): EngineCommand {
  const prompt = input.prompt.trim();
  const models = `${install.modelsFolder}/image`;
  return {
    what: "The picture engine",
    program: install.programs.picture,
    libraries: install.pictureLibraries,
    lighter: "draw a smaller picture",
    args: [
      "--diffusion-model", `${models}/z_image_turbo-Q8_0.gguf`,
      "--llm", `${models}/Qwen3-4B-Q8_0.gguf`,
      "--vae", `${models}/ae.safetensors`,
      "--prompt", input.frameForModel ? `${prompt.replace(/\.+$/, "")}. ${framingWords}` : prompt,
      "--width", String(input.width),
      "--height", String(input.height),
      "--steps", String(pictureSteps),
      "--cfg-scale", pictureGuidance.toFixed(1),
      "--seed", String(input.seed),
      "--disable-image-metadata",
      "--output", "picture.png"
    ]
  };
}

export function cutoutCommand(install: GeneratorInstall): EngineCommand {
  return {
    what: "The background removal",
    program: install.programs.cutout,
    libraries: [],
    args: [`${install.modelsFolder}/cutout/birefnet_fp16.onnx`, "picture.png", "object.png"]
  };
}

function lighterModel(recipe: ModelRecipe): string | undefined {
  return recipe.quality === "fine" ? "choose Fast quality" : undefined;
}

export function shapeCommand(install: GeneratorInstall, recipe: ModelRecipe, seed: number): EngineCommand {
  return {
    what: "The 3D engine",
    program: install.programs.shape,
    lighter: lighterModel(recipe),
    libraries: install.modelLibraries,
    args: [
      "--models-dir", `${install.modelsFolder}/trellis`,
      "--input", "object.png", "--out-mesh", "0.t2mesh", "--save-grid", "shape.t2grid",
      "--quality", engineQuality[recipe.quality], "--seed", String(seed)
    ]
  };
}

/** Paints the shape of version 0 again with another seed. */
export function paintCommand(install: GeneratorInstall, recipe: ModelRecipe, version: number, seed: number): EngineCommand {
  return {
    what: "The 3D engine",
    program: install.programs.paint,
    lighter: lighterModel(recipe),
    libraries: install.modelLibraries,
    args: [
      "--models-dir", `${install.modelsFolder}/trellis`,
      "--input", "object.png", "--mesh", "0.t2mesh", "--grid", "shape.t2grid", "--out-mesh", `${version}.t2mesh`,
      "--quality", engineQuality[recipe.quality], "--seed", String(seed)
    ]
  };
}

export function finishCommand(install: GeneratorInstall, recipe: ModelRecipe, version: number): EngineCommand {
  return {
    what: "The UV step",
    program: install.programs.finish,
    libraries: [],
    args: [`${version}.t2mesh`, `${version}.glb`, "--triangles", String(recipe.triangles), "--texture", String(recipe.texture)]
  };
}

/** Share of the picture that is done. Loading also draws bars, but counts bytes per second. */
export function pictureProgress(line: string): number | null {
  if (line.includes("vae_decode completed")) {
    return 0.98;
  }
  const match = /\|\s*(\d+)\/(\d+) -.*(?:it\/s|s\/it)/.exec(line);
  return match ? 0.15 + 0.8 * Number(match[1]) / Math.max(1, Number(match[2])) : null;
}

/** Reads lines such as "stage 2  step 5/12". */
export function engineProgress(line: string, run: EngineRun): number | null {
  const match = /^stage\s+(\d+)\s+step\s+(\d+)\/(\d+)$/.exec(line.trim());
  const stage = match && stageShares[run].find(entry => entry[0] === Number(match[1]));
  if (!match || !stage || Number(match[3]) === 0) {
    return null;
  }
  return stage[1] + (stage[2] - stage[1]) * Number(match[2]) / Number(match[3]);
}
