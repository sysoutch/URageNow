(() => {
  const frame = document.getElementById("bots-dashboard-frame");
  if (!frame) return;

  const mount = () => {
    if (!frame.src) frame.src = frame.dataset.src || "/bots-dashboard";
  };
  let pendingSelection = null;
  const deliverSelection = () => {
    if (pendingSelection) frame.contentWindow?.postMessage(pendingSelection, window.location.origin);
  };
  const selectBot = (messenger, view = "dashboard") => {
    pendingSelection = {type: "urage:select-bot", messenger, view};
    mount();
    deliverSelection();
  };
  frame.addEventListener("load", deliverSelection);
  frame.addEventListener("urage:open-bot-view", event => selectBot(event.detail.messenger, event.detail.view));
  const dashboardPanel = frame.closest("[data-view-panel='dashboard']");
  const sync = () => {
    if (dashboardPanel?.classList.contains("active") || document.body.classList.contains("view-dashboard-active")) mount();
  };
  document.addEventListener("click", event => {
    const target = event.target instanceof Element ? event.target.closest("[data-rail-category='bots'], [data-view='dashboard']") : null;
    if (target) mount();
    const messengerButton = event.target instanceof Element ? event.target.closest("[data-messenger]") : null;
    if (messengerButton) selectBot(messengerButton.getAttribute("data-messenger") || "discord");
  });
  new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  sync();
})();
