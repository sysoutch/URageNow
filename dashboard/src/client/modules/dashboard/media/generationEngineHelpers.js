// The engine choice (ComfyUI or A Real Generator) in Image Studio, 3D Studio
// and Settings > Setup > Generators. All three show the same saved settings.
function createDashboardGenerationEngineHelpers(input) {
  const { describeClientError, request, setOutput } = input;
  const generatorId = "a-real-generator";
  const statusKeys = { image: "imagegen", model3d: "model3d" };
  const pollMs = 1000;
  // Z-Image-Turbo draws at about a megapixel; the studio's own sizes are half as wide.
  const generatorPictureScale = 2;
  const uselessForGenerator = ["image-editor-steps", "image-editor-cfg", "imagegen-steps", "imagegen-cfg", "imagegen-negative-prompt"];
  const uselessTitle = "A Real Generator does not use this.";
  let status = null;
  let scaledPictureSize = "";

  const all = selector => [...document.querySelectorAll(selector)];
  const card = () => document.getElementById("a-real-generator-card");

  /** ComfyUI is the only engine for picture edits and MultiView. */
  function needsComfyUi(kind) {
    return kind === "image"
      ? document.getElementById("image-studio-card")?.classList.contains("image-studio-edit-mode") === true
      : document.getElementById("model3d-generate-workflow-select")?.value === "multiview";
  }

  /** The engine of the next job in a studio; undefined leaves the choice to the server. */
  function readEngine(kind) {
    if (needsComfyUi(kind)) return "comfyui";
    return status?.settings[kind + "Engine"];
  }

  function describeSetupProblem(kind) {
    if (!status.folder) return "A Real Generator was not found on this PC. Choose its folder in the settings.";
    if (!status[kind + "Ready"]) return "A Real Generator still needs its AI files. Open the app once to download them.";
    return "";
  }

  function describeEngine(kind) {
    if (kind === "model3d" && needsComfyUi(kind)) return "MultiView always runs in ComfyUI.";
    if (kind === "image") return "Always draws in 8 steps, so Steps, CFG and Avoid have no effect.";
    const remote = document.getElementById("model3d-generation-target")?.value === "remote";
    return [
      status.settings.versions > 1 ? "Keeps the version whose colours are closest to the picture." : "",
      remote ? "Runs on this PC, not on the remote worker." : ""
    ].filter(Boolean).join(" ");
  }

  function renderStudioField(kind) {
    const field = document.querySelector('[data-generation-engine-field="' + kind + '"]');
    if (!field) return;
    const comfyUiOnly = needsComfyUi(kind);
    const chosen = status.settings[kind + "Engine"] === generatorId;
    const active = chosen && !comfyUiOnly;
    field.hidden = kind === "image" && comfyUiOnly;
    const select = field.querySelector("select[data-generation-engine]");
    select.disabled = comfyUiOnly;
    if (comfyUiOnly) select.value = "comfyui";
    field.querySelector("[data-generation-engine-options]").hidden = !active;
    const problem = active ? describeSetupProblem(kind) : "";
    const hint = field.querySelector("[data-generation-engine-hint]");
    hint.textContent = problem || (chosen ? describeEngine(kind) : "");
    hint.hidden = !hint.textContent;
    hint.classList.toggle("is-problem", Boolean(problem));
  }

  function renderPictureControls() {
    const useless = readEngine("image") === generatorId;
    for (const id of uselessForGenerator) {
      const node = document.getElementById(id);
      if (!node) continue;
      node.disabled = useless;
      if (useless) node.title = uselessTitle;
      else if (node.title === uselessTitle) node.removeAttribute("title");
    }
    syncPictureSize(status.settings.imageEngine === generatorId);
  }

  /** Doubles a small standard size for the generator, and takes that back for ComfyUI. */
  function syncPictureSize(enlarge) {
    const select = document.getElementById("image-editor-resolution-select");
    const size = [document.getElementById("imagegen-width"), document.getElementById("imagegen-height")].map(node => Number(node?.value));
    if (!select || enlarge === Boolean(scaledPictureSize)) return;
    const factor = enlarge ? generatorPictureScale : 1 / generatorPictureScale;
    const next = size.map(side => side * factor).join("x");
    const untouched = enlarge || size.join("x") === scaledPictureSize;
    scaledPictureSize = enlarge ? next : "";
    if (!untouched || ![...select.options].some(option => option.value === next)) return;
    select.value = next;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function renderCard() {
    const node = card();
    if (!node) return;
    const ready = status.imageReady && status.model3dReady;
    const state = node.querySelector("[data-generator-state]");
    state.textContent = ready ? "Ready" : status.folder ? "AI files missing" : "Not found";
    state.classList.toggle("is-running", ready);
    state.classList.toggle("is-starting", Boolean(status.folder) && !ready);
    const folder = node.querySelector('[data-generator-setting="folder"]');
    folder.placeholder = !status.settings.folder && status.folder ? status.folder : "Found on its own when left empty";
    node.querySelector("[data-generator-open]").disabled = !status.canOpenApp;
    const missing = [...new Set([...status.missing.image, ...status.missing.model3d])];
    showMessage(!status.folder
      ? "A Real Generator was not found on this PC. Choose its folder with Browse."
      : missing.length > 0
        ? "Open the app once to download what is missing: " + missing.slice(0, 4).join(", ") + (missing.length > 4 ? " and more." : ".")
        : "");
  }

  function showMessage(text) {
    const message = card()?.querySelector("[data-generator-message]");
    if (message) message.textContent = text;
  }

  function render() {
    if (!status) return;
    for (const control of all("[data-generator-setting]")) {
      // A field that is being typed in keeps what is typed.
      if (control === document.activeElement && control.matches("input:not([type=checkbox])")) continue;
      const value = status.settings[control.dataset.generatorSetting];
      if (control.type === "checkbox") control.checked = value === true;
      else control.value = String(value ?? "");
    }
    for (const select of all("select[data-generation-engine]")) {
      select.value = status.settings[select.dataset.generationEngine + "Engine"];
    }
    renderStudioField("image");
    renderStudioField("model3d");
    renderPictureControls();
    renderCard();
  }

  async function load(searchAgain) {
    status = await request("/api/a-real-generator" + (searchAgain ? "?search=again" : ""));
    render();
  }

  function report(error, fallback) {
    const text = describeClientError(error, fallback);
    render();
    showMessage(text);
    setOutput(text);
  }

  async function save(changes) {
    try {
      status = await request("/api/a-real-generator", changes);
      render();
    } catch (error) {
      report(error, "Failed to save the A Real Generator settings.");
    }
  }

  function openSettings() {
    document.getElementById("rail-settings-button")?.click();
    document.querySelector('[data-settings-tab="setup"]')?.click();
    document.querySelector('[data-settings-subtab="generators"]')?.click();
    // Beside ComfyUI the card is in view from the top; below it, on a narrow window, scroll to it.
    const panel = card()?.closest("[data-settings-subpanel]");
    if (!panel) return;
    panel.scrollTop = 0;
    if (card().getBoundingClientRect().top > panel.getBoundingClientRect().top + panel.clientHeight / 2) card().scrollIntoView({ block: "start" });
  }

  function bind() {
    for (const control of all("[data-generator-setting]")) {
      control.addEventListener("change", () => {
        const value = control.type === "checkbox" ? control.checked : control.value.trim();
        // The saved value comes back within its limits, also into this field.
        void save({ [control.dataset.generatorSetting]: value }).then(() => {
          if (control.type === "number" && status) control.value = String(status.settings[control.dataset.generatorSetting]);
        });
      });
    }
    for (const select of all("select[data-generation-engine]")) {
      select.addEventListener("change", () => void save({ [select.dataset.generationEngine + "Engine"]: select.value }));
    }
    for (const button of all("[data-generation-engine-settings]")) button.addEventListener("click", openSettings);
    document.getElementById("model3d-generation-target")?.addEventListener("change", render);
    card()?.querySelector("[data-generator-browse]").addEventListener("click", () => void request("/api/a-real-generator/browse", {})
      .then(result => result.canceled ? undefined : save({ folder: result.folder }))
      .catch(error => report(error, "Failed to open the folder picker.")));
    card()?.querySelector("[data-generator-open]").addEventListener("click", () => void request("/api/a-real-generator/open", {})
      .then(() => showMessage("A Real Generator is opening."))
      .catch(error => report(error, "A Real Generator could not start.")));
    card()?.querySelector("[data-generator-search]").addEventListener("click", () => void load(true)
      .catch(error => report(error, "Failed to look for A Real Generator.")));
    void load(false).catch(() => {});
  }

  /** Shows the generator's step and share after `label` until the returned function is called. */
  function followProgress(kind, label, setStatus) {
    if (readEngine(kind) !== generatorId) return () => {};
    const copy = kind === "image" ? document.querySelector("#image-generation-placeholder .image-generation-placeholder-copy span") : null;
    const copyText = copy?.textContent;
    let stopped = false;
    let timer = 0;
    const poll = async () => {
      const result = await request("/api/a-real-generator/activity").catch(() => null);
      if (stopped) return;
      const activity = result?.activity;
      // "Stopping..." stays until the job has ended.
      if (activity && !getStudioStatusCurrentText(statusKeys[kind]).startsWith("Stopping")) {
        const mine = activity.kind === kind;
        const percent = Math.round(activity.share * 100) + "%";
        setStatus(label + ": " + (mine ? activity.step.charAt(0).toLowerCase() + activity.step.slice(1) + ", " + percent : "waiting for another job to finish"));
        if (copy) copy.textContent = mine ? activity.step + ", " + percent : "Waiting for another job to finish";
      }
      timer = window.setTimeout(poll, pollMs);
    };
    timer = window.setTimeout(poll, pollMs);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      if (copy) copy.textContent = copyText;
    };
  }

  return {
    bind,
    followProgress,
    pictureScale: () => readEngine("image") === generatorId ? generatorPictureScale : 1,
    readEngine,
    refresh: render
  };
}
