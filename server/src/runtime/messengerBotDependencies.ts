import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream, existsSync } from "node:fs";
import { cp, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { configRoot, dataRoot, repoRoot } from "../config/repositoryPaths.js";

/**
 * Release builds ship the external messenger bots (Telegram, Matrix, WhatsApp)
 * without their own node_modules, which saved ~55 MB of every download. The
 * first time a bot starts, it is copied into the app data folder and its
 * dependencies are installed there with a pinned, integrity-checked npm. The
 * install survives app updates and is redone only when the bot's lockfile
 * changes. Bots whose dependencies already resolve (development checkouts,
 * older installs) run in place.
 */
const NPM_VERSION = "11.16.0";
const NPM_TARBALL_URL = `https://registry.npmjs.org/npm/-/npm-${NPM_VERSION}.tgz`;
const NPM_INTEGRITY = "sha512-A74XL8OxmcegZDMWPkWb5bEQppg8HdYwW3rBD2sPoS4UQHVajfaxBkqyzLeJ3wR0kZ+5xoTjItxXaF7eIXUsyw==";
const INSTALL_RECORD_FILE = ".urage-dependencies.json";
const INSTALL_TIMEOUT_MS = 15 * 60_000;

export type MessengerBotDependencyLog = (level: "info" | "error", message: string) => void;

export interface MessengerBotLaunchLocation {
  entryPath: string;
  workingDirectory: string;
  installed: boolean;
}

interface BotPackageJson {
  dependencies?: Record<string, string>;
}

const pendingInstalls = new Map<string, Promise<MessengerBotLaunchLocation>>();

async function readBotPackage(botDirectory: string): Promise<BotPackageJson | null> {
  try {
    return JSON.parse(await readFile(path.join(botDirectory, "package.json"), "utf8")) as BotPackageJson;
  } catch {
    return null;
  }
}

/** Names of declared dependencies that Node cannot resolve from the bot folder. */
export function findMissingBotDependencies(botDirectory: string, dependencies: readonly string[]): string[] {
  const resolveFromBot = createRequire(path.join(botDirectory, "package.json"));
  return dependencies.filter(name => {
    try {
      resolveFromBot.resolve(`${name}/package.json`);
      return false;
    } catch {
      try {
        resolveFromBot.resolve(name);
        return false;
      } catch {
        return true;
      }
    }
  });
}

async function hashBotManifest(botDirectory: string): Promise<string> {
  const lockPath = path.join(botDirectory, "package-lock.json");
  const manifestPath = existsSync(lockPath) ? lockPath : path.join(botDirectory, "package.json");
  return createHash("sha256").update(await readFile(manifestPath)).digest("hex");
}

function isBotSourceFile(source: string): boolean {
  const name = path.basename(source);
  if (name === "node_modules" || name === ".git" || name === ".vscode") return false;
  // Credentials stay where the user put them; bots get them from the dashboard.
  return !(/^\.env(?:\.|$)/.test(name) && !name.endsWith(".example"));
}

function runProcess(command: string, args: string[], cwd: string, log: MessengerBotDependencyLog): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {cwd, windowsHide: true, stdio: ["ignore", "pipe", "pipe"], env: {...process.env, npm_config_update_notifier: "false"}});
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`${path.basename(command)} timed out after ${INSTALL_TIMEOUT_MS / 60_000} minutes.`));
    }, INSTALL_TIMEOUT_MS);
    let lastError = "";
    const forward = (level: "info" | "error") => (chunk: Buffer) => {
      for (const line of chunk.toString("utf8").split(/\r?\n/)) {
        const cleaned = line.trim();
        if (!cleaned) continue;
        if (level === "error") lastError = cleaned;
        log(level === "error" && !/\berr(?:or)?\b/i.test(cleaned) ? "info" : level, `[install] ${cleaned}`);
      }
    };
    child.stdout.on("data", forward("info"));
    child.stderr.on("data", forward("error"));
    child.on("error", error => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("exit", code => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`Installing dependencies failed (exit ${code ?? "null"})${lastError ? `: ${lastError}` : "."}`));
    });
  });
}

async function ensureNpmCli(log: MessengerBotDependencyLog): Promise<string> {
  const npmRoot = path.join(configRoot, "tooling", `npm-${NPM_VERSION}`);
  const npmCli = path.join(npmRoot, "package", "bin", "npm-cli.js");
  if (existsSync(npmCli)) return npmCli;

  log("info", `Downloading npm ${NPM_VERSION} to install bot dependencies...`);
  await mkdir(npmRoot, {recursive: true});
  const archivePath = path.join(npmRoot, "npm.tgz");
  const response = await fetch(NPM_TARBALL_URL, {signal: AbortSignal.timeout(5 * 60_000)});
  if (!response.ok || !response.body) {
    throw new Error(`Could not download npm (${response.status} ${response.statusText}).`);
  }
  const hash = createHash("sha512");
  const hashing = new Transform({
    transform(chunk, _encoding, callback) {
      hash.update(chunk);
      callback(null, chunk);
    }
  });
  await pipeline(Readable.fromWeb(response.body as import("node:stream/web").ReadableStream), hashing, createWriteStream(archivePath));
  const integrity = `sha512-${hash.digest("base64")}`;
  if (integrity !== NPM_INTEGRITY) {
    await rm(npmRoot, {recursive: true, force: true});
    throw new Error("The downloaded npm package failed its integrity check; nothing was installed.");
  }
  const tarCommand = process.platform === "win32"
    ? path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe")
    : "tar";
  await runProcess(tarCommand, ["-xzf", archivePath, "-C", npmRoot], npmRoot, log);
  await rm(archivePath, {force: true});
  if (!existsSync(npmCli)) {
    throw new Error("The npm package did not contain bin/npm-cli.js.");
  }
  return npmCli;
}

async function installBotDependencies(sourceDirectory: string, label: string, log: MessengerBotDependencyLog): Promise<string> {
  const botName = path.basename(sourceDirectory);
  const targetDirectory = path.join(dataRoot, "messenger-bots", botName);
  await mkdir(targetDirectory, {recursive: true});
  // Refresh the bot's code from this app version; keep its installed modules.
  await cp(sourceDirectory, targetDirectory, {recursive: true, force: true, filter: isBotSourceFile});

  const manifestHash = await hashBotManifest(sourceDirectory);
  const recordPath = path.join(targetDirectory, INSTALL_RECORD_FILE);
  try {
    const record = JSON.parse(await readFile(recordPath, "utf8")) as {manifestHash?: string};
    if (record.manifestHash === manifestHash && existsSync(path.join(targetDirectory, "node_modules"))) {
      return targetDirectory;
    }
  } catch {
    // No record yet: first install.
  }

  log("info", `Installing ${label} dependencies (first start, one-time download)...`);
  const npmCli = await ensureNpmCli(log);
  const hasLock = existsSync(path.join(targetDirectory, "package-lock.json"));
  const stagingModules = path.join(targetDirectory, "node_modules");
  await rm(stagingModules, {recursive: true, force: true});
  const npmArgs = ["--omit=dev", "--no-audit", "--no-fund", "--loglevel=error"];
  try {
    await runProcess(process.execPath, [npmCli, hasLock ? "ci" : "install", ...npmArgs], targetDirectory, log);
  } catch (error) {
    if (!hasLock) throw error;
    // A lockfile out of step with package.json must not leave the bot unusable.
    log("info", "The bot's lockfile is out of date; resolving dependencies again...");
    await rm(stagingModules, {recursive: true, force: true});
    await runProcess(process.execPath, [npmCli, "install", ...npmArgs], targetDirectory, log);
  }
  const temporaryRecord = `${recordPath}.tmp`;
  await writeFile(temporaryRecord, `${JSON.stringify({manifestHash, npmVersion: NPM_VERSION, installedAt: new Date().toISOString()}, null, 2)}\n`, "utf8");
  await rename(temporaryRecord, recordPath);
  log("info", `${label} dependencies installed.`);
  return targetDirectory;
}

/**
 * Returns where to start a messenger bot from, installing its dependencies
 * first when the release build left them out.
 */
export async function prepareMessengerBotLaunch(
  entryPath: string,
  workingDirectory: string,
  label: string,
  log: MessengerBotDependencyLog
): Promise<MessengerBotLaunchLocation> {
  const botDirectory = path.dirname(entryPath);
  const botPackage = await readBotPackage(botDirectory);
  const dependencies = Object.keys(botPackage?.dependencies || {});
  if (!botPackage || dependencies.length === 0 || findMissingBotDependencies(botDirectory, dependencies).length === 0) {
    return {entryPath, workingDirectory, installed: false};
  }
  // Only bots shipped with the app are installed automatically; a custom
  // entry path elsewhere is the user's own checkout.
  const relativeToRuntime = path.relative(path.join(repoRoot, "bots"), botDirectory);
  if (relativeToRuntime.startsWith("..") || path.isAbsolute(relativeToRuntime)) {
    const missing = findMissingBotDependencies(botDirectory, dependencies);
    throw new Error(`${label} is missing dependencies (${missing.join(", ")}). Run "npm install" in ${botDirectory}.`);
  }

  const key = botDirectory.toLowerCase();
  let pending = pendingInstalls.get(key);
  if (!pending) {
    pending = installBotDependencies(botDirectory, label, log)
      .then(targetDirectory => ({
        entryPath: path.join(targetDirectory, path.basename(entryPath)),
        // Keep a custom working directory; the default one is the bot folder.
        workingDirectory: !workingDirectory || path.resolve(workingDirectory) === path.resolve(botDirectory)
          ? targetDirectory
          : workingDirectory,
        installed: true
      }))
      .finally(() => pendingInstalls.delete(key));
    pendingInstalls.set(key, pending);
  }
  return pending;
}
