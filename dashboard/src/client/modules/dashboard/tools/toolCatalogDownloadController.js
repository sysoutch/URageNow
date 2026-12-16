// Downloads the public URage tool catalogue into the local tools folder.
// Every element with [data-tools-catalog-download] starts it; the page then
// reloads, because the tool list is rendered by the server.
(() => {
  const STATUS_URL = "/api/tools/catalog/status";
  const DOWNLOAD_URL = "/api/tools/catalog/download";
  const POLL_INTERVAL_MS = 600;
  const BUSY_PHASE_LABELS = {
    "copying-bundled": "Preparing tools",
    downloading: "Downloading tools",
    extracting: "Unpacking tools",
    installing: "Installing tools"
  };
  let polling = false;

  const getButtons = () => [...document.querySelectorAll("[data-tools-catalog-download]")];

  function formatMegabytes(bytes) {
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  }

  function describeProgress(status) {
    const label = BUSY_PHASE_LABELS[status.phase] || "Working";
    if (status.phase !== "downloading" || !status.receivedBytes) return label + "…";
    const received = formatMegabytes(status.receivedBytes);
    return label + "… " + (status.totalBytes ? received + " of " + formatMegabytes(status.totalBytes) : received);
  }

  function rememberIdleState(button) {
    const label = button.querySelector("[data-tools-catalog-download-label]");
    if (label && !button.dataset.idleText) button.dataset.idleText = label.textContent;
    if (!button.dataset.idleTitle) button.dataset.idleTitle = button.title;
  }

  function setButtonsBusy(text) {
    getButtons().forEach(button => {
      rememberIdleState(button);
      button.disabled = true;
      button.setAttribute("aria-busy", "true");
      button.title = text;
      const label = button.querySelector("[data-tools-catalog-download-label]");
      if (label) label.textContent = text;
    });
    document.querySelectorAll("[data-tools-catalog-progress]").forEach(node => {
      node.hidden = false;
      node.textContent = text;
    });
  }

  function resetButtons() {
    getButtons().forEach(button => {
      button.disabled = false;
      button.removeAttribute("aria-busy");
      button.title = button.dataset.idleTitle || "Download the URage tool catalog";
      const label = button.querySelector("[data-tools-catalog-download-label]");
      if (label && button.dataset.idleText) label.textContent = button.dataset.idleText;
    });
    document.querySelectorAll("[data-tools-catalog-progress]").forEach(node => {
      node.hidden = true;
    });
  }

  function showError(message) {
    const detail = message || "The tool catalog could not be downloaded.";
    if (typeof window.dashboardInfo === "function") {
      window.dashboardInfo({title: "Tools download failed", message: detail});
    } else {
      window.alert(detail);
    }
  }

  async function readStatus() {
    const response = await fetch(STATUS_URL, {cache: "no-store"});
    if (!response.ok) throw new Error("Tool catalog status is unavailable.");
    return response.json();
  }

  async function followProgress() {
    if (polling) return;
    polling = true;
    try {
      for (;;) {
        const status = await readStatus();
        if (status.busy) {
          setButtonsBusy(describeProgress(status));
          await new Promise(resolve => window.setTimeout(resolve, POLL_INTERVAL_MS));
          continue;
        }
        if (status.phase === "error") {
          resetButtons();
          showError(status.error);
          return;
        }
        if (status.phase === "done") {
          setButtonsBusy("Tools installed. Reloading…");
          window.location.reload();
        }
        return;
      }
    } catch (error) {
      resetButtons();
      showError(error instanceof Error ? error.message : String(error));
    } finally {
      polling = false;
    }
  }

  async function startDownload() {
    setButtonsBusy("Starting download…");
    try {
      // The server only accepts JSON mutations from browsers (CSRF guard).
      const response = await fetch(DOWNLOAD_URL, {method: "POST", headers: {"content-type": "application/json"}, body: "{}"});
      if (!response.ok) throw new Error("The download could not be started.");
      await followProgress();
    } catch (error) {
      resetButtons();
      showError(error instanceof Error ? error.message : String(error));
    }
  }

  document.addEventListener("click", event => {
    const button = event.target instanceof Element ? event.target.closest("[data-tools-catalog-download]") : null;
    if (!button || button.disabled) return;
    event.preventDefault();
    void startDownload();
  });

  // A first start copies the bundled tools in the background; show that and
  // reload once they are ready instead of leaving an empty Tools page.
  function resumeRunningJob() {
    void readStatus()
      .then(status => {
        if (status.busy) void followProgress();
      })
      .catch(() => undefined);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", resumeRunningJob, {once: true});
  } else {
    resumeRunningJob();
  }
})();
