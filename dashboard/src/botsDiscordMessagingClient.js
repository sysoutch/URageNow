// Discord "Messages" tab of the embedded Bots page. The main window owns the
// server/channel rail and tells this page what is selected with
// postMessage({type: "urage:discord-selection" | "urage:discord-dm-selection"}).
// Every action uses the same API as the main app's messaging handlers.
(() => {
  const byId = id => document.getElementById(id);
  const panel = document.querySelector('[data-view-panel="messaging"]');
  if (!panel) return;

  const state = {
    channel: null,
    guild: null,
    user: null,
    dmChannelId: "",
    botMessages: [],
    selectedBotMessageId: "",
    pendingDraftId: ""
  };

  async function api(path, body) {
    const response = await fetch(path, body === undefined ? undefined : {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
    return data;
  }

  const output = (message, isError = false) => {
    const node = byId("main-output");
    if (node) {
      node.textContent = message;
      node.classList.toggle("is-error", isError);
    }
  };

  async function run(button, action) {
    if (button) button.disabled = true;
    try {
      await action();
    } catch (error) {
      output(error instanceof Error ? error.message : String(error), true);
    } finally {
      if (button) button.disabled = button.id === "confirm-latest-button" && !state.pendingDraftId;
    }
  }

  const channelLabel = () => state.channel ? `#${state.channel.name || state.channel.id}` : "";

  function requireChannel() {
    if (state.channel?.id) return state.channel.id;
    output("Pick a channel in the rail first.", true);
    return "";
  }

  function formatTime(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
  }

  // ------------------------------------------------------------ header

  function renderSelection() {
    const chip = byId("messaging-selected-channel-chip");
    if (chip) chip.textContent = state.channel ? `${channelLabel()}${state.guild?.name ? " in " + state.guild.name : ""}` : "No channel selected";
    const editor = byId("channel-message");
    if (editor) editor.placeholder = state.channel ? `Message ${channelLabel()}` : "Pick a channel in the rail first";
    const send = byId("send-channel-button");
    if (send) send.disabled = !state.channel;
    const userChip = byId("messaging-selected-user-chip");
    if (userChip) userChip.textContent = state.user ? state.user.name : "No user selected";
    const sendDm = byId("send-dm-button");
    if (sendDm) sendDm.disabled = !state.user;
    const dmEditor = byId("dm-message");
    if (dmEditor) dmEditor.placeholder = state.user ? `DM ${state.user.name}` : "Pick a direct message in the rail first";
  }

  // ------------------------------------------------------------ bot messages

  function renderBotMessages() {
    const list = byId("bot-message-list");
    const editor = byId("bot-message-edit-text");
    if (!list) return;
    list.replaceChildren();
    const empty = text => {
      const node = document.createElement("div");
      node.className = "bots-empty";
      node.innerHTML = '<i class="bi bi-chat-square-dots" aria-hidden="true"></i>';
      node.append(text);
      list.append(node);
    };
    if (!state.channel) empty("Pick a channel in the rail to see the bot's recent messages.");
    else if (state.botMessages.length === 0) empty(`No recent bot messages in ${channelLabel()}.`);
    for (const entry of state.botMessages) {
      const row = document.createElement("button");
      row.type = "button";
      row.className = "bot-message-row" + (entry.id === state.selectedBotMessageId ? " active" : "");
      const title = document.createElement("div");
      title.className = "bot-message-row-title";
      const strong = document.createElement("strong");
      const firstLine = String(entry.content || "").split(/\r?\n/)[0] || "(empty message)";
      strong.textContent = firstLine.length > 90 ? firstLine.slice(0, 90) + "..." : firstLine;
      title.append(strong);
      const meta = document.createElement("div");
      meta.className = "bot-message-row-meta";
      meta.textContent = entry.editedAt ? "Edited " + formatTime(entry.editedAt) : "Posted " + formatTime(entry.createdAt);
      row.append(title, meta);
      row.addEventListener("click", () => {
        state.selectedBotMessageId = entry.id;
        renderBotMessages();
      });
      list.append(row);
    }
    const selected = state.botMessages.find(item => item.id === state.selectedBotMessageId) || null;
    if (editor) editor.value = selected ? selected.content || "" : "";
    if (editor) editor.disabled = !selected;
    if (byId("save-bot-message-button")) byId("save-bot-message-button").disabled = !selected;
    const preview = byId("bot-message-preview");
    if (preview) preview.textContent = selected ? selected.content || "" : "Select a recent bot message to preview it here.";
    const idChip = byId("bot-message-id-chip");
    if (idChip) idChip.textContent = selected ? "Editing message " + selected.id.slice(0, 8) : "No bot message selected";
    const timeChip = byId("bot-message-time-chip");
    if (timeChip) {
      timeChip.textContent = selected
        ? (selected.editedAt ? "Edited " + formatTime(selected.editedAt) : "Posted " + formatTime(selected.createdAt))
        : "Pick a recent bot message to edit";
    }
  }

  async function loadBotMessages() {
    const status = byId("bot-messages-refresh-status");
    if (!state.channel) {
      state.botMessages = [];
      state.selectedBotMessageId = "";
      renderBotMessages();
      if (status) status.textContent = "Bot messages not loaded yet.";
      return;
    }
    try {
      const payload = await api("/api/channel-bot-messages?channelId=" + encodeURIComponent(state.channel.id));
      state.botMessages = Array.isArray(payload) ? payload : [];
      if (!state.botMessages.some(item => item.id === state.selectedBotMessageId)) {
        state.selectedBotMessageId = state.botMessages[0]?.id || "";
      }
      renderBotMessages();
      if (status) status.textContent = "Bot messages refreshed at " + new Date().toLocaleTimeString() + ".";
    } catch (error) {
      state.botMessages = [];
      renderBotMessages();
      if (status) status.textContent = "Couldn't load bot messages: " + (error instanceof Error ? error.message : String(error));
    }
  }

  // ------------------------------------------------------------ direct messages

  async function loadDmConversation() {
    const list = byId("dm-conversation-list");
    const status = byId("dm-conversation-status");
    if (!list || !status) return;
    list.replaceChildren();
    if (!state.dmChannelId) {
      status.textContent = "Pick a direct message in the rail.";
      return;
    }
    status.textContent = "Loading direct messages...";
    try {
      const payload = await api("/api/dm-messages?channelId=" + encodeURIComponent(state.dmChannelId));
      const messages = Array.isArray(payload) ? payload : [];
      for (const message of messages) {
        const entry = document.createElement("div");
        entry.className = "dm-conversation-entry";
        const meta = document.createElement("div");
        meta.className = "dm-conversation-meta";
        meta.textContent = [message.authorTag || message.authorId || "Unknown user", formatTime(message.createdAt)].filter(Boolean).join(" - ");
        const body = document.createElement("div");
        body.className = "dm-conversation-text";
        body.textContent = message.content || "";
        entry.append(meta, body);
        list.append(entry);
      }
      list.scrollTop = list.scrollHeight;
      status.textContent = `Showing ${messages.length} message${messages.length === 1 ? "" : "s"}.`;
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : "Couldn't load direct messages.";
    }
  }

  // ------------------------------------------------------------ settings toggles

  const toggleSettings = {
    "require-confirmation": "requireConfirmationForLlmSend",
    "strip-metadata-webui": "stripMetadataWebUiImages",
    "strip-metadata-discord": "stripMetadataDiscordImages"
  };

  async function loadToggles() {
    try {
      const current = await api("/api/state");
      const settings = current?.settings || {};
      for (const [id, key] of Object.entries(toggleSettings)) {
        const node = byId(id);
        if (node && typeof settings[key] === "boolean") node.checked = settings[key];
      }
    } catch {
      // Keep the defaults from the markup.
    }
  }

  // ------------------------------------------------------------ actions

  const on = (id, handler) => {
    const node = byId(id);
    if (node) node.addEventListener("click", () => run(node, handler));
  };

  on("send-channel-button", async () => {
    const channelId = requireChannel();
    if (!channelId) return;
    const editor = byId("channel-message");
    const content = editor ? editor.value.trim() : "";
    if (!content) return void output("Write a message first.", true);
    await api("/api/send-message", { channelId, content });
    editor.value = "";
    output(`Sent to ${channelLabel()}.`);
    await loadBotMessages();
  });

  byId("channel-message")?.addEventListener("keydown", event => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      byId("send-channel-button")?.click();
    }
  });

  function showDraft(text) {
    const preview = byId("lazydev-draft-preview");
    if (preview) {
      preview.textContent = text;
      preview.hidden = !text;
    }
    const post = byId("confirm-latest-button");
    if (post) post.disabled = !state.pendingDraftId;
  }

  on("ask-to-channel-button", async () => {
    const channelId = requireChannel();
    if (!channelId) return;
    const prompt = byId("llm-prompt")?.value.trim() || "";
    if (!prompt) return void output("Write a prompt for LazyDev first.", true);
    output("LazyDev is writing...");
    const response = await api("/api/ask-to-channel", { channelId, prompt });
    if (response?.mode === "draft" && response.draft) {
      state.pendingDraftId = response.draft.id || "";
      showDraft(response.draft.content || "");
      output("Draft ready. Check it, then click Post draft.");
      return;
    }
    state.pendingDraftId = "";
    showDraft("");
    output(`LazyDev's reply was posted to ${channelLabel()}.`);
    await loadBotMessages();
  });

  on("confirm-latest-button", async () => {
    if (!state.pendingDraftId) return void output("There is no draft to confirm yet.", true);
    await api("/api/confirm-draft", { draftId: state.pendingDraftId });
    state.pendingDraftId = "";
    showDraft("");
    output(`Draft posted to ${channelLabel() || "the channel"}.`);
    await loadBotMessages();
  });

  async function runPreset(presetId) {
    const channelId = requireChannel();
    if (!channelId) return;
    const routes = { "unity-publisher-gift": ["/api/post-gift", "Unity Publisher Gift"], "humble-software": ["/api/post-humble", "Humble Software"] };
    const route = routes[presetId];
    if (!route) return void output("Choose a quick post preset first.", true);
    await api(route[0], { channelId });
    output(`${route[1]} post sent to ${channelLabel()}.`);
    await loadBotMessages();
  }
  on("post-gift-button", () => runPreset("unity-publisher-gift"));
  on("post-humble-button", () => runPreset("humble-software"));
  on("run-messaging-quick-preset-button", () => runPreset(byId("messaging-quick-preset-select")?.value || ""));

  on("save-bot-message-button", async () => {
    const channelId = requireChannel();
    if (!channelId) return;
    if (!state.selectedBotMessageId) return void output("Pick one of the bot's messages first.", true);
    const content = byId("bot-message-edit-text")?.value || "";
    if (!content.trim()) return void output("The edited message can't be empty.", true);
    const edited = await api("/api/edit-bot-message", { channelId, messageId: state.selectedBotMessageId, content });
    if (edited?.id) state.selectedBotMessageId = edited.id;
    output("Bot message updated.");
    await loadBotMessages();
  });

  on("refresh-bot-messages-button", loadBotMessages);
  on("refresh-dm-conversation-button", loadDmConversation);

  on("messaging-new-chat-button", async () => {
    for (const id of ["channel-message", "llm-prompt", "bot-message-edit-text", "dm-message"]) {
      const node = byId(id);
      if (node) node.value = "";
    }
    state.pendingDraftId = "";
    showDraft("");
    output("Ready.");
  });

  on("send-dm-button", async () => {
    if (!state.user?.id) return void output("Pick a direct message in the rail first.", true);
    const editor = byId("dm-message");
    const content = editor ? editor.value.trim() : "";
    if (!content) return void output("Write a DM first.", true);
    await api("/api/send-dm", { userId: state.user.id, content });
    editor.value = "";
    output(`DM sent to ${state.user.name}.`);
    await loadDmConversation();
  });

  for (const [id, key] of Object.entries(toggleSettings)) {
    byId(id)?.addEventListener("change", event => {
      const node = event.currentTarget;
      void run(null, async () => {
        await api("/api/settings", { [key]: node.checked === true });
        output("Messaging setting saved.");
      });
    });
  }

  // ------------------------------------------------------------ selection from the main window

  window.addEventListener("message", event => {
    if (event.origin !== window.location.origin || event.source !== window.parent) return;
    const data = event.data || {};
    if (data.type === "urage:discord-selection") {
      const nextChannel = data.channel?.id ? { id: String(data.channel.id), name: String(data.channel.name || "") } : null;
      const changed = (nextChannel?.id || "") !== (state.channel?.id || "");
      state.channel = nextChannel;
      state.guild = data.guild ? { id: String(data.guild.id || ""), name: String(data.guild.name || "") } : null;
      renderSelection();
      if (changed) {
        state.selectedBotMessageId = "";
        state.pendingDraftId = "";
        showDraft("");
        void loadBotMessages();
      }
      return;
    }
    if (data.type === "urage:discord-dm-selection") {
      state.user = data.user?.id ? { id: String(data.user.id), name: String(data.user.name || "Discord user") } : null;
      state.dmChannelId = String(data.dmChannelId || "");
      renderSelection();
      void loadDmConversation();
    }
  });

  renderSelection();
  renderBotMessages();
  showDraft("");
  void loadToggles();
})();
