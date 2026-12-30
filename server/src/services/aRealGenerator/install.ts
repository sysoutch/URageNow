// Finds A Real Generator on this PC and works out where its programs and AI
// files are. It has no installer: it is an unpacked release, or its project folder.
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export interface GeneratorInstall {
  folder: string;
  app: string;
  modelsFolder: string;
  programs: { picture: string; cutout: string; shape: string; paint: string; finish: string };
  /** Folders with the libraries the 3D engine and the picture engine load. */
  modelLibraries: string[];
  pictureLibraries: string[];
  missing: { image: string[]; model3d: string[] };
}

const windows = process.platform === "win32";
const programEnding = windows ? ".exe" : "";
const appIdentifier = "local.a-real-generator";
const appNames = ["a-real-generator", "a-real-3d-model-generator"];
const folderPattern = /^a[-_ ]real[-_ ](3d[-_ ]model[-_ ])?generator/i;
const skippedFolders = /^(windows|program files.*|programdata|appdata|node_modules|target|vendor|system volume information|[.$].*)$/i;
const searchDepth = 4;
const searchFolderLimit = 4_000;

const pictureModels = ["image/z_image_turbo-Q8_0.gguf", "image/Qwen3-4B-Q8_0.gguf", "image/ae.safetensors"];
const modelModels = [
  "cutout/birefnet_fp16.onnx",
  ...["dino", "ss_dec", "ss_flow", "slat_flow", "slat_flow_1024", "shape_dec", "shape_enc", "tex_dec", "tex_slat_flow_512", "tex_slat_flow_1024"]
    .map(name => `trellis/${name}_f16.gguf`)
];

let searched: Promise<string> | null = null;

function program(folder: string, name: string): string {
  return path.join(folder, name + programEnding);
}

function isRelease(folder: string): boolean {
  return existsSync(path.join(folder, "engine-3d")) && existsSync(program(folder, "mesh-finish"));
}

function isProject(folder: string): boolean {
  return existsSync(path.join(folder, "scripts", "setup-engine.ps1")) && existsSync(path.join(folder, "crates", "finish"));
}

async function childFolders(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
  return entries.filter(entry => entry.isDirectory()).map(entry => path.join(folder, entry.name));
}

/** The generator's folder at, inside or above the chosen one, so a slightly wrong choice still works. */
async function findRoot(folder: string): Promise<string> {
  const above = [folder, path.dirname(folder), path.dirname(path.dirname(folder))];
  const candidates = [...above, ...await childFolders(folder)];
  return candidates.find(candidate => isRelease(candidate) || isProject(candidate)) ?? "";
}

/** A release keeps its data beside the app, or in the user's app folder when it may not write there. */
function releaseHome(folder: string): string {
  if (["settings.json", "models", "engine-pictures"].some(name => existsSync(path.join(folder, name)))) {
    return folder;
  }
  const appData = windows
    ? process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local")
    : process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share");
  const shared = path.join(appData, appIdentifier);
  return existsSync(shared) ? shared : folder;
}

async function readModelsFolder(home: string): Promise<string> {
  try {
    const saved = JSON.parse(await readFile(path.join(home, "settings.json"), "utf8")) as { models_folder?: unknown };
    if (typeof saved.models_folder === "string" && saved.models_folder) {
      return saved.models_folder;
    }
  } catch {
    // Not started yet, or damaged: the app then uses its default too.
  }
  return path.join(home, "models");
}

export async function readInstall(chosenFolder: string): Promise<GeneratorInstall | null> {
  const folder = await findRoot(path.resolve(chosenFolder));
  if (!folder) {
    return null;
  }
  const release = isRelease(folder);
  const home = release ? releaseHome(folder) : folder;
  const own = release ? folder : path.join(folder, "target", "release");
  const pictures = release ? path.join(home, "engine-pictures") : path.join(folder, "vendor", "sd-cpp");
  const engineBuild = path.join(folder, "vendor", "trellis-ggml", "build");
  const engine = release ? path.join(folder, "engine-3d") : path.join(engineBuild, "examples");
  const modelsFolder = await readModelsFolder(home);
  const programs = {
    picture: program(pictures, "sd-cli"),
    cutout: program(own, "cutout"),
    shape: program(engine, "t2_generate"),
    paint: program(engine, "t2_texture"),
    finish: program(own, "mesh-finish")
  };
  // A release leaves out NVIDIA's libraries; the app downloads them for both engines.
  const nvidia = release && windows ? [path.join(pictures, "cublasLt64_12.dll")] : release ? [programs.picture] : [];
  const absent = (files: string[]): string[] => [...new Set(files)].filter(file => !existsSync(file)).map(file => path.basename(file));
  const models = (names: string[]): string[] => names.map(name => path.join(modelsFolder, name));
  return {
    folder,
    app: appNames.map(name => program(own, name)).find(file => existsSync(file)) ?? "",
    modelsFolder,
    programs,
    modelLibraries: release ? [engine, pictures] : [engineBuild, path.join(engineBuild, "bin")],
    pictureLibraries: [pictures],
    missing: {
      image: absent([programs.picture, ...nvidia, ...models(pictureModels)]),
      model3d: absent([programs.cutout, programs.shape, programs.paint, programs.finish, ...nvidia, ...models(modelModels)])
    }
  };
}

function missingCount(install: GeneratorInstall): number {
  return install.missing.image.length + install.missing.model3d.length;
}

async function search(): Promise<string> {
  const home = os.homedir();
  const roots = [home, ...["Downloads", "Desktop", "Documents"].map(name => path.join(home, name))];
  if (windows) {
    roots.push(...["C", "D", "E"].map(drive => `${drive}:\\`));
  }
  const found: GeneratorInstall[] = [];
  let level = roots.filter(root => existsSync(root));
  for (let depth = 0; depth < searchDepth && level.length > 0; depth += 1) {
    const next: string[] = [];
    for (const folder of level) {
      for (const child of await childFolders(folder)) {
        const name = path.basename(child);
        if (folderPattern.test(name)) {
          const install = await readInstall(child);
          if (install) {
            found.push(install);
          }
          continue;
        }
        if (!skippedFolders.test(name)) {
          next.push(child);
        }
      }
    }
    level = next.slice(0, searchFolderLimit);
  }
  // An unpacked copy without its AI files must not win over one that works.
  return found.sort((left, right) => missingCount(left) - missingCount(right))[0]?.folder ?? "";
}

/** Looks in the usual places. Searches once; `again` repeats it. */
export function findInstallFolder(again = false): Promise<string> {
  if (!searched || again) {
    searched = search();
  }
  return searched;
}
