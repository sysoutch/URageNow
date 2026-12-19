// Guild > Channels > "Move a category into a forum": lists the category's
// text channels with an editable post title each, starts the move in the bot
// and shows its progress in the same list.
function createBotsForumMove({ byId, request, requireGuild, setOutput, on, onFinished }) {
  const POLL_MS = 1500;
  const STATUS = {
    waiting: { icon: "bi-clock", text: "Waiting" },
    running: { icon: "bi-arrow-repeat", text: "Moving" },
    done: { icon: "bi-check2", text: "Done" },
    stopped: { icon: "bi-pause", text: "Stopped" },
    failed: { icon: "bi-exclamation-triangle", text: "Failed" }
  };
  let plan = null;
  let job = null;
  let guildId = "";
  let pollTimer = 0;
  let followedRow = null;
  // The last suggestion, so a name the user typed is never replaced.
  let suggestedName = "";

  const list = () => byId("forum-move-list");
  const category = () => plan?.categories.find(entry => entry.id === byId("forum-move-category")?.value) || null;
  const checkedRows = () => [...(list()?.querySelectorAll("[data-forum-move-channel]") || [])].filter(row => row.querySelector("input[type=checkbox]").checked);
  const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function forumNameFor(categoryName) {
    return categoryName.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 100) || "forum";
  }

  function renderCategories() {
    const select = byId("forum-move-category");
    if (!select) return;
    const previous = select.value;
    select.replaceChildren(...plan.categories.map(entry => new Option(`${entry.name} (${entry.channels.length})`, entry.id)));
    const largest = [...plan.categories].sort((left, right) => right.channels.length - left.channels.length)[0];
    select.value = plan.categories.some(entry => entry.id === previous) ? previous : largest?.id || "";
  }

  function renderChannels() {
    const host = list();
    if (!host) return;
    const current = category();
    const name = byId("forum-move-name");
    if (current && name && (!name.value.trim() || name.value === suggestedName)) {
      suggestedName = forumNameFor(current.name);
      name.value = suggestedName;
    }
    host.replaceChildren(...(current?.channels || []).map(channel => {
      const row = element("div", "bots-forum-row");
      row.dataset.forumMoveChannel = channel.id;
      const check = element("input");
      check.type = "checkbox";
      // A private channel would become visible to everyone who sees the forum.
      check.checked = channel.readable && !channel.private;
      check.disabled = !channel.readable;
      check.setAttribute("aria-label", `Move #${channel.name}`);
      const title = element("input");
      title.type = "text";
      title.maxLength = 100;
      title.value = channel.title;
      title.setAttribute("aria-label", `Post title for #${channel.name}`);
      const source = element("span", "bots-forum-source", `#${channel.name}`);
      source.title = `#${channel.name}`;
      const note = element("span", "bots-forum-state");
      if (!channel.readable) note.append(element("i", "bi bi-eye-slash"), "No access");
      else if (channel.private) {
        note.append(element("i", "bi bi-lock"), "Private");
        note.title = "Not everyone can see this channel. Its post would be visible to everyone who can see the forum.";
      }
      row.append(check, title, source, note);
      return row;
    }));
    if (!current) host.append(element("p", "bots-note", "This server has no category with text channels."));
    renderSummary();
  }

  function renderSummary() {
    const running = job?.status === "running";
    const count = checkedRows().length;
    const selectable = list()?.querySelectorAll("input[type=checkbox]:not(:disabled)").length || 0;
    const start = byId("forum-move-start-button");
    const stop = byId("forum-move-stop-button");
    const all = byId("forum-move-all-button");
    byId("forum-move-count").textContent = running ? "" : `${count} of ${plural(list()?.querySelectorAll("[data-forum-move-channel]").length || 0, "channel")}`;
    if (all) {
      all.hidden = running || !selectable;
      all.querySelector("span").textContent = count >= selectable ? "Select none" : "Select all";
    }
    if (start) {
      start.hidden = running;
      start.disabled = !count || plan?.canManageChannels === false;
      start.querySelector("span").textContent = job ? "Run again" : count ? `Create forum with ${plural(count, "post")}` : "Create forum";
    }
    if (stop) stop.hidden = !running;
    document.querySelectorAll("#forum-move-card :is(select, input)").forEach(node => {
      if (node.type === "checkbox" && node.closest(".bots-forum-row")?.querySelector(".bi-eye-slash")) return;
      node.disabled = running;
    });

    const notes = [];
    if (plan?.canManageChannels === false) notes.push('The bot needs the "Manage Channels" permission on this server.');
    if (byId("forum-move-messages")?.value !== "none" && plan?.canUseAuthorNames === false) {
      notes.push('Give the bot "Manage Webhooks" to keep author names and avatars. Without it, the bot posts the copies and writes the name on top.');
    }
    byId("forum-move-hint").textContent = notes.join(" ");
  }

  function renderJob() {
    const progress = byId("forum-move-progress");
    if (!progress) return;
    progress.hidden = !job;
    if (job) {
      const finished = job.items.filter(item => item.status === "done" || item.status === "failed").length;
      const failed = job.items.filter(item => item.status === "failed").length;
      const copied = job.items.reduce((sum, item) => sum + item.copied, 0);
      const linked = job.items.reduce((sum, item) => sum + item.linkedFiles, 0);
      const bar = progress.querySelector("progress");
      bar.max = job.items.length;
      bar.value = finished;
      const lead = {
        running: `Moving into ${job.forumName}: ${finished} of ${plural(job.items.length, "channel")}`,
        done: failed ? `Finished with ${plural(failed, "problem")}. Run it again to retry.` : `Moved ${plural(job.items.length, "channel")} into ${job.forumName}`,
        stopped: "Stopped. Run it again to continue where it left off",
        failed: `Could not move the category: ${job.error || "unknown error"}`
      }[job.status];
      progress.querySelector("p").textContent = [lead, copied ? `${plural(copied, "message")} copied` : "", linked ? `${plural(linked, "message")} with files too large to copy, linked instead` : ""].filter(Boolean).join(" · ");
      progress.dataset.state = failed && job.status === "done" ? "failed" : job.status;
      for (const item of job.items) {
        const row = list()?.querySelector(`[data-forum-move-channel="${CSS.escape(item.channelId)}"]`);
        if (!row) continue;
        const status = STATUS[item.status] || STATUS.waiting;
        const note = row.querySelector(".bots-forum-state");
        row.dataset.state = item.status;
        row.querySelector("input[type=checkbox]").checked = true;
        row.querySelector("input[type=text]").value = item.title;
        note.replaceChildren(element("i", `bi ${status.icon}`), item.status === "running" && item.copied ? plural(item.copied, "message") : status.text);
        note.title = item.error || (item.reused ? "Continued in the post from an earlier run" : "");
        let error = row.querySelector(".bots-forum-error");
        if (item.error && !error) row.append(error = element("p", "bots-forum-error"));
        if (error) error.textContent = item.error || "";
      }
    }
    const running = list()?.querySelector('[data-state="running"]');
    if (running && job?.status === "running" && running !== followedRow) {
      followedRow = running;
      list().scrollTop += running.getBoundingClientRect().top - list().getBoundingClientRect().top - list().clientHeight / 2;
    }
    renderSummary();
  }

  function poll() {
    clearTimeout(pollTimer);
    if (job?.status !== "running") return;
    const polledGuild = guildId;
    pollTimer = setTimeout(async () => {
      try {
        const data = await request(`/api/forum-migration/job?guildId=${encodeURIComponent(polledGuild)}`);
        if (polledGuild !== guildId) return;
        job = data.job || job;
        renderJob();
        if (job.status !== "running") onFinished?.();
      } catch (error) {
        setOutput(error instanceof Error ? error.message : String(error));
      }
      if (polledGuild === guildId) poll();
    }, POLL_MS);
  }

  async function load(nextGuildId) {
    if (!byId("forum-move-card") || !nextGuildId) return;
    if (nextGuildId !== guildId) {
      clearTimeout(pollTimer);
      suggestedName = "";
      byId("forum-move-name").value = "";
    }
    guildId = nextGuildId;
    const data = await request(`/api/forum-migration?guildId=${encodeURIComponent(nextGuildId)}`);
    if (nextGuildId !== guildId) return;
    plan = data.plan;
    job = data.job;
    renderCategories();
    const jobCategory = job && plan.categories.find(entry => entry.channels.some(channel => channel.id === job.items[0]?.channelId));
    if (jobCategory) byId("forum-move-category").value = jobCategory.id;
    renderChannels();
    renderJob();
    poll();
  }

  byId("forum-move-category")?.addEventListener("change", () => {
    if (job?.status !== "running") job = null;
    renderChannels();
    renderJob();
  });
  byId("forum-move-messages")?.addEventListener("change", renderSummary);
  list()?.addEventListener("change", event => {
    if (event.target.type === "checkbox") renderSummary();
  });
  byId("forum-move-all-button")?.addEventListener("click", () => {
    const boxes = [...list().querySelectorAll("input[type=checkbox]:not(:disabled)")];
    const checked = !boxes.every(box => box.checked);
    boxes.forEach(box => { box.checked = checked; });
    renderSummary();
  });
  on("forum-move-start-button", async () => {
    const selectedGuild = requireGuild();
    if (!selectedGuild) return;
    const data = await request("/api/forum-migration/start", {
      guildId: selectedGuild,
      categoryId: byId("forum-move-category").value,
      forumName: byId("forum-move-name").value.trim(),
      channels: checkedRows().map(row => ({ id: row.dataset.forumMoveChannel, title: row.querySelector("input[type=text]").value.trim() })),
      messages: byId("forum-move-messages").value,
      oldChannels: byId("forum-move-old-channels").value
    });
    job = data.job;
    renderJob();
    poll();
  });
  on("forum-move-stop-button", async () => {
    await request("/api/forum-migration/stop", { guildId });
    setOutput("Stopping after the current message.");
  });

  return { load, refresh: renderSummary };
}
