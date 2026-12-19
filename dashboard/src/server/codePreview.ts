import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const previewDirectory = path.join(os.tmpdir(), "urage-code-preview");
const maxPreviewLength = 4 * 1024 * 1024;
const previewLifetimeMs = 24 * 60 * 60 * 1000;

async function removeOldPreviews(): Promise<void> {
  const names = await readdir(previewDirectory);
  await Promise.all(names.filter(name => name.endsWith(".html")).map(async name => {
    const filePath = path.join(previewDirectory, name);
    const info = await stat(filePath).catch(() => null);
    if (info && Date.now() - info.mtimeMs > previewLifetimeMs) await rm(filePath, { force: true });
  }));
}

function getOpenCommand(): string {
  if (process.platform === "win32") return "explorer.exe";
  return process.platform === "darwin" ? "open" : "xdg-open";
}

/**
 * Saves a page from a chat code block and opens it with the system's default
 * browser. It opens as a file, not from the dashboard's address, so the page
 * cannot use the dashboard's session or read its API.
 */
export async function openCodePreview(html: string): Promise<void> {
  if (!html.trim()) throw new Error("There is no code to open.");
  if (html.length > maxPreviewLength) throw new Error("This page is too large to open.");
  await mkdir(previewDirectory, { recursive: true });
  await removeOldPreviews();
  const filePath = path.join(previewDirectory, `${randomUUID()}.html`);
  await writeFile(filePath, html, "utf8");
  await new Promise<void>((resolve, reject) => {
    // explorer.exe exits non-zero even when it opens the page, so only a
    // failed start counts as an error.
    const child = spawn(getOpenCommand(), [filePath], { detached: true, stdio: "ignore" });
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}
