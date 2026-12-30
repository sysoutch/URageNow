import { readFile } from "node:fs/promises";
import path from "node:path";
import { stripImageMetadataToPng } from "../imageSanitizer.js";
import { fetchRemoteImage } from "../safeRemoteImage.js";
import type { GenerateModelInput } from "../model3d.js";
import { uploadComfyInputFile, type ComfyInputTarget } from "../comfyInputUpload.js";
import { resolveGeneratedImageApiSourceToFilePath } from "../internalGeneratedImageSource.js";
import { extensionFromFileName, mimeToExtension, sanitizeFileName } from "./fileNaming.js";
import { createId } from "./primitives.js";
export interface StageComfySourceImageInput {
  imageInput: string;
  imageFileNameHint?: string;
  stripMetadata?: boolean;
  fallbackPrefix?: string;
  target?: ComfyInputTarget;
}

export interface StagedComfyInput {
  /** The name ComfyUI knows the file by. */
  fileName: string;
  data: Buffer;
}

export interface StageComfyMeshInput {
  meshInput: string;
  meshFileNameHint?: string;
}

function parseDataUrlImage(input: string): { mimeType: string; data: Buffer } | null {
  const match = input.match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i);
  if (!match) {
    return null;
  }
  const mimeType = match[1] ?? "image/png";
  const base64Payload = match[2] ?? "";
  if (!base64Payload) {
    return null;
  }
  return {
    mimeType,
    data: Buffer.from(base64Payload, "base64")
  };
}

/** Reads a picture given as a data URL, web address, dashboard address or file path. */
export async function readImageInput(imageInput: string): Promise<{ data: Buffer; extension: string }> {
  const rawInput = imageInput.trim();
  if (!rawInput) {
    throw new Error("An image input is required.");
  }
  const dataUrlPayload = parseDataUrlImage(rawInput);
  let imageData: Buffer;
  let extension = "";
  if (dataUrlPayload) {
    imageData = dataUrlPayload.data;
    extension = mimeToExtension(dataUrlPayload.mimeType);
  } else if (/^https?:\/\//i.test(rawInput)) {
    const remote = await fetchRemoteImage(rawInput);
    imageData = remote.bytes;
    extension = extensionFromFileName(new URL(rawInput).pathname) || mimeToExtension(remote.mimeType);
  } else {
    const generatedImagePath = await resolveGeneratedImageApiSourceToFilePath(rawInput);
    const normalizedPath = generatedImagePath
      || (/^file:\/\//i.test(rawInput)
        ? decodeURIComponent(new URL(rawInput).pathname).replace(/^\/([A-Za-z]:\/)/, "$1")
        : rawInput);
    imageData = await readFile(normalizedPath);
    extension = extensionFromFileName(normalizedPath);
  }
  if (!extension) {
    extension = ".png";
  }
  return { data: imageData, extension };
}

export async function stageImageInputForComfy(input: StageComfySourceImageInput): Promise<StagedComfyInput> {
  let { data: imageData, extension } = await readImageInput(input.imageInput);
  const fallbackPrefix = sanitizeFileName(input.fallbackPrefix?.trim() || "source_input", "source_input").replace(path.extname(input.fallbackPrefix?.trim() || ""), "") || "source_input";
  if (input.stripMetadata) {
    try {
      imageData = await stripImageMetadataToPng(imageData);
      extension = ".png";
    } catch (error) {
      throw new Error(`Failed to strip image metadata: ${error instanceof Error ? error.message : "unknown error"}`);
    }
  }
  const fallbackName = `${fallbackPrefix}_${createId()}${extension}`;
  const requestedName = input.imageFileNameHint
    ? sanitizeFileName(input.imageFileNameHint, fallbackName)
    : fallbackName;
  const fileName = await uploadComfyInputFile({ target: input.target ?? "model", fileName: requestedName, data: imageData });
  return { fileName, data: imageData };
}

export async function stageMeshInputForComfy(input: StageComfyMeshInput): Promise<{ fileName: string }> {
  const rawInput = input.meshInput.trim();
  const match = rawInput.match(/^data:([^;,]+);base64,(.+)$/i);
  if (!match) throw new Error("A base64-encoded 3D mesh input is required.");
  const requestedName = input.meshFileNameHint?.trim() || "texture-source.glb";
  const extension = extensionFromFileName(requestedName);
  if (!/\.(obj|glb|gltf|stl|3mf|ply)$/i.test(extension)) {
    throw new Error("The texture workflow accepts OBJ, GLB, GLTF, STL, 3MF, or PLY mesh files.");
  }
  const fallbackName = `texture_mesh_${createId()}${extension}`;
  const fileName = await uploadComfyInputFile({
    target: "model",
    fileName: sanitizeFileName(requestedName, fallbackName),
    data: Buffer.from(match[2] || "", "base64")
  });
  return { fileName };
}

export async function stageSourceImage(input: GenerateModelInput): Promise<StagedComfyInput> {
  return stageImageInputForComfy({
    imageInput: input.imageInput,
    imageFileNameHint: input.imageFileNameHint,
    stripMetadata: input.stripMetadata,
    fallbackPrefix: "model_input"
  });
}
