import { existsSync, readFileSync } from "node:fs";
import { cp, copyFile, mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const scriptRoot = path.dirname(fileURLToPath(import.meta.url));
const workspaceRoot = path.resolve(scriptRoot, "..");
const tauriRoot = path.join(workspaceRoot, "src-tauri");
const runtimeBundle = path.join(tauriRoot, "runtime-bundle");
const binariesRoot = path.join(tauriRoot, "binaries");
const rustWorkersRoot = path.join(workspaceRoot, "workers", "rust");

function resolveTargetTriple() {
  const result = spawnSync("rustc", ["-vV"], { encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(result.stderr || "rustc -vV failed while resolving the Tauri target triple.");
  }
  const host = result.stdout.match(/^host:\s*(.+)$/m)?.[1]?.trim();
  if (!host) throw new Error("rustc did not report a host target triple.");
  return host;
}

function isPrivateEnvironmentFile(normalizedPath) {
  const name = normalizedPath.slice(normalizedPath.lastIndexOf("/") + 1);
  return /^\.env(?:\.|$)/.test(name) && !name.endsWith(".example");
}

async function copyRuntimeSource(relativePath, filter = () => true) {
  await cp(path.join(workspaceRoot, relativePath), path.join(runtimeBundle, relativePath), {
    recursive: true,
    dereference: true,
    filter(source) {
      const normalized = source.replaceAll("\\", "/");
      return !normalized.includes("/target/")
        && !normalized.includes("/generated-media/")
        && !/(^|\/)\.git(?:\/|$)/.test(normalized)
        && !(relativePath === "tools" && /(^|\/)node_modules(?:\/|$)/.test(normalized))
        // Messenger bots install their own dependencies on first start
        // (server/src/runtime/messengerBotDependencies.ts), saving ~55 MB.
        && !(relativePath === "bots" && /\/bots\/(?!discord-bot\/)[^/]+\/node_modules(?:\/|$)/.test(normalized))
        // The app runs the bundled runtime; a local bot build is only an old copy.
        && !(relativePath === "bots" && /\/bots\/[^/]+\/dist(?:\/|$)/.test(normalized))
        // Never ship real credentials: bots keep tokens in .env files next to
        // their code. Only the committed *.example templates belong in a build.
        && !isPrivateEnvironmentFile(normalized)
        && filter(source);
    }
  });
}

// The dashboard serves three.js to the browser from /vendor/three: the core
// module plus a few addons (loaders, controls). Ship only those files and the
// files they import, instead of the whole 26 MB package.
async function pruneThreeToServedFiles() {
  const sourceThree = path.join(workspaceRoot, "node_modules", "three");
  const bundledThree = path.join(runtimeBundle, "node_modules", "three");
  if (!existsSync(bundledThree)) return;
  const wanted = new Set(["package.json", "LICENSE", "build/three.module.js"]);
  const sourceFiles = [];
  async function collect(directory) {
    for (const entry of await readdir(directory, {withFileTypes: true})) {
      const entryPath = path.join(directory, entry.name);
      if (entry.isDirectory()) await collect(entryPath);
      else if (/\.(?:[cm]?[jt]s|html)$/.test(entry.name)) sourceFiles.push(entryPath);
    }
  }
  await collect(path.join(workspaceRoot, "dashboard", "src"));
  for (const file of sourceFiles) {
    const text = await readFile(file, "utf8");
    for (const match of text.matchAll(/three\/addons\/([A-Za-z0-9_./-]+\.js)/g)) wanted.add(`examples/jsm/${match[1]}`);
    for (const match of text.matchAll(/\/vendor\/three\/([A-Za-z0-9_./-]+\.js)/g)) wanted.add(match[1]);
  }
  // Follow relative imports (an addon pulls in its helpers and libs).
  const queue = [...wanted].filter(file => file.endsWith(".js"));
  while (queue.length) {
    const relative = queue.pop();
    const absolute = path.join(sourceThree, relative);
    if (!existsSync(absolute)) continue;
    const text = await readFile(absolute, "utf8");
    for (const match of text.matchAll(/(?:import|export)[^'"]*?from\s*['"](\.{1,2}\/[^'"]+)['"]|import\s*\(\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(relative), match[1] || match[2]));
      if (!wanted.has(target)) {
        wanted.add(target);
        queue.push(target);
      }
    }
  }
  await rm(bundledThree, {recursive: true, force: true});
  for (const relative of wanted) {
    const source = path.join(sourceThree, relative);
    if (!existsSync(source)) continue;
    await mkdir(path.dirname(path.join(bundledThree, relative)), {recursive: true});
    await copyFile(source, path.join(bundledThree, relative));
  }
  console.log(`Kept ${wanted.size} three.js files the dashboard serves.`);
}

async function directorySize(root) {
  let total = 0;
  for (const entry of await readdir(root, {withFileTypes: true})) {
    const entryPath = path.join(root, entry.name);
    if (entry.isDirectory()) {
      total += await directorySize(entryPath);
    } else if (entry.isFile()) {
      total += (await stat(entryPath)).size;
    }
  }
  return total;
}

async function copyFileIfChanged(source, destination) {
  const sourceStat = await stat(source);
  try {
    const destinationStat = await stat(destination);
    if (destinationStat.size === sourceStat.size && destinationStat.mtimeMs >= sourceStat.mtimeMs) {
      return false;
    }
  } catch {
    // A missing destination is the normal first-build case.
  }
  await copyFile(source, destination);
  return true;
}

await rm(runtimeBundle, { recursive: true, force: true });
// Tauri copies resources into target/<profile>/ without deleting files that
// are no longer bundled, so a local run could still see old .env files or bot
// modules. Start those copies clean as well.
for (const profile of ["debug", "release"]) {
  await rm(path.join(tauriRoot, "target", profile, "runtime-bundle"), { recursive: true, force: true });
}
await mkdir(runtimeBundle, { recursive: true });
await mkdir(binariesRoot, { recursive: true });

const productionTreeResult = spawnSync(
  process.platform === "win32" ? "npm.cmd" : "npm",
  ["ls", "--omit=dev", "--all", "--json", "--long"],
  {cwd: workspaceRoot, encoding: "utf8", shell: process.platform === "win32", maxBuffer: 8 * 1024 * 1024}
);
if (productionTreeResult.status !== 0) {
  throw new Error(productionTreeResult.stderr || "Failed to resolve the production dependency graph.");
}
const productionTree = JSON.parse(productionTreeResult.stdout);
const productionDependencyRoots = new Set();
function collectProductionDependencyPaths(node) {
  if (!node || typeof node !== "object") return;
  const dependencyPath = typeof node.path === "string" ? path.resolve(node.path) : "";
  if (dependencyPath.startsWith(path.join(workspaceRoot, "node_modules") + path.sep)) {
    productionDependencyRoots.add(dependencyPath);
  }
  Object.values(node.dependencies || {}).forEach(collectProductionDependencyPaths);
}
collectProductionDependencyPaths(productionTree);
const productionRoots = [...productionDependencyRoots];
const shouldCopyProductionDependency = source => {
  const resolvedSource = path.resolve(source);
  return productionRoots.some(root =>
    resolvedSource === root
    || resolvedSource.startsWith(root + path.sep)
    || root.startsWith(resolvedSource + path.sep)
  );
};
const unprunedNodeModulesSize = await directorySize(path.join(workspaceRoot, "node_modules"));

for (const relativePath of [
  "runtime",
  "bots",
  "dashboard",
  "server",
  "shared",
  "comfyui-workflows",
  // The default ComfyUI launcher (Settings > ComfyUI runtime).
  "scripts/comfyui"
  // The tools catalogue (~170 MB) is not bundled: users download it from the
  // URageTools repository with "Get Tools" (toolCatalogDownloadManager.ts).
]) {
  await copyRuntimeSource(relativePath);
}
await copyRuntimeSource("node_modules", shouldCopyProductionDependency);

// Helper scripts the server runs or offers: Blender actions, 3D suite addons,
// the FFmpeg installer and the urage:// link setup. Tracked files only, so no
// Python caches or local experiments end up in a release.
const helperFiles = spawnSync("git", ["ls-files", "-z", "--",
  "blender-scripts", "addons", "3dsmax-scripts", "cinema4d-scripts", "houdini-scripts", "maya-scripts",
  "scripts/_install/install-ffmpeg.ps1", "scripts/register-urage-now-protocol.cmd",
  "scripts/register-urage-now-protocol.ps1", "scripts/test-urage-now-link.ps1"
], {cwd: workspaceRoot, encoding: "utf8"});
if (helperFiles.status !== 0) {
  throw new Error(helperFiles.stderr || "Could not list the helper scripts to package.");
}
for (const relativePath of helperFiles.stdout.split("\0").filter(Boolean)) {
  const destination = path.join(runtimeBundle, relativePath);
  await mkdir(path.dirname(destination), {recursive: true});
  await copyFile(path.join(workspaceRoot, relativePath), destination);
}

for (const relativePath of ["package.json", "package-lock.json", ".env.public.example"]) {
  await copyFile(path.join(workspaceRoot, relativePath), path.join(runtimeBundle, relativePath));
}
const runtimePackagePath = path.join(runtimeBundle, "package.json");
const runtimePackage = JSON.parse(await readFile(runtimePackagePath, "utf8"));
delete runtimePackage.scripts;
await writeFile(runtimePackagePath, `${JSON.stringify(runtimePackage, null, 2)}\n`, "utf8");

// The runtime ships as one prebuilt file (bundle-dashboard-runtime.mjs), so
// the TypeScript toolchain, type definitions and the second copy of the
// workspace packages are dead weight in a release.
for (const unusedAtRuntime of ["tsx", "esbuild", "@esbuild", "@types", "@urage", "get-tsconfig", "resolve-pkg-maps"]) {
  await rm(path.join(runtimeBundle, "node_modules", ...unusedAtRuntime.split("/")), {recursive: true, force: true});
}
await pruneThreeToServedFiles();

const prunedNodeModulesSize = await directorySize(path.join(runtimeBundle, "node_modules"));
for (const developmentOnlyPackage of ["@tauri-apps/cli", "sass", "typescript", "tsx", "@types/node"]) {
  const developmentPath = path.join(runtimeBundle, "node_modules", ...developmentOnlyPackage.split("/"));
  try {
    await stat(developmentPath);
    throw new Error(`Development-only dependency "${developmentOnlyPackage}" leaked into the desktop runtime.`);
  } catch (error) {
    if (error instanceof Error && !("code" in error && error.code === "ENOENT")) {
      throw error;
    }
  }
}

// One prebuilt file instead of ~1,400 TypeScript modules compiled by tsx at
// every start: see scripts/bundle-dashboard-runtime.mjs.
const runtimeBundleEntrypoint = path.join("runtime", "dashboardRuntime.bundle.mjs");
const bundleRuntime = spawnSync(
  process.execPath,
  [path.join(scriptRoot, "bundle-dashboard-runtime.mjs"), path.join(runtimeBundle, runtimeBundleEntrypoint), "--no-sourcemap"],
  {cwd: workspaceRoot, stdio: "inherit"}
);
if (bundleRuntime.status !== 0) {
  throw new Error("Bundling the dashboard runtime failed.");
}

const targetTriple = resolveTargetTriple();
const extension = process.platform === "win32" ? ".exe" : "";
const sidecarName = `urage-dashboard-runtime-${targetTriple}${extension}`;
await copyFileIfChanged(process.execPath, path.join(binariesRoot, sidecarName));

const brokerExecutableName = `native-application-broker${extension}`;
const brokerExecutablePath = path.join(rustWorkersRoot, "target", "release", brokerExecutableName);
const brokerInputs = [
  path.join(rustWorkersRoot, "Cargo.toml"),
  path.join(rustWorkersRoot, "Cargo.lock"),
  path.join(rustWorkersRoot, "crates", "native-application-broker", "Cargo.toml"),
  path.join(rustWorkersRoot, "crates", "native-application-broker", "src", "main.rs")
];
let brokerNeedsBuild = false;
let brokerModifiedAt = 0;
try {
  brokerModifiedAt = (await stat(brokerExecutablePath)).mtimeMs;
} catch {
  brokerNeedsBuild = true;
}
for (const brokerInput of brokerInputs) {
  if ((await stat(brokerInput)).mtimeMs > brokerModifiedAt) {
    brokerNeedsBuild = true;
    break;
  }
}
if (brokerNeedsBuild) {
  const brokerBuild = spawnSync(
    "cargo",
    ["build", "--locked", "--release", "-p", "native-application-broker"],
    {cwd: rustWorkersRoot, encoding: "utf8", shell: process.platform === "win32"}
  );
  if (brokerBuild.status !== 0) {
    throw new Error(brokerBuild.stderr || "Failed to build the native application broker.");
  }
}
const packagedBrokerName = `urage-native-application-broker-${targetTriple}${extension}`;
await copyFileIfChanged(
  brokerExecutablePath,
  path.join(binariesRoot, packagedBrokerName)
);

// The server checks and inspects models and media with these tools. Users have
// no Rust toolchain, so they ship prebuilt where the server looks for them.
const rustTools = ["asset-validator", "model-inspector", "asset-indexer", "media-probe"];
const rustToolsBuild = spawnSync(
  "cargo",
  ["build", "--locked", "--release", ...rustTools.flatMap(name => ["-p", name])],
  {cwd: rustWorkersRoot, stdio: "inherit", shell: process.platform === "win32"}
);
if (rustToolsBuild.status !== 0) {
  throw new Error("Failed to build the Rust model tools.");
}
const packagedRustTools = path.join(runtimeBundle, "workers", "rust", "target", "release");
await mkdir(packagedRustTools, {recursive: true});
for (const name of rustTools) {
  await copyFile(
    path.join(rustWorkersRoot, "target", "release", `${name}${extension}`),
    path.join(packagedRustTools, `${name}${extension}`)
  );
}

// Every file the server config and routes expect next to the app must be in
// the bundle: a missing one only shows up when a user clicks the feature.
const missingRuntimeFiles = [];
for (const sourceFile of ["server/src/config/appConfig.ts", "dashboard/src/server/routes/readRoutes.ts"]) {
  const source = readFileSync(path.join(workspaceRoot, sourceFile), "utf8");
  for (const match of source.matchAll(/(?:resolveRepoPath\(|path\.join\(repoRoot, )((?:"[^"]+"(?:, )?)+)\)/g)) {
    const relativePath = [...match[1].matchAll(/"([^"]+)"/g)].map(part => part[1]).join("/");
    // data/ is created at runtime.
    if (!relativePath.startsWith("data") && !existsSync(path.join(runtimeBundle, relativePath))) {
      missingRuntimeFiles.push(`${relativePath} (${sourceFile})`);
    }
  }
}
if (missingRuntimeFiles.length > 0) {
  throw new Error(`The desktop runtime is missing files the server uses:\n${missingRuntimeFiles.join("\n")}`);
}

const manifest = {
  builtAt: new Date().toISOString(),
  nodeVersion: process.version,
  targetTriple,
  entrypoint: runtimeBundleEntrypoint.replaceAll("\\", "/"),
  sourceEntrypoint: "runtime/dashboardRuntime.ts",
  nativeApplicationBroker: packagedBrokerName,
  dependencyBytes: {
    beforePrune: unprunedNodeModulesSize,
    afterPrune: prunedNodeModulesSize,
    removed: unprunedNodeModulesSize - prunedNodeModulesSize
  }
};
await writeFile(
  path.join(runtimeBundle, "runtime-manifest.json"),
  `${JSON.stringify(manifest, null, 2)}\n`,
  "utf8"
);

const packageJson = JSON.parse(await readFile(path.join(workspaceRoot, "package.json"), "utf8"));
console.log(
  `Prepared ${packageJson.name} desktop runtime for ${targetTriple} with ${process.version}. `
  + `Production dependency pruning removed ${Math.round((unprunedNodeModulesSize - prunedNodeModulesSize) / 1_048_576)} MiB.`
);
