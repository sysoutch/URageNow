import type { IncomingMessage, ServerResponse } from "node:http";
import { spawn } from "node:child_process";
import path from "node:path";
import { getGeneratorActivity, getGeneratorStatus, locateInstall } from "@urage/server/services/aRealGenerator/generator";
import { readGeneratorSettings, saveGeneratorSettings } from "@urage/server/services/aRealGenerator/settings";
import { parseJsonBody, sendJson } from "../http.js";
import { getRoute, postRoute } from "../router.js";

function browseForFolder(): Promise<string> {
  if (process.platform !== "win32") {
    return Promise.reject(new Error("The folder picker is available on Windows only. Type the path instead."));
  }
  const script = [
    "Add-Type -AssemblyName System.Windows.Forms",
    "$dialog = New-Object System.Windows.Forms.FolderBrowserDialog",
    "$dialog.Description = 'Choose the folder of A Real Generator'",
    "if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::OutputEncoding = [Text.Encoding]::UTF8; [Console]::Out.Write($dialog.SelectedPath) }"
  ].join("; ");
  return new Promise((resolve, reject) => {
    const child = spawn("powershell.exe", ["-NoProfile", "-STA", "-Command", script], { stdio: ["ignore", "pipe", "ignore"] });
    let chosen = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => { chosen += chunk; });
    child.once("error", reject);
    child.once("close", code => code === 0 ? resolve(chosen.replace(/^\uFEFF/, "").trim()) : reject(new Error("The folder picker failed.")));
  });
}

async function handleGetGenerator(_request: IncomingMessage, response: ServerResponse, url: URL): Promise<void> {
  sendJson(response, 200, await getGeneratorStatus(url.searchParams.get("search") === "again"));
}

async function handleGetActivity(_request: IncomingMessage, response: ServerResponse): Promise<void> {
  sendJson(response, 200, { activity: getGeneratorActivity() });
}

async function handlePostGenerator(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const body = await parseJsonBody(request) as Record<string, unknown>;
  const folder = typeof body.folder === "string" ? body.folder.trim() : "";
  if (folder && !await locateInstall(folder)) {
    sendJson(response, 400, { error: `A Real Generator is not in "${folder}". Choose the folder with a-real-generator in it.` });
    return;
  }
  await saveGeneratorSettings(body);
  sendJson(response, 200, await getGeneratorStatus());
}

async function handlePostBrowse(_request: IncomingMessage, response: ServerResponse): Promise<void> {
  try {
    const folder = await browseForFolder();
    sendJson(response, 200, folder ? { folder } : { canceled: true });
  } catch (error) {
    sendJson(response, 400, { error: error instanceof Error ? error.message : "The folder picker failed." });
  }
}

/** Starts the generator's own app, which downloads its AI files. */
async function handlePostOpen(_request: IncomingMessage, response: ServerResponse): Promise<void> {
  const install = await locateInstall((await readGeneratorSettings()).folder);
  if (!install?.app) {
    sendJson(response, 400, { error: "The A Real Generator app was not found." });
    return;
  }
  const child = spawn(install.app, [], { cwd: path.dirname(install.app), detached: true, stdio: "ignore" });
  const started = await new Promise<boolean>(resolve => {
    child.once("spawn", () => resolve(true));
    child.once("error", () => resolve(false));
  });
  child.unref();
  sendJson(response, started ? 200 : 400, started ? { ok: true } : { error: "A Real Generator could not start." });
}

export const aRealGeneratorRouteDefinitions = [
  getRoute("/api/a-real-generator", handleGetGenerator),
  postRoute("/api/a-real-generator", handlePostGenerator),
  getRoute("/api/a-real-generator/activity", handleGetActivity),
  postRoute("/api/a-real-generator/browse", handlePostBrowse),
  postRoute("/api/a-real-generator/open", handlePostOpen)
];
