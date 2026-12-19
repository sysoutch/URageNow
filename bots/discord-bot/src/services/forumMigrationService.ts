import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  ChannelType,
  PermissionFlagsBits,
  SnowflakeUtil,
  type CategoryChannel,
  type Client,
  type ForumChannel,
  type Guild,
  type GuildMember,
  type Message,
  type NewsChannel,
  type PublicThreadChannel,
  type TextChannel,
  type Webhook
} from "discord.js";
import type {
  ForumMigrationInput,
  ForumMigrationItem,
  ForumMigrationJob,
  ForumMigrationPlan
} from "@urage/shared/dashboard/types";

// Turns the text channels of one category into posts of one forum channel.
// Nothing is ever deleted: old channels stay, or get a link and become
// read-only. Progress is stored per channel, so a second run continues in the
// same posts instead of creating duplicates.

const MAX_MESSAGE_LENGTH = 2000;
const MAX_TITLE_LENGTH = 100;
const HISTORY_PAGE_SIZE = 100;
const RECENT_MESSAGE_COUNT = 100;
const THREAD_ARCHIVE_MINUTES = 10080;
const WEBHOOK_NAME = "URage forum move";
const MOVED_NOTE = "This channel moved to";
const REASON = "Category moved into a forum from the URage dashboard";

type SourceChannel = TextChannel | NewsChannel;

type ChannelProgress = {
  forumId: string;
  threadId: string;
  lastMessageId: string | null;
  linked: boolean;
};

/** guildId -> source channel id -> progress */
type StoredProgress = Record<string, Record<string, ChannelProgress>>;

type ForumMigrationDependencies = {
  client: Client;
  dataDirectory: string;
  requireGuildBotMember: (guildId: string) => Promise<GuildMember>;
  ensureGuildPermission: (member: GuildMember, permission: bigint, label: string) => void;
  onFinished?: (guildId: string, job: ForumMigrationJob) => void;
};

/** "🔓give-me-permission" becomes "🔓 Give me permission", "🤖ai" becomes "🤖 AI". */
export function forumPostTitle(channelName: string): string {
  const match = /^([^\p{L}\p{N}]*)(.*)$/u.exec(channelName.trim());
  const symbols = (match?.[1] ?? "").replace(/[-_|┃│・·\s]+/gu, "");
  const words = (match?.[2] ?? "").replace(/[-_\s]+/g, " ").trim();
  const label = words.length <= 2 ? words.toUpperCase() : words.charAt(0).toUpperCase() + words.slice(1);
  const title = [symbols, label].filter(Boolean).join(" ");
  return (title || channelName).slice(0, MAX_TITLE_LENGTH);
}

/** Splits text for Discord's message limit, at line breaks or spaces where possible. */
export function splitMessageText(text: string, limit = MAX_MESSAGE_LENGTH): string[] {
  const parts: string[] = [];
  let rest = text;
  while (rest.length > limit) {
    const lineBreak = rest.lastIndexOf("\n", limit);
    const space = rest.lastIndexOf(" ", limit);
    const cut = lineBreak > limit / 2 ? lineBreak : space > limit / 2 ? space : limit;
    parts.push(rest.slice(0, cut));
    rest = rest.slice(cut).trimStart();
  }
  if (rest) parts.push(rest);
  return parts;
}

/** Discord rejects webhook names that contain its own brand names. */
export function webhookAuthorName(name: string): string {
  const safe = name.replace(/discord/gi, "disc0rd").replace(/clyde/gi, "c1yde").trim().slice(0, 80);
  return safe || "Member";
}

function isSourceChannel(channel: unknown): channel is SourceChannel {
  const type = (channel as { type?: ChannelType } | null)?.type;
  return type === ChannelType.GuildText || type === ChannelType.GuildAnnouncement;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function createForumMigrationService(dependencies: ForumMigrationDependencies) {
  const progressPath = path.join(dependencies.dataDirectory, "discord-forum-migrations.json");
  const jobs = new Map<string, ForumMigrationJob>();
  const cancelled = new Set<string>();

  async function readProgress(): Promise<StoredProgress> {
    try {
      return JSON.parse(await readFile(progressPath, "utf8")) as StoredProgress;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
      // Starting over here would create every post a second time.
      throw new Error(`The saved progress of earlier forum moves can't be read (${progressPath}): ${errorText(error)}`);
    }
  }

  // Two servers can migrate at once, so updates to the shared file are queued.
  let pendingWrite: Promise<void> = Promise.resolve();
  function saveProgress(guildId: string, channelId: string, entry: ChannelProgress): Promise<void> {
    const write = pendingWrite.then(async () => {
      const stored = await readProgress();
      stored[guildId] = { ...stored[guildId], [channelId]: entry };
      await mkdir(path.dirname(progressPath), { recursive: true });
      await writeFile(`${progressPath}.tmp`, JSON.stringify(stored, null, 2));
      await rename(`${progressPath}.tmp`, progressPath);
    });
    pendingWrite = write.catch(() => undefined);
    return write;
  }

  function resolveGuild(guildId: string): Guild {
    const guild = dependencies.client.guilds.cache.get(guildId);
    if (!guild) throw new Error("Guild not found.");
    return guild;
  }

  function sourceChannelsOf(guild: Guild, categoryId: string): SourceChannel[] {
    return [...guild.channels.cache.values()]
      .filter((channel): channel is SourceChannel => isSourceChannel(channel) && channel.parentId === categoryId)
      .sort((left, right) => left.rawPosition - right.rawPosition);
  }

  /** The category is open to everyone, this channel is not. */
  function isPrivateInCategory(guild: Guild, category: CategoryChannel, channel: SourceChannel): boolean {
    const everyone = guild.roles.everyone;
    return category.permissionsFor(everyone)?.has(PermissionFlagsBits.ViewChannel) === true
      && channel.permissionsFor(everyone)?.has(PermissionFlagsBits.ViewChannel) !== true;
  }

  function canRead(member: GuildMember, channel: SourceChannel): boolean {
    return channel.permissionsFor(member)?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory]) === true;
  }

  async function getPlan(guildId: string): Promise<ForumMigrationPlan> {
    const guild = resolveGuild(guildId);
    await guild.channels.fetch();
    const member = await dependencies.requireGuildBotMember(guildId);
    const categories = [...guild.channels.cache.values()]
      .filter((channel): channel is CategoryChannel => channel.type === ChannelType.GuildCategory)
      .sort((left, right) => left.rawPosition - right.rawPosition)
      .map(category => ({
        id: category.id,
        name: category.name,
        channels: sourceChannelsOf(guild, category.id).map(channel => ({
          id: channel.id,
          name: channel.name,
          title: forumPostTitle(channel.name),
          readable: canRead(member, channel),
          private: isPrivateInCategory(guild, category, channel)
        }))
      }))
      .filter(category => category.channels.length > 0);
    return {
      categories,
      canManageChannels: member.permissions.has(PermissionFlagsBits.ManageChannels),
      canUseAuthorNames: member.permissions.has(PermissionFlagsBits.ManageWebhooks)
    };
  }

  async function findOrCreateForum(guild: Guild, category: CategoryChannel, name: string, sources: SourceChannel[]): Promise<ForumChannel> {
    const existing = guild.channels.cache.find((channel): channel is ForumChannel =>
      channel.type === ChannelType.GuildForum && channel.parentId === category.id && channel.name.toLowerCase() === name.toLowerCase()
    );
    if (existing) return existing;
    const created = await guild.channels.create({
      name,
      type: ChannelType.GuildForum,
      parent: category.id,
      nsfw: sources.some(channel => channel.nsfw),
      defaultAutoArchiveDuration: THREAD_ARCHIVE_MINUTES,
      permissionOverwrites: category.permissionOverwrites.cache.map(overwrite => ({
        id: overwrite.id, type: overwrite.type, allow: overwrite.allow, deny: overwrite.deny
      })),
      reason: REASON
    });
    return created as ForumChannel;
  }

  async function openPost(guildId: string, forum: ForumChannel, channel: SourceChannel, title: string, entry: ChannelProgress | undefined): Promise<{ thread: PublicThreadChannel; progress: ChannelProgress; reused: boolean }> {
    if (entry && entry.forumId === forum.id) {
      const known = await forum.threads.fetch(entry.threadId).catch(error => {
        // 10003: the post was deleted, so it is created again.
        if ((error as { code?: number }).code === 10003) return null;
        throw error;
      });
      if (known) {
        if (known.archived) await known.setArchived(false, REASON);
        return { thread: known as PublicThreadChannel, progress: entry, reused: true };
      }
    }
    const topic = channel.topic?.trim();
    const footer = `-# Moved from <#${channel.id}>`;
    const thread = await forum.threads.create({
      name: title,
      autoArchiveDuration: THREAD_ARCHIVE_MINUTES,
      message: {
        content: topic ? `${topic.slice(0, MAX_MESSAGE_LENGTH - footer.length - 2)}\n\n${footer}` : footer,
        allowedMentions: { parse: [] }
      },
      reason: REASON
    });
    const progress = { forumId: forum.id, threadId: thread.id, lastMessageId: null, linked: false };
    await saveProgress(guildId, channel.id, progress);
    return { thread: thread as unknown as PublicThreadChannel, progress, reused: false };
  }

  async function copyMessage(message: Message, thread: PublicThreadChannel, webhook: Webhook | null): Promise<boolean> {
    const authorName = message.member?.displayName ?? message.author.displayName;
    const date = `-# <t:${Math.floor(message.createdTimestamp / 1000)}:f>`;
    const stickers = message.stickers.map(sticker => `[Sticker: ${sticker.name}](${sticker.url})`);
    const poll = message.poll ? [`**Poll: ${message.poll.question.text ?? ""}**`, ...message.poll.answers.map(answer => `- ${answer.text ?? ""}`)] : [];
    const body = [message.content, ...poll, ...stickers].filter(Boolean).join("\n");
    const header = webhook ? "" : `**${authorName}**\n`;
    const files = message.attachments.map(attachment => ({ attachment: attachment.url, name: attachment.name, description: attachment.description ?? undefined }));
    // Link previews come back on their own; only embeds written by bots are copied.
    const embeds = message.embeds.filter(embed => embed.data.type === "rich").map(embed => embed.toJSON());

    const send = (content: string, extra: { files?: typeof files; embeds?: typeof embeds }) => {
      const payload = { content, ...extra, allowedMentions: { parse: [] } };
      return webhook
        ? webhook.send({ ...payload, threadId: thread.id, username: webhookAuthorName(authorName), avatarURL: message.author.displayAvatarURL({ extension: "png", size: 128 }) })
        : thread.send(payload);
    };

    const parts = splitMessageText([`${header}${body}`.trim(), date].filter(Boolean).join("\n"));
    for (const part of parts.slice(0, -1)) await send(part, {});
    const last = parts.at(-1) ?? date;
    if (!files.length) {
      await send(last, { embeds });
      return true;
    }
    try {
      await send(last, { embeds, files });
      return true;
    } catch (error) {
      // 40005: larger than this server accepts. Link to the original instead.
      const { code, status } = error as { code?: number | string; status?: number };
      if (code !== 40005 && status !== 413) throw error;
      for (const part of splitMessageText(`${last}\n-# Files too large to copy: ${message.url}`)) await send(part, {});
      if (embeds.length) await send("", { embeds });
      return false;
    }
  }

  async function copyHistory(guildId: string, channel: SourceChannel, thread: PublicThreadChannel, progress: ChannelProgress, item: ForumMigrationItem, webhook: Webhook | null, recentOnly: boolean): Promise<void> {
    // Messages sent while copying (and our own link) are left out.
    const end = BigInt(SnowflakeUtil.generate().toString());
    let after = progress.lastMessageId;
    if (!after && recentOnly) {
      const recent = await channel.messages.fetch({ limit: RECENT_MESSAGE_COUNT });
      const oldest = recent.last();
      if (!oldest) return;
      after = String(BigInt(oldest.id) - 1n);
    }
    for (;;) {
      const page = await channel.messages.fetch({ after: after ?? "0", limit: HISTORY_PAGE_SIZE, cache: false });
      const ordered = [...page.values()].sort((left, right) => (BigInt(left.id) < BigInt(right.id) ? -1 : 1));
      if (!ordered.length) return;
      for (const message of ordered) {
        if (cancelled.has(guildId) || BigInt(message.id) > end) return;
        after = message.id;
        const isMovedNote = message.author.id === dependencies.client.user?.id && message.content.startsWith(MOVED_NOTE);
        if (!message.system && !isMovedNote) {
          if (!await copyMessage(message, thread, webhook)) item.linkedFiles += 1;
          item.copied += 1;
        }
        progress.lastMessageId = message.id;
        await saveProgress(guildId, channel.id, progress);
      }
    }
  }

  async function closeOldChannel(guild: Guild, channel: SourceChannel, thread: PublicThreadChannel, progress: ChannelProgress, mode: ForumMigrationInput["oldChannels"]): Promise<void> {
    if (mode === "keep") return;
    if (!progress.linked) {
      await channel.send({ content: `${MOVED_NOTE} <#${thread.id}>.`, allowedMentions: { parse: [] } });
      progress.linked = true;
      await saveProgress(guild.id, channel.id, progress);
    }
    if (mode === "read-only") {
      await channel.permissionOverwrites.edit(guild.roles.everyone, {
        SendMessages: false, CreatePublicThreads: false, CreatePrivateThreads: false, SendMessagesInThreads: false
      }, { reason: REASON });
    }
  }

  async function run(guild: Guild, category: CategoryChannel, sources: SourceChannel[], input: ForumMigrationInput, job: ForumMigrationJob, member: GuildMember): Promise<void> {
    let webhook: Webhook | null = null;
    try {
      const forum = await findOrCreateForum(guild, category, input.forumName, sources);
      job.forumId = forum.id;
      const stored = (await readProgress())[guild.id] ?? {};
      if (input.messages !== "none" && member.permissions.has(PermissionFlagsBits.ManageWebhooks)) {
        webhook = await forum.createWebhook({ name: WEBHOOK_NAME, reason: REASON });
      }
      // Forums list the newest post first, so the last channel goes first.
      for (const channel of [...sources].reverse()) {
        if (cancelled.has(guild.id)) break;
        const item = job.items.find(entry => entry.channelId === channel.id)!;
        item.status = "running";
        try {
          const { thread, progress, reused } = await openPost(guild.id, forum, channel, item.title, stored[channel.id]);
          item.threadId = thread.id;
          item.reused = reused;
          if (input.messages !== "none") {
            await copyHistory(guild.id, channel, thread, progress, item, webhook, input.messages === "recent");
          }
          if (cancelled.has(guild.id)) {
            item.status = "stopped";
            break;
          }
          await closeOldChannel(guild, channel, thread, progress, input.oldChannels);
          item.status = "done";
        } catch (error) {
          item.status = "failed";
          item.error = errorText(error);
        }
      }
      job.status = cancelled.has(guild.id) ? "stopped" : "done";
    } catch (error) {
      job.status = "failed";
      job.error = errorText(error);
    } finally {
      await webhook?.delete(REASON).catch(error => console.warn("Could not remove the forum move webhook:", errorText(error)));
      cancelled.delete(guild.id);
      dependencies.onFinished?.(guild.id, job);
    }
  }

  async function start(guildId: string, input: ForumMigrationInput): Promise<ForumMigrationJob> {
    if (jobs.get(guildId)?.status === "running") throw new Error("A forum move is already running for this server.");
    const guild = resolveGuild(guildId);
    const member = await dependencies.requireGuildBotMember(guildId);
    dependencies.ensureGuildPermission(member, PermissionFlagsBits.ManageChannels, "Manage Channels");
    const category = guild.channels.cache.get(input.categoryId);
    if (category?.type !== ChannelType.GuildCategory) throw new Error("Choose a category first.");
    const chosen = new Map(input.channels.map(channel => [channel.id, channel.title?.trim()]));
    const sources = sourceChannelsOf(guild, category.id).filter(channel => chosen.has(channel.id));
    if (!sources.length) throw new Error("Choose at least one text channel of this category.");
    const unreadable = input.messages === "none" ? undefined : sources.find(channel => !canRead(member, channel));
    if (unreadable) throw new Error(`The bot can't read #${unreadable.name}. Give it access or leave the channel out.`);
    // Checked again because another request may have started during the awaits.
    if (jobs.get(guildId)?.status === "running") throw new Error("A forum move is already running for this server.");

    const job: ForumMigrationJob = {
      status: "running",
      forumId: null,
      forumName: input.forumName,
      error: null,
      items: sources.map(channel => ({
        channelId: channel.id,
        name: channel.name,
        title: (chosen.get(channel.id) || forumPostTitle(channel.name)).slice(0, MAX_TITLE_LENGTH),
        status: "waiting",
        threadId: null,
        reused: false,
        copied: 0,
        linkedFiles: 0,
        error: null
      }))
    };
    jobs.set(guildId, job);
    void run(guild, category, sources, input, job, member);
    return job;
  }

  return {
    getPlan,
    start,
    getJob: (guildId: string): ForumMigrationJob | null => jobs.get(guildId) ?? null,
    stop(guildId: string): ForumMigrationJob | null {
      const job = jobs.get(guildId) ?? null;
      if (job?.status === "running") cancelled.add(guildId);
      return job;
    }
  };
}
