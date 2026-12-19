// The packaged desktop/web runtimes copy workspace packages into
// node_modules/@urage/<package>. repositoryPaths must still find the runtime
// root (tools/, dashboard/) there, and honour the desktop shell's overrides.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceFile = path.join(repoRoot, "shared", "src", "runtime", "repositoryPaths.ts");
const runtimeRoot = mkdtempSync(path.join(os.tmpdir(), "urage-packaged-paths-"));
const packagedDirectory = path.join(runtimeRoot, "node_modules", "@urage", "shared", "src", "runtime");
const packagedFile = path.join(packagedDirectory, "repositoryPaths.ts");

function resolvePaths(env) {
  const script = `const paths = await import(${JSON.stringify(pathToFileURL(packagedFile).href)});
console.log(JSON.stringify({repoRoot: paths.repoRoot, dataRoot: paths.dataRoot, toolsRoot: paths.toolsRoot, bundledToolsRoot: paths.bundledToolsRoot, configRoot: paths.configRoot, configRootCandidates: paths.configRootCandidates}));`;
  const cleanEnv = {...process.env};
  for (const key of ["URAGE_RUNTIME_ROOT", "URAGE_TOOLS_ROOT", "DASHBOARD_DATA_DIR", "URAGE_CONFIG_ROOT"]) delete cleanEnv[key];
  const output = execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script], {
    cwd: repoRoot,
    env: {...cleanEnv, ...env},
    encoding: "utf8"
  });
  return JSON.parse(output.trim().split(/\r?\n/).at(-1));
}

try {
  mkdirSync(packagedDirectory, {recursive: true});
  cpSync(sourceFile, packagedFile);
  // Like the real bundle, the copied package is an ES module package.
  writeFileSync(path.join(runtimeRoot, "node_modules", "@urage", "shared", "package.json"), JSON.stringify({name: "@urage/shared", type: "module"}));

  const detected = resolvePaths({});
  assert.equal(detected.repoRoot, runtimeRoot, "A copy inside node_modules/@urage must resolve to the runtime root");
  assert.equal(detected.toolsRoot, path.join(runtimeRoot, "tools"));
  assert.equal(detected.dataRoot, path.join(runtimeRoot, "data"));
  assert.equal(detected.configRoot, runtimeRoot, "Development keeps .env files in the repository");
  assert.deepEqual(detected.configRootCandidates, [runtimeRoot]);

  const appData = path.join(runtimeRoot, "app-data");
  const overridden = resolvePaths({
    URAGE_RUNTIME_ROOT: runtimeRoot,
    DASHBOARD_DATA_DIR: appData,
    URAGE_TOOLS_ROOT: path.join(appData, "tools"),
    URAGE_CONFIG_ROOT: path.join(appData, "config")
  });
  assert.equal(overridden.configRoot, path.join(appData, "config"), "Packaged .env overrides live in app data");
  assert.deepEqual(overridden.configRootCandidates, [runtimeRoot, path.join(appData, "config")]);
  assert.equal(overridden.repoRoot, runtimeRoot);
  assert.equal(overridden.dataRoot, appData, "User data must follow DASHBOARD_DATA_DIR");
  assert.equal(overridden.toolsRoot, path.join(appData, "tools"), "Tools must follow URAGE_TOOLS_ROOT");
  assert.equal(overridden.bundledToolsRoot, path.join(runtimeRoot, "tools"));

  if (process.platform === "win32") {
    // Tauri hands out verbatim paths; Blender scripts cannot use ".." in them.
    const verbatim = resolvePaths({URAGE_RUNTIME_ROOT: `\\\\?\\${runtimeRoot}`});
    assert.equal(verbatim.repoRoot, runtimeRoot, "The runtime root must not keep the verbatim prefix");
  }
} finally {
  rmSync(runtimeRoot, {recursive: true, force: true});
}

console.log("Packaged repository path validation passed.");
