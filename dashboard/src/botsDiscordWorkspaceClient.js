// Discord Guild, Moderation, Automation and Overview tabs of the embedded Bots
// page. The panels moved here from the main window, but their handlers stayed
// there and cannot reach this document. This file builds the same helper
// modules the main window uses (inlined into this page before it) on a state of
// its own, follows the rail's selection through postMessage, and wires the
// controls those modules never covered.
(() => {
  if (typeof createDashboardGuildSettingsUiHelpers !== "function" || typeof createDashboardClientState !== "function") {
    return;
  }
  const byId = id => document.getElementById(id);
  const noop = () => {};
  const presentation = createDashboardPresentationHelpers();
  const { clearChildren, escapeHtml, formatDateTime, renderMarkdownInto, setElementValue, setElementChecked } = presentation;
  const state = createDashboardClientState();
  state.selectedMessenger = "discord";
  const refreshMeta = {};
  let lastGuildSettings = null;

  // ------------------------------------------------------------ basics

  function setOutput(text) {
    const node = byId("bots-notice");
    if (node) node.textContent = String(text || "");
  }

  async function request(path, body) {
    const response = await fetch(path, body === undefined ? undefined : {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body)
    });
    const data = await response.json().catch(() => ({}));
    if (body !== undefined) window.dispatchEvent(new CustomEvent("bots:saved", { detail: { path, ok: response.ok, body } }));
    if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
    if (body === undefined && path.startsWith("/api/guild-settings?")) lastGuildSettings = data;
    if (body !== undefined && path === "/api/guild-settings" && data && typeof data === "object") lastGuildSettings = data;
    return data;
  }

  // Module click handlers are async and do not catch: show their errors.
  window.addEventListener("unhandledrejection", event => {
    const reason = event.reason;
    setOutput(reason instanceof Error ? reason.message : String(reason || "Something went wrong."));
    event.preventDefault();
  });

  const showTab = view => document.querySelector(`[data-bots-view="${view}"]`)?.click();
  const switchSubview = (view, subview) => {
    document.querySelector(`[data-view-panel="${view}"] [data-subview="${subview}"]`)?.click();
  };
  const tellParent = (type, extra = {}) => window.parent?.postMessage({ type, ...extra }, window.location.origin);
  const on = (id, handler) => {
    const node = byId(id);
    if (!node) return;
    node.addEventListener("click", async event => {
      node.disabled = true;
      try {
        await handler(event);
      } catch (error) {
        setOutput(error instanceof Error ? error.message : String(error));
      } finally {
        node.disabled = false;
      }
    });
  };
  const requireGuild = () => {
    if (state.selectedGuildId) return state.selectedGuildId;
    setOutput("Pick a server in the rail first.");
    return "";
  };
  const requireChannel = () => {
    if (state.selectedChannelId) return state.selectedChannelId;
    setOutput("Pick a channel in the rail first.");
    return "";
  };
  const selectedChannel = () => state.channels.find(item => item.id === state.selectedChannelId) || null;
  const channelName = id => {
    const channel = state.channels.find(item => item.id === id);
    return channel ? "#" + channel.name : id;
  };
  const readInt = (id, fallback) => {
    const value = Number.parseInt(byId(id)?.value || "", 10);
    return Number.isFinite(value) ? value : fallback;
  };
  function fillSelect(id, items, emptyLabel, selected, label = item => item.name) {
    const select = byId(id);
    if (!select) return;
    select.replaceChildren();
    const empty = document.createElement("option");
    empty.value = "";
    empty.textContent = emptyLabel;
    select.append(empty);
    for (const item of items) {
      const option = document.createElement("option");
      option.value = item.id;
      option.textContent = label(item);
      select.append(option);
    }
    select.value = items.some(item => item.id === selected) ? selected : "";
  }
  const roleLabel = role => role.colorHex ? `${role.name} (${role.colorHex})` : role.name;

  // ------------------------------------------------------------ main-app modules

  const getScheduledModelPostOptionsModule = () => window.DashboardScheduledModelPostOptions || null;
  let settingsUi = null;
  let automationBoot = null;

  async function openChannelSettings(channelId) {
    if (!channelId) return;
    showTab("guild");
    switchSubview("guild", "guild-channels");
    await loadChannelSettings();
  }

  settingsUi = createDashboardGuildSettingsUiHelpers({
    state,
    request,
    setOutput,
    clearChildren,
    escapeHtml,
    switchView: showTab,
    switchSubview,
    updateSelectionDetails: noop,
    renderChannelBrowser: noop,
    loadBotMessages: async () => {},
    loadChannelSettings: () => loadChannelSettings(),
    loadChannelPermissionSummary: async () => {},
    selectChannel: noop,
    setElementValue,
    setElementChecked
  });

  const workspace = createGuildChannelWorkspaceHelpers({
    state,
    request,
    setOutput,
    renderMarkdownInto,
    switchView: showTab,
    switchSubview,
    openChannelSettings,
    loadBotMessages: async () => {},
    ensureGuildRolesLoaded: settingsUi.ensureGuildRolesLoaded,
    getSelectedRoleIdFromUi: settingsUi.getSelectedRoleIdFromUi,
    getSelectedChatModeSettings: settingsUi.getSelectedChatModeSettings,
    updateSelectedChatModeSettings: settingsUi.updateSelectedChatModeSettings,
    persistSelectedChatModeSettings: settingsUi.persistSelectedChatModeSettings,
    getSelectedUserIdForChatMode: settingsUi.getSelectedUserIdForChatMode,
    updateImagePoolVerifiedRoleChip: settingsUi.updateImagePoolVerifiedRoleChip,
    updateImagePoolVerifiedUserChip: settingsUi.updateImagePoolVerifiedUserChip,
    updateProtectedRoleChip: settingsUi.updateProtectedRoleChip,
    updateProtectedUserChip: settingsUi.updateProtectedUserChip,
    bindMessagingControls: false
  });

  const automationView = createDashboardAutomationViewHelpers({ state, getScheduledModelPostOptionsModule });
  const textSources = createDashboardAutomationTextSourceHelpers({
    state,
    request,
    clearChildren,
    escapeHtml,
    formatDateTime,
    setOutput,
    switchView: showTab,
    switchAutomationPanel: panel => automationView.switchAutomationPanel(panel),
    refreshAutomationTextSources: () => automationBoot?.refreshAutomationTextSources(),
    openResourcesOverlay: detail => window.parent?.dispatchEvent(new window.parent.CustomEvent("dashboard:open-resources-overlay", { detail })),
    closeResourcesOverlay: () => window.parent?.dispatchEvent(new window.parent.CustomEvent("dashboard:close-resources-overlay"))
  });
  const automationChannels = createDashboardAutomationChannelHelpers({
    state,
    clearChildren,
    getScheduledModelPostOptionsModule,
    updateScheduledTargetModeUi: () => automationView.updateScheduledTargetModeUi()
  });
  const studio = createDashboardAutomationStudioHelpers({
    state,
    request,
    clearChildren,
    escapeHtml,
    resolveChannelLabel: automationView.resolveChannelLabel,
    normalizeScheduledTargetMessenger: value => (["discord", "telegram", "matrix", "whatsapp"].includes(value) ? value : "discord"),
    normalizeTelegramChatId: value => String(value || "").trim(),
    normalizeMatrixRoomId: value => String(value || "").trim(),
    formatImagePostProcessingRecipes: formatDashboardImagePostProcessingRecipes,
    parseImagePostProcessingRecipes: parseDashboardImagePostProcessingRecipes,
    getModel3dInitialExtraSampleText: settingsUi.getModel3dInitialExtraSampleText,
    getModel3dDestinationExtraSampleText: settingsUi.getModel3dDestinationExtraSampleText,
    getScheduledModelPostOptionsModule,
    getAutomationScopeId: settingsUi.getAutomationScopeId,
    setMultiSelectValues: textSources.setMultiSelectValues,
    getMultiSelectValues: textSources.getMultiSelectValues,
    switchScheduledTriggerMode: mode => automationView.switchScheduledTriggerMode(mode),
    switchScheduleMode: mode => automationView.switchScheduleMode(mode),
    parseCronToBasic: cron => automationView.parseCronToBasic(cron),
    updateScheduledSourceFields: automationView.updateScheduledSourceFields,
    updateScheduledModelPostOptionsUi: automationView.updateScheduledModelPostOptionsUi,
    updateJoinSourceFields: automationView.updateJoinSourceFields,
    updateAutomationTargetChips: automationChannels.updateAutomationTargetChips,
    setOutput,
    setElementValue,
    setElementChecked
  });
  automationBoot = createDashboardAutomationBootstrapHelpers({
    state,
    refreshMeta,
    request,
    fillPresetSelect: textSources.fillPresetSelect,
    loadAutomationTextSources: textSources.loadAutomationTextSources,
    setRefreshStatus: (id, label, value) => {
      const node = byId(id);
      if (node) node.textContent = label + new Date(value).toLocaleTimeString() + ".";
    },
    bindAutomationStudioEvents: () => studio.bindEvents()
  });

  // ------------------------------------------------------------ selection

  async function loadGuildData() {
    const guildId = state.selectedGuildId;
    state.roles = [];
    state.channels = [];
    if (!guildId) {
      await settingsUi.loadSelectedGuildSettings();
      return;
    }
    const [channels] = await Promise.all([
      request("/api/channels?guildId=" + encodeURIComponent(guildId)),
      settingsUi.ensureGuildRolesLoaded()
    ]);
    if (guildId !== state.selectedGuildId) return;
    state.channels = Array.isArray(channels) ? channels : [];
    await settingsUi.loadSelectedGuildSettings();
    applyExtraGuildSettings();
    fillRoleSelects();
    settingsUi.fillMemberCounterChannelOptions();
    settingsUi.updateMemberCounterChip();
    // Role chips render names, which need the roles loaded above.
    for (const update of ["updateExcludedRoleChip", "updateHoneypotExcludedRoleChip", "updateProtectedRoleChip", "updateProtectedUserChip"]) {
      settingsUi[update]?.();
    }
    automationChannels.refreshAutomationAndModelChannelSelectors();
    fillChannelBuilderSelects();
    renderPickers();
    document.querySelectorAll("[data-form-save]").forEach(form => markDirty(form, false));
    await Promise.allSettled([
      studio.loadAutomations(),
      loadChannelSettings(),
      forumMove.load(guildId),
      loadInviteLink(),
      loadInvites(),
      loadCommands(),
      loadModerationLog()
    ]);
  }

  // Fields loadSelectedGuildSettings leaves to the old main-window code.
  function applyExtraGuildSettings() {
    const settings = lastGuildSettings || {};
    state.investigationRoleId = settings.investigationRoleId || "";
    state.temporaryImageBlockRoleId = settings.temporaryImageBlockRoleId || "";
    state.memberCounterChannelId = settings.memberCounterChannelId || "";
    state.selfTaskDryRunOnly = settings.selfTaskDryRunOnly === true;
    setElementChecked("welcome-enabled", settings.welcomeEnabled === true);
    setElementValue("welcome-message", settings.welcomeMessage || "");
    setElementValue("member-counter-template", settings.memberCounterTemplate || "");
    setElementChecked("self-task-dry-run-only", state.selfTaskDryRunOnly);
    settingsUi.updateInvestigationRoleChip();
    settingsUi.updateTemporaryImageBlockRoleChip();
  }

  function fillRoleSelects() {
    const roles = Array.isArray(state.roles) ? state.roles : [];
    fillSelect("temp-block-role-select", roles, "None (off)", state.temporaryImageBlockRoleId, roleLabel);
    fillSelect("investigation-role-select", roles, "None (off)", state.investigationRoleId, roleLabel);
    settingsUi.syncRoleSelectOptions();
  }

  function fillChannelBuilderSelects() {
    const categories = state.channels.filter(channel => /category/i.test(String(channel.kind || "")));
    const parents = categories.length ? categories : uniqueParents();
    fillSelect("create-channel-parent-category", parents, "No category", "");
    const textChannels = state.channels.filter(channel => channel.canSendMessages && !channel.isVoice);
    fillSelect("invite-channel-select", textChannels, "Choose channel", state.selectedChannelId, channel => "#" + channel.name);
  }

  function uniqueParents() {
    const seen = new Map();
    for (const channel of state.channels) {
      if (channel.parentId && !seen.has(channel.parentId)) seen.set(channel.parentId, { id: channel.parentId, name: channel.parentName || channel.parentId });
    }
    return [...seen.values()];
  }

  function applyChannelSelection() {
    const chatForm = byId("guild-chat-mode");
    if (chatForm?.classList.contains("is-dirty")) {
      state.chatModeChannels = structuredClone(lastGuildSettings?.chatModeChannels || {});
      markDirty(chatForm, false);
    }
    settingsUi.updateChatModeForm();
    renderPickers();
    settingsUi.updateImageScanChannelChip();
    const chip = byId("channel-settings-chip");
    const channel = selectedChannel();
    if (chip) chip.textContent = channel ? "#" + channel.name : "No channel selected";
    const inviteSelect = byId("invite-channel-select");
    if (inviteSelect && channel && !channel.isVoice) inviteSelect.value = channel.id;
    void loadChannelSettings();
  }

  window.addEventListener("message", event => {
    if (event.origin !== window.location.origin || event.source !== window.parent) return;
    const data = event.data || {};
    if (data.type === "urage:discord-selection") {
      const guildId = String(data.guild?.id || "");
      const channelId = String(data.channel?.id || "");
      const guildChanged = guildId !== state.selectedGuildId;
      const channelChanged = channelId !== state.selectedChannelId;
      state.selectedGuildId = guildId;
      state.selectedChannelId = channelId;
      if (guildChanged) {
        void loadGuildData().then(applyChannelSelection).catch(error => setOutput(error.message));
      } else if (channelChanged) {
        applyChannelSelection();
      }
      return;
    }
    if (data.type === "urage:discord-dm-selection") {
      state.selectedUserId = String(data.user?.id || "");
      state.selectedUser = data.user?.id ? { id: String(data.user.id), displayName: String(data.user.name || "Discord user"), tag: String(data.user.name || "") } : null;
      if (state.selectedUser) knownUsers.set(state.selectedUser.id, state.selectedUser.displayName);
      settingsUi.updateChatModeUserChip?.();
      document.querySelectorAll("[data-selected-member]").forEach(node => {
        node.textContent = state.selectedUser?.displayName || "Pick one in the rail's direct messages";
      });
      renderPickers();
    }
  });

  // ------------------------------------------------------------ Overview

  on("messenger-dashboard-send-message-button", () => showTab("messaging"));
  on("messenger-dashboard-view-server-button", () => showTab("guild"));
  on("messenger-dashboard-open-browser-button", () => {
    const path = state.selectedGuildId ? `/channels/${state.selectedGuildId}${state.selectedChannelId ? "/" + state.selectedChannelId : ""}` : "/app";
    window.open("https://discord.com" + path, "_blank", "noopener,noreferrer");
  });
  on("messenger-dashboard-refresh-guilds-button", async () => {
    tellParent("urage:discord-refresh");
    await loadGuildData();
    setOutput("Servers and channels refreshed.");
  });
  on("messenger-dashboard-load-channels-button", async () => {
    if (!requireGuild()) return;
    await loadGuildData();
    setOutput(`Loaded ${state.channels.length} channels.`);
  });
  on("messenger-dashboard-load-messages-button", () => {
    showTab("messaging");
    byId("refresh-bot-messages-button")?.click();
  });

  // ------------------------------------------------------------ Guild > Overview

  async function saveGuildSettings(update, message) {
    const guildId = requireGuild();
    if (!guildId) return null;
    const saved = await request("/api/guild-settings", { guildId, ...update });
    if (message) setOutput(message);
    return saved;
  }

  on("save-welcome-button", () => saveGuildSettings({
    welcomeEnabled: byId("welcome-enabled")?.checked === true,
    welcomeMessage: byId("welcome-message")?.value || ""
  }, "Welcome message saved."));

  async function changeRole(path, verb) {
    const guildId = requireGuild();
    if (!guildId) return;
    const roleId = settingsUi.getSelectedRoleIdFromUi();
    if (!roleId) return void setOutput("Choose a role first.");
    if (!state.selectedUserId) return void setOutput("Pick a member in the rail's direct messages first.");
    await request(path, { guildId, roleId, userId: state.selectedUserId });
    const role = state.roles.find(item => item.id === roleId);
    setOutput(`${verb} ${role ? role.name : "role"} ${verb === "Gave" ? "to" : "from"} ${state.selectedUser?.displayName || "the member"}.`);
  }
  on("assign-role-button", () => changeRole("/api/roles/assign", "Gave"));
  on("remove-role-button", () => changeRole("/api/roles/remove", "Took"));

  byId("member-counter-channel-select")?.addEventListener("change", event => {
    state.memberCounterChannelId = event.currentTarget.value || "";
    settingsUi.updateMemberCounterChip();
  });
  on("save-member-counter-button", async () => {
    state.memberCounterChannelId = byId("member-counter-channel-select")?.value || "";
    await saveGuildSettings({
      memberCounterChannelId: state.memberCounterChannelId || null,
      memberCounterTemplate: byId("member-counter-template")?.value || ""
    }, "Member counter saved.");
    settingsUi.updateMemberCounterChip();
  });
  on("refresh-member-counter-button", async () => {
    const guildId = requireGuild();
    if (!guildId) return;
    await request("/api/member-counter/refresh", { guildId });
    setOutput("Member counter updated.");
  });
  on("clear-member-counter-button", async () => {
    state.memberCounterChannelId = "";
    setElementValue("member-counter-channel-select", "");
    await saveGuildSettings({ memberCounterChannelId: null }, "Member counter turned off.");
    settingsUi.updateMemberCounterChip();
  });

  // ------------------------------------------------------------ Guild > Channels

  async function loadChannelSettings() {
    const hint = byId("channel-settings-edit-hint");
    const channelId = state.selectedChannelId;
    if (!state.selectedGuildId || !channelId) {
      if (hint) hint.textContent = "Pick a channel in the rail to edit it.";
      return;
    }
    try {
      const settings = await request(`/api/channel-settings?guildId=${encodeURIComponent(state.selectedGuildId)}&channelId=${encodeURIComponent(channelId)}`);
      if (channelId !== state.selectedChannelId) return;
      setElementValue("channel-settings-name", settings.name || "");
      setElementValue("channel-settings-topic", settings.topic || "");
      setElementChecked("channel-settings-nsfw", settings.nsfw === true);
      setElementValue("channel-settings-slowmode", String(settings.slowmodeSeconds || 0));
      setElementValue("channel-settings-auto-archive", String(settings.defaultAutoArchiveDuration || ""));
      fillSelect("channel-settings-category", settings.availableCategories || [], "No category", settings.parentId || "");
      const save = byId("save-channel-settings-button");
      if (save) save.disabled = settings.canEdit === false;
      if (hint) hint.textContent = settings.canEdit === false ? "The bot can't edit this channel." : "";
    } catch (error) {
      if (hint) hint.textContent = error instanceof Error ? error.message : String(error);
    }
  }

  on("save-channel-settings-button", async () => {
    const guildId = requireGuild();
    const channelId = requireChannel();
    if (!guildId || !channelId) return;
    await request("/api/channel-settings", {
      guildId,
      channelId,
      name: byId("channel-settings-name")?.value.trim() || "",
      topic: byId("channel-settings-topic")?.value || "",
      parentId: byId("channel-settings-category")?.value || null,
      nsfw: byId("channel-settings-nsfw")?.checked === true,
      slowmodeSeconds: readInt("channel-settings-slowmode", 0),
      defaultAutoArchiveDuration: readInt("channel-settings-auto-archive", 0) || undefined
    });
    tellParent("urage:discord-channels-changed");
    setOutput(`Saved ${channelName(channelId)}.`);
  });
  on("channel-set-welcome-button", async () => {
    const channelId = requireChannel();
    if (!channelId) return;
    await saveGuildSettings({ welcomeChannelId: channelId }, `Welcome messages now go to ${channelName(channelId)}.`);
  });
  on("channel-set-image-scan-button", async () => {
    const channelId = requireChannel();
    if (!channelId) return;
    const list = Array.isArray(state.antiSpamImageScanChannelIds) ? state.antiSpamImageScanChannelIds : [];
    if (!list.includes(channelId)) state.antiSpamImageScanChannelIds = [...list, channelId];
    settingsUi.updateImageScanChannelChip();
    await settingsUi.saveModerationSettings();
    setOutput(`${channelName(channelId)} images are now scanned.`);
  });
  on("channel-clear-image-scan-button", async () => {
    const channelId = requireChannel();
    if (!channelId) return;
    state.antiSpamImageScanChannelIds = (state.antiSpamImageScanChannelIds || []).filter(id => id !== channelId);
    settingsUi.updateImageScanChannelChip();
    await settingsUi.saveModerationSettings();
    setOutput(`${channelName(channelId)} images are no longer scanned.`);
  });

  const forumMove = createBotsForumMove({
    byId, request, requireGuild, setOutput, on,
    onFinished: () => tellParent("urage:discord-channels-changed")
  });

  on("create-channel-button", async () => {
    const guildId = requireGuild();
    if (!guildId) return;
    const name = byId("create-channel-name")?.value.trim() || "";
    if (!name) return void setOutput("Name the new channel first.");
    await request("/api/channels/create", {
      guildId,
      name,
      type: byId("create-channel-type")?.value || "text",
      topic: byId("create-channel-topic")?.value || "",
      parentId: byId("create-channel-parent-category")?.value || null
    });
    setElementValue("create-channel-name", "");
    setElementValue("create-channel-topic", "");
    tellParent("urage:discord-channels-changed");
    await loadGuildData();
    setOutput(`Created ${name}.`);
  });
  on("create-thread-button", async () => {
    const guildId = requireGuild();
    const channelId = requireChannel();
    if (!guildId || !channelId) return;
    const name = byId("create-thread-name")?.value.trim() || "";
    if (!name) return void setOutput("Name the thread first.");
    await request("/api/threads/create", {
      guildId,
      channelId,
      name,
      starterMessage: byId("create-thread-message")?.value || "",
      autoArchiveDuration: readInt("create-thread-auto-archive", 1440)
    });
    setElementValue("create-thread-name", "");
    setElementValue("create-thread-message", "");
    setOutput(`Started thread ${name} in ${channelName(channelId)}.`);
  });
  on("create-post-button", async () => {
    const guildId = requireGuild();
    const channelId = requireChannel();
    if (!guildId || !channelId) return;
    const title = byId("create-post-title")?.value.trim() || "";
    const content = byId("create-post-content")?.value.trim() || "";
    if (!title || !content) return void setOutput("A forum post needs a title and text.");
    await request("/api/posts/create", { guildId, channelId, title, content });
    setElementValue("create-post-title", "");
    setElementValue("create-post-content", "");
    setOutput(`Posted ${title} in ${channelName(channelId)}.`);
  });

  // ------------------------------------------------------------ Guild > Bot

  for (const [id, checked] of [["self-task-all-button", true], ["self-task-none-button", false]]) {
    on(id, () => {
      document.querySelectorAll("[data-self-task-action]").forEach(node => { node.checked = checked; });
      markDirty(byId("guild-bot-form"));
    });
  }
  on("save-bot-mode-button", async () => {
    const allowedActions = [...document.querySelectorAll("[data-self-task-action]")]
      .filter(node => node.checked)
      .map(node => node.getAttribute("data-self-task-action"));
    let mediaReactionRules = state.mediaReactionRules;
    try {
      mediaReactionRules = settingsUi.parseMediaReactionRulesJson();
    } catch (error) {
      return void setOutput("Media reaction rules aren't valid JSON: " + (error instanceof Error ? error.message : String(error)));
    }
    await saveGuildSettings({
      botMode: byId("bot-mode-select")?.value || "normal",
      botActingPreset: byId("bot-acting-preset-select")?.value || "user",
      autonomousStatusChannelId: state.autonomousStatusChannelId || null,
      imagePoolVerifiedRoleIds: state.imagePoolVerifiedRoleIds || [],
      imagePoolVerifiedUserIds: state.imagePoolVerifiedUserIds || [],
      autonomousHeartbeatEnabled: byId("autonomous-heartbeat-enabled")?.checked === true,
      autonomousHeartbeatMinutes: readInt("autonomous-heartbeat-minutes", 30),
      autonomousReplyToMentions: byId("autonomous-reply-to-mentions")?.checked === true,
      botSafetyRequireMentionOrReply: byId("bot-safety-require-mention")?.checked === true,
      botSafetySuggestOnly: byId("bot-safety-suggest-only")?.checked === true,
      botSafetyAllowRoleSuggestions: byId("bot-safety-role-suggestions")?.checked === true,
      botSafetyAllowChatSelfTasks: byId("bot-safety-chat-self-tasks")?.checked === true,
      botSafetyChatSelfTasksAdminOnly: byId("bot-safety-chat-self-tasks-admin-only")?.checked === true,
      botSafetyChatSelfTaskMinConfidence: readInt("bot-safety-chat-task-confidence", 85),
      botSafetyAllowChannelSuggestions: byId("bot-safety-channel-suggestions")?.checked === true,
      botSafetyAllowPromotionSuggestions: byId("bot-safety-promotion-suggestions")?.checked === true,
      selfTaskDryRunOnly: byId("self-task-dry-run-only")?.checked === true,
      selfTaskAllowedActionTypes: allowedActions,
      mediaReactionRules
    }, "Bot saved.");
  });

  // ------------------------------------------------------------ Guild > Invites

  async function loadInviteLink() {
    const output = byId("invite-link-output");
    if (!output) return;
    if (!state.selectedGuildId) {
      output.textContent = "Pick a server to get the bot's invite link.";
      return;
    }
    const payload = await request("/api/invite-link?guildId=" + encodeURIComponent(state.selectedGuildId));
    output.textContent = payload?.url || "No invite link available. Check the bot's client id in Settings.";
    output.dataset.url = payload?.url || "";
  }
  on("open-invite-link-button", () => {
    const url = byId("invite-link-output")?.dataset.url;
    if (!url) return void setOutput("No invite link yet.");
    window.open(url, "_blank", "noopener,noreferrer");
  });
  on("copy-invite-link-button", async () => {
    const url = byId("invite-link-output")?.dataset.url;
    if (!url) return void setOutput("No invite link yet.");
    await navigator.clipboard.writeText(url);
    setOutput("Invite link copied.");
  });

  let invites = [];
  let selectedInviteCode = "";
  async function loadInvites() {
    const list = byId("guild-invite-list");
    if (!list) return;
    invites = state.selectedGuildId ? await request("/api/guild-invites?guildId=" + encodeURIComponent(state.selectedGuildId)) : [];
    if (!Array.isArray(invites)) invites = [];
    if (!invites.some(invite => invite.code === selectedInviteCode)) selectedInviteCode = invites[0]?.code || "";
    renderInvites();
  }
  function renderInvites() {
    const list = byId("guild-invite-list");
    if (!list) return;
    list.replaceChildren();
    if (!invites.length) {
      const empty = document.createElement("div");
      empty.className = "bots-empty";
      empty.innerHTML = '<i class="bi bi-envelope" aria-hidden="true"></i>';
      empty.append(state.selectedGuildId ? "No invites yet." : "Pick a server to see its invites.");
      list.append(empty);
      return;
    }
    for (const invite of invites) {
      const row = document.createElement("button");
      row.type = "button";
      row.className = "bots-list-row" + (invite.code === selectedInviteCode ? " active" : "");
      row.setAttribute("aria-pressed", String(invite.code === selectedInviteCode));
      const title = document.createElement("strong");
      title.textContent = (invite.url || invite.code).replace(/^https?:\/\//, "");
      const meta = document.createElement("small");
      const uses = invite.maxUses ? `${invite.uses ?? 0}/${invite.maxUses} uses` : `${invite.uses ?? 0} uses`;
      const expires = invite.expiresAt ? "expires " + new Date(invite.expiresAt).toLocaleDateString() : "never expires";
      meta.textContent = [invite.channelName ? "#" + invite.channelName : "", uses, expires].filter(Boolean).join(", ");
      row.append(title, meta);
      row.addEventListener("click", () => {
        selectedInviteCode = invite.code;
        renderInvites();
      });
      list.append(row);
    }
  }
  const invitePayload = () => ({
    channelId: byId("invite-channel-select")?.value || state.selectedChannelId || "",
    maxAgeSeconds: readInt("invite-max-age", 0),
    maxUses: readInt("invite-max-uses", 0),
    temporary: byId("invite-temporary")?.checked === true,
    unique: byId("invite-unique")?.checked === true
  });
  on("create-guild-invite-button", async () => {
    const guildId = requireGuild();
    if (!guildId) return;
    const payload = invitePayload();
    if (!payload.channelId) return void setOutput("Choose the invite's channel first.");
    await request("/api/guild-invites/create", { guildId, ...payload });
    await loadInvites();
    setOutput("Invite created.");
  });
  on("replace-guild-invite-button", async () => {
    const guildId = requireGuild();
    if (!guildId) return;
    if (!selectedInviteCode) return void setOutput("Pick an invite in the list first.");
    const payload = invitePayload();
    if (!payload.channelId) return void setOutput("Choose the invite's channel first.");
    await request("/api/guild-invites/replace", { guildId, code: selectedInviteCode, ...payload });
    await loadInvites();
    setOutput("Invite replaced.");
  });
  on("delete-guild-invite-button", async () => {
    const guildId = requireGuild();
    if (!guildId) return;
    if (!selectedInviteCode) return void setOutput("Pick an invite in the list first.");
    await request("/api/guild-invites/delete", { guildId, code: selectedInviteCode });
    selectedInviteCode = "";
    await loadInvites();
    setOutput("Invite deleted.");
  });

  // ------------------------------------------------------------ Guild > Commands

  async function loadCommands() {
    const enableList = byId("guild-command-enable-list");
    const disableList = byId("guild-command-disable-list");
    if (!enableList || !disableList) return;
    enableList.replaceChildren();
    disableList.replaceChildren();
    if (!state.selectedGuildId) return;
    const [definitions, settings] = await Promise.all([
      request("/api/command-definitions"),
      request("/api/command-settings?guildId=" + encodeURIComponent(state.selectedGuildId))
    ]);
    const global = new Set(settings?.globalEnabledCommands || []);
    const enabled = new Set(settings?.guildEnabledCommands || []);
    const disabled = new Set(settings?.guildDisabledInheritedCommands || []);
    for (const command of Array.isArray(definitions) ? definitions : []) {
      const inherited = global.has(command.name);
      const row = document.createElement("label");
      row.className = "bots-command";
      const text = document.createElement("span");
      const name = document.createElement("strong");
      name.textContent = "/" + command.name;
      const about = document.createElement("small");
      about.textContent = command.description || "";
      about.title = command.description || "";
      text.append(name, about);
      const box = document.createElement("input");
      box.type = "checkbox";
      box.className = "bots-switch";
      box.dataset.command = command.name;
      box.checked = inherited ? !disabled.has(command.name) : enabled.has(command.name);
      row.append(text, box);
      (inherited ? disableList : enableList).append(row);
    }
    for (const [list, text] of [[enableList, "Every command is already on for all servers."], [disableList, "No commands are on for all servers."]]) {
      if (!list.childElementCount) {
        const empty = document.createElement("div");
        empty.className = "bots-empty";
        empty.textContent = text;
        list.append(empty);
      }
    }
  }
  const commandsWhere = (id, checked) => [...(byId(id)?.querySelectorAll("input[data-command]") || [])].filter(node => node.checked === checked).map(node => node.dataset.command);
  on("save-guild-command-settings-button", async () => {
    const guildId = requireGuild();
    if (!guildId) return;
    await request("/api/command-settings/guild", {
      guildId,
      guildEnabledCommands: commandsWhere("guild-command-enable-list", true),
      guildDisabledInheritedCommands: commandsWhere("guild-command-disable-list", false)
    });
    setOutput("Server commands saved. Sync them so Discord shows the change.");
  });
  on("sync-guild-commands-button", async () => {
    const guildId = requireGuild();
    if (!guildId) return;
    await request("/api/command-sync/guild", { guildId });
    setOutput("Commands synced to Discord.");
  });

  // ------------------------------------------------------------ Guild > LazyDev

  function renderChannelPlan() {
    const list = byId("guild-channel-plan-list");
    if (!list) return;
    list.replaceChildren();
    const plan = state.guildChannelPlan;
    if (!plan || !Array.isArray(plan.entries) || !plan.entries.length) {
      const empty = document.createElement("div");
      empty.className = "bots-empty";
      empty.innerHTML = '<i class="bi bi-diagram-3" aria-hidden="true"></i>';
      empty.append("No plan yet.");
      list.append(empty);
      return;
    }
    for (const entry of plan.entries) {
      const group = document.createElement("div");
      group.className = "bots-list-row is-static";
      const title = document.createElement("strong");
      title.textContent = entry.categoryName || "No category";
      const channels = document.createElement("small");
      channels.textContent = (entry.channels || []).map(channel => (channel.type === "voice" ? "Voice " : "#") + channel.name).join(", ");
      group.append(title, channels);
      list.append(group);
    }
  }
  on("plan-guild-channels-button", async () => {
    const guildId = requireGuild();
    if (!guildId) return;
    setOutput("LazyDev is planning channels...");
    state.guildChannelPlan = await request("/api/guild-ai/plan-channels", { guildId, prompt: byId("guild-ai-prompt")?.value.trim() || "" });
    renderChannelPlan();
    renderMarkdownInto("guild-ai-output", state.guildChannelPlan?.summary || "", "No LazyDev guild action run yet.");
    setOutput("Channel plan ready. Check it, then apply it.");
  });
  on("run-guild-audit-button", async () => {
    const guildId = requireGuild();
    if (!guildId) return;
    setOutput("LazyDev is checking the server...");
    const payload = await request("/api/guild-ai/audit", { guildId, prompt: byId("guild-ai-prompt")?.value.trim() || "" });
    renderMarkdownInto("guild-ai-output", payload?.result || "", "No LazyDev guild action run yet.");
    setOutput("Server check finished.");
  });
  on("apply-guild-channel-plan-button", async () => {
    const guildId = requireGuild();
    if (!guildId) return;
    if (!state.guildChannelPlan?.entries?.length) return void setOutput("Plan channels first.");
    const payload = await request("/api/guild-ai/apply-channel-plan", { guildId, plan: state.guildChannelPlan });
    renderMarkdownInto("guild-ai-output", `Created **${payload.createdChannels}** channels in **${payload.createdCategories}** new categories.`, "No LazyDev guild action run yet.");
    tellParent("urage:discord-channels-changed");
    await loadGuildData();
    setOutput("Channel plan applied.");
  });
  on("clear-guild-channel-plan-button", () => {
    state.guildChannelPlan = null;
    renderChannelPlan();
    renderMarkdownInto("guild-ai-output", "", "No LazyDev guild action run yet.");
    setOutput("Channel plan cleared.");
  });

  // ------------------------------------------------------------ Pickers

  // A channel, role or member list drawn as chips with an "Add" menu
  // (markup from features/discord/ui/botsFormParts.ts).
  const knownUsers = new Map();
  const pickerNouns = { channel: "channel", role: "role", user: "member" };

  function pickerSource(node) {
    return node.dataset.pickerSave === "chat-mode" ? settingsUi.getSelectedChatModeSettings() : state;
  }
  function pickerValues(node) {
    const value = pickerSource(node)[node.dataset.pickerField];
    if (node.dataset.pickerMulti === "false") return value ? [String(value)] : [];
    return Array.isArray(value) ? value.map(String) : [];
  }
  function pickerChoices(kind) {
    if (kind === "channel") return state.channels.filter(channel => !/category/i.test(String(channel.kind || "")));
    if (kind === "role") return Array.isArray(state.roles) ? state.roles : [];
    return [];
  }
  function pickerLabel(kind, id) {
    if (kind === "channel") {
      const channel = state.channels.find(item => item.id === id);
      return channel ? channel.name : id;
    }
    if (kind === "role") return state.roles.find(item => item.id === id)?.name || id;
    return knownUsers.get(id) || (state.selectedUser?.id === id ? state.selectedUser.displayName : id);
  }
  const pickerIcon = (kind, id) => {
    if (kind === "role") return "bi-person-badge";
    if (kind === "user") return "bi-person";
    const channel = state.channels.find(item => item.id === id);
    return channel?.isVoice ? "bi-volume-up" : /forum/i.test(String(channel?.kind || "")) ? "bi-chat-square-text" : "bi-hash";
  };

  function renderPicker(node) {
    const kind = node.dataset.pickerKind;
    const multi = node.dataset.pickerMulti !== "false";
    const values = pickerValues(node);
    const noun = pickerNouns[kind] || "item";
    node.replaceChildren();
    for (const id of values) {
      const token = document.createElement("span");
      token.className = "bots-token";
      const icon = document.createElement("i");
      icon.className = "bi " + pickerIcon(kind, id);
      icon.setAttribute("aria-hidden", "true");
      const text = document.createElement("span");
      text.textContent = pickerLabel(kind, id);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "bots-token-remove";
      remove.setAttribute("aria-label", "Remove " + text.textContent);
      remove.title = "Remove";
      remove.innerHTML = '<i class="bi bi-x" aria-hidden="true"></i>';
      remove.addEventListener("click", () => setPickerValues(node, values.filter(value => value !== id)));
      token.append(icon, text, remove);
      node.append(token);
    }
    if (!values.length && node.dataset.pickerEmpty) {
      const empty = document.createElement("span");
      empty.className = "bots-picker-empty";
      empty.textContent = node.dataset.pickerEmpty;
      node.append(empty);
    }
    if (kind === "user") {
      const add = document.createElement("button");
      add.type = "button";
      add.className = "bots-picker-add bots-btn bots-btn-quiet";
      const user = state.selectedUser;
      const canAdd = Boolean(user?.id) && !values.includes(user.id);
      add.disabled = !canAdd;
      add.title = user?.id ? (canAdd ? "" : user.displayName + " is already listed") : "Pick a member in the rail's direct messages first";
      add.innerHTML = '<i class="bi bi-plus-lg" aria-hidden="true"></i>';
      const label = document.createElement("span");
      label.textContent = user?.id ? "Add " + user.displayName : "Add member";
      add.append(label);
      add.addEventListener("click", () => {
        if (!state.selectedUser?.id) return;
        knownUsers.set(state.selectedUser.id, state.selectedUser.displayName);
        setPickerValues(node, multi ? [...values, state.selectedUser.id] : [state.selectedUser.id]);
      });
      node.append(add);
      return;
    }
    const choices = pickerChoices(kind).filter(item => multi ? !values.includes(item.id) : item.id !== values[0]);
    const select = document.createElement("select");
    select.className = "bots-picker-add";
    select.setAttribute("aria-label", (multi ? "Add a " : "Choose a ") + noun);
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = !state.selectedGuildId ? "Pick a server first" : multi ? "+ Add " + noun : values.length ? "Change" : "Choose " + noun;
    select.append(placeholder);
    for (const item of choices) {
      const option = document.createElement("option");
      option.value = item.id;
      option.textContent = (kind === "channel" ? (item.isVoice ? "Voice: " : "#") : "") + item.name;
      select.append(option);
    }
    select.disabled = !state.selectedGuildId || choices.length === 0;
    select.addEventListener("change", () => {
      if (!select.value) return;
      setPickerValues(node, multi ? [...values, select.value] : [select.value]);
    });
    node.append(select);
  }

  function setPickerValues(node, next) {
    const field = node.dataset.pickerField;
    const multi = node.dataset.pickerMulti !== "false";
    const value = multi ? [...new Set(next)] : (next[0] || "");
    const mode = node.dataset.pickerSave || "form";
    if (mode === "chat-mode") {
      if (!requireChannel()) return;
      // Keep what is typed in the form: updating re-renders it from state.
      settingsUi.updateSelectedChatModeSettings({
        enabled: byId("chat-mode-enabled")?.checked === true,
        requireMentionOrReply: byId("chat-mode-require-mention")?.checked === true,
        cooldownSeconds: readInt("chat-mode-cooldown-seconds", 30),
        systemPrompt: byId("chat-mode-system-prompt")?.value || "",
        [field]: value
      });
      markDirty(node.closest("[data-form-save]"));
    } else {
      state[field] = value;
      if (mode === "guild") {
        void saveGuildSettings({ [field]: multi ? value : (value || null) }, "Saved.").catch(error => setOutput(error.message));
      } else {
        markDirty(node.closest("[data-form-save]"));
      }
    }
    renderPicker(node);
  }

  function renderPickers() {
    document.querySelectorAll(".bots-picker[data-picker-field]").forEach(renderPicker);
  }

  // ------------------------------------------------------------ Unsaved changes

  function markDirty(form, dirty = true) {
    if (!form) return;
    form.classList.toggle("is-dirty", dirty);
    const label = form.querySelector("[data-form-state]");
    if (label) label.textContent = dirty ? "Unsaved changes" : "All changes saved";
  }
  document.querySelectorAll("[data-form-save]").forEach(form => {
    form.addEventListener("input", event => {
      if (!event.target.closest(".bots-picker, .bots-create")) markDirty(form);
    });
    form.addEventListener("change", event => {
      if (!event.target.closest(".bots-picker, .bots-create, [data-saves-itself]")) markDirty(form);
    });
  });
  // A save only clears the form whose fields it carried.
  const formMarkers = { "moderation-form": "antiSpamEnabled", "guild-bot-form": "botMode", "guild-chat-mode": "chatModeChannels", "guild-commands-form": "guildEnabledCommands" };
  window.addEventListener("bots:saved", event => {
    const { ok, body } = event.detail || {};
    if (!ok || !body) return;
    for (const [formId, field] of Object.entries(formMarkers)) {
      if (field in body) markDirty(byId(formId), false);
    }
  });

  // ------------------------------------------------------------ Moderation roles

  async function chooseRole(field, selectId, label) {
    const roleId = byId(selectId)?.value || "";
    state[field] = roleId;
    await saveGuildSettings({ [field]: roleId || null }, roleId ? `${label}: ${pickerLabel("role", roleId)}.` : `${label} turned off.`);
  }
  async function createRole(path, nameId, field, selectId, label) {
    const guildId = requireGuild();
    if (!guildId) return;
    const input = byId(nameId);
    const roleName = input?.value.trim() || input?.placeholder || label;
    const created = await request(path, { guildId, roleName });
    state.roles = [];
    await settingsUi.ensureGuildRolesLoaded();
    const roleId = created?.id || created?.roleId || created?.role?.id || state.roles.find(role => role.name === roleName)?.id || "";
    if (roleId) state[field] = roleId;
    if (input) input.value = "";
    input?.closest("details")?.removeAttribute("open");
    fillRoleSelects();
    renderPickers();
    setOutput(`Created ${roleName}.`);
  }
  for (const [field, selectId, label] of [["temporaryImageBlockRoleId", "temp-block-role-select", "Temporary block role"], ["investigationRoleId", "investigation-role-select", "Investigation role"]]) {
    const select = byId(selectId);
    if (!select) continue;
    select.dataset.savesItself = "true";
    select.addEventListener("change", () => void chooseRole(field, selectId, label).catch(error => setOutput(error.message)));
  }
  on("create-temp-block-role-button", () => createRole("/api/roles/create-temp-block", "temp-block-role-name", "temporaryImageBlockRoleId", "temp-block-role-select", "Image hold"));
  on("create-investigation-role-button", () => createRole("/api/roles/create-investigation", "investigation-role-name", "investigationRoleId", "investigation-role-select", "Investigation"));

  // ------------------------------------------------------------ Moderation log

  async function loadModerationLog() {
    const list = byId("feed-moderation");
    if (!list) return;
    const snapshot = await request("/api/state").catch(() => null);
    const events = Array.isArray(snapshot?.moderationEvents) ? snapshot.moderationEvents : [];
    const forGuild = state.selectedGuildId ? events.filter(event => !event.guildId || event.guildId === state.selectedGuildId) : events;
    list.replaceChildren();
    if (!forGuild.length) {
      const empty = document.createElement("div");
      empty.className = "bots-empty";
      empty.innerHTML = '<i class="bi bi-journal-check" aria-hidden="true"></i><span>Nothing moderated yet.</span>';
      list.append(empty);
      return;
    }
    for (const event of forGuild) {
      const item = document.createElement("article");
      item.className = "bots-log-item";
      const head = document.createElement("div");
      head.className = "bots-log-head";
      const type = document.createElement("strong");
      type.textContent = String(event.type || "Moderation");
      const when = document.createElement("time");
      when.textContent = formatDateTime(event.createdAt);
      head.append(type, when);
      const who = document.createElement("div");
      who.textContent = [event.username || event.userId || "Unknown member", event.reason || ""].filter(Boolean).join(": ");
      const meta = document.createElement("small");
      const channels = Array.isArray(event.channels) ? event.channels.map(id => "#" + pickerLabel("channel", id)).join(", ") : "";
      meta.textContent = [channels, event.deletedCount ? `${event.deletedCount} deleted` : "", event.timedOut ? "timed out" : "",
        Array.isArray(event.protectionReasons) && event.protectionReasons.length ? "protected: " + event.protectionReasons.join(", ") : ""].filter(Boolean).join(", ");
      item.append(head, who, meta);
      list.append(item);
    }
  }
  document.querySelector('[data-subview="moderation-log"]')?.addEventListener("click", () => void loadModerationLog());

  // ------------------------------------------------------------ Moderation simulator

  state.moderationTestImages = [];
  const readDataUrl = file => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("Couldn't read " + file.name));
    reader.readAsDataURL(file);
  });
  function renderModerationImages() {
    const list = byId("moderation-image-list");
    if (!list) return;
    list.replaceChildren();
    for (const image of state.moderationTestImages) {
      const item = document.createElement("div");
      item.className = "bots-thumb";
      const img = document.createElement("img");
      img.src = image.value;
      img.alt = image.name;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "bots-thumb-remove";
      remove.title = "Remove";
      remove.innerHTML = '<i class="bi bi-x-lg" aria-hidden="true"></i>';
      remove.setAttribute("aria-label", "Remove " + image.name);
      remove.addEventListener("click", () => {
        state.moderationTestImages = state.moderationTestImages.filter(entry => entry.id !== image.id);
        renderModerationImages();
      });
      item.append(img, remove);
      list.append(item);
    }
  }
  async function addModerationImages(files) {
    for (const file of [...(files || [])].filter(entry => (entry.type || "").startsWith("image/"))) {
      state.moderationTestImages.push({ id: crypto.randomUUID(), name: file.name, value: await readDataUrl(file) });
    }
    renderModerationImages();
  }
  on("browse-moderation-images-button", () => byId("moderation-image-input")?.click());
  byId("moderation-image-input")?.addEventListener("change", async event => {
    await addModerationImages(event.currentTarget.files);
    event.currentTarget.value = "";
  });
  const dropzone = byId("moderation-dropzone");
  dropzone?.addEventListener("dragover", event => event.preventDefault());
  dropzone?.addEventListener("drop", event => {
    event.preventDefault();
    void addModerationImages(event.dataTransfer?.files);
  });
  dropzone?.addEventListener("paste", event => void addModerationImages(event.clipboardData?.files));
  on("clear-moderation-images-button", () => {
    state.moderationTestImages = [];
    renderModerationImages();
  });
  on("simulate-moderation-button", async () => {
    const result = await request("/api/moderation/simulate", {
      guildId: state.selectedGuildId,
      text: byId("moderation-test-text")?.value || "",
      images: state.moderationTestImages.map(image => image.value)
    });
    const lines = [
      result.summary || "No summary.",
      "",
      `Spam filter on: ${result.featureEnabled ? "yes" : "no"}`,
      `Text rule hit: ${result.matchedTextRule ? "yes" + (result.textRuleReason ? " (" + result.textRuleReason + ")" : "") : "no"}`,
      `Duplicate post: ${result.wouldFlagDuplicatePost ? "yes" : "no"}`,
      `Images checked: ${result.imageCount}${result.imageAnalysisEnabled ? "" : " (image scanning is off)"}`,
      `Image flagged: ${result.imageFlagged ? "yes" + (result.imageReason ? " (" + result.imageReason + ")" : "") : "no"}`
    ];
    const output = byId("moderation-simulation-output");
    if (output) output.textContent = lines.join("\n");
    setOutput("Moderation test finished.");
  });
  on("clear-moderation-simulation-button", () => {
    const output = byId("moderation-simulation-output");
    if (output) output.textContent = "No test run yet.";
    setElementValue("moderation-test-text", "");
    state.moderationTestImages = [];
    renderModerationImages();
  });

  // ------------------------------------------------------------ Automation image sources

  for (const [buttonId, fileId, targetId] of [
    ["scheduled-model-image-browse-button", "scheduled-model-image-file", "scheduled-model-image"],
    ["join-model-image-browse-button", "join-model-image-file", "join-model-image"]
  ]) {
    on(buttonId, () => byId(fileId)?.click());
    byId(fileId)?.addEventListener("change", async event => {
      const input = event.currentTarget;
      const file = input.files?.[0];
      input.value = "";
      if (!file) return;
      try {
        const uploaded = await request("/api/model-image-upload", { fileName: file.name || "model-source.png", dataUrl: await readDataUrl(file) });
        const target = byId(targetId);
        if (target && uploaded?.path) {
          target.value = uploaded.path;
          target.dispatchEvent(new Event("input", { bubbles: true }));
          target.dispatchEvent(new Event("change", { bubbles: true }));
        }
        setOutput("Source image uploaded.");
      } catch (error) {
        setOutput(error instanceof Error ? error.message : String(error));
      }
    });
  }

  // ------------------------------------------------------------ start

  // The header and tabs stay pinned; the Save bars stick right below them.
  const hostTop = document.querySelector(".bots-host-top");
  if (hostTop && typeof ResizeObserver === "function") {
    const syncTop = () => document.querySelector(".bots-host")?.style.setProperty("--bots-top-height", hostTop.offsetHeight + "px");
    new ResizeObserver(syncTop).observe(hostTop);
    syncTop();
  }

  workspace.bindEvents();
  settingsUi.bindModerationSettingsEvents();
  automationView.bindCoreEvents?.();
  textSources.bindEvents();
  automationBoot.bindEvents();
  renderChannelPlan();
  renderInvites();
  void automationBoot.loadAutomationPresets().catch(error => setOutput(error.message));
  void automationBoot.refreshAutomationTextSources()?.catch?.(error => setOutput(error.message));
  void settingsUi.loadSelectedGuildSettings().catch(() => {});
})();
