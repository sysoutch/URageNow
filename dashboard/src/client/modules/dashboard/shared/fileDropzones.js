// One upload area for every single-file input in the studios. Markup only
// needs <input type="file" data-file-drop="Title" data-file-drop-hint="...">;
// the input keeps its id, files and change events, so callers stay the same.
(function bindDashboardFileDropzones() {
  if (typeof document === "undefined" || !document.body || document.body.dataset.fileDropBound === "true") return;
  document.body.dataset.fileDropBound = "true";

  function formatSize(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) return "";
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + " KB";
    return (bytes / 1024 / 1024).toFixed(1) + " MB";
  }

  // Same rules as the browser's picker, which dropped files skip.
  function accepts(input, file) {
    const rules = String(input.accept || "").split(",").map(rule => rule.trim().toLowerCase()).filter(Boolean);
    const type = String(file.type || "").toLowerCase();
    const name = String(file.name || "").toLowerCase();
    return !rules.length || rules.some(rule => rule.startsWith(".")
      ? name.endsWith(rule)
      : rule.endsWith("/*") ? type.startsWith(rule.slice(0, -1)) : type === rule);
  }

  function enhance(input) {
    const isImage = String(input.accept || "").includes("image");
    const icon = '<i class="bi bi-' + (isImage ? "image" : "file-earmark-music") + '" aria-hidden="true"></i>';
    const hint = input.dataset.fileDropHint || "";
    const root = document.createElement("div");
    root.className = "file-drop";
    root.innerHTML = '<button class="file-drop-zone" type="button"><img class="file-drop-preview" alt="" hidden>'
      + '<span class="file-drop-empty">' + icon + "<strong></strong><small></small></span></button>"
      + '<div class="file-drop-file" hidden>' + icon + '<span class="file-drop-name"></span><span class="file-drop-size"></span>'
      + '<button class="file-drop-remove" type="button" title="Remove file" aria-label="Remove file"><i class="bi bi-x-lg" aria-hidden="true"></i></button></div>';
    const zone = root.querySelector(".file-drop-zone");
    const preview = root.querySelector(".file-drop-preview");
    const title = root.querySelector("strong");
    const subtitle = root.querySelector("small");
    const row = root.querySelector(".file-drop-file");
    const name = root.querySelector(".file-drop-name");
    let previewUrl = "";

    function render() {
      const file = input.files?.[0] || null;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = file && isImage ? URL.createObjectURL(file) : "";
      root.classList.toggle("has-file", Boolean(file));
      root.classList.toggle("has-preview", Boolean(previewUrl));
      preview.hidden = !previewUrl;
      if (previewUrl) preview.src = previewUrl;
      else preview.removeAttribute("src");
      row.hidden = !file;
      title.textContent = file ? "Choose another file" : input.dataset.fileDrop;
      subtitle.textContent = hint;
      zone.title = file ? "Choose another file" : "";
      zone.setAttribute("aria-label", title.textContent);
      name.textContent = file?.name || "";
      name.title = file?.name || "";
      root.querySelector(".file-drop-size").textContent = file ? formatSize(file.size) : "";
    }

    function setFiles(files) {
      const transfer = new DataTransfer();
      files.forEach(file => transfer.items.add(file));
      input.files = transfer.files;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }

    zone.addEventListener("click", () => input.click());
    root.querySelector(".file-drop-remove").addEventListener("click", () => {
      setFiles([]);
      zone.focus();
    });
    ["dragenter", "dragover"].forEach(type => root.addEventListener(type, event => {
      event.preventDefault();
      root.classList.add("is-dragging");
    }));
    root.addEventListener("dragleave", event => {
      if (!root.contains(event.relatedTarget)) root.classList.remove("is-dragging");
    });
    root.addEventListener("drop", event => {
      event.preventDefault();
      event.stopPropagation();
      root.classList.remove("is-dragging");
      const dropped = Array.from(event.dataTransfer?.files || []);
      const file = dropped.find(entry => accepts(input, entry));
      if (file) setFiles([file]);
      else if (dropped.length) subtitle.textContent = "That file type does not work here. " + hint;
    });
    input.addEventListener("change", render);
    input.hidden = true;
    input.after(root);
    render();
  }

  document.querySelectorAll('input[type="file"][data-file-drop]').forEach(enhance);

  // A file dropped next to a drop area would otherwise open in place of the app.
  ["dragover", "drop"].forEach(type => window.addEventListener(type, event => {
    if (event.defaultPrevented || !Array.from(event.dataTransfer?.types || []).includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "none";
  }));
})();
