import { execFile } from "node:child_process";
import { createWriteStream, existsSync } from "node:fs";
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { bundledToolsRoot, dataRoot, toolsRoot } from "@urage/server/config/repositoryPaths";
import { fetchGithub, getAppVersion, githubApiBase, githubCodeloadBase, githubRawBase } from "../appUpdateCheck.js";
import {
  type FileHashes,
  filesOfTool,
  findToolKeys,
  hashDirectory,
  isCatalogContentPath,
  needsNewerApp,
  sameFiles,
  toolHash,
  toolIdOfKey,
  toolKeyOfPath
} from "./toolCatalogTracking.js";

// The public URage tool catalogue. Installed apps follow the "stable" branch,
// which CI moves forward from main once the catalogue checks pass; "main" is
// the fallback for a repository without it. A tar.gz from codeload needs
// neither git nor a zip library: every supported OS ships a tar that reads it.
const TOOL_CATALOG_REPOSITORY = process.env.URAGE_TOOL_CATALOG_REPOSITORY?.trim() || "sysoutch/URageTools";
const TOOL_CATALOG_BRANCHES = (process.env.URAGE_TOOL_CATALOG_BRANCH?.trim() || "stable,main").split(",").map(branch => branch.trim()).filter(Boolean);
const TOOL_CATALOG_MARKER_FILE = "catalog.json";
// A dotfile, so the static /tools route never serves it.
const INSTALL_RECORD_FILE = ".urage-tool-catalog.json";
const UPDATE_CHECK_FILE = "tool-catalog-update-check.json";
const EXTRACT_TIMEOUT_MS = 10 * 60_000;
const workRoot = path.join(dataRoot, "tool-catalog-download");
const updateBackupRoot = path.join(dataRoot, "tool-update-backups");
const toolEditBackupRoot = path.join(dataRoot, "tool-edit-backups");

export type ToolCatalogPhase = "idle" | "copying-bundled" | "downloading" | "extracting" | "comparing" | "awaiting-decisions" | "installing" | "done" | "error";
export type ToolCatalogSource = "bundled" | "download";

type ToolCatalogInstallRecord = {
  source: ToolCatalogSource;
  repository?: string;
  branch?: string;
  commit?: string | null;
  installedAt: string;
  appVersion?: string;
  /** Every installed catalogue file and its git blob hash. */
  files?: FileHashes;
  /** Tool folder -> the upstream version the user chose not to take. */
  keptTools?: Record<string, string>;
  /** Tool folder -> the app version its newer upstream version needs. */
  waitingForApp?: Record<string, string>;
};

/** A tool that changed upstream while the user had edited their copy. */
export type ToolUpdateDecision = {
  toolId: string;
  toolKey: string;
  title: string;
  reason: "edited" | "edited-removed";
};

export type ToolUpdateChoice = "replace" | "keep";

export type ToolUpdateSummary = {
  updated: number;
  added: number;
  removed: number;
  kept: number;
  waitingForApp: number;
  backupFolder: string | null;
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
  commit: string | null;
  decisions: ToolUpdateDecision[];
  lastSummary: ToolUpdateSummary | null;
};

export type ToolUpdateItem = {
  toolId: string;
  toolKey: string;
  title: string;
  kind: "updated" | "new" | "removed";
  /** Set when this version of the tool needs a newer URage NOW. */
  needsAppVersion: string | null;
};

export type ToolUpdateCheck = {
  /** True when an Update click would change something now. */
  available: boolean;
  checkedAt: string | null;
  commit: string | null;
  branch: string | null;
  appVersion: string;
  items: ToolUpdateItem[];
  sharedChanged: boolean;
  error: string | null;
};

type CatalogEntry = { id?: string; title?: string; href?: string; minAppVersion?: string };

type PreparedUpdate = {
  sourceRoot: string;
  branch: string;
  commit: string | null;
  upstream: FileHashes;
  upstreamTools: Set<string>;
  titles: Map<string, string>;
  minAppVersions: Map<string, string>;
  replace: Set<string>;
  remove: Set<string>;
  waitingForApp: Map<string, string>;
  edited: Set<string>;
  decisions: ToolUpdateDecision[];
  record: ToolCatalogInstallRecord | null;
};

const state: {
  phase: ToolCatalogPhase;
  receivedBytes: number;
  totalBytes: number | null;
  error: string | null;
  lastSummary: ToolUpdateSummary | null;
} = {
  phase: "idle",
  receivedBytes: 0,
  totalBytes: null,
  error: null,
  lastSummary: null
};
let activeJob: Promise<void> | null = null;
let prepared: PreparedUpdate | null = null;
let lastCheck: ToolUpdateCheck | null = null;
let activeCheck: Promise<ToolUpdateCheck> | null = null;

function hasToolCatalog(directory: string): boolean {
  return existsSync(path.join(directory, TOOL_CATALOG_MARKER_FILE));
}

/** A development checkout serves the catalogue repository itself. */
export function isDevelopmentToolCheckout(): boolean {
  return path.resolve(toolsRoot) === path.resolve(bundledToolsRoot);
}

function isInstalledCatalogPath(relativePath: string): boolean {
  return relativePath !== INSTALL_RECORD_FILE && isCatalogContentPath(relativePath);
}

async function readInstallRecord(): Promise<ToolCatalogInstallRecord | null> {
  try {
    return JSON.parse(await readFile(path.join(toolsRoot, INSTALL_RECORD_FILE), "utf8")) as ToolCatalogInstallRecord;
  } catch {
    return null;
  }
}

async function writeInstallRecord(record: ToolCatalogInstallRecord): Promise<void> {
  await writeFile(path.join(toolsRoot, INSTALL_RECORD_FILE), `${JSON.stringify(record)}\n`, "utf8");
}

export async function getToolCatalogStatus(): Promise<ToolCatalogStatus> {
  const record = await readInstallRecord();
  return {
    phase: state.phase,
    receivedBytes: state.receivedBytes,
    totalBytes: state.totalBytes,
    error: state.error,
    busy: activeJob !== null,
    installed: hasToolCatalog(toolsRoot),
    repository: TOOL_CATALOG_REPOSITORY,
    repositoryUrl: `https://github.com/${TOOL_CATALOG_REPOSITORY}`,
    source: record?.source ?? (hasToolCatalog(toolsRoot) ? "bundled" : null),
    installedAt: record?.installedAt ?? null,
    commit: record?.commit ?? null,
    decisions: state.phase === "awaiting-decisions" && prepared ? prepared.decisions : [],
    lastSummary: state.lastSummary
  };
}

function runJob(phase: ToolCatalogPhase, job: () => Promise<void>): Promise<void> {
  if (activeJob) return activeJob;
  Object.assign(state, { phase, receivedBytes: 0, totalBytes: null, error: null });
  activeJob = job()
    .then(() => {
      if (state.phase !== "awaiting-decisions") state.phase = "done";
    })
    .catch(async error => {
      state.phase = "error";
      state.error = error instanceof Error ? error.message : String(error);
      console.error(`[Tools] Catalog ${phase} failed: ${state.error}`);
      await discardPrepared();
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
  if (isDevelopmentToolCheckout()) return null;
  if (hasToolCatalog(toolsRoot) || !hasToolCatalog(bundledToolsRoot)) return null;
  return runJob("copying-bundled", async () => {
    await mkdir(toolsRoot, { recursive: true });
    // force: false keeps anything the user already put in the tools folder.
    await cp(bundledToolsRoot, toolsRoot, { recursive: true, force: false, errorOnExist: false, filter: source => isCatalogContentPath(path.relative(bundledToolsRoot, source)) });
    await writeInstallRecord({
      source: "bundled",
      installedAt: new Date().toISOString(),
      appVersion: getAppVersion(),
      files: await hashDirectory(bundledToolsRoot)
    });
    console.log(`[Tools] Copied the bundled tool catalog to ${toolsRoot}`);
  });
}

/**
 * Starts (or joins) a download of the latest tool catalogue. When the user
 * edited a tool that changed upstream, the job stops at "awaiting-decisions"
 * until applyToolCatalogDecisions says what to do with each one.
 */
export async function startToolCatalogDownload(): Promise<ToolCatalogStatus> {
  if (state.phase !== "awaiting-decisions") void runJob("downloading", downloadAndPrepare);
  return getToolCatalogStatus();
}

export async function applyToolCatalogDecisions(choices: Record<string, unknown>): Promise<ToolCatalogStatus> {
  if (state.phase !== "awaiting-decisions" || !prepared) throw new Error("No tool update is waiting for a decision.");
  const update = prepared;
  const decided: Record<string, ToolUpdateChoice> = {};
  for (const decision of update.decisions) {
    decided[decision.toolKey] = choices[decision.toolId] === "keep" || choices[decision.toolKey] === "keep" ? "keep" : "replace";
  }
  void runJob("installing", () => installPrepared(update, decided));
  return getToolCatalogStatus();
}

export async function cancelToolCatalogUpdate(): Promise<ToolCatalogStatus> {
  if (state.phase === "awaiting-decisions") {
    await discardPrepared();
    Object.assign(state, { phase: "idle", error: null });
  }
  return getToolCatalogStatus();
}

async function discardPrepared(): Promise<void> {
  prepared = null;
  await rm(workRoot, { recursive: true, force: true }).catch(() => undefined);
}

/** Asks GitHub for the newest commit of the first branch that exists. */
async function resolveLatestCommit(): Promise<{ branch: string; commit: string }> {
  let lastError = "";
  for (const branch of TOOL_CATALOG_BRANCHES) {
    const response = await fetchGithub(`${githubApiBase()}/repos/${TOOL_CATALOG_REPOSITORY}/commits/${encodeURIComponent(branch)}`, "application/vnd.github.sha");
    if (response.ok) {
      const commit = (await response.text()).trim();
      if (/^[0-9a-f]{40}$/i.test(commit)) return { branch, commit };
      lastError = "GitHub sent an unexpected commit id.";
      continue;
    }
    lastError = `GitHub answered ${response.status} ${response.statusText}`.trim();
    // Only a missing branch moves on to the next one.
    if (response.status !== 404 && response.status !== 422) break;
  }
  throw new Error(lastError || "The tool catalog branch was not found.");
}

async function downloadAndPrepare(): Promise<void> {
  await discardPrepared();
  const extractRoot = path.join(workRoot, "extracted");
  await mkdir(extractRoot, { recursive: true });
  const archivePath = path.join(workRoot, "catalog.tar.gz");

  // A pinned commit keeps the archive and the install record in step. When the
  // API is unreachable (rate limit), fall back to the branch archive.
  let target: { branch: string; commit: string | null };
  try {
    target = await resolveLatestCommit();
  } catch (error) {
    console.warn(`[Tools] Could not read the latest catalog commit, downloading the branch instead: ${error instanceof Error ? error.message : String(error)}`);
    target = { branch: "", commit: null };
  }
  target.branch = await downloadArchive(archivePath, target);

  state.phase = "extracting";
  await extractArchive(archivePath, extractRoot);
  const sourceRoot = await findExtractedCatalog(extractRoot);

  state.phase = "comparing";
  const update = await planUpdate(sourceRoot, target.branch, target.commit);
  if (update.decisions.length) {
    prepared = update;
    state.phase = "awaiting-decisions";
    return;
  }
  state.phase = "installing";
  await installPrepared(update, {});
}

async function readCatalogEntries(root: string): Promise<CatalogEntry[]> {
  try {
    const catalog = JSON.parse(await readFile(path.join(root, TOOL_CATALOG_MARKER_FILE), "utf8")) as { tools?: CatalogEntry[] };
    return Array.isArray(catalog.tools) ? catalog.tools : [];
  } catch {
    return [];
  }
}

function toolKeyOfEntry(entry: CatalogEntry): string | null {
  const match = String(entry.href || "").match(/^\/?([^/]+)\/([^/]+)\/?$/);
  return match ? `${match[1]}/${match[2]}` : null;
}

function catalogMaps(entries: CatalogEntry[]): { titles: Map<string, string>; minAppVersions: Map<string, string> } {
  const titles = new Map<string, string>();
  const minAppVersions = new Map<string, string>();
  for (const entry of entries) {
    const key = toolKeyOfEntry(entry);
    if (!key) continue;
    if (entry.title) titles.set(key, String(entry.title));
    if (entry.minAppVersion) minAppVersions.set(key, String(entry.minAppVersion));
  }
  return { titles, minAppVersions };
}

async function readMinAppVersion(toolDirectory: string): Promise<string | null> {
  try {
    const manifest = JSON.parse(await readFile(path.join(toolDirectory, "tool.json"), "utf8")) as { minAppVersion?: unknown };
    return manifest.minAppVersion ? String(manifest.minAppVersion) : null;
  } catch {
    return null;
  }
}

/**
 * Tools edited before this app tracked installed files leave a backup from
 * the tool editor; that is the only sign of an edit they have.
 */
function hasEditorBackup(toolKey: string): boolean {
  return existsSync(path.join(toolEditBackupRoot, toolIdOfKey(toolKey)));
}

function wasEdited(toolKey: string, local: FileHashes, record: ToolCatalogInstallRecord | null): boolean {
  if (!record?.files) return hasEditorBackup(toolKey);
  return !sameFiles(local, filesOfTool(record.files, toolKey));
}

async function planUpdate(sourceRoot: string, branch: string, commit: string | null): Promise<PreparedUpdate> {
  const record = await readInstallRecord();
  const appVersion = getAppVersion();
  const upstream = await hashDirectory(sourceRoot);
  const upstreamTools = findToolKeys(Object.keys(upstream));
  const { titles, minAppVersions } = catalogMaps(await readCatalogEntries(sourceRoot));
  const local = await hashDirectory(toolsRoot, isInstalledCatalogPath);
  const localTools = findToolKeys(Object.keys(local));

  const replace = new Set<string>();
  const remove = new Set<string>();
  const waitingForApp = new Map<string, string>();
  const edited = new Set<string>();
  const decisions: ToolUpdateDecision[] = [];
  const titleOf = (key: string) => titles.get(key) || (key.split("/")[1] ?? key);

  for (const key of upstreamTools) {
    const upstreamFiles = filesOfTool(upstream, key);
    const localFiles = filesOfTool(local, key);
    const hasLocal = localTools.has(key);
    // Identical already, or this exact version was turned down before.
    if (hasLocal && sameFiles(localFiles, upstreamFiles)) continue;
    if (record?.keptTools?.[key] === toolHash(upstreamFiles)) continue;
    // Unchanged upstream since the last install: nothing to take, even when edited.
    if (hasLocal && record?.files && sameFiles(filesOfTool(record.files, key), upstreamFiles)) continue;
    const minAppVersion = (await readMinAppVersion(path.join(sourceRoot, key))) || minAppVersions.get(key) || null;
    if (minAppVersion && needsNewerApp(minAppVersion, appVersion)) {
      waitingForApp.set(key, minAppVersion);
      continue;
    }
    replace.add(key);
    if (hasLocal && wasEdited(key, localFiles, record)) {
      edited.add(key);
      decisions.push({ toolId: toolIdOfKey(key), toolKey: key, title: titleOf(key), reason: "edited" });
    }
  }

  // Catalogue tools that left the catalogue. Without a record, the catalog.json
  // that is installed now says which local tools came from the catalogue;
  // tools the user made or imported are in neither, so they are never touched.
  const previousCatalogTools = record?.files
    ? findToolKeys(Object.keys(record.files))
    : new Set((await readCatalogEntries(toolsRoot)).map(toolKeyOfEntry).filter((key): key is string => Boolean(key)));
  const installedTitles = catalogMaps(await readCatalogEntries(toolsRoot)).titles;
  for (const key of previousCatalogTools) {
    if (upstreamTools.has(key) || !localTools.has(key)) continue;
    remove.add(key);
    const oldTitle = installedTitles.get(key);
    if (wasEdited(key, filesOfTool(local, key), record)) {
      edited.add(key);
      decisions.push({ toolId: toolIdOfKey(key), toolKey: key, title: oldTitle || titleOf(key), reason: "edited-removed" });
    }
  }

  decisions.sort((left, right) => left.title.localeCompare(right.title));
  return { sourceRoot, branch, commit, upstream, upstreamTools, titles, minAppVersions, replace, remove, waitingForApp, edited, decisions, record };
}

async function installPrepared(update: PreparedUpdate, choices: Record<string, ToolUpdateChoice>): Promise<void> {
  state.phase = "installing";
  const { sourceRoot, upstream, upstreamTools, record } = update;
  const backupFolder = path.join(updateBackupRoot, new Date().toISOString().replace(/[:.]/g, "-"));
  let backedUp = false;
  const keptTools: Record<string, string> = { ...(record?.keptTools ?? {}) };
  const summary: ToolUpdateSummary = { updated: 0, added: 0, removed: 0, kept: 0, waitingForApp: update.waitingForApp.size, backupFolder: null };

  async function backUp(key: string): Promise<void> {
    await mkdir(path.dirname(path.join(backupFolder, key)), { recursive: true });
    await cp(path.join(toolsRoot, key), path.join(backupFolder, key), { recursive: true });
    backedUp = true;
  }

  try {
    await mkdir(toolsRoot, { recursive: true });
    const localBefore = await hashDirectory(toolsRoot, isInstalledCatalogPath);

    for (const key of update.replace) {
      const target = path.join(toolsRoot, key);
      if (update.edited.has(key) && choices[key] === "keep") {
        keptTools[key] = toolHash(filesOfTool(upstream, key));
        summary.kept += 1;
        continue;
      }
      const existed = existsSync(target);
      if (existed && update.edited.has(key)) await backUp(key);
      // Replace the whole folder, so files the new version dropped go too.
      await rm(target, { recursive: true, force: true });
      await cp(path.join(sourceRoot, key), target, { recursive: true });
      delete keptTools[key];
      if (existed) summary.updated += 1;
      else summary.added += 1;
    }

    for (const key of update.remove) {
      if (update.edited.has(key) && choices[key] === "keep") {
        summary.kept += 1;
        continue;
      }
      if (update.edited.has(key)) await backUp(key);
      await rm(path.join(toolsRoot, key), { recursive: true, force: true });
      delete keptTools[key];
      summary.removed += 1;
    }

    // Shared files, categories and the catalogue index.
    for (const [filePath, hash] of Object.entries(upstream)) {
      if (toolKeyOfPath(filePath, upstreamTools)) continue;
      if (localBefore[filePath] === hash) continue;
      const target = path.join(toolsRoot, filePath);
      await mkdir(path.dirname(target), { recursive: true });
      await cp(path.join(sourceRoot, filePath), target, { force: true });
    }
    // Shared files the catalogue dropped, unless the user changed them.
    if (record?.files) {
      const recordedTools = findToolKeys(Object.keys(record.files));
      for (const [filePath, hash] of Object.entries(record.files)) {
        if (upstream[filePath] || toolKeyOfPath(filePath, recordedTools)) continue;
        if (localBefore[filePath] === hash) await rm(path.join(toolsRoot, filePath), { force: true });
      }
    }

    // What is installed now: upstream for every tool that took the update or
    // already matched it; the earlier state for tools that stayed behind.
    const files: FileHashes = {};
    const stayedBehind = new Set([...update.waitingForApp.keys(), ...[...update.replace].filter(key => choices[key] === "keep" && update.edited.has(key))]);
    for (const [filePath, hash] of Object.entries(upstream)) {
      const key = toolKeyOfPath(filePath, upstreamTools);
      if (key && stayedBehind.has(key)) continue;
      if (key && !existsSync(path.join(toolsRoot, key))) continue;
      files[filePath] = hash;
    }
    for (const key of stayedBehind) {
      // Without a record, a tool with an editor backup stays unrecorded, so
      // the next update still treats it as edited.
      const previous = record?.files
        ? filesOfTool(record.files, key)
        : update.edited.has(key) || hasEditorBackup(key) ? {} : filesOfTool(localBefore, key);
      for (const [name, hash] of Object.entries(previous)) files[`${key}/${name}`] = hash;
    }
    for (const key of update.remove) {
      if (!(update.edited.has(key) && choices[key] === "keep")) continue;
      const previous = record?.files ? filesOfTool(record.files, key) : {};
      for (const [name, hash] of Object.entries(previous)) files[`${key}/${name}`] = hash;
    }

    await writeInstallRecord({
      source: "download",
      repository: TOOL_CATALOG_REPOSITORY,
      branch: update.branch,
      commit: update.commit,
      installedAt: new Date().toISOString(),
      appVersion: getAppVersion(),
      files,
      keptTools,
      waitingForApp: Object.fromEntries(update.waitingForApp)
    });
    summary.backupFolder = backedUp ? backupFolder : null;
    state.lastSummary = summary;
    console.log(`[Tools] Installed ${TOOL_CATALOG_REPOSITORY}@${update.commit ?? update.branch} into ${toolsRoot}: ${summary.updated} updated, ${summary.added} new, ${summary.removed} removed, ${summary.kept} kept, ${summary.waitingForApp} waiting for a newer app.`);
  } finally {
    prepared = null;
    await rm(workRoot, { recursive: true, force: true }).catch(() => undefined);
  }
  // The catalogue on disk changed; the next check starts from it.
  lastCheck = null;
  void checkForToolUpdates().catch(() => undefined);
}

/** Downloads the archive; returns the branch it came from. */
async function downloadArchive(archivePath: string, target: { branch: string; commit: string | null }): Promise<string> {
  const candidates = target.commit
    ? [{ branch: target.branch, url: `${githubCodeloadBase()}/${TOOL_CATALOG_REPOSITORY}/tar.gz/${target.commit}` }]
    : TOOL_CATALOG_BRANCHES.map(branch => ({ branch, url: `${githubCodeloadBase()}/${TOOL_CATALOG_REPOSITORY}/tar.gz/refs/heads/${branch}` }));
  let response: Response | null = null;
  let branch = target.branch;
  for (const candidate of candidates) {
    response = await fetch(candidate.url, { headers: { "user-agent": "URage-NOW-tool-catalog" } });
    branch = candidate.branch;
    if (response.ok || response.status !== 404) break;
  }
  if (!response || !response.ok || !response.body) {
    throw new Error(`GitHub answered ${response?.status ?? "nothing"} ${response?.statusText ?? ""}. Check your internet connection and try again.`.replace(/\s+\./, "."));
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
  return branch;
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
  const entries = await readdir(extractRoot, { withFileTypes: true });
  const candidates = [extractRoot, ...entries.filter(entry => entry.isDirectory()).map(entry => path.join(extractRoot, entry.name))];
  const catalogRoot = candidates.find(hasToolCatalog);
  if (!catalogRoot) {
    throw new Error(`The downloaded archive has no ${TOOL_CATALOG_MARKER_FILE}.`);
  }
  return catalogRoot;
}

// ---------------------------------------------------------------------------
// Update check: two GitHub API calls (newest commit, file tree) and the
// catalogue index from raw.githubusercontent.com. Nothing is downloaded.

function emptyCheck(error: string | null = null): ToolUpdateCheck {
  return { available: false, checkedAt: null, commit: null, branch: null, appVersion: getAppVersion(), items: [], sharedChanged: false, error };
}

export async function getToolUpdateCheck(): Promise<ToolUpdateCheck> {
  if (lastCheck) return lastCheck;
  try {
    const saved = JSON.parse(await readFile(path.join(dataRoot, UPDATE_CHECK_FILE), "utf8")) as ToolUpdateCheck;
    const record = await readInstallRecord();
    // A check saved before the last install no longer describes the folder.
    if (saved.checkedAt && (!record?.installedAt || saved.checkedAt > record.installedAt)) {
      lastCheck = { ...saved, appVersion: getAppVersion() };
      return lastCheck;
    }
  } catch {
    // No saved check yet.
  }
  return emptyCheck();
}

export function checkForToolUpdates(): Promise<ToolUpdateCheck> {
  if (activeCheck) return activeCheck;
  activeCheck = runToolUpdateCheck()
    .catch(async error => {
      // Offline or rate limited: keep the last good answer, quietly.
      const previous = await getToolUpdateCheck();
      return { ...previous, error: error instanceof Error ? error.message : String(error) };
    })
    .finally(() => {
      activeCheck = null;
    });
  return activeCheck;
}

async function runToolUpdateCheck(): Promise<ToolUpdateCheck> {
  if (!hasToolCatalog(toolsRoot)) return emptyCheck();
  const appVersion = getAppVersion();
  const record = await readInstallRecord();
  const { branch, commit } = await resolveLatestCommit();

  let items: ToolUpdateItem[] = [];
  let sharedChanged = false;
  const hasLocal = (key: string) => existsSync(path.join(toolsRoot, key, "index.html"));
  if (record?.commit === commit && record.files) {
    // Nothing new upstream; tools that waited for a newer app may be ready now.
    const titles = catalogMaps(await readCatalogEntries(toolsRoot)).titles;
    for (const [key, minAppVersion] of Object.entries(record.waitingForApp ?? {})) {
      items.push({
        toolId: toolIdOfKey(key),
        toolKey: key,
        title: titles.get(key) || (key.split("/")[1] ?? key),
        kind: hasLocal(key) ? "updated" : "new",
        needsAppVersion: needsNewerApp(minAppVersion, appVersion) ? minAppVersion : null
      });
    }
  } else {
    const treeResponse = await fetchGithub(`${githubApiBase()}/repos/${TOOL_CATALOG_REPOSITORY}/git/trees/${commit}?recursive=1`);
    if (!treeResponse.ok) throw new Error(`GitHub answered ${treeResponse.status} for the catalog file list.`);
    const tree = await treeResponse.json() as { truncated?: boolean; tree?: Array<{ path: string; type: string; sha: string }> };
    const upstream: FileHashes = {};
    for (const entry of tree.tree ?? []) {
      if (entry.type === "blob" && isCatalogContentPath(entry.path)) upstream[entry.path] = entry.sha;
    }
    const upstreamTools = findToolKeys(Object.keys(upstream));
    const installed = record?.files ?? await hashDirectory(toolsRoot, isInstalledCatalogPath);
    const installedTools = findToolKeys(Object.keys(installed));

    let catalog: CatalogEntry[] = [];
    try {
      const catalogResponse = await fetchGithub(`${githubRawBase()}/${TOOL_CATALOG_REPOSITORY}/${commit}/${TOOL_CATALOG_MARKER_FILE}`, "application/json");
      if (catalogResponse.ok) catalog = ((await catalogResponse.json()) as { tools?: CatalogEntry[] }).tools ?? [];
    } catch {
      // Titles fall back to folder names.
    }
    const { titles, minAppVersions } = catalogMaps(catalog);
    const localTitles = catalogMaps(await readCatalogEntries(toolsRoot)).titles;
    const titleOf = (key: string) => titles.get(key) || localTitles.get(key) || (key.split("/")[1] ?? key);

    for (const key of upstreamTools) {
      const upstreamFiles = filesOfTool(upstream, key);
      if (installedTools.has(key) && sameFiles(filesOfTool(installed, key), upstreamFiles)) continue;
      if (record?.keptTools?.[key] === toolHash(upstreamFiles)) continue;
      const minAppVersion = minAppVersions.get(key) || record?.waitingForApp?.[key] || null;
      items.push({
        toolId: toolIdOfKey(key),
        toolKey: key,
        title: titleOf(key),
        kind: hasLocal(key) ? "updated" : "new",
        needsAppVersion: needsNewerApp(minAppVersion, appVersion) ? minAppVersion : null
      });
    }
    const previousCatalogTools = record?.files
      ? installedTools
      : new Set((await readCatalogEntries(toolsRoot)).map(toolKeyOfEntry).filter((key): key is string => Boolean(key)));
    for (const key of previousCatalogTools) {
      if (upstreamTools.has(key) || !hasLocal(key)) continue;
      items.push({ toolId: toolIdOfKey(key), toolKey: key, title: titleOf(key), kind: "removed", needsAppVersion: null });
    }
    for (const [filePath, hash] of Object.entries(upstream)) {
      if (toolKeyOfPath(filePath, upstreamTools)) continue;
      if (installed[filePath] !== hash) {
        sharedChanged = true;
        break;
      }
    }
    if (tree.truncated && !items.length) sharedChanged = true;
  }
  items = items.sort((left, right) => left.title.localeCompare(right.title));

  const check: ToolUpdateCheck = {
    available: sharedChanged || items.some(item => !item.needsAppVersion),
    checkedAt: new Date().toISOString(),
    commit,
    branch,
    appVersion,
    items,
    sharedChanged,
    error: null
  };
  lastCheck = check;
  await mkdir(dataRoot, { recursive: true });
  await writeFile(path.join(dataRoot, UPDATE_CHECK_FILE), `${JSON.stringify(check, null, 2)}\n`, "utf8").catch(() => undefined);
  return check;
}
