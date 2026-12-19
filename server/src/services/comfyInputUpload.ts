import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { repoRoot } from "../config/repositoryPaths.js";
import { getComfyRuntimeSettings } from "./comfyRuntimeSettings.js";

export type ComfyInputTarget = "model" | "image" | "audio" | "video";

export interface UploadComfyInputOptions {
  target: ComfyInputTarget;
  fileName: string;
  data: Uint8Array;
  signal?: AbortSignal;
}

function resolveTargetBaseUrl(target: ComfyInputTarget): string {
  const settings = getComfyRuntimeSettings();
  const targetUrl = {
    model: settings.comfyUiModelBaseUrl,
    image: settings.comfyUiImageBaseUrl,
    audio: settings.comfyUiAudioBaseUrl,
    video: settings.comfyUiVideoBaseUrl
  }[target];
  return targetUrl.trim() || settings.comfyUiBaseUrl;
}

/** A folder inside the app itself is never the one ComfyUI reads. */
function resolveSharedInputDirectory(): string {
  const directory = getComfyRuntimeSettings().comfyUiInputDir;
  if (!directory || !existsSync(directory)) {
    return "";
  }
  const relative = path.relative(repoRoot, directory);
  const isInsideApp = !relative.startsWith("..") && !path.isAbsolute(relative);
  return isInsideApp ? "" : directory;
}

/**
 * Hands a file to ComfyUI through its upload API and returns the name ComfyUI stored it under.
 * The endpoint is called "image" but takes any input file, also meshes and audio.
 */
export async function uploadComfyInputFile(options: UploadComfyInputOptions): Promise<string> {
  const baseUrl = resolveTargetBaseUrl(options.target);
  const form = new FormData();
  form.append("image", new Blob([Uint8Array.from(options.data)]), options.fileName);
  form.append("type", "input");
  let response: Response;
  try {
    response = await fetch(new URL("/upload/image", baseUrl), { method: "POST", body: form, signal: options.signal });
  } catch (error) {
    if (options.signal?.aborted) {
      throw error;
    }
    throw new Error(`ComfyUI is not reachable at ${baseUrl}. Start ComfyUI and try again.`);
  }
  if (response.ok) {
    const stored = await response.json() as { name?: unknown; subfolder?: unknown };
    if (typeof stored.name !== "string" || !stored.name) {
      throw new Error("ComfyUI did not confirm the uploaded file.");
    }
    return typeof stored.subfolder === "string" && stored.subfolder ? `${stored.subfolder}/${stored.name}` : stored.name;
  }
  // For example a file above ComfyUI's upload limit: a shared input folder still works.
  const sharedDirectory = resolveSharedInputDirectory();
  if (!sharedDirectory) {
    throw new Error(`ComfyUI rejected the upload of ${options.fileName} (${response.status}).`);
  }
  const extension = path.extname(options.fileName);
  const stem = path.basename(options.fileName, extension);
  let name = options.fileName;
  for (let index = 1; existsSync(path.join(sharedDirectory, name)); index += 1) {
    name = `${stem}_${index}${extension}`;
  }
  await writeFile(path.join(sharedDirectory, name), options.data);
  return name;
}
