// Shows waiting tool updates: a dot on the Tools rail button and a bar at the
// top of the Tools view with the names of the changed tools. The server checks
// GitHub at start and once a day; this only reads its answer.
(() => {
  const UPDATES_URL = "/api/tools/catalog/updates";
  const CHECK_URL = "/api/tools/catalog/updates/check";
  const REFRESH_MS = 10 * 60_000;
  const FIRST_REFRESH_MS = 30_000;
  const NAMES_SHOWN = 4;
  const GROUPS = [
    {key: "updated", label: "Updated"},
    {key: "new", label: "New"},
    {key: "removed", label: "Leaving the catalog"},
    {key: "waiting", label: "Waiting for a newer URage Now"}
  ];

  const bar = () => document.querySelector("[data-tools-update-bar]");

  function plural(count, one, many) {
    return count + " " + (count === 1 ? one : many);
  }

  function joinNames(names) {
    if (names.length <= NAMES_SHOWN) {
      return names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names[names.length - 1] : names.join("");
    }
    return names.slice(0, NAMES_SHOWN).join(", ") + " and " + (names.length - NAMES_SHOWN) + " more";
  }

  function describe(check) {
    const ready = check.items.filter(item => !item.needsAppVersion);
    const waiting = check.items.filter(item => item.needsAppVersion);
    const updated = ready.filter(item => item.kind === "updated").length;
    const added = ready.filter(item => item.kind === "new").length;
    const removed = ready.filter(item => item.kind === "removed").length;
    let title;
    if (check.available) {
      const parts = [];
      if (updated) parts.push(plural(updated, "tool got better", "tools got better"));
      if (added) parts.push(plural(added, "new tool", "new tools"));
      if (removed) parts.push(plural(removed, "tool leaves", "tools leave"));
      title = parts.length ? parts.join(", ") : "Shared tool files were improved";
    } else {
      title = waiting.length === 1
        ? waiting[0].title + " has an update for a newer URage Now"
        : plural(waiting.length, "tool has", "tools have") + " updates for a newer URage Now";
    }
    const names = (check.available ? ready : waiting).map(item => item.title);
    const neededVersion = waiting.map(item => item.needsAppVersion).sort().pop() || "";
    return {title, names, waiting, neededVersion};
  }

  function renderList(container, check) {
    container.replaceChildren();
    GROUPS.forEach(group => {
      const items = check.items.filter(item => group.key === "waiting" ? item.needsAppVersion : !item.needsAppVersion && item.kind === group.key);
      if (!items.length) return;
      const section = document.createElement("div");
      section.className = "tools-update-group";
      const heading = document.createElement("span");
      heading.className = "tools-update-group-label";
      heading.textContent = group.label;
      const chips = document.createElement("ul");
      chips.className = "tools-update-chips";
      items.forEach(item => {
        const chip = document.createElement("li");
        chip.className = "tools-update-chip is-" + (item.needsAppVersion ? "waiting" : item.kind);
        chip.textContent = item.title;
        if (item.needsAppVersion) chip.title = "Needs URage Now " + item.needsAppVersion;
        chips.appendChild(chip);
      });
      section.append(heading, chips);
      container.appendChild(section);
    });
    if (check.sharedChanged) {
      const note = document.createElement("p");
      note.className = "tools-update-shared-note";
      note.textContent = "Shared files that every tool uses were improved too.";
      container.appendChild(note);
    }
  }

  function setRailDot(visible, label) {
    document.querySelectorAll(".rail-tools-button").forEach(button => {
      button.classList.toggle("has-update", visible);
      let dot = button.querySelector(".rail-update-dot");
      if (visible && !dot) {
        dot = document.createElement("span");
        dot.className = "rail-update-dot";
        dot.setAttribute("aria-hidden", "true");
        button.appendChild(dot);
      }
      if (!visible) dot?.remove();
      button.setAttribute("aria-label", visible ? "Open tools, " + label : "Open tools");
    });
  }

  function render(check) {
    const node = bar();
    const hasNews = Boolean(check && Array.isArray(check.items) && (check.available || check.items.some(item => item.needsAppVersion)));
    setRailDot(Boolean(check?.available), "tool updates are ready");
    if (!node) return;
    if (!hasNews) {
      node.hidden = true;
      return;
    }
    const {title, names, waiting, neededVersion} = describe(check);
    node.hidden = false;
    node.classList.toggle("is-waiting-only", !check.available);
    node.querySelector("[data-tools-update-title]").textContent = title;
    node.querySelector("[data-tools-update-names]").textContent = check.available || waiting.length !== 1 ? joinNames(names) : "Update URage Now to " + neededVersion + " to get it.";
    const updateButton = node.querySelector("[data-tools-update-button]");
    if (updateButton) updateButton.hidden = !check.available;
    const appButton = node.querySelector("[data-app-release-open]");
    if (appButton) {
      appButton.hidden = !waiting.length;
      const label = appButton.querySelector("[data-tools-update-app-label]");
      if (label) label.textContent = "Get URage Now " + neededVersion;
    }
    const list = node.querySelector("[data-tools-update-list]");
    if (list) renderList(list, check);
    const toggle = node.querySelector("[data-tools-update-toggle]");
    if (toggle) toggle.hidden = check.items.length <= 1 && !check.sharedChanged;
  }

  async function refresh() {
    try {
      const response = await fetch(UPDATES_URL, {cache: "no-store"});
      if (!response.ok) return;
      render(await response.json());
    } catch {
      // Offline or restarting: keep what is shown.
    }
  }

  async function checkNow(button) {
    const label = button.querySelector("[data-tools-catalog-check-label]");
    const idle = label?.textContent || "Check for updates";
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    if (label) label.textContent = "Checking…";
    try {
      const response = await fetch(CHECK_URL, {method: "POST", headers: {"content-type": "application/json"}, body: "{}"});
      const check = response.ok ? await response.json() : null;
      if (!check) throw new Error("The update check did not answer.");
      render(check);
      if (check.error) {
        window.dashboardInfo?.({title: "Could not check for updates", message: "GitHub could not be reached. Check your internet connection and try again.", details: [check.error], variant: "warning"});
      } else if (!check.available && !check.items.length) {
        window.dashboardInfo?.({title: "Your tools are up to date", message: "No tool has changed since your last update.", variant: "success"});
      } else {
        bar()?.scrollIntoView({block: "nearest", behavior: "smooth"});
      }
    } catch (error) {
      window.dashboardInfo?.({title: "Could not check for updates", message: error instanceof Error ? error.message : String(error), variant: "warning"});
    } finally {
      button.disabled = false;
      button.removeAttribute("aria-busy");
      if (label) label.textContent = idle;
    }
  }

  document.addEventListener("click", event => {
    const checkButton = event.target instanceof Element ? event.target.closest("[data-tools-catalog-check]") : null;
    if (checkButton && !checkButton.disabled) {
      event.preventDefault();
      void checkNow(checkButton);
      return;
    }
    const toggle = event.target instanceof Element ? event.target.closest("[data-tools-update-toggle]") : null;
    if (!toggle) return;
    const node = bar();
    const list = node?.querySelector("[data-tools-update-list]");
    if (!list) return;
    const open = list.hidden;
    list.hidden = !open;
    node.classList.toggle("is-expanded", open);
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
    const label = toggle.querySelector("span");
    if (label) label.textContent = open ? "Hide list" : "Show list";
  });

  function start() {
    void refresh();
    // The server's first check runs shortly after start.
    window.setTimeout(refresh, FIRST_REFRESH_MS);
    window.setInterval(refresh, REFRESH_MS);
  }

  window.urageToolUpdates = {refresh, render};
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, {once: true});
  else start();
})();
