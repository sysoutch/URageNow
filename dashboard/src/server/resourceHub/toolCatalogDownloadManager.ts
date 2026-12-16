import { execFile } from "node:child_process";
import { createWriteStream, existsSync } from "node:fs";
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { bundledToolsRoot, dataRoot, toolsRoot } from "@urage/server/config/repositoryPaths";

// The public URage tool catalogue. A tar.gz from codeload needs neither git
// nor a zip library: every supported OS ships a tar that reads it.
const TOOL_CATALOG_REPOSITORY = "sysoutch/URageTools";
const TOOL_CATALOG_BRANCH = "main";
const TOOL_CATALOG_ARCHIVE_URL = `https://codeload.github.com/${TOOL_CATALOG_REPOSITORY}/tar.gz/refs/heads/${TOOL_CATALOG_BRANCH}`;
const TOOL_CATALOG_MARKER_FILE = "catalog.json";
// A dotfile, so the static /tools route never serves it.
const INSTALL_RECORD_FILE = ".urage-tool-catalog.json";
const EXTRACT_TIMEOUT_MS = 10 * 60_000;
const workRoot = path.join(dataRoot, "tool-catalog-download");

export type ToolCatalogPhase = "idle" | "copying-bundled" | "downloading" | "extracting" | "installing" | "done" | "error";
export type ToolCatalogSource = "bundled" | "download";

type ToolCatalogInstallRecord = {
  source: ToolCatalogSource;
  repository?: string;
  installedAt: string;
};

export type ToolCatalogStatus = {
  phase: ToolCatalogPhase;
  busy: boolean;
  installed: boolean;
  receivedBytes: number;
  totalBytes: number | null;
  error: string | null;
  repository: string;
  repositoryUrl: string;
  source: ToolCatalogSource | null;
  installedAt: string | null;
};

const state: {phase: ToolCatalogPhase; receivedBytes: number; totalBytes: number | null; error: string | null} = {
  phase: "idle",
  receivedBytes: 0,
  totalBytes: null,
  error: null
};
let activeJob: Promise<void> | null = null;

// A development checkout of the catalogue carries its git history and build
// dependencies; neither belongs in a user's tools folder.
const SKIPPED_DIRECTORY_NAMES = new Set([".git", "node_modules"]);

function isCatalogContent(source: string): boolean {
  return !source.split(/[\\/]/).some(segment => SKIPPED_DIRECTORY_NAMES.has(segment));
}

function hasToolCatalog(directory: string): boolean {
  return existsSync(path.join(directory, TOOL_CATALOG_MARKER_FILE));
}

async function readInstallRecord(): Promise<ToolCatalogInstallRecord | null> {
  try {
    return JSON.parse(await readFile(path.join(toolsRoot, INSTALL_RECORD_FILE), "utf8")) as ToolCatalogInstallRecord;
  } catch {
    return null;
  }
}

async function writeInstallRecord(record: ToolCatalogInstallRecord): Promise<void> {
  await writeFile(path.join(toolsRoot, INSTALL_RECORD_FILE), `${JSON.stringify(record, null, 2)}\n`, "utf8");
}

export async function getToolCatalogStatus(): Promise<ToolCatalogStatus> {
  const record = await readInstallRecord();
  return {
    ...state,
    busy: activeJob !== null,
    installed: hasToolCatalog(toolsRoot),
    repository: TOOL_CATALOG_REPOSITORY,
    repositoryUrl: `https://github.com/${TOOL_CATALOG_REPOSITORY}`,
    source: record?.source ?? (hasToolCatalog(toolsRoot) ? "bundled" : null),
    installedAt: record?.installedAt ?? null
  };
}

function runJob(phase: ToolCatalogPhase, job: () => Promise<void>): Promise<void> {
  if (activeJob) return activeJob;
  Object.assign(state, {phase, receivedBytes: 0, totalBytes: null, error: null});
  activeJob = job()
    .then(() => {
      state.phase = "done";
    })
    .catch(error => {
      state.phase = "error";
      state.error = error instanceof Error ? error.message : String(error);
      console.error(`[Tools] Catalog ${phase} failed: ${state.error}`);
    })
    .finally(() => {
      activeJob = null;
    });
  return activeJob;
}

/**
 * Packaged builds keep tools in the app data folder. On the first start,
 * copy the catalogue that shipped with the app there, so tools work offline.
 * Does nothing in a development checkout, where both roots are the same.
 */
export function seedBundledToolCatalog(): Promise<void> | null {
  if (path.resolve(toolsRoot) === path.resolve(bundledToolsRoot)) return null;
  if (hasToolCatalog(toolsRoot) || !hasToolCatalog(bundledToolsRoot)) return null;
  return runJob("copying-bundled", async () => {
    await mkdir(toolsRoot, {recursive: true});
    // force: false keeps anything the user already put in the tools folder.
    await cp(bundledToolsRoot, toolsRoot, {recursive: true, force: false, errorOnExist: false, filter: isCatalogContent});
    await writeInstallRecord({source: "bundled", installedAt: new Date().toISOString()});
    console.log(`[Tools] Copied the bundled tool catalog to ${toolsRoot}`);
  });
}

/** Starts (or joins) a download of the latest tool catalogue. */
export async function startToolCatalogDownload(): Promise<ToolCatalogStatus> {
  void runJob("downloading", downloadAndInstallToolCatalog);
  return getToolCatalogStatus();
}

async function downloadAndInstallToolCatalog(): Promise<void> {
  await rm(workRoot, {recursive: true, force: true});
  const extractRoot = path.join(workRoot, "extracted");
  await mkdir(extractRoot, {recursive: true});
  const archivePath = path.join(workRoot, "catalog.tar.gz");

  try {
    await downloadArchive(archivePath);

    state.phase = "extracting";
    await extractArchive(archivePath, extractRoot);
    const sourceRoot = await findExtractedCatalog(extractRoot);

    state.phase = "installing";
    await mkdir(toolsRoot, {recursive: true});
    // Overwrite catalogue files but keep the user's own tools and categories.
    await cp(sourceRoot, toolsRoot, {recursive: true, force: true});
    await writeInstallRecord({source: "download", repository: TOOL_CATALOG_REPOSITORY, installedAt: new Date().toISOString()});
    console.log(`[Tools] Installed ${TOOL_CATALOG_REPOSITORY} into ${toolsRoot}`);
  } finally {
    await rm(workRoot, {recursive: true, force: true}).catch(() => undefined);
  }
}

async function downloadArchive(archivePath: string): Promise<void> {
  const response = await fetch(TOOL_CATALOG_ARCHIVE_URL, {headers: {"user-agent": "URage-NOW-tool-catalog"}});
  if (!response.ok || !response.body) {
    throw new Error(`GitHub answered ${response.status} ${response.statusText}. Check your internet connection and try again.`);
  }
  const length = Number(response.headers.get("content-length"));
  state.totalBytes = Number.isFinite(length) && length > 0 ? length : null;

  const countBytes = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      state.receivedBytes += chunk.length;
      callback(null, chunk);
    }
  });
  await pipeline(Readable.fromWeb(response.body as import("node:stream/web").ReadableStream), countBytes, createWriteStream(archivePath));
}

/**
 * Windows' own bsdtar understands drive-letter paths; a GNU tar earlier on
 * PATH (Git Bash) would read "C:" as a remote host, so prefer System32.
 */
function resolveTarExecutable(): string {
  if (process.platform === "win32") {
    const systemTar = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe");
    if (existsSync(systemTar)) return systemTar;
  }
  return "tar";
}

function extractArchive(archivePath: string, destination: string): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(resolveTarExecutable(), ["-xzf", archivePath, "-C", destination], {
      timeout: EXTRACT_TIMEOUT_MS,
      windowsHide: true,
      maxBuffer: 4 * 1024 * 1024
    }, (error, _stdout, stderr) => {
      if (error) {
        reject(new Error(`Could not unpack the tool catalog: ${String(stderr || error.message).trim()}`));
        return;
      }
      resolve();
    });
  });
}

/** codeload archives hold one top folder, e.g. URageTools-main. */
async function findExtractedCatalog(extractRoot: string): Promise<string> {
  const entries = await readdir(extractRoot, {withFileTypes: true});
  const candidates = [extractRoot, ...entries.filter(entry => entry.isDirectory()).map(entry => path.join(extractRoot, entry.name))];
  const catalogRoot = candidates.find(hasToolCatalog);
  if (!catalogRoot) {
    throw new Error(`The downloaded archive has no ${TOOL_CATALOG_MARKER_FILE}.`);
  }
  return catalogRoot;
}
