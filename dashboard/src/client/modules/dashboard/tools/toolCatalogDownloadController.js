// Downloads the public URage tool catalogue into the local tools folder, or
// updates it. Every element with [data-tools-catalog-download] starts it.
// When the user edited a tool that changed, they choose per tool before
// anything is installed. The page then reloads, because the tool list is
// rendered by the server, and says what changed.
(() => {
  const STATUS_URL = "/api/tools/catalog/status";
  const DOWNLOAD_URL = "/api/tools/catalog/download";
  const DECISIONS_URL = "/api/tools/catalog/decisions";
  const CANCEL_URL = "/api/tools/catalog/cancel";
  const SUMMARY_KEY = "urage.toolCatalogUpdateSummary";
  const POLL_INTERVAL_MS = 600;
  const BUSY_PHASE_LABELS = {
    "copying-bundled": "Preparing tools",
    downloading: "Downloading tools",
    extracting: "Unpacking tools",
    comparing: "Comparing tools",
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

  function postJson(url, body) {
    // The server only accepts JSON mutations from browsers (CSRF guard).
    return fetch(url, {method: "POST", headers: {"content-type": "application/json"}, body: JSON.stringify(body || {})});
  }

  function createChoiceRow(decision) {
    const row = document.createElement("div");
    row.className = "tool-update-choice";
    row.setAttribute("role", "radiogroup");
    const copy = document.createElement("div");
    copy.className = "tool-update-choice-copy";
    const name = document.createElement("strong");
    name.textContent = decision.title;
    const reason = document.createElement("span");
    reason.textContent = decision.reason === "edited-removed"
      ? "You changed it, and it is no longer in the catalog"
      : "You changed it, and a new version is out";
    copy.append(name, reason);
    row.setAttribute("aria-label", decision.title);
    const segments = document.createElement("div");
    segments.className = "tool-update-choice-segments";
    const options = [
      {value: "replace", label: decision.reason === "edited-removed" ? "Remove it" : "Take the new one", icon: decision.reason === "edited-removed" ? "bi-trash3" : "bi-download"},
      {value: "keep", label: "Keep mine", icon: "bi-pin-angle"}
    ];
    options.forEach(option => {
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("role", "radio");
      button.dataset.toolUpdateChoice = option.value;
      button.innerHTML = "<i class=\"bi " + option.icon + "\" aria-hidden=\"true\"></i><span></span>";
      button.querySelector("span").textContent = option.label;
      const select = () => {
        segments.querySelectorAll("button").forEach(other => {
          const active = other === button;
          other.setAttribute("aria-checked", active ? "true" : "false");
          other.classList.toggle("is-active", active);
        });
        row.dataset.choice = option.value;
      };
      button.addEventListener("click", select);
      segments.appendChild(button);
      if (option.value === "replace") select();
    });
    segments.addEventListener("keydown", event => {
      if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault();
      const next = segments.querySelector("button:not(.is-active)");
      next?.click();
      next?.focus();
    });
    row.dataset.toolId = decision.toolId;
    row.append(copy, segments);
    return row;
  }

  async function askForDecisions(decisions) {
    const list = document.createElement("div");
    list.className = "tool-update-choices";
    decisions.forEach(decision => list.appendChild(createChoiceRow(decision)));
    const count = decisions.length;
    const confirmed = typeof window.dashboardConfirm === "function"
      ? await window.dashboardConfirm({
        title: count === 1 ? "You changed a tool that has an update" : "You changed " + count + " tools that have updates",
        message: (count === 1 ? "Choose what to do with it." : "Choose for each one.") + " When you take the new version, yours is saved as a backup first.",
        content: list,
        variant: "info",
        danger: false,
        confirmLabel: "Update tools",
        cancelLabel: "Cancel update"
      })
      : window.confirm("Update tools? Your changed tools are backed up first.");
    if (!confirmed) {
      await postJson(CANCEL_URL).catch(() => undefined);
      resetButtons();
      return;
    }
    const choices = {};
    list.querySelectorAll(".tool-update-choice").forEach(row => {
      choices[row.dataset.toolId] = row.dataset.choice === "keep" ? "keep" : "replace";
    });
    const response = await postJson(DECISIONS_URL, {decisions: choices});
    if (!response.ok) throw new Error("The update could not continue. Try again.");
    await followProgress();
  }

  function rememberSummary(summary) {
    if (!summary) return;
    try {
      window.sessionStorage.setItem(SUMMARY_KEY, JSON.stringify(summary));
    } catch {
      // A summary is a nicety; the update itself is done.
    }
  }

  function plural(count, one, many) {
    return count + " " + (count === 1 ? one : many);
  }

  function showSummaryAfterReload() {
    let summary = null;
    try {
      summary = JSON.parse(window.sessionStorage.getItem(SUMMARY_KEY) || "null");
      window.sessionStorage.removeItem(SUMMARY_KEY);
    } catch {
      summary = null;
    }
    if (!summary || typeof window.dashboardInfo !== "function") return;
    // The update started in the Tools view: go back there, like the user would.
    const toolsButton = [...document.querySelectorAll(".server-rail .rail-tools-button")].find(button => button.offsetParent !== null);
    if (toolsButton && !document.body.classList.contains("view-tools-active")) toolsButton.click();
    const parts = [];
    if (summary.updated) parts.push(plural(summary.updated, "tool updated", "tools updated"));
    if (summary.added) parts.push(plural(summary.added, "new tool", "new tools"));
    if (summary.removed) parts.push(plural(summary.removed, "tool removed", "tools removed"));
    if (summary.kept) parts.push(plural(summary.kept, "changed tool kept as it was", "changed tools kept as they were"));
    const details = [];
    if (summary.waitingForApp) details.push(plural(summary.waitingForApp, "tool waits", "tools wait") + " for a newer URage Now before it updates.");
    if (summary.backupFolder) details.push("Your changed versions are backed up in " + summary.backupFolder);
    window.dashboardInfo({
      title: "Tools are up to date",
      message: parts.length ? parts.join(", ") + "." : "Shared tool files were updated.",
      details,
      variant: "success"
    });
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
        if (status.phase === "awaiting-decisions" && Array.isArray(status.decisions) && status.decisions.length) {
          setButtonsBusy("Waiting for your choice…");
          polling = false;
          await askForDecisions(status.decisions);
          return;
        }
        if (status.phase === "error") {
          resetButtons();
          showError(status.error);
          return;
        }
        if (status.phase === "done") {
          rememberSummary(status.lastSummary);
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
      const response = await postJson(DOWNLOAD_URL);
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
    // After the other scripts bound the rail, so the Tools button works.
    if (document.readyState === "complete") window.setTimeout(showSummaryAfterReload, 0);
    else window.addEventListener("load", () => window.setTimeout(showSummaryAfterReload, 0), {once: true});
    void readStatus()
      .then(status => {
        if (status.busy || status.phase === "awaiting-decisions") void followProgress();
      })
      .catch(() => undefined);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", resumeRunningJob, {once: true});
  } else {
    resumeRunningJob();
  }
})();
