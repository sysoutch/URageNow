(() => {
  const names = { discord: "Discord", telegram: "Telegram", matrix: "Matrix", whatsapp: "WhatsApp" };
  const subtitles = {
    discord: "Servers, channels and bot runtime",
    telegram: "Chats and bot runtime",
    matrix: "Rooms and bot runtime",
    whatsapp: "Phone messaging runtime"
  };
  // Matrix ships only a wide black wordmark; the header uses the rail's square mark.
  const matrixMark = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#ffffff" d="M4 4h3v2H6v12h1v2H4V4Zm16 0v16h-3v-2h1V6h-1V4h3Zm-11 4h2l1 2 1-2h2v8h-2v-4l-1 2-1-2v4H9V8Z"/></svg>');
  const logoFor = messenger => messenger === "matrix" ? matrixMark : `/assets/messengers/${messenger}/logo.svg`;
  const statusLabels = { running: "Running", starting: "Starting", stopping: "Stopping", stopped: "Stopped", error: "Error" };
  const byId = id => document.getElementById(id);
  const state = { messenger: "discord", view: "dashboard", activityScope: "messenger", snapshot: { runtimes: [], events: [] }, guilds: [], discordSelection: null, guildRetries: 0 };
  const notice = message => { byId("bots-notice").textContent = message; };
  // The notice is a toast shared by every script here: it leaves by itself.
  let noticeTimer = 0;
  new MutationObserver(() => {
    window.clearTimeout(noticeTimer);
    if (byId("bots-notice").textContent) noticeTimer = window.setTimeout(() => notice(""), 7000);
  }).observe(byId("bots-notice"), { childList: true });

  async function api(path, body) {
    const response = await fetch(path, body === undefined ? undefined : {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
    return data;
  }
  async function run(callback) {
    notice("");
    try { await callback(); } catch (error) { notice(error instanceof Error ? error.message : "Request failed."); }
  }
  function showView(requested) {
    // Discord renders its chat in the "messaging" panel; the other messengers
    // share the "messenger" panel. Both tab buttons must land on the right one.
    const view = requested === "messaging" || requested === "messenger"
      ? (state.messenger === "discord" ? "messaging" : "messenger")
      : requested;
    state.view = view;
    document.querySelectorAll("[data-view-panel]").forEach(panel => panel.classList.toggle("active", panel.dataset.viewPanel === view));
    document.querySelectorAll(".messenger-dashboard-view [data-view]").forEach(button => button.classList.toggle("active", button.dataset.view === view));
    document.querySelectorAll("[data-bots-view]").forEach(button => button.classList.toggle("active", button.dataset.botsView === view));
  }
  function renderEventItem(event, className, showMessenger = false) {
    const item = document.createElement(className === "bots-activity-item" ? "li" : "div");
    item.className = `${className} is-${event.level === "error" ? "error" : "info"}`;
    const time = document.createElement("time");
    time.dateTime = event.createdAt;
    const when = new Date(event.createdAt);
    time.textContent = Number.isNaN(when.getTime()) ? "" : when.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
    const icon = document.createElement("i");
    icon.className = "bi " + (event.level === "error" ? "bi-exclamation-triangle" : /stop/i.test(event.message) ? "bi-stop-circle" : /start/i.test(event.message) ? "bi-play-circle" : "bi-info-circle");
    icon.setAttribute("aria-hidden", "true");
    const message = document.createElement("span");
    message.className = "bots-event-message";
    message.textContent = event.message;
    item.append(icon, time);
    if (showMessenger) {
      const tag = document.createElement("span");
      tag.className = "bots-event-messenger";
      tag.textContent = names[event.messenger] || event.messenger;
      item.append(tag);
    }
    item.append(message);
    return item;
  }
  function renderActivity() {
    const all = state.activityScope === "all";
    const events = state.snapshot.events
      .filter(event => all || event.messenger === state.messenger)
      .slice(-100)
      .reverse();
    byId("bots-activity-list").replaceChildren(...events.map(event => renderEventItem(event, "bots-activity-item", all)));
    byId("bots-activity-empty").hidden = events.length > 0;
    byId("bots-activity-subtitle").textContent = all
      ? "Starts, stops, connection changes and errors for every messenger."
      : `Starts, stops, connection changes and errors for ${names[state.messenger]}.`;
  }
  function setMessenger(messenger) {
    state.messenger = messenger;
    document.body.className = `messenger-${messenger} view-dashboard-active`;
    document.querySelectorAll("[data-bot]").forEach(button => button.classList.toggle("active", button.dataset.bot === messenger));
    document.querySelectorAll("[data-messenger-panel]").forEach(panel => panel.classList.toggle("active", panel.dataset.messengerPanel === messenger));
    document.querySelectorAll("[data-discord-only]").forEach(element => { element.hidden = messenger !== "discord"; });
    document.querySelectorAll("[data-non-discord-only]").forEach(element => { element.hidden = messenger === "discord"; });
    byId("bots-host-title").textContent = names[messenger];
    byId("bots-host-subtitle").textContent = subtitles[messenger];
    byId("bots-host-logo").src = logoFor(messenger);
    byId("messenger-dashboard-title").textContent = names[messenger];
    byId("messenger-dashboard-icon-badge").textContent = names[messenger][0];
    byId("messenger-dashboard-subtitle").textContent = `Manage your ${names[messenger]} bot and messages.`;
    byId("messenger-active-chip").textContent = names[messenger];
    const nouns = messenger === "discord" ? ["Servers", "Members", "Channels"]
      : messenger === "telegram" ? ["Chats", "Contacts", "Updates"]
      : messenger === "matrix" ? ["Rooms", "Members", "Events"]
      : ["Recipients", "Contacts", "Messages"];
    byId("messenger-dashboard-space-label").textContent = nouns[0];
    byId("messenger-dashboard-member-label").textContent = nouns[1];
    byId("messenger-dashboard-channel-label").textContent = nouns[2];
    byId("messenger-dashboard-space-title").textContent = `${nouns[0].replace(/s$/, "")} info`;
    byId("messenger-dashboard-server-name-label").textContent = `${nouns[0].replace(/s$/, "")} name`;
    byId("messenger-dashboard-server-id-label").textContent = `${nouns[0].replace(/s$/, "")} ID`;
    byId("messenger-dashboard-server-members-label").textContent = nouns[1];
    byId("messenger-dashboard-space-subtitle").textContent = messenger === "discord"
      ? "Servers the bot has joined" : "Counted while the bot runs";
    byId("messenger-dashboard-member-subtitle").textContent = "Counted while the bot runs";
    byId("messenger-dashboard-channel-subtitle").textContent = "Counted while the bot runs";
    showView("dashboard");
    renderSnapshot();
  }
  function renderSnapshot() {
    const runtime = state.snapshot.runtimes.find(item => item.messenger === state.messenger);
    const status = runtime?.status || "stopped";
    const runtimeState = byId("messenger-dashboard-runtime-state");
    runtimeState.textContent = status;
    runtimeState.className = `messenger-dashboard-runtime-state is-${status}`;
    byId("messenger-dashboard-runtime-meta").textContent = runtime?.message || "Runtime is not connected.";
    byId("messenger-dashboard-bot-name").textContent = runtime?.label || names[state.messenger];
    // Only the standalone bot server knows the bot's Discord id; here the
    // runtime process id is what we have, so say what it is.
    byId("messenger-dashboard-bot-id-label").textContent = "Process";
    byId("messenger-dashboard-bot-id").textContent = runtime?.pid ? `PID ${runtime.pid}` : "Not running";
    byId("messenger-dashboard-connected-since").textContent = runtime?.startedAt
      ? new Date(runtime.startedAt).toLocaleString() : "Not connected";
    byId("messenger-dashboard-permissions").textContent = runtime?.configured ? "Configured" : "Credentials needed";
    const hostStatus = byId("bots-host-status");
    hostStatus.textContent = statusLabels[status] || status;
    hostStatus.className = `bots-host-status is-${status}`;
    const statusPill = byId("messenger-dashboard-enabled-pill");
    statusPill.textContent = status === "running" ? "Running" : status;
    statusPill.className = `messenger-dashboard-enabled is-${status}`;
    byId("messenger-dashboard-quick-runtime-button").textContent = status === "running" ? "Stop Messenger" : "Start Messenger";
    byId("bots-start").disabled = status === "running" || status === "starting";
    byId("bots-stop").disabled = status === "stopped" || status === "stopping";
    byId("bots-restart").disabled = status === "stopped";
    const events = state.snapshot.events.filter(event => event.messenger === state.messenger).slice(-8).reverse();
    const list = byId("messenger-dashboard-recent-list");
    list.replaceChildren(...events.map(event => renderEventItem(event, "messenger-dashboard-message-item")));
    if (!events.length) list.textContent = "No runtime events yet.";
    byId("messenger-dashboard-message-count").textContent = String(events.length);
    byId("messenger-dashboard-message-subtitle").textContent = events.length ? "Starts, stops and errors" : "None yet";
    // Only Discord reports servers and members. The other messengers would
    // keep showing the last Discord server here.
    const isDiscord = state.messenger === "discord";
    for (const id of ["messenger-dashboard-space-count", "messenger-dashboard-server-name"]) {
      const block = byId(id)?.closest(".bots-stats, .bots-card");
      if (block) block.hidden = !isDiscord;
    }
    renderDiscordSummary();
    renderActivity();
    if (window.parent !== window) {
      window.parent.postMessage({ type: "urage:bot-status", messenger: state.messenger, status }, window.location.origin);
    }
  }
  // Servers, members and channels come from /api/guilds, which both the
  // Studio runtime and the standalone bot server answer.
  function renderDiscordSummary() {
    if (state.messenger !== "discord") return;
    const guilds = state.guilds;
    const sum = key => guilds.reduce((total, guild) => total + (Number(guild[key]) || 0), 0);
    byId("messenger-dashboard-space-count").textContent = String(guilds.length);
    byId("messenger-dashboard-member-count").textContent = String(sum("memberCount"));
    byId("messenger-dashboard-channel-count").textContent = String(sum("channelCount"));
    byId("messenger-dashboard-member-subtitle").textContent = guilds.length ? "Across all servers" : "Counted while the bot runs";
    byId("messenger-dashboard-channel-subtitle").textContent = guilds.length
      ? `${sum("textChannelCount")} text, ${sum("voiceChannelCount")} voice` : "Counted while the bot runs";
    const selection = state.discordSelection;
    const guild = guilds.find(item => item.id === selection?.guild?.id) || selection?.guild || guilds[0] || null;
    byId("messenger-dashboard-server-name").textContent = guild?.name || "None";
    byId("messenger-dashboard-server-id").textContent = guild?.id || "None";
    byId("messenger-dashboard-server-members").textContent = String(guild?.memberCount ?? 0);
    const channel = selection?.channel && selection.guild?.id === guild?.id ? selection.channel : null;
    byId("messenger-dashboard-server-region-label").textContent = channel ? "Channel" : "Channels";
    byId("messenger-dashboard-server-region").textContent = channel
      ? `#${channel.name}`
      : guild ? `${guild.textChannelCount || 0} text, ${guild.voiceChannelCount || 0} voice` : "None";
  }
  async function loadDiscordGuilds() {
    const guilds = await api("/api/guilds").catch(() => null);
    state.guilds = Array.isArray(guilds) ? guilds : [];
    renderDiscordSummary();
    // A freshly started bot needs a few seconds to join its servers.
    const runtime = state.snapshot.runtimes.find(item => item.messenger === "discord");
    if (!state.guilds.length && runtime?.status === "running" && state.guildRetries < 6) {
      state.guildRetries += 1;
      window.setTimeout(() => { if (state.messenger === "discord") void loadDiscordGuilds(); }, 5000);
    } else if (state.guilds.length) {
      state.guildRetries = 0;
    }
  }
  async function refresh() {
    const snapshot = await api("/api/messenger-runtimes");
    if (!Array.isArray(snapshot?.runtimes)) throw new Error("Runtime status unavailable. Choose Refresh to try again.");
    state.snapshot = {...snapshot, events: Array.isArray(snapshot.events) ? snapshot.events : []};
    renderSnapshot();
    if (state.messenger === "discord") {
      await loadDiscordGuilds();
      // Only the scoped bot servers expose this route; the Studio-embedded
      // frame keeps the runtime snapshot instead of reporting "Not found".
      const result = await api("/api/discord/status").catch(() => null);
      if (!result) return;
      byId("messenger-dashboard-bot-name").textContent = result.bot?.tag || "Discord bot";
      byId("messenger-dashboard-bot-id-label").textContent = "Bot ID";
      byId("messenger-dashboard-bot-id").textContent = result.bot?.id || "Not connected";
      byId("messenger-dashboard-space-count").textContent = String(result.bot?.guildCount ?? state.guilds.length);
      byId("messenger-dashboard-space-label").textContent = "Servers";
    }
  }
  async function control(action) {
    const messenger = state.messenger;
    await api("/api/messenger-runtimes/control", { messenger, action });
    await refresh();
    notice(`${names[messenger]} ${action} requested.`);
  }
  async function loadTargets(messenger) {
    const routes = { telegram: "/api/telegram/chats", matrix: "/api/matrix/rooms", whatsapp: "/api/whatsapp/contacts" };
    const result = await api(routes[messenger]);
    const records = result.chats || result.rooms || result.contacts || [];
    const targetId = messenger === "telegram" ? "telegram-chat-list" : messenger === "matrix" ? "matrix-activity-list" : null;
    if (targetId) {
      const target = byId(targetId);
      target.replaceChildren(...records.map(record => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "bots-list-row";
        const id = String(record.chatId || record.roomId || record.id || "");
        button.textContent = String(record.title || record.name || id);
        button.addEventListener("click", () => { byId(messenger === "telegram" ? "telegram-chat-id-input" : "matrix-room-id-input").value = id; });
        return button;
      }));
      if (!records.length) target.textContent = messenger === "telegram" ? "No chats yet. Write to the bot in Telegram, then refresh." : "No rooms yet. Invite the bot to a room, then load again.";
    }
    notice(`${names[messenger]}: ${records.length} ${messenger === "telegram" ? "chats" : messenger === "matrix" ? "rooms" : "contacts"} loaded.`);
  }
  async function sendMessage(messenger) {
    const fields = {
      telegram: ["telegram-chat-id-input", "telegram-message-text", "/api/telegram/send-message", "chatId"],
      matrix: ["matrix-room-id-input", "matrix-message-text", "/api/matrix/send-message", "roomId"],
      whatsapp: ["whatsapp-to-input", "whatsapp-message-text", "/api/whatsapp/send-message", "to"]
    };
    const [recipientId, textId, route, key] = fields[messenger];
    const recipient = byId(recipientId).value.trim();
    const text = byId(textId).value.trim();
    if (!recipient || !text) throw new Error("Choose a recipient and enter a message.");
    await api(route, { [key]: recipient, text });
    byId(textId).value = "";
    notice(`${names[messenger]} message sent.`);
  }
  document.querySelectorAll("[data-bot]").forEach(button => button.addEventListener("click", () => setMessenger(button.dataset.bot)));
  window.addEventListener("message", event => {
    if (event.origin !== window.location.origin) return;
    if (event.origin === window.location.origin && event.source === window.parent && event.data?.type === "urage:discord-selection") {
      state.discordSelection = { guild: event.data.guild || null, channel: event.data.channel || null };
      renderDiscordSummary();
      return;
    }
    const messenger = event.data?.type === "urage:select-bot" ? event.data.messenger : "";
    if (event.source !== window.parent || !Object.hasOwn(names, messenger)) return;
    setMessenger(messenger);
    const requested = event.data.view;
    if (["messaging", "messenger", "activity"].includes(requested)
      || (messenger === "discord" && ["guild", "moderation", "games"].includes(requested))) {
      showView(requested);
    }
  });
  document.querySelectorAll(".messenger-dashboard-view [data-view]").forEach(button => button.addEventListener("click", () => {
    const view = button.dataset.view;
    showView(view);
  }));
  // Tab strips inside a workspace: each button shows only its own cards.
  function selectSubview(button) {
    const view = button.closest("[data-view-panel]");
    const target = button.dataset.subview;
    view.querySelectorAll("[data-subview]").forEach(entry => entry.classList.toggle("active", entry === button));
    view.querySelectorAll("[data-subview-panel]").forEach(panel => {
      panel.classList.toggle("bots-subview-hidden", panel.dataset.subviewPanel !== target);
    });
  }
  document.querySelectorAll("[data-view-panel]").forEach(view => {
    const buttons = [...view.querySelectorAll("[data-subview]")];
    buttons.forEach(button => button.addEventListener("click", () => selectSubview(button)));
    const first = buttons.find(button => button.classList.contains("active")) || buttons[0];
    if (first) selectSubview(first);
  });
  function bindModeToggle(attribute, panels) {
    const buttons = [...document.querySelectorAll(`[${attribute}]`)];
    const select = mode => {
      buttons.forEach(button => button.classList.toggle("active", button.getAttribute(attribute) === mode));
      for (const [panelMode, id] of Object.entries(panels)) byId(id)?.classList.toggle("hidden", panelMode !== mode);
    };
    buttons.forEach(button => button.addEventListener("click", () => select(button.getAttribute(attribute))));
    const first = buttons.find(button => button.classList.contains("active")) || buttons[0];
    if (first) select(first.getAttribute(attribute));
  }
  bindModeToggle("data-scheduled-trigger-mode", { cron: "scheduled-cron-panels", interval: "scheduled-interval-panel" });
  bindModeToggle("data-schedule-mode", { basic: "scheduled-basic-panel", advanced: "scheduled-advanced-panel" });
  document.querySelectorAll("[data-automation-panel]").forEach(button => button.addEventListener("click", () => {
    const panel = button.dataset.automationPanel === "join" && state.messenger === "discord" ? "join" : "scheduled";
    document.querySelectorAll("[data-automation-panel]").forEach(entry => entry.classList.toggle("active", entry.dataset.automationPanel === panel));
    byId("automation-panel-scheduled").classList.toggle("active", panel === "scheduled");
    byId("automation-panel-join").classList.toggle("active", panel === "join");
  }));
  document.querySelectorAll("[data-activity-scope]").forEach(button => button.addEventListener("click", () => {
    state.activityScope = button.dataset.activityScope;
    document.querySelectorAll("[data-activity-scope]").forEach(entry => {
      const active = entry === button;
      entry.classList.toggle("active", active);
      entry.setAttribute("aria-pressed", active ? "true" : "false");
    });
    renderActivity();
  }));
  document.querySelectorAll("[data-bots-view]").forEach(button => button.addEventListener("click", () => {
    const view = button.dataset.botsView;
    showView(view);
  }));
  for (const action of ["start", "stop", "restart"]) byId(`bots-${action}`).addEventListener("click", () => run(() => control(action)));
  byId("messenger-dashboard-quick-runtime-button").addEventListener("click", () => run(() => control(byId("bots-start").disabled ? "stop" : "start")));
  byId("bots-refresh").addEventListener("click", () => run(refresh));
  for (const messenger of ["telegram", "matrix", "whatsapp"]) {
    const sendId = messenger === "telegram" ? "telegram-send-message-button" : messenger === "matrix" ? "matrix-send-message-button" : "whatsapp-send-message-button";
    byId(sendId).addEventListener("click", () => run(() => sendMessage(messenger)));
  }
  byId("telegram-refresh-chats-button").addEventListener("click", () => run(() => loadTargets("telegram")));
  byId("matrix-refresh-rooms-button").addEventListener("click", () => run(() => loadTargets("matrix")));
  byId("matrix-refresh-activity-button").addEventListener("click", () => run(async () => {
    const result = await api("/api/matrix/events");
    byId("matrix-activity-list").textContent = (result.events || []).slice(-20).map(event => event.message || JSON.stringify(event)).join("\n") || "No recent activity.";
  }));
  byId("matrix-load-workflow-permissions-button").addEventListener("click", () => run(async () => {
    const result = await api("/api/matrix/workflow-permissions");
    notice(`Loaded ${Object.keys(result || {}).length} Matrix permission entries.`);
  }));
  byId("matrix-save-workflow-permissions-button").addEventListener("click", () => run(async () => {
    const roomId = byId("matrix-workflow-room-id").value.trim();
    const workflows = [...byId("matrix-workflow-permission-actions").querySelectorAll("input:checked")].map(input => input.value);
    if (!roomId) throw new Error("Enter a Matrix room ID.");
    await api("/api/matrix/workflow-permissions", { roomId, workflows, allowAllMembers: byId("matrix-workflow-allow-all-members").checked });
    notice("Matrix room permissions saved.");
  }));
  function syncHostTheme() {
    let host;
    try { host = window.parent !== window ? window.parent.document : null; } catch { host = null; }
    if (!host) return;
    // Studio already lists the messengers in its rail and switcher column.
    document.documentElement.dataset.embedded = "true";
    const apply = () => {
      const theme = host.body.getAttribute("data-dashboard-theme");
      if (theme) document.body.setAttribute("data-dashboard-theme", theme);
      document.documentElement.style.cssText = host.documentElement.style.cssText;
      document.body.style.cssText = host.body.style.cssText;
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(host.body, { attributes: true, attributeFilter: ["data-dashboard-theme", "style"] });
    observer.observe(host.documentElement, { attributes: true, attributeFilter: ["style"] });
  }
  syncHostTheme();
  const initialMessenger = new URLSearchParams(window.location.search).get("messenger") || "discord";
  setMessenger(names[initialMessenger] ? initialMessenger : "discord");
  run(refresh);
})();
