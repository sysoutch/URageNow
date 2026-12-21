// The app's own version, and whether GitHub has a newer release. The app
// does not update itself: the dashboard only shows a notice with a link.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { repoRoot } from "@urage/server/config/repositoryPaths";
import { compareVersions, parseVersion } from "./resourceHub/toolCatalogTracking.js";

const APP_REPOSITORY = process.env.URAGE_APP_REPOSITORY?.trim() || "sysoutch/URageNow";
const REQUEST_TIMEOUT_MS = 15_000;

export function githubApiBase(): string {
  return (process.env.URAGE_GITHUB_API_BASE?.trim() || "https://api.github.com").replace(/\/+$/, "");
}

export function githubCodeloadBase(): string {
  return (process.env.URAGE_GITHUB_CODELOAD_BASE?.trim() || "https://codeload.github.com").replace(/\/+$/, "");
}

export function githubRawBase(): string {
  return (process.env.URAGE_GITHUB_RAW_BASE?.trim() || "https://raw.githubusercontent.com").replace(/\/+$/, "");
}

/** Unauthenticated GitHub call: 60 an hour is plenty for daily checks. */
export async function fetchGithub(url: string, accept = "application/vnd.github+json"): Promise<Response> {
  return fetch(url, {
    headers: { accept, "user-agent": "URage-NOW-update-check" },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  });
}

let cachedVersion: string | null = null;

/**
 * The desktop shell passes its version in URAGE_APP_VERSION. A development
 * checkout reads it from the Tauri config, the same place a release takes it.
 */
export function getAppVersion(): string {
  if (cachedVersion) return cachedVersion;
  const fromShell = process.env.URAGE_APP_VERSION?.trim();
  if (fromShell && parseVersion(fromShell)) {
    cachedVersion = fromShell.replace(/^v/i, "");
    return cachedVersion;
  }
  const tauriConfig = path.join(repoRoot, "src-tauri", "tauri.conf.json");
  try {
    if (existsSync(tauriConfig)) {
      const version = JSON.parse(readFileSync(tauriConfig, "utf8")).version;
      if (parseVersion(version)) {
        cachedVersion = String(version);
        return cachedVersion;
      }
    }
  } catch {
    // Fall through to the placeholder below.
  }
  cachedVersion = "0.0.0";
  return cachedVersion;
}

export type AppUpdateStatus = {
  currentVersion: string;
  latestVersion: string | null;
  available: boolean;
  releaseUrl: string;
  checkedAt: string | null;
  error: string | null;
};

const releasesUrl = `https://github.com/${APP_REPOSITORY}/releases/latest`;
let lastStatus: AppUpdateStatus | null = null;
let activeCheck: Promise<AppUpdateStatus> | null = null;

export function getAppUpdateStatus(): AppUpdateStatus {
  return lastStatus ?? {
    currentVersion: getAppVersion(),
    latestVersion: null,
    available: false,
    releaseUrl: releasesUrl,
    checkedAt: null,
    error: null
  };
}

export function checkForAppUpdate(): Promise<AppUpdateStatus> {
  if (activeCheck) return activeCheck;
  activeCheck = (async () => {
    const currentVersion = getAppVersion();
    try {
      const response = await fetchGithub(`${githubApiBase()}/repos/${APP_REPOSITORY}/releases/latest`);
      if (!response.ok) throw new Error(`GitHub answered ${response.status}.`);
      const release = await response.json() as { tag_name?: string; html_url?: string; draft?: boolean; prerelease?: boolean };
      const latestVersion = parseVersion(release.tag_name) ? String(release.tag_name).replace(/^v/i, "") : null;
      lastStatus = {
        currentVersion,
        latestVersion,
        available: Boolean(latestVersion) && !release.draft && !release.prerelease && compareVersions(currentVersion, latestVersion) < 0,
        releaseUrl: typeof release.html_url === "string" && release.html_url.startsWith("https://github.com/") ? release.html_url : releasesUrl,
        checkedAt: new Date().toISOString(),
        error: null
      };
    } catch (error) {
      // Offline or rate limited: keep whatever the last good check said.
      lastStatus = {
        ...getAppUpdateStatus(),
        currentVersion,
        checkedAt: new Date().toISOString(),
        error: error instanceof Error ? error.message : String(error)
      };
    }
    return lastStatus;
  })().finally(() => {
    activeCheck = null;
  });
  return activeCheck;
}
