import {spawn, type ChildProcess} from "node:child_process";
import {existsSync, readdirSync, readFileSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {appConfig} from "@urage/server/config/appConfig";
import {isBasaltServerRunning, isModelOwnedByProvider, type BasaltProvider} from "@urage/server/services/llm/basalt";
import {buildLmStudioUrl, buildOllamaUrl, getOwnServerBaseUrl, resolveLlmConnectionSettings} from "@urage/server/services/llm/runtime";
import {llmProviderIds, llmProviderLabels, type LlmProviderId} from "@urage/shared/dashboard/llmProviders";
import {readJsonFile, writeJsonFile} from "@urage/shared/runtime/jsonFileStore";

// Starts the local model servers the LLM providers talk to: Ollama, LM Studio,
// llama.cpp, Strata and the Basalts. Each runs in its own console window so its output
// stays visible; the dashboard knows it is up when its URL answers.

export const localModelServerIds = llmProviderIds;
export type LocalModelServerId = LlmProviderId;

type ServerConfiguration = {
  command: string;
  args: string;
  workingDirectory: string;
};

export type LocalModelServerStatus = ServerConfiguration & {
  id: LocalModelServerId;
  label: string;
  reachable: boolean;
  startedHere: boolean;
  pid: number | null;
  statusUrl: string;
  detectedCommand: string;
  message: string;
};

type Definition = {
  label: string;
  defaultArgs: string | ((command: string) => string);
  argsHint: string;
  candidates: () => string[];
  statusUrl: (config: ServerConfiguration) => string;
  // Whether the answer comes from this server and not another one that uses
  // the same port. Any OK answer counts when this is left out.
  answers?: (url: string) => Promise<boolean>;
  // LM Studio's `lms server start` returns once its server is up; stopping
  // is a second command rather than ending a process.
  stopArgs?: string;
};

const home = os.homedir();
const localAppData = process.env.LOCALAPPDATA || path.join(home, "AppData", "Local");

function onPath(executable: string): string[] {
  return (process.env.PATH || "").split(path.delimiter).filter(Boolean).map(folder => path.join(folder, executable));
}

function childFolders(folder: string): string[] {
  try {
    return readdirSync(folder, {withFileTypes: true})
      .filter(entry => entry.isDirectory() && !entry.name.startsWith(".") && !entry.name.startsWith("$"))
      .map(entry => path.join(folder, entry.name));
  } catch {
    return [];
  }
}

// Strata and Basalt have no installer; each is an unpacked folder wherever
// it was downloaded. Look for folders named after them up to four levels
// below the usual places, once per run.
type FoundPrograms = {strata: string; basalt: string; basaltampere: string};
let foundPrograms: FoundPrograms | undefined;
const skippedFolders = /^(windows|program files.*|programdata|appdata|node_modules|site-packages|__pycache__|system volume information)$/i;

function firstExisting(candidates: string[]): string {
  return candidates.find(candidate => existsSync(candidate)) || "";
}

function basaltProgramIn(folder: string): string {
  return firstExisting([
    path.join(folder, "bin", "basalt.exe"),
    path.join(folder, "basalt.exe"),
    ...childFolders(folder).map(child => path.join(child, "bin", "basalt.exe"))
  ]);
}

function findUnpackedPrograms(): FoundPrograms {
  if (foundPrograms) return foundPrograms;
  const found: FoundPrograms = {strata: "", basalt: "", basaltampere: ""};
  const roots = [
    home,
    path.join(home, "Downloads"),
    path.join(home, "Desktop"),
    path.join(home, "Documents"),
    path.join(localAppData, "Programs"),
    ...["C", "D", "E"].map(drive => `${drive}:\\`)
  ].filter(root => existsSync(root));
  let level = roots;
  for (let depth = 0; depth < 4 && level.length > 0; depth += 1) {
    const next: string[] = [];
    for (const folder of level) {
      for (const child of childFolders(folder)) {
        const name = path.basename(child);
        if (skippedFolders.test(name)) continue;
        if (!found.strata && /strata/i.test(name)) {
          found.strata = firstExisting([child, ...childFolders(child)].map(place => path.join(place, "START-HERE.bat")));
        }
        if (/basalt/i.test(name)) {
          const id = /ampere/i.test(name) ? "basaltampere" : "basalt";
          found[id] ||= basaltProgramIn(child);
          // Its many build and source folders hold no other server.
          continue;
        }
        next.push(child);
      }
    }
    level = next.slice(0, 4000);
  }
  return foundPrograms = found;
}

// "basalt serve" needs a config file that names the model. Use the one in the
// Basalt folder: basalt_config.json, or another .json there or in models.
function findBasaltConfig(command: string): string {
  const folder = path.dirname(command);
  const root = path.basename(folder).toLowerCase() === "bin" ? path.dirname(folder) : folder;
  const configs = [root, path.join(root, "models")].flatMap(place => {
    try {
      return readdirSync(place).filter(name => /\.json$/i.test(name)).map(name => path.join(place, name));
    } catch {
      return [];
    }
  }).sort((left, right) => Number(path.basename(right) === "basalt_config.json") - Number(path.basename(left) === "basalt_config.json"));
  return configs.find(file => {
    try {
      const config = JSON.parse(readFileSync(file, "utf8")) as {models?: Array<{model?: unknown}>};
      return Array.isArray(config.models) && config.models.some(entry => typeof entry?.model === "string");
    } catch {
      return false;
    }
  }) || "";
}

const basaltExampleArgs = "serve --config basalt_config.json";
function basaltArgs(command: string): string {
  if (/\.(bat|cmd)$/i.test(command)) return "";
  const config = command ? findBasaltConfig(command) : "";
  return config ? `serve --config "${config}"` : basaltExampleArgs;
}

function basaltDefinition(id: BasaltProvider): Definition {
  return {
    label: llmProviderLabels[id],
    defaultArgs: basaltArgs,
    argsHint: basaltExampleArgs,
    candidates: () => [findUnpackedPrograms()[id]].filter(Boolean),
    statusUrl: () => onThisPc(getOwnServerBaseUrl(id) ?? "", "http://127.0.0.1:8080/v1").replace(/\/+$/, "").replace(/\/v1$/i, "") + "/health",
    answers: url => isBasaltServerRunning(id, url.replace(/\/health$/, ""))
  };
}

function portFromArgs(args: string): number | null {
  const match = /(?:^|\s)--port[=\s]+(\d{2,5})\b/.exec(args);
  return match ? Number(match[1]) : null;
}

function openAiModelsUrl(baseUrl: string): string {
  return `${baseUrl.replace(/\/+$/, "")}/models`;
}

// The buttons start servers on this PC. When a provider URL points at
// another machine, its status says nothing about this PC, so the server's
// local default address is checked instead.
function onThisPc(url: string, localFallback: string): string {
  try {
    const host = new URL(url).hostname.replace(/^\[|\]$/g, "");
    return ["localhost", "127.0.0.1", "::1", "0.0.0.0"].includes(host) ? url : localFallback;
  } catch {
    return localFallback;
  }
}

const definitions: Record<LocalModelServerId, Definition> = {
  ollama: {
    label: "Ollama",
    defaultArgs: "serve",
    argsHint: "serve",
    candidates: () => [path.join(localAppData, "Programs", "Ollama", "ollama.exe"), ...onPath("ollama.exe")],
    // /api/version is Ollama's own route, so another server on the port
    // does not pass for Ollama.
    statusUrl: () => onThisPc(buildOllamaUrl("/api/version", resolveLlmConnectionSettings()), "http://127.0.0.1:11434/api/version")
  },
  lmstudio: {
    label: "LM Studio",
    defaultArgs: "server start",
    argsHint: "server start",
    stopArgs: "server stop",
    candidates: () => [path.join(home, ".lmstudio", "bin", "lms.exe"), ...onPath("lms.exe")],
    statusUrl: () => onThisPc(buildLmStudioUrl("/models", resolveLlmConnectionSettings()), "http://127.0.0.1:1234/v1/models")
  },
  llamacpp: {
    label: "llama.cpp",
    defaultArgs: "-m C:\\models\\model.gguf --port 8081",
    argsHint: "-m <model.gguf> --port 8081",
    candidates: () => [
      ...onPath("llama-server.exe"),
      path.join(localAppData, "Microsoft", "WinGet", "Links", "llama-server.exe")
    ],
    statusUrl: config => {
      const port = portFromArgs(config.args);
      // llama-server listens on 8080 unless its --port says otherwise.
      return port ? `http://127.0.0.1:${port}/v1/models` : "http://127.0.0.1:8080/v1/models";
    }
  },
  strata: {
    label: "Strata",
    defaultArgs: "--yes --no-browser",
    argsHint: "--yes --no-browser",
    candidates: () => [findUnpackedPrograms().strata].filter(Boolean),
    statusUrl: () => onThisPc(openAiModelsUrl(getOwnServerBaseUrl("strata") ?? ""), "http://127.0.0.1:8080/v1/models"),
    answers: async url => {
      try {
        const response = await fetch(url, {signal: AbortSignal.timeout(1_500)});
        const payload = await response.json() as {data?: Array<{owned_by?: unknown}>};
        return response.ok && (payload.data ?? []).every(model => isModelOwnedByProvider("strata", model.owned_by));
      } catch {
        return false;
      }
    }
  },
  basalt: basaltDefinition("basalt"),
  basaltampere: basaltDefinition("basaltampere")
};

const configPath = path.join(path.resolve(appConfig.dataDirectory), "local-model-servers.json");
const processes = new Map<LocalModelServerId, ChildProcess>();
const messages = new Map<LocalModelServerId, string>();

export function isLocalModelServerId(value: unknown): value is LocalModelServerId {
  return typeof value === "string" && (localModelServerIds as readonly string[]).includes(value);
}

function detectCommand(id: LocalModelServerId): string {
  return definitions[id].candidates().find(candidate => existsSync(candidate)) || "";
}

async function readConfigs(): Promise<Partial<Record<LocalModelServerId, Partial<ServerConfiguration>>>> {
  return readJsonFile(configPath, () => ({}));
}

function defaultArgs(id: LocalModelServerId, command: string): string {
  const args = definitions[id].defaultArgs;
  return typeof args === "function" ? args(command) : args;
}

async function readConfig(id: LocalModelServerId): Promise<ServerConfiguration> {
  const saved = (await readConfigs())[id] ?? {};
  const command = typeof saved.command === "string" && saved.command.trim() ? saved.command.trim() : detectCommand(id);
  return {
    command,
    args: typeof saved.args === "string" ? saved.args.trim() : defaultArgs(id, command),
    workingDirectory: typeof saved.workingDirectory === "string" ? saved.workingDirectory.trim() : ""
  };
}

async function isReachable(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, {signal: AbortSignal.timeout(1_500)});
    return response.ok;
  } catch {
    return false;
  }
}

function isRunning(id: LocalModelServerId, config: ServerConfiguration): Promise<boolean> {
  const {answers, statusUrl} = definitions[id];
  return (answers ?? isReachable)(statusUrl(config));
}

// Any answer, even an error, means another program holds the port.
async function isPortTaken(url: string): Promise<boolean> {
  try {
    await fetch(url, {signal: AbortSignal.timeout(1_500)});
    return true;
  } catch (error) {
    return error instanceof Error && error.name === "TimeoutError";
  }
}

function runningHere(id: LocalModelServerId): ChildProcess | null {
  const child = processes.get(id);
  return child?.pid && child.exitCode === null ? child : null;
}

export async function getLocalModelServerStatus(id: LocalModelServerId): Promise<LocalModelServerStatus> {
  const config = await readConfig(id);
  const statusUrl = definitions[id].statusUrl(config);
  const child = runningHere(id);
  const reachable = await isRunning(id, config);
  if (reachable && messages.get(id)?.startsWith("Starting")) {
    messages.set(id, `${definitions[id].label} is running.`);
  }
  return {
    id,
    label: definitions[id].label,
    ...config,
    reachable,
    startedHere: Boolean(child),
    pid: child?.pid ?? null,
    statusUrl,
    detectedCommand: detectCommand(id),
    message: messages.get(id) || ""
  };
}

export async function listLocalModelServers(): Promise<{servers: LocalModelServerStatus[]; argsHints: Record<LocalModelServerId, string>}> {
  const servers = await Promise.all(localModelServerIds.map(id => getLocalModelServerStatus(id)));
  const argsHints = Object.fromEntries(localModelServerIds.map(id => [id, definitions[id].argsHint])) as Record<LocalModelServerId, string>;
  return {servers, argsHints};
}

export async function saveLocalModelServer(id: LocalModelServerId, input: Partial<ServerConfiguration>): Promise<LocalModelServerStatus> {
  const configs = await readConfigs();
  const previous = await readConfig(id);
  const next: ServerConfiguration = {
    command: typeof input.command === "string" ? input.command.trim() : previous.command,
    args: typeof input.args === "string" ? input.args.trim() : previous.args,
    workingDirectory: typeof input.workingDirectory === "string" ? input.workingDirectory.trim() : previous.workingDirectory
  };
  // A newly chosen program brings its own config file.
  if (next.command !== previous.command && [previous.args, definitions[id].argsHint, ""].includes(next.args) && typeof definitions[id].defaultArgs === "function") {
    next.args = defaultArgs(id, next.command);
  }
  if (next.command && !existsSync(next.command)) {
    throw new Error(`${definitions[id].label}: "${next.command}" does not exist.`);
  }
  if (next.workingDirectory && !existsSync(next.workingDirectory)) {
    throw new Error(`${definitions[id].label}: the folder "${next.workingDirectory}" does not exist.`);
  }
  await writeJsonFile(configPath, {...configs, [id]: next});
  messages.set(id, "Saved.");
  return getLocalModelServerStatus(id);
}

// Splits "-m "C:\my models\a.gguf" --port 8081" into its arguments.
function splitArgs(args: string): string[] {
  return [...args.matchAll(/"([^"]*)"|(\S+)/g)].map(match => match[1] ?? match[2] ?? "");
}

function quote(value: string): string {
  return /[\s&()^|<>]/.test(value) ? `"${value}"` : value;
}

function launch(id: LocalModelServerId, config: ServerConfiguration, args: string): ChildProcess {
  const cwd = config.workingDirectory || path.dirname(config.command);
  const title = `${definitions[id].label} (URage NOW)`;
  // `start` opens the server in its own console window; /wait keeps this
  // cmd.exe alive for as long as the server runs, so its PID stands for it.
  // If the server fails, `pause` keeps its window open to show the error.
  const commandLine = [quote(config.command), ...splitArgs(args).map(quote)].join(" ");
  const child = spawn("cmd.exe", ["/d", "/s", "/c", `start "${title}" /wait cmd.exe /d /c "${commandLine} || pause"`], {
    cwd,
    detached: true,
    stdio: "ignore",
    windowsHide: true,
    windowsVerbatimArguments: true
  });
  child.unref();
  return child;
}

export async function startLocalModelServer(id: LocalModelServerId): Promise<LocalModelServerStatus> {
  const definition = definitions[id];
  if (process.platform !== "win32") {
    throw new Error("Starting local model servers from the dashboard works on Windows only.");
  }
  if (runningHere(id)) {
    messages.set(id, `${definition.label} is already starting from here.`);
    return getLocalModelServerStatus(id);
  }
  const config = await readConfig(id);
  if (await isRunning(id, config)) {
    messages.set(id, `${definition.label} is already running.`);
    return getLocalModelServerStatus(id);
  }
  if (!config.command) {
    throw new Error(`Choose the ${definition.label} program to start first.`);
  }
  if (!existsSync(config.command)) {
    throw new Error(`${definition.label}: "${config.command}" does not exist.`);
  }
  if (definition.answers && await isPortTaken(definition.statusUrl(config))) {
    const {port} = new URL(definition.statusUrl(config));
    throw new Error(`Another server already uses port ${port}. Stop it first, or give ${definition.label} its own port and base URL.`);
  }
  const child = launch(id, config, config.args);
  processes.set(id, child);
  child.once("error", error => messages.set(id, `Could not start ${definition.label}: ${error.message}`));
  child.once("exit", () => {
    if (processes.get(id) === child) processes.delete(id);
    messages.set(id, `${definition.label} window closed.`);
  });
  messages.set(id, `Starting ${definition.label}... it is ready when the status turns to Running.`);
  return getLocalModelServerStatus(id);
}

function taskkillTree(pid: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const killer = spawn("taskkill.exe", ["/PID", String(pid), "/T", "/F"], {windowsHide: true, stdio: "ignore"});
    killer.once("error", reject);
    killer.once("exit", code => code === 0 || code === 128 ? resolve() : reject(new Error(`taskkill exited with code ${code}`)));
  });
}

function runToEnd(command: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {windowsHide: true, stdio: "ignore"});
    child.once("error", reject);
    child.once("exit", code => code === 0 ? resolve() : reject(new Error(`exited with code ${code}`)));
  });
}

export async function stopLocalModelServer(id: LocalModelServerId): Promise<LocalModelServerStatus> {
  const definition = definitions[id];
  const config = await readConfig(id);
  const child = runningHere(id);
  if (definition.stopArgs && config.command) {
    await runToEnd(config.command, splitArgs(definition.stopArgs));
    if (child?.pid) await taskkillTree(child.pid).catch(() => undefined);
    messages.set(id, `Stopped ${definition.label}.`);
  } else if (child?.pid) {
    await taskkillTree(child.pid);
    processes.delete(id);
    messages.set(id, `Stopped ${definition.label}.`);
  } else {
    messages.set(id, `${definition.label} was not started here, so it was left running.`);
  }
  return getLocalModelServerStatus(id);
}

export function browseForLocalModelServerProgram(label: string): Promise<string> {
  if (process.platform !== "win32") return Promise.reject(new Error("The native picker is available on Windows only."));
  const script = [
    "Add-Type -AssemblyName System.Windows.Forms",
    "$dialog = New-Object System.Windows.Forms.OpenFileDialog",
    `$dialog.Title = 'Select the ${label.replace(/'/g, "")} program or start script'`,
    "$dialog.Filter = 'Programs and scripts (*.exe;*.bat;*.cmd)|*.exe;*.bat;*.cmd'",
    "if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($dialog.FileName) }"
  ].join("; ");
  return new Promise((resolve, reject) => {
    const child = spawn("powershell.exe", ["-NoProfile", "-STA", "-Command", script], {windowsHide: false, stdio: ["ignore", "pipe", "pipe"]});
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", chunk => stdout += String(chunk));
    child.stderr.on("data", chunk => stderr += String(chunk));
    child.once("error", reject);
    child.once("close", code => code === 0 ? resolve(stdout.trim()) : reject(new Error(stderr.trim() || "The file picker failed.")));
  });
}
