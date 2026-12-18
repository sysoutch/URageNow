function createDashboardStudioSidebarFoldouts(input) {
  let refreshScheduled = false;
  let refreshRunning = false;
  let observerBound = false;

  // Which sections open is the user's choice (Settings > Interface). The
  // default keeps one section open at a time.
  const preferenceKey = "urage-sidebar-sections";
  const openSectionsKey = "urage-sidebar-open-sections";
  const modes = ["one", "many"];
  const starts = ["main", "last", "closed", "all"];
  const mainSections = {
    "ask-rod-sidebar-panel": "Chat image inputs",
    "image-sidebar-panel": "Status",
    "model3d-sidebar-panel": "Status",
    "audio-sidebar-panel": "Status",
    "music-sidebar-panel": "Status",
    "video-sidebar-panel": "Status"
  };
  const sectionIcons = [
    [/^status/, "activity"], [/gif/, "filetype-gif"], [/video/, "film"], [/music/, "music-note-beamed"],
    [/preview/, "play-circle"], [/audio|recent generations/, "soundwave"], [/variant/, "layers"],
    [/texture|material/, "palette"], [/add selected/, "folder-plus"], [/pool/, "collection"], [/tools/, "tools"],
    [/^mesh/, "box"], [/3d model/, "box"], [/file/, "paperclip"], [/personality/, "person-heart"],
    [/reply style/, "chat-square-quote"], [/recent generated media/, "grid"], [/info|metadata/, "info-circle"],
    [/queue/, "list-task"], [/image/, "image"]
  ];
  const sectionTitles = new Map();

  function readStored(key) {
    try {
      const value = JSON.parse(window.localStorage.getItem(key) || "{}");
      return value && typeof value === "object" ? value : {};
    } catch {
      return {};
    }
  }

  function writeStored(key, value) {
    try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode: keep the session's state */ }
  }

  function getPreferences() {
    const stored = readStored(preferenceKey);
    const mode = modes.includes(stored.mode) ? stored.mode : "one";
    const start = starts.includes(stored.start) ? stored.start : "main";
    return {
      mode,
      start: mode === "one" && start === "all" ? "main" : start,
      main: { ...mainSections, ...(stored.main && typeof stored.main === "object" ? stored.main : {}) }
    };
  }

  function getFoldoutTitle(foldout) {
    const summary = foldout.querySelector(":scope > summary");
    return String((summary?.querySelector(":scope > span") || summary)?.textContent || "").trim();
  }

  function addIcon(summary, title) {
    if (!summary || typeof summary.prepend !== "function" || summary.querySelector(":scope > .bi")) return;
    const match = sectionIcons.find(entry => entry[0].test(String(title).toLowerCase()));
    const icon = document.createElement("i");
    icon.className = "bi bi-" + (match ? match[1] : "sliders") + " studio-side-foldout-icon";
    icon.setAttribute("aria-hidden", "true");
    summary.prepend(icon);
  }

  // Browsers close the other <details> that share a name.
  function applyMode(sidebar) {
    const name = getPreferences().mode === "one" ? "sections-" + getSidebarId(sidebar) : "";
    sidebar.querySelectorAll(":scope > .studio-side-foldout").forEach(foldout => {
      if (name) foldout.setAttribute("name", name);
      else foldout.removeAttribute("name");
    });
  }

  function rememberOpenSections(sidebar) {
    if (!sidebar.isConnected) return;
    const stored = readStored(openSectionsKey);
    stored[getSidebarId(sidebar)] = Array.from(sidebar.querySelectorAll(":scope > .studio-side-foldout[open]")).map(getFoldoutTitle);
    writeStored(openSectionsKey, stored);
  }

  function handleToggle(sidebar) {
    syncLayout(sidebar);
    rememberOpenSections(sidebar);
  }

  function setPreferences(change) {
    writeStored(preferenceKey, { ...readStored(preferenceKey), ...change });
    getTargets().forEach(sidebar => {
      applyMode(sidebar);
      syncLayout(sidebar);
    });
    syncSettings();
  }

  function syncSettings() {
    const modeSelect = document.getElementById?.("settings-sidebar-sections-mode");
    const startSelect = document.getElementById?.("settings-sidebar-sections-start");
    if (!modeSelect || !startSelect) return;
    const preferences = getPreferences();
    modeSelect.value = preferences.mode;
    startSelect.querySelector("option[value='all']").disabled = preferences.mode === "one";
    startSelect.value = preferences.start;
    document.querySelectorAll("[data-sidebar-main-section]").forEach(select => {
      const id = select.dataset.sidebarMainSection;
      const titles = Array.from(new Set([preferences.main[id], ...(sectionTitles.get(id) || [])])).filter(Boolean);
      if (Array.from(select.options).map(option => option.value).join("|") !== titles.join("|")) {
        select.replaceChildren(...titles.map(title => new Option(title, title)));
      }
      select.value = preferences.main[id];
      select.disabled = preferences.start !== "main";
    });
  }

  function bindSettings() {
    const modeSelect = document.getElementById("settings-sidebar-sections-mode");
    const startSelect = document.getElementById("settings-sidebar-sections-start");
    if (!modeSelect || !startSelect || modeSelect.dataset.bound === "true") return;
    modeSelect.dataset.bound = "true";
    modeSelect.addEventListener("change", () => setPreferences({ mode: modeSelect.value }));
    startSelect.addEventListener("change", () => setPreferences({ start: startSelect.value }));
    document.querySelectorAll("[data-sidebar-main-section]").forEach(select => {
      select.addEventListener("change", () => setPreferences({
        main: { ...(readStored(preferenceKey).main || {}), [select.dataset.sidebarMainSection]: select.value }
      }));
    });
    syncSettings();
  }

  function getSidebarId(sidebar) {
    return String(sidebar?.dataset?.sidebarId || sidebar?.id || "").trim();
  }

  function getTargets() {
    const splitTargets = Array.from(document.querySelectorAll("[data-sidebar-split-main]"));
    return splitTargets.length > 0
      ? splitTargets.concat(Array.from(document.querySelectorAll("#ask-rod-sidebar-panel")))
      : Array.from(document.querySelectorAll("#ask-rod-sidebar-panel, #image-sidebar-panel, #audio-sidebar-panel, #music-sidebar-panel, #video-sidebar-panel, #model3d-sidebar-panel"));
  }

  function getTitle(sidebarId, child) {
    if (!(child instanceof HTMLElement)) return "";
    if (child.classList.contains("studio-status") || child.querySelector(":scope > .studio-status")) return "Status";
    if (child.id === "image-sidebar-advanced-stack") return "Image Tools";
    if (child.id === "imagegen-meta-output") return "Image Metadata";
    if (child.id === "audiogen-meta-output") return "Audio Info";
    if (child.id === "musicgen-meta-output") return "Music Info";
    if (child.id === "videogen-meta-output") return "Video Info";
    // Sections are re-parented into foldouts on every refresh, so a sibling
    // index cannot name them; the markup names each section explicitly.
    if (child.dataset?.foldoutTitle) return child.dataset.foldoutTitle.trim();
    if (child.classList.contains("model3d-inspector-section")) {
      const sectionTitle = child.querySelector(":scope > .model3d-inspector-section-head span");
      if (sectionTitle instanceof HTMLElement) return String(sectionTitle.textContent || "").trim();
    }
    if (sidebarId === "model3d-sidebar-panel" && child.classList.contains("model3d-side-card")) {
      if (child.querySelector(":scope #model3d-variant-gallery")) return "Model Variants";
      if (child.querySelector(":scope #model3d-texture-gallery")) return "Texture Outputs";
      const cardTitle = child.querySelector(":scope > .model3d-side-card-head label, :scope > label, :scope .studio-status-caption, :scope .studio-status-head strong");
      if (cardTitle instanceof HTMLElement) return String(cardTitle.textContent || "").trim();
    }
    if (child.classList.contains("image-side-card")) {
      if (child.querySelector(":scope #image-variant-gallery")) return "Image variants";
      const cardTitle = child.querySelector(":scope > .image-side-card-head label, :scope > label");
      if (cardTitle instanceof HTMLElement) return String(cardTitle.textContent || "").trim();
    }
    const directLabel = child.querySelector(":scope > label");
    if (directLabel instanceof HTMLElement) return String(directLabel.textContent || "").trim();
    const directStrong = child.querySelector(":scope > strong");
    if (directStrong instanceof HTMLElement) return String(directStrong.textContent || "").trim();
    if (sidebarId === "ask-rod-sidebar-panel" && child.classList.contains("field")) {
      const askTitle = child.querySelector(":scope > label, :scope > strong, :scope .section-label");
      if (askTitle instanceof HTMLElement) return String(askTitle.textContent || "").trim();
    }
    if (sidebarId === "audio-sidebar-panel" && child.classList.contains("audio-preview-card")) return "Latest preview";
    if (sidebarId === "music-sidebar-panel" && child.classList.contains("music-side-card")) return "Latest preview";
    return "";
  }

  function shouldSkip(child) {
    if (!(child instanceof HTMLElement)) return true;
    if (child.classList.contains("model3d-gif-export-modal")) return true;
    if (child.classList.contains("studio-sidebar-preview-source-hidden")) return true;
    return child.id === "model3d-autorig-verification-card" && child.classList.contains("hidden");
  }

  function markRepeatedHeading(child) {
    if (!(child instanceof HTMLElement)) return;
    child.querySelectorAll(":scope > label, :scope > strong").forEach(node => {
      if (node instanceof HTMLElement) node.classList.add("studio-side-foldout-repeated-heading");
    });
  }

  // Titles are compared without case, so label copy can change case freely.
  function isInitiallyOpen(sidebarId, rawTitle) {
    const same = value => String(value || "").trim().toLowerCase() === String(rawTitle || "").trim().toLowerCase();
    const preferences = getPreferences();
    if (preferences.start === "closed") return false;
    if (preferences.start === "all") return true;
    const last = preferences.start === "last" ? readStored(openSectionsKey)[sidebarId] : null;
    return Array.isArray(last) ? last.some(same) : same(preferences.main[sidebarId]);
  }

  function syncLayout(sidebar) {
    if (!(sidebar instanceof HTMLElement)) return;
    const foldouts = Array.from(sidebar.querySelectorAll(":scope > .studio-side-foldout"));
    let lastExpandedIndex = -1;
    foldouts.forEach((foldout, index) => {
      if (foldout instanceof HTMLDetailsElement && foldout.open) lastExpandedIndex = index;
    });
    foldouts.forEach((foldout, index) => {
      const isOpen = foldout instanceof HTMLDetailsElement && foldout.open;
      const isBottomStack = lastExpandedIndex >= 0 && index > lastExpandedIndex && !isOpen;
      const previousFoldout = index > 0 ? foldouts[index - 1] : null;
      const isBottomStackStart = isBottomStack && !(previousFoldout instanceof HTMLElement && previousFoldout.classList.contains("is-bottom-stack"));
      foldout.classList.toggle("is-last-expanded", isOpen && index === lastExpandedIndex);
      foldout.classList.toggle("is-bottom-stack", isBottomStack);
      foldout.classList.toggle("is-bottom-stack-start", isBottomStackStart);
    });
  }

  function unwrap(sidebar) {
    if (!(sidebar instanceof HTMLElement)) return;
    Array.from(sidebar.querySelectorAll(":scope > .studio-side-foldout[data-sidebar-foldout-generated='true']")).forEach(foldout => {
      const content = foldout.querySelector(":scope > .studio-side-foldout-content");
      if (!(content instanceof HTMLElement)) return;
      Array.from(content.children).forEach(child => {
        if (child instanceof HTMLElement) delete child.dataset.sidebarFoldoutWrapped;
        sidebar.insertBefore(child, foldout);
      });
      foldout.remove();
    });
  }

  function wrap(sidebar) {
    if (!(sidebar instanceof HTMLElement)) return;
    const openStateByTitle = new Map(Array.from(sidebar.querySelectorAll(":scope > .studio-side-foldout")).map(foldout => {
      const title = String(foldout.querySelector(":scope > summary")?.textContent || "").trim();
      return [title, foldout instanceof HTMLDetailsElement && foldout.open];
    }).filter(entry => entry[0]));
    unwrap(sidebar);
    Array.from(sidebar.children).forEach(child => {
      if (!(child instanceof HTMLElement) || shouldSkip(child)) return;
      if (child.classList.contains("studio-side-foldout")) {
        if (child.dataset.sidebarFoldoutToggleBound !== "true") {
          child.dataset.sidebarFoldoutToggleBound = "true";
          const ownTitle = getFoldoutTitle(child);
          addIcon(child.querySelector(":scope > summary"), ownTitle);
          child.open = isInitiallyOpen(getSidebarId(sidebar), ownTitle);
          child.addEventListener("toggle", () => handleToggle(sidebar));
        }
        return;
      }
      const sidebarId = getSidebarId(sidebar);
      const title = getTitle(sidebarId, child);
      if (!title) return;
      markRepeatedHeading(child);
      child.dataset.sidebarFoldoutWrapped = "1";
      const foldout = document.createElement("details");
      foldout.className = "studio-side-foldout";
      foldout.dataset.sidebarFoldoutGenerated = "true";
      foldout.open = openStateByTitle.has(title) ? openStateByTitle.get(title) === true : isInitiallyOpen(sidebarId, title);
      const summary = document.createElement("summary");
      summary.textContent = title;
      addIcon(summary, title);
      const content = document.createElement("div");
      content.className = "studio-side-foldout-content";
      sidebar.insertBefore(foldout, child);
      content.appendChild(child);
      foldout.append(summary, content);
      foldout.addEventListener("toggle", () => handleToggle(sidebar));
    });
    // Status leads the list in every studio.
    const statusFoldout = Array.from(sidebar.querySelectorAll(":scope > .studio-side-foldout")).find(item => getFoldoutTitle(item) === "Status");
    if (statusFoldout && sidebar.querySelector(":scope > .studio-side-foldout") !== statusFoldout) sidebar.prepend(statusFoldout);
    sectionTitles.set(getSidebarId(sidebar), Array.from(sidebar.querySelectorAll(":scope > .studio-side-foldout")).map(getFoldoutTitle));
    applyMode(sidebar);
    syncLayout(sidebar);
  }

  function initialize() {
    input.setupSplitPanes();
    getTargets().forEach(wrap);
    syncSettings();
  }

  function scheduleRefresh() {
    if (refreshScheduled) return;
    refreshScheduled = true;
    requestAnimationFrame(() => {
      refreshScheduled = false;
      refreshRunning = true;
      try {
        initialize();
      } finally {
        refreshRunning = false;
      }
    });
  }

  function bindRefreshObserver() {
    if (observerBound || !document.body || typeof MutationObserver !== "function") return;
    observerBound = true;
    const sidebarSelector = "#ask-rod-sidebar-panel, #image-sidebar-panel, #audio-sidebar-panel, #music-sidebar-panel, #video-sidebar-panel, #model3d-sidebar-panel, [data-sidebar-split-main]";
    const touchesSidebar = node => node instanceof HTMLElement && (node.matches(sidebarSelector) || Boolean(node.querySelector(sidebarSelector)));
    const observer = new MutationObserver(mutations => {
      if (refreshRunning) return;
      const shouldRefresh = mutations.some(mutation => {
        if (mutation.type === "attributes") return mutation.target !== document.body && touchesSidebar(mutation.target);
        return Array.from(mutation.addedNodes).some(touchesSidebar);
      });
      if (shouldRefresh) scheduleRefresh();
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "data-studio-sidebar-relocated"] });
  }

  function start() {
    bindRefreshObserver();
    bindSettings();
    initialize();
    scheduleRefresh();
    [120, 420, 1000].forEach(delay => window.setTimeout(scheduleRefresh, delay));
  }

  return { getPreferences, getTitle, isInitiallyOpen, setPreferences, start, wrap };
}
