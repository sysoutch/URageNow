// Tells the user when a newer URage NOW release is out. "Later" hides the
// notice until the next version; "Download" opens the release page in the
// system browser. The app never downloads or installs itself.
(() => {
  const STATUS_URL = "/api/app/update";
  const DISMISSED_KEY = "urage.appUpdateDismissedVersion";
  const REFRESH_MS = 60 * 60_000;
  const FIRST_REFRESH_MS = 30_000;
  let releaseUrl = "https://github.com/sysoutch/URageNow/releases/latest";

  const notice = () => document.getElementById("app-update-notice");

  function dismissedVersion() {
    try {
      return window.localStorage.getItem(DISMISSED_KEY) || "";
    } catch {
      return "";
    }
  }

  function render(status) {
    const node = notice();
    if (!node || !status) return;
    if (typeof status.releaseUrl === "string" && status.releaseUrl.startsWith("https://github.com/")) releaseUrl = status.releaseUrl;
    const show = Boolean(status.available && status.latestVersion && status.latestVersion !== dismissedVersion());
    node.hidden = !show;
    if (!show) return;
    node.dataset.version = status.latestVersion;
    node.querySelector("[data-app-update-title]").textContent = "URage Now " + status.latestVersion + " is available";
    node.querySelector("[data-app-update-detail]").textContent = "You have " + status.currentVersion + ". Install the new version over this one; your tools and settings stay.";
  }

  async function refresh() {
    try {
      const response = await fetch(STATUS_URL, {cache: "no-store"});
      if (response.ok) render(await response.json());
    } catch {
      // Offline: nothing to say.
    }
  }

  function openReleasePage() {
    const invoke = window.__TAURI__?.core?.invoke || window.__TAURI_INTERNALS__?.invoke;
    if (new URLSearchParams(window.location.search).get("desktopShell") === "tauri" && typeof invoke === "function") {
      Promise.resolve(invoke("desktop_open_release_page")).catch(() => window.open(releaseUrl, "_blank", "noopener"));
      return;
    }
    window.open(releaseUrl, "_blank", "noopener");
  }

  document.addEventListener("click", event => {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest("[data-app-release-open]")) {
      event.preventDefault();
      openReleasePage();
      return;
    }
    if (target?.closest("[data-app-update-later]")) {
      const node = notice();
      try {
        window.localStorage.setItem(DISMISSED_KEY, node?.dataset.version || "");
      } catch {
        // Hidden for this session at least.
      }
      if (node) node.hidden = true;
    }
  });

  function start() {
    void refresh();
    window.setTimeout(refresh, FIRST_REFRESH_MS);
    window.setInterval(refresh, REFRESH_MS);
  }

  window.urageAppUpdates = {refresh, render};
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, {once: true});
  else start();
})();
