// Knows which tool catalog files were installed, so an update can tell
// changed tools, tools the user edited, and tools that left the catalog.
// Files are identified by their git blob hash: GitHub's tree API reports the
// same hash, so an update check needs no download.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

/** Folders of a catalog checkout that never belong in a user's tools folder. */
export const SKIPPED_DIRECTORY_NAMES = new Set([".git", ".github", "node_modules"]);
/** Top folders that hold catalog files but no tools. */
const NON_TOOL_TOP_FOLDERS = new Set(["shared", "categories", "scripts", "bak", "dist"]);

export type FileHashes = Record<string, string>;

export function gitBlobHash(content: Buffer): string {
  return createHash("sha1").update(`blob ${content.length}\0`).update(content).digest("hex");
}

export function isCatalogContentPath(relativePath: string): boolean {
  return !relativePath.split(/[\\/]/).some(segment => SKIPPED_DIRECTORY_NAMES.has(segment));
}

/** Hashes every file below root, keyed by its forward-slash path. */
export async function hashDirectory(root: string, filter: (relativePath: string) => boolean = isCatalogContentPath): Promise<FileHashes> {
  const hashes: FileHashes = {};
  if (!existsSync(root)) return hashes;
  async function walk(directory: string, prefix: string): Promise<void> {
    const entries = await readdir(directory, { withFileTypes: true });
    for (const entry of entries) {
      const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (!filter(relativePath)) continue;
      const absolutePath = path.join(directory, entry.name);
      if (entry.isDirectory()) await walk(absolutePath, relativePath);
      else if (entry.isFile()) hashes[relativePath] = gitBlobHash(await readFile(absolutePath));
    }
  }
  await walk(root, "");
  return hashes;
}

/** Tool folders ("category/slug") are the ones with an index.html. */
export function findToolKeys(paths: Iterable<string>): Set<string> {
  const keys = new Set<string>();
  for (const filePath of paths) {
    const [top = "", slug = "", file, ...rest] = filePath.split("/");
    if (!rest.length && file === "index.html" && top && slug && !NON_TOOL_TOP_FOLDERS.has(top) && !top.startsWith(".")) {
      keys.add(`${top}/${slug}`);
    }
  }
  return keys;
}

export function toolKeyOfPath(filePath: string, toolKeys: Set<string>): string | null {
  const parts = filePath.split("/");
  if (parts.length < 3) return null;
  const key = `${parts[0]}/${parts[1]}`;
  return toolKeys.has(key) ? key : null;
}

/** The files of one tool, with paths relative to the tool folder. */
export function filesOfTool(hashes: FileHashes, toolKey: string): FileHashes {
  const prefix = `${toolKey}/`;
  const files: FileHashes = {};
  for (const [filePath, hash] of Object.entries(hashes)) {
    if (filePath.startsWith(prefix)) files[filePath.slice(prefix.length)] = hash;
  }
  return files;
}

/** One hash for a whole tool folder; equal folders give equal hashes. */
export function toolHash(files: FileHashes): string {
  const lines = Object.keys(files).sort().map(name => `${name}\0${files[name]}`);
  return createHash("sha1").update(lines.join("\n")).digest("hex");
}

export function sameFiles(left: FileHashes, right: FileHashes): boolean {
  const leftNames = Object.keys(left);
  if (leftNames.length !== Object.keys(right).length) return false;
  return leftNames.every(name => right[name] === left[name]);
}

/** "category/slug" is how the tool editor and the Tools view name a tool. */
export function toolIdOfKey(toolKey: string): string {
  return toolKey.replace("/", "__");
}

export function parseVersion(value: unknown): number[] | null {
  const match = String(value ?? "").trim().replace(/^v/i, "").match(/^(\d+)\.(\d+)\.(\d+)/);
  return match ? match.slice(1, 4).map(Number) : null;
}

/** Negative when left is older than right; unknown versions count as equal. */
export function compareVersions(left: unknown, right: unknown): number {
  const a = parseVersion(left);
  const b = parseVersion(right);
  if (!a || !b) return 0;
  for (let index = 0; index < 3; index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference) return difference;
  }
  return 0;
}

/** True when a tool asks for a newer app than the one running. */
export function needsNewerApp(minAppVersion: unknown, appVersion: string): boolean {
  return Boolean(parseVersion(minAppVersion)) && compareVersions(appVersion, minAppVersion) < 0;
}
