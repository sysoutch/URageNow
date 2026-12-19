// Tools share a stylesheet that pins the page to the window height and hides the rest. The dashboard used to move
// their side panels out and unlock the page; it no longer does, so every framed tool page gets its scrolling back here.
// Doing it from the dashboard also covers tool catalogs that were downloaded before the shared stylesheet was fixed.
(function bindToolFrameScroll() {
  if (typeof document === "undefined" || !document.documentElement || document.documentElement.dataset.toolFrameScrollBound === "true") return;
  document.documentElement.dataset.toolFrameScrollBound = "true";

  const styleId = "urage-dashboard-tool-scroll";
  const pinned = "body[data-dashboard-theme]:not([data-dashboard-scroll-document]):not([data-dashboard-fixed-page])";
  const css = [
    `html[data-dashboard-theme]:has(> ${pinned}) { height: 100% !important; overflow: hidden !important; }`,
    `html > ${pinned} { height: 100vh !important; max-height: 100vh !important; overflow: auto !important; }`,
    // "contain" swallows the wheel over a panel that has nothing to scroll itself, so the page would not move.
    `html > ${pinned} * { overscroll-behavior: auto !important; }`
  ].join("\n");

  // Centred content that is taller than the window would lose its top: it starts above the scroll area.
  function keepTopReachable(body) {
    const style = body.ownerDocument.defaultView.getComputedStyle(body);
    if (!/flex|grid/.test(style.display)) return;
    if (style.alignItems === "center") body.style.setProperty("align-items", "safe center");
    if (style.justifyContent === "center") body.style.setProperty("justify-content", "safe center");
  }

  function unlock(frame) {
    try {
      const doc = frame.contentDocument;
      if (!doc?.body || !doc.head || !/^\/tools\//.test(doc.location.pathname) || doc.getElementById(styleId)) return;
      const style = doc.createElement("style");
      style.id = styleId;
      style.textContent = css;
      doc.head.appendChild(style);
      keepTopReachable(doc.body);
    } catch {
      // A tool on another origin keeps its own scrolling.
    }
  }

  // "load" does not bubble, but it can be captured, so frames that are added later are covered too.
  document.addEventListener("load", event => {
    if (event.target instanceof HTMLIFrameElement) unlock(event.target);
  }, true);
  document.querySelectorAll("iframe").forEach(unlock);
})();
