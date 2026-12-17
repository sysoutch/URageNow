import { copyFile, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

// Small JSON files the runtime keeps (guild settings, caches, automations).
// Writes go through a temp file and a rename so a reader never sees half a
// file, and writes to one path run one after another so two overlapping
// saves cannot leave the tail of the longer one behind.

const writeQueues = new Map<string, Promise<unknown>>();
let tempCounter = 0;

function enqueue<T>(filePath: string, task: () => Promise<T>): Promise<T> {
  const previous = writeQueues.get(filePath) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(task);
  writeQueues.set(filePath, next);
  void next.finally(() => {
    if (writeQueues.get(filePath) === next) writeQueues.delete(filePath);
  }).catch(() => undefined);
  return next;
}

async function replaceFile(tempPath: string, filePath: string): Promise<void> {
  // Windows refuses the rename while another process briefly holds the file
  // (a virus scanner, an editor); retry a few times before giving up.
  for (let attempt = 0; ; attempt += 1) {
    try {
      await rename(tempPath, filePath);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (attempt >= 5 || (code !== "EPERM" && code !== "EACCES" && code !== "EBUSY")) throw error;
      await new Promise(resolve => setTimeout(resolve, 25 * (attempt + 1)));
    }
  }
}

export function writeJsonFile(filePath: string, value: unknown): Promise<void> {
  return enqueue(filePath, async () => {
    await mkdir(path.dirname(filePath), { recursive: true });
    tempCounter += 1;
    const tempPath = `${filePath}.${process.pid}.${tempCounter}.tmp`;
    await writeFile(tempPath, JSON.stringify(value, null, 2), "utf8");
    try {
      await replaceFile(tempPath, filePath);
    } catch (error) {
      await unlink(tempPath).catch(() => undefined);
      throw error;
    }
  });
}

function parseLeadingJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch (error) {
    // "Unexpected non-whitespace character after JSON at position N": the
    // file holds a whole document followed by leftovers. Keep the document.
    const match = /after JSON at position (\d+)/.exec(error instanceof Error ? error.message : "");
    if (!match) throw error;
    return JSON.parse(raw.slice(0, Number(match[1])));
  }
}

/**
 * Reads a JSON file, creating it with `initial` when it is missing. A damaged
 * file is never fatal: what can be recovered is kept, the damaged copy is
 * saved next to it as `<name>.corrupt-<time>`, and the file is rewritten.
 */
export async function readJsonFile<T>(filePath: string, initial: () => T): Promise<T> {
  let raw: string;
  try {
    raw = await readFile(filePath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    const value = initial();
    await writeJsonFile(filePath, value);
    return value;
  }
  try {
    return JSON.parse(raw) as T;
  } catch (parseError) {
    const backupPath = `${filePath}.corrupt-${new Date().toISOString().replace(/[:.]/g, "-")}`;
    await copyFile(filePath, backupPath).catch(() => undefined);
    let recovered: T;
    try {
      recovered = parseLeadingJson(raw) as T;
      console.warn(`Repaired damaged ${path.basename(filePath)}; the damaged copy is at ${backupPath}.`);
    } catch {
      recovered = initial();
      console.error(`Could not read ${path.basename(filePath)} (${parseError instanceof Error ? parseError.message : parseError}); started it fresh. The damaged copy is at ${backupPath}.`);
    }
    await writeJsonFile(filePath, recovered);
    return recovered;
  }
}
