// Makes pictures and 3D models with A Real Generator's own engines, the way
// its app does: each step is a separate program working inside one folder.
import { randomInt } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { appConfig } from "../../config/appConfig.js";
import type { GeneratedImageRecord } from "@urage/shared/media/generatedRecords";
import type { ARealGeneratorActivity, ARealGeneratorStatus } from "@urage/shared/media/generationEngines";
import type { GeneratedModelRecord } from "@urage/shared/model3d/contracts";
import { getComfyRuntimeSettings } from "../comfyRuntimeSettings.js";
import { persistGeneratedImageArtifact } from "../generatedMediaLibrary.js";
import type { GenerateImageInput } from "../imageGeneration.js";
import { stripImageMetadataToPng } from "../imageSanitizer.js";
import { createImportedModelPreviewMedia, importGeneratedModelArtifact, listGeneratedModels, type GenerateModelInput } from "../model3d.js";
import { comfyFreeMemory } from "../model3d/comfyClient.js";
import { sanitizeFileName } from "../model3d/fileNaming.js";
import { createId } from "../model3d/primitives.js";
import { readImageInput } from "../model3d/sourceImageStage.js";
import { compareColours } from "./compareColours.js";
import {
  cutoutCommand,
  engineProgress,
  finishCommand,
  paintCommand,
  pictureCommand,
  pictureGuidance,
  pictureModelName,
  pictureProgress,
  pictureSteps,
  shapeCommand,
  type EngineCommand,
  type EngineRun,
  type ModelRecipe
} from "./engineCommands.js";
import { abortError, runEngine } from "./engineProcess.js";
import { readColourTexture } from "./finishedModel.js";
import { findInstallFolder, readInstall, type GeneratorInstall } from "./install.js";
import { readGeneratorSettings } from "./settings.js";

const workDirectory = path.join(path.resolve(appConfig.dataDirectory), "a-real-generator-work");
/** The engines take seeds of 32 bits. */
const seedLimit = 2 ** 32;
const defaultPictureSide = 1024;
const pictureSides = { min: 256, max: 2048, step: 16 };
/** Each finishing program already uses several processor cores. */
const finishAtOnce = 3;
const comfyFreeTimeoutMs = 3_000;
/** Seconds each part takes on the RTX 3090 the generator was measured on, to turn parts into shares. */
const partSeconds = { cut: 14, shape: { fast: 60, fine: 190 }, paint: { fast: 23, fine: 70 }, finishRound: 18, compare: 5 };

let queue: Promise<unknown> = Promise.resolve();
let activity: ARealGeneratorActivity | null = null;

export async function getGeneratorStatus(searchAgain = false): Promise<ARealGeneratorStatus> {
  const settings = await readGeneratorSettings();
  const install = await locateInstall(settings.folder, searchAgain);
  return {
    settings,
    folder: install?.folder ?? "",
    canOpenApp: Boolean(install?.app),
    imageReady: install?.missing.image.length === 0,
    model3dReady: install?.missing.model3d.length === 0,
    missing: install?.missing ?? { image: [], model3d: [] },
    activity
  };
}

export function getGeneratorActivity(): ARealGeneratorActivity | null {
  return activity;
}

export async function locateInstall(chosenFolder: string, searchAgain = false): Promise<GeneratorInstall | null> {
  const folder = chosenFolder || appConfig.aRealGeneratorDirectory || await findInstallFolder(searchAgain);
  return folder ? readInstall(folder) : null;
}

async function requireInstall(kind: "image" | "model3d"): Promise<GeneratorInstall> {
  const { folder } = await readGeneratorSettings();
  const install = await locateInstall(folder);
  if (!install) {
    throw new Error("A Real Generator was not found on this PC. Choose its folder in Settings > Setup > Generators.");
  }
  const missing = install.missing[kind];
  if (missing.length > 0) {
    throw new Error(`A Real Generator still needs ${missing.slice(0, 3).join(", ")}${missing.length > 3 ? ` and ${missing.length - 3} more files` : ""}. Open it once and let it download its AI files.`);
  }
  return install;
}

function report(kind: ARealGeneratorActivity["kind"], step: string, share: number): void {
  activity = { kind, step, share: Math.min(1, Math.max(0, share)) };
}

/** One job at a time: two of them do not fit on one graphics card. */
function enqueue<T>(signal: AbortSignal | undefined, job: () => Promise<T>): Promise<T> {
  if (signal?.aborted) {
    return Promise.reject(abortError());
  }
  const turn = queue.then(async () => {
    if (signal?.aborted) {
      throw abortError();
    }
    try {
      return await job();
    } finally {
      activity = null;
    }
  });
  queue = turn.catch(() => undefined);
  if (!signal) {
    return turn;
  }
  // A job that still waits for its turn stops at once.
  return new Promise<T>((resolve, reject) => {
    const stop = (): void => reject(abortError());
    signal.addEventListener("abort", stop, { once: true });
    turn.then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
  });
}

async function inWorkFolder<T>(work: (folder: string) => Promise<T>): Promise<T> {
  await mkdir(workDirectory, { recursive: true });
  const folder = await mkdtemp(path.join(workDirectory, "job-"));
  try {
    return await work(folder);
  } finally {
    // The raw meshes are 40 to 300 MB each. A stopped engine may hold its files for a moment.
    await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(error => {
      console.warn("Could not clear a work folder of A Real Generator.", error);
    });
  }
}

/** ComfyUI keeps its last models on the graphics card. Ask it to let go when it runs on this PC. */
async function freeComfyUi(): Promise<void> {
  const settings = getComfyRuntimeSettings();
  const { hostname } = new URL(settings.comfyUiModelBaseUrl.trim() || settings.comfyUiBaseUrl);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(hostname)) {
    return;
  }
  const timeout = new Promise(resolve => setTimeout(resolve, comfyFreeTimeoutMs).unref());
  await Promise.race([comfyFreeMemory({ unloadModels: true, freeMemory: true }).catch(() => undefined), timeout]);
}

function engineSeed(seed: number | undefined): number {
  return seed === undefined || !Number.isFinite(seed) ? randomInt(seedLimit - 1) : Math.abs(Math.round(seed)) % seedLimit;
}

function pictureSide(value: number | undefined): number {
  const { min, max, step } = pictureSides;
  return Math.min(max, Math.max(min, Math.round((value || defaultPictureSide) / step) * step));
}

function fileStem(text: string, fallback: string): string {
  const words = text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "").slice(0, 60).replace(/-+$/, "");
  return words || fallback;
}

export async function generateImageWithGenerator(input: GenerateImageInput): Promise<GeneratedImageRecord> {
  const prompt = input.prompt?.trim() ?? "";
  if (!prompt) {
    throw new Error("Prompt is required for image generation.");
  }
  const install = await requireInstall("image");
  const { frameForModel } = await readGeneratorSettings();
  const [width, height] = [pictureSide(input.width), pictureSide(input.height)];
  const firstSeed = engineSeed(input.seed);
  const count = Math.max(1, Math.round(input.batchSize ?? 1));
  return enqueue(input.signal, () => inWorkFolder(async folder => {
    report("image", "Loading the picture engine", 0);
    await freeComfyUi();
    const records: GeneratedImageRecord[] = [];
    for (let index = 0; index < count; index += 1) {
      const seed = (firstSeed + index) % seedLimit;
      const startedAt = Date.now();
      await runEngine(pictureCommand(install, { prompt, frameForModel, width, height, seed }), {
        cwd: folder,
        signal: input.signal,
        onLine: line => {
          const share = pictureProgress(line);
          if (share !== null) {
            report("image", "Drawing the picture", (index + share) / count);
          }
        }
      });
      records.push(await persistGeneratedImageArtifact({
        record: {
          createdAt: new Date().toISOString(),
          prompt,
          description: prompt,
          comfyPromptId: `a-real-generator-${createId()}`,
          generationDurationSeconds: (Date.now() - startedAt) / 1000,
          seed,
          steps: pictureSteps,
          cfg: pictureGuidance,
          width,
          height,
          model: pictureModelName,
          modelGeneratedAt: null,
          modelGeneratedModelId: null,
          ...(input.metadata ? { metadata: input.metadata } : {})
        },
        imageData: await readFile(path.join(folder, "picture.png")),
        desiredFileName: `${fileStem(prompt, "generated")}.png`
      }));
    }
    return { ...records[0]!, generatedImages: records } as GeneratedImageRecord;
  }));
}

/** Runs the steps of one model in `folder` and returns the version whose colours fit the picture best. */
async function buildModel(install: GeneratorInstall, folder: string, recipe: ModelRecipe, seed: number, signal?: AbortSignal): Promise<Buffer> {
  const { versions, quality } = recipe;
  const finishSeconds = partSeconds.finishRound * Math.ceil(versions / finishAtOnce);
  const paintSeconds = partSeconds.paint[quality];
  const compareSeconds = versions > 1 ? partSeconds.compare : 0;
  const total = partSeconds.cut + partSeconds.shape[quality] + paintSeconds * (versions - 1) + finishSeconds + compareSeconds;
  let before = 0;
  const show = (step: string, seconds: number): void => report("model3d", step, (before + seconds) / total);
  const run = async (command: EngineCommand, step: string, seconds: number, kind?: EngineRun): Promise<void> => {
    show(step, 0);
    await runEngine(command, {
      cwd: folder,
      signal,
      onLine: line => {
        const share = kind ? engineProgress(line, kind) : null;
        if (share !== null) {
          show(step, seconds * share);
        }
      }
    });
    before += seconds;
  };

  await run(cutoutCommand(install), "Cutting out the object", partSeconds.cut);
  await run(shapeCommand(install, recipe, seed), "Building the shape", partSeconds.shape[quality], quality);
  for (let version = 1; version < versions; version += 1) {
    const step = `Painting version ${version + 1} of ${versions}`;
    await run(paintCommand(install, recipe, version, (seed + version) % seedLimit), step, paintSeconds, "paint");
  }

  show("Making the UV map", 0);
  let next = 0;
  let finished = 0;
  const finishVersions = async (): Promise<void> => {
    while (next < versions) {
      const version = next;
      next += 1;
      await runEngine(finishCommand(install, recipe, version), { cwd: folder, signal });
      finished += 1;
      show("Making the UV map", finishSeconds * finished / versions);
    }
  };
  // Waits for all of them, so none still writes when the folder is cleared.
  const results = await Promise.allSettled(Array.from({ length: Math.min(finishAtOnce, versions) }, finishVersions));
  const failed = results.find(result => result.status === "rejected");
  if (failed) {
    throw failed.reason;
  }
  before += finishSeconds;

  const glbs: Buffer[] = [];
  for (let version = 0; version < versions; version += 1) {
    glbs.push(await readFile(path.join(folder, `${version}.glb`)));
  }
  if (versions === 1) {
    return glbs[0]!;
  }
  show("Comparing colours", 0);
  const { closest } = await compareColours(await readFile(path.join(folder, "object.png")), glbs, signal);
  return glbs[closest]!;
}

export async function generateModelWithGenerator(input: GenerateModelInput): Promise<GeneratedModelRecord> {
  const install = await requireInstall("model3d");
  const { quality, versions, triangles, texture } = await readGeneratorSettings();
  const picture = await stripImageMetadataToPng((await readImageInput(input.imageInput)).data);
  const prompt = input.prompt?.trim() ?? "";
  const hint = path.parse(input.imageFileNameHint?.trim() ?? "").name;
  const stem = fileStem(hint || prompt, "model");
  const record = await enqueue(input.signal, () => inWorkFolder(async folder => {
    const startedAt = Date.now();
    report("model3d", "Cutting out the object", 0);
    await writeFile(path.join(folder, "picture.png"), picture);
    await freeComfyUi();
    const glb = await buildModel(install, folder, { quality, versions, triangles, texture }, engineSeed(input.seed), input.signal);
    const names = { model: `${stem}.glb`, source: sanitizeFileName(`${stem}-source.png`, "source.png"), colours: `${stem}-texture.png` };
    return importGeneratedModelArtifact({
      record: createModelRecord({ prompt, triangles, seconds: (Date.now() - startedAt) / 1000, names }),
      files: [
        { fileName: names.model, data: glb },
        { fileName: names.source, data: picture },
        { fileName: names.colours, data: await stripImageMetadataToPng(readColourTexture(glb)) }
      ]
    });
  }));
  await input.onModelReady?.(record);
  await createImportedModelPreviewMedia(record.id, record.modelFileName);
  return (await listGeneratedModels()).find(entry => entry.id === record.id) ?? record;
}

function createModelRecord(input: {
  prompt: string;
  triangles: number;
  seconds: number;
  names: { model: string; source: string; colours: string };
}): GeneratedModelRecord {
  const id = createId();
  return {
    id,
    createdAt: new Date().toISOString(),
    prompt: input.prompt,
    ...(input.prompt ? { description: input.prompt } : {}),
    targetFaceCount: input.triangles,
    lowPolyTargetFaceCount: null,
    sourceImageFileName: input.names.source,
    comfyPromptId: `a-real-generator-${id}`,
    generationDurationSeconds: input.seconds,
    modelFileName: input.names.model,
    originalModelFileName: null,
    lowPolyModelFileName: null,
    albedoGeometryModelFileName: null,
    albedoGeometryPreviewImageFileName: null,
    albedoGeometryPreviewGifFileName: null,
    lowPolyPreviewImageFileName: null,
    lowPolyPreviewGifFileName: null,
    lowPolyRealWorldSizeTier: null,
    lowPolyRealWorldReference: null,
    lowPolyRealWorldWidthMeters: null,
    lowPolyRealWorldHeightMeters: null,
    lowPolyRealWorldDepthMeters: null,
    previewGifFileName: null,
    previewImageFileName: null,
    uvMapFileName: input.names.colours,
    uvMapInpaintFileName: null,
    normalMapFileName: null,
    multiViewFileNames: [],
    lodArtifacts: []
  };
}
