import path from "node:path";
import { fileURLToPath } from "node:url";

// This file lives at <root>/shared/src/runtime in the repository.
const moduleRelativeRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

/**
 * The runtime root, the folder that holds tools/, dashboard/ and data/.
 *
 * The packaged desktop and web runtimes copy workspace packages into
 * node_modules/@urage/<package>, so walking up from this file lands in
 * node_modules/@urage instead of the runtime root. The desktop shell passes
 * the real root in URAGE_RUNTIME_ROOT; without it, step out of node_modules.
 */
function resolveRuntimeRoot(): string {
  const explicitRoot = process.env.URAGE_RUNTIME_ROOT?.trim();
  if (explicitRoot) {
    // Scripts started with this root join paths with "..", which Windows does
    // not resolve in verbatim paths (\\?\C:\...).
    return path.resolve(explicitRoot.replace(/^\\\\\?\\(?=[a-z]:)/i, ""));
  }

  const scopeDirectory = moduleRelativeRoot;
  const nodeModulesDirectory = path.dirname(scopeDirectory);
  if (path.basename(scopeDirectory) === "@urage" && path.basename(nodeModulesDirectory) === "node_modules") {
    return path.dirname(nodeModulesDirectory);
  }

  return moduleRelativeRoot;
}

export const repoRoot = resolveRuntimeRoot();
// User data must live outside the install folder in packaged builds, which
// set DASHBOARD_DATA_DIR to the app data directory.
export const dataRoot = path.resolve(process.env.DASHBOARD_DATA_DIR?.trim() || path.join(repoRoot, "data"));
// Tools shipped with the runtime (absent in release builds made from a clean
// checkout, where the catalogue is a separate repository).
export const bundledToolsRoot = path.join(repoRoot, "tools");
// The live tool catalogue. Packaged builds point URAGE_TOOLS_ROOT into the app
// data folder, so downloaded, edited and imported tools survive updates.
export const toolsRoot = path.resolve(process.env.URAGE_TOOLS_ROOT?.trim() || bundledToolsRoot);
export const workflowRoot = path.join(repoRoot, "comfyui-workflows");
export const dashboardRoot = path.join(repoRoot, "dashboard");
export const dashboardSourceRoot = path.join(dashboardRoot, "src");
export const dashboardChatSkillsRoot = path.join(dashboardRoot, "chat-skills");
export const sharedConfigRoot = path.join(repoRoot, "shared");
export const repositoryRootCandidates = [repoRoot] as const;
// Where the user's .env overrides live. Packaged builds set URAGE_CONFIG_ROOT
// to the app data folder: the install folder is replaced on every update and
// must never carry anyone's credentials. Development keeps them in the repo.
export const configRoot = path.resolve(process.env.URAGE_CONFIG_ROOT?.trim() || repoRoot);
// Env files are read from the runtime root first, then from the config root.
export const configRootCandidates: readonly string[] = configRoot === repoRoot ? [repoRoot] : [repoRoot, configRoot];

export function resolveRepoPath(...segments: string[]): string {
  return path.resolve(repoRoot, ...segments);
}
