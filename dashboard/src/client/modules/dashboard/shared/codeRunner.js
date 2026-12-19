// "Run" and "Open in browser" for code blocks that a browser can execute
// (HTML, SVG, JavaScript). The code comes from a model, so it runs in a
// sandboxed frame without access to the dashboard, its session or its API.
(function bindDashboardCodeRunner() {
  if (typeof document === "undefined" || !document.body || document.body.dataset.codeRunnerBound === "true") return;
  document.body.dataset.codeRunnerBound = "true";
  const sandbox = "allow-scripts allow-pointer-lock allow-downloads";
  const levels = ["log", "info", "warn", "error", "debug"];
  const maxConsoleLines = 300;
  let dialog = null;
  let current = null;

  // Plain http (the local dashboard and other local services) is blocked;
  // https stays open because pages often load libraries from a CDN.
  const policy = '<meta http-equiv="Content-Security-Policy" content="default-src https: data: blob: \'unsafe-inline\' \'unsafe-eval\'; form-action \'none\'">';

  // Runs inside the frame, before the code: sends console output to the dialog.
  function frameBridge() {
    const describe = value => {
      if (value instanceof Error) return value.stack || value.message;
      if (typeof value === "string") return value;
      try { return JSON.stringify(value, null, 2) ?? String(value); } catch { return String(value); }
    };
    const send = (level, values) => window.parent.postMessage({ codeRunner: true, level, text: values.map(describe).join(" ") }, "*");
    ["log", "info", "warn", "error", "debug"].forEach(level => {
      const original = console[level];
      console[level] = (...values) => { send(level, values); original.apply(console, values); };
    });
    window.addEventListener("error", event => send("error", [event.message || "A file could not be loaded: " + (event.target?.src || event.target?.href || "unknown")]), true);
    window.addEventListener("unhandledrejection", event => send("error", [event.reason]));
    window.alert = value => send("info", [value]);
    window.confirm = value => { send("info", [value]); return true; };
    window.prompt = (value, fallback) => { send("info", [value]); return fallback ?? null; };
    // A plain script that draws something gets its page shown.
    new MutationObserver((_, observer) => {
      if (!document.body?.querySelector(":scope > :not(script)")) return;
      observer.disconnect();
      window.parent.postMessage({ codeRunner: true, page: true }, "*");
    }).observe(document, { childList: true, subtree: true });
  }

  // A sandboxed page may not use browser storage, and many small games save
  // their score there. This keeps it for as long as the page is open.
  function storageFallback() {
    ["localStorage", "sessionStorage"].forEach(name => {
      try { void window[name].length; } catch {
        const values = new Map();
        Object.defineProperty(window, name, { value: {
          getItem: key => values.has(String(key)) ? values.get(String(key)) : null,
          setItem: (key, value) => { values.set(String(key), String(value)); },
          removeItem: key => { values.delete(String(key)); },
          clear: () => values.clear(),
          key: index => [...values.keys()][index] ?? null,
          get length() { return values.size; }
        } });
      }
    });
  }

  // A plain script has no page of its own: in the browser its output is
  // written into the page, where nobody opens the developer tools.
  function pageConsole() {
    const add = (color, values) => {
      const line = document.createElement("pre");
      line.style.cssText = "margin:0 0 6px;white-space:pre-wrap;color:" + color;
      line.textContent = values.map(value => {
        if (value instanceof Error) return value.stack || value.message;
        if (typeof value === "string") return value;
        try { return JSON.stringify(value, null, 2) ?? String(value); } catch { return String(value); }
      }).join(" ");
      document.body.append(line);
    };
    [["log", "#e8e8ea"], ["info", "#e8e8ea"], ["warn", "#f0c060"], ["error", "#ff8a80"]].forEach(([level, color]) => {
      const original = console[level];
      console[level] = (...values) => { add(color, values); original.apply(console, values); };
    });
    window.addEventListener("error", event => add("#ff8a80", [event.message]));
    window.addEventListener("unhandledrejection", event => add("#ff8a80", [event.reason]));
  }

  const script = source => "<script>(" + source.toString() + ")();</" + "script>";

  function buildPage(code, language, head) {
    const start = title => '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>' + title + "</title>" + head;
    if (language === "js") {
      const type = /^\s*(import\s|export\s)|\bawait\b/m.test(code) ? ' type="module"' : "";
      return start("JavaScript")
        + '</head><body style="margin:0;padding:16px;background:#141518;color:#e8e8ea;font:13px/1.5 JetBrains Mono,ui-monospace,Consolas,monospace">'
        + "<script" + type + ">\n" + code.replace(/<\/script/gi, "<\\/script") + "\n</" + "script></body></html>";
    }
    if (language === "svg") {
      return start("SVG")
        + "<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#fff}svg{max-width:100vw;max-height:100vh}</style></head><body>"
        + code.replace(/<\?xml[^>]*\?>|<!doctype svg[^>]*>/gi, "") + "</body></html>";
    }
    if (!/<!doctype|<html[\s>]/i.test(code)) return start("Page") + "</head><body>" + code + "</body></html>";
    // The helper has to run before any script of the page.
    const anchor = /<head(\s[^>]*)?>/i.exec(code) || /<html(\s[^>]*)?>/i.exec(code) || /<!doctype[^>]*>/i.exec(code);
    const at = anchor ? anchor.index + anchor[0].length : 0;
    return code.slice(0, at) + head + code.slice(at);
  }

  function readBlock(button) {
    const block = button.closest(".markdown-code-block");
    const code = String(block?.querySelector("pre")?.textContent || "");
    const isSvg = /^\s*(<\?xml[^>]*\?>\s*)?(<!doctype svg[^>]*>\s*)?<(?:svg)[\s>]/i.test(code);
    return { code, language: isSvg ? "svg" : block?.dataset.language || "html" };
  }

  function addConsoleLine(level, text) {
    const list = dialog.querySelector(".code-runner-lines");
    const line = document.createElement("div");
    line.className = "code-runner-line is-" + level;
    line.textContent = text;
    const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 24;
    list.append(line);
    while (list.childElementCount > maxConsoleLines) list.firstElementChild.remove();
    dialog.querySelector(".code-runner-console").hidden = false;
    if (atEnd) list.scrollTop = list.scrollHeight;
  }

  function restart() {
    const isScript = current.language === "js";
    dialog.querySelector(".code-runner-lines").replaceChildren();
    dialog.querySelector(".code-runner-console").hidden = !isScript;
    dialog.classList.toggle("is-script", isScript);
    dialog.classList.remove("has-page");
    const frame = document.createElement("iframe");
    frame.title = "Running code";
    frame.setAttribute("sandbox", sandbox);
    frame.allow = "autoplay; fullscreen; gamepad";
    frame.srcdoc = buildPage(current.code, current.language, policy + script(storageFallback) + script(frameBridge));
    // Games read the keyboard, so a page gets the focus right away. Scripts
    // and drawings leave it here, where Escape closes the window.
    if (current.language === "html") frame.addEventListener("load", () => frame.focus());
    dialog.querySelector(".code-runner-stage").replaceChildren(frame);
  }

  function createDialog() {
    dialog = document.createElement("dialog");
    dialog.className = "code-runner";
    dialog.setAttribute("aria-label", "Run code");
    dialog.innerHTML = '<header class="code-runner-head"><i class="bi bi-play-circle" aria-hidden="true"></i><strong></strong>'
      + '<button class="code-action-button" type="button" data-code-runner="restart"><i class="bi bi-arrow-clockwise" aria-hidden="true"></i><span>Restart</span></button>'
      + '<button class="code-action-button" type="button" data-code-runner="browser"><i class="bi bi-box-arrow-up-right" aria-hidden="true"></i><span>Open in browser</span></button>'
      + '<button class="code-action-button" type="button" data-code-runner="close" title="Close" aria-label="Close"><i class="bi bi-x-lg" aria-hidden="true"></i></button></header>'
      + '<div class="code-runner-stage"></div>'
      + '<section class="code-runner-console" aria-label="Console" hidden><div class="code-runner-console-head">Console</div><div class="code-runner-lines" role="log"></div></section>';
    document.body.append(dialog);
    dialog.addEventListener("click", event => {
      const button = event.target.closest("[data-code-runner]");
      if (button?.dataset.codeRunner === "restart") restart();
      else if (button?.dataset.codeRunner === "browser") void openInBrowser(button, current);
      else if (button || event.target === dialog) dialog.close();
    });
    // Removing the frame stops its timers, sound and animation.
    dialog.addEventListener("close", () => dialog.querySelector(".code-runner-stage").replaceChildren());
    window.addEventListener("message", event => {
      const frame = dialog.querySelector("iframe");
      if (!frame || event.source !== frame.contentWindow || event.data?.codeRunner !== true) return;
      if (event.data.page === true) {
        dialog.classList.add("has-page");
        return;
      }
      addConsoleLine(levels.includes(event.data.level) ? event.data.level : "log", String(event.data.text ?? "").slice(0, 4000));
    });
  }

  function run(source) {
    if (!dialog) createDialog();
    current = source;
    dialog.querySelector("strong").textContent = { js: "JavaScript", svg: "SVG" }[source.language] || "HTML";
    dialog.showModal();
    restart();
  }

  // The Bots page is a frame inside the desktop window.
  function isDesktopApp() {
    try {
      return window.top.document.body.classList.contains("tauri-desktop-shell");
    } catch {
      return false;
    }
  }

  async function openInBrowser(button, source) {
    const output = source.language === "js" ? script(pageConsole) : "";
    try {
      if (isDesktopApp()) {
        const response = await fetch("/api/code-preview/open", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ html: buildPage(source.code, source.language, output) })
        });
        if (!response.ok) throw new Error((await response.json().catch(() => null))?.error);
        return;
      }
      // A blob page shares this site's origin, so the code stays in a
      // sandboxed frame there as well.
      const frame = document.createElement("iframe");
      frame.setAttribute("sandbox", sandbox + " allow-modals");
      frame.setAttribute("srcdoc", buildPage(source.code, source.language, policy + script(storageFallback) + output));
      frame.style.cssText = "position:fixed;inset:0;width:100%;height:100%;border:0";
      const shell = '<!doctype html><meta charset="utf-8"><title>Code preview</title><body style="margin:0">' + frame.outerHTML + "</body>";
      window.open(URL.createObjectURL(new Blob([shell], { type: "text/html" })), "_blank", "noopener");
    } catch (error) {
      const label = button.querySelector("span");
      label.textContent = "Could not open";
      button.title = error?.message || "The browser could not be opened.";
      window.setTimeout(() => {
        label.textContent = "Open in browser";
        button.title = "Open in your browser";
      }, 2400);
    }
  }

  document.addEventListener("click", event => {
    const button = event.target instanceof Element ? event.target.closest(".markdown-code-header [data-code-action]") : null;
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    const source = readBlock(button);
    if (button.dataset.codeAction === "run") run(source);
    else void openInBrowser(button, source);
  }, true);
})();
