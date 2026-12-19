// Copy buttons for every text block. Code blocks carry their own button in
// the header; other blocks (logs, commands, previews) share one that floats
// in the top right corner of the block under the pointer.
(function bindDashboardTextBlockCopy() {
  if (typeof document === "undefined" || !document.body || document.body.dataset.textCopyBound === "true") return;
  document.body.dataset.textCopyBound = "true";
  const blockSelector = "pre, .bots-result";
  const placeholder = /^(no|select|choose|waiting|detect)\b[^\n]*\.$/i;
  let floating = null;
  let block = null;

  async function writeText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.cssText = "position:fixed;opacity:0";
      document.body.append(area);
      area.select();
      const copied = document.execCommand("copy");
      area.remove();
      return copied;
    }
  }

  function showResult(button, copied) {
    const icon = button.querySelector("i");
    const label = button.querySelector("span");
    icon.className = "bi bi-" + (copied ? "check2" : "exclamation-triangle");
    label.textContent = copied ? "Copied" : "Copy failed";
    button.classList.add("is-done");
    window.clearTimeout(Number(button.dataset.resetTimer));
    button.dataset.resetTimer = String(window.setTimeout(() => {
      icon.className = "bi bi-clipboard";
      label.textContent = "Copy";
      button.classList.remove("is-done");
    }, 1600));
  }

  function hide() {
    block = null;
    if (floating) floating.hidden = true;
  }

  function findScroller(element) {
    for (let node = element; node && node !== document.body; node = node.parentElement) {
      if (/auto|scroll/.test(getComputedStyle(node).overflowY) && node.scrollHeight > node.clientHeight) return node;
    }
    return null;
  }

  function place() {
    floating.hidden = false;
    const area = block.getBoundingClientRect();
    floating.style.left = "0px";
    floating.style.top = "0px";
    // A transformed dialog moves the origin of fixed elements.
    const origin = floating.getBoundingClientRect();
    floating.style.left = Math.round(area.left + block.clientWidth - origin.width - 6 - origin.left) + "px";
    // Follow the visible top edge while a long block scrolls.
    const scroller = findScroller(block.parentElement);
    const visible = scroller ? scroller.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
    const top = Math.max(area.top, visible.top, 0) + 6;
    floating.hidden = top + origin.height > Math.min(area.bottom, visible.bottom);
    floating.style.top = Math.round(top - origin.top) + "px";
  }

  function show(next) {
    if (!floating) {
      floating = document.createElement("button");
      floating.type = "button";
      floating.className = "text-copy-button is-floating";
      floating.title = "Copy text";
      floating.innerHTML = '<i class="bi bi-clipboard" aria-hidden="true"></i><span>Copy</span>';
    }
    block = next;
    (block.closest("dialog[open]") || document.body).append(floating);
    place();
  }

  document.addEventListener("pointerover", event => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target || target.closest(".text-copy-button.is-floating")) return;
    const next = target.closest(blockSelector);
    if (next === block) return;
    const text = String(next?.textContent || "").trim();
    if (!next || next.closest(".markdown-code-block") || !text || placeholder.test(text)) hide();
    else show(next);
  });
  document.addEventListener("scroll", () => {
    if (!block) return;
    if (block.isConnected) place();
    else hide();
  }, true);
  window.addEventListener("resize", hide);

  document.addEventListener("click", event => {
    const button = event.target instanceof Element ? event.target.closest(".text-copy-button") : null;
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    const source = button === floating ? block : button.closest(".markdown-code-block")?.querySelector("pre");
    if (!source) return;
    void writeText(String(source.textContent || "").replace(/\n$/, "")).then(copied => showResult(button, copied));
  }, true);
})();
