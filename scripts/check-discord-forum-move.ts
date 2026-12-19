// Moves a category into a forum on a simulated Discord server: order, author
// names, files that are too large, resuming, private channels and failures.
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ChannelType, Collection, PermissionFlagsBits, PermissionsBitField, SnowflakeUtil } from "discord.js";
import { createForumMigrationService, forumPostTitle, splitMessageText, webhookAuthorName } from "../bots/discord-bot/src/services/forumMigrationService.js";

assert.equal(forumPostTitle("🔓give-me-permission-to-post"), "🔓 Give me permission to post");
assert.equal(forumPostTitle("👱1st-person"), "👱 1st person");
assert.equal(forumPostTitle("✈️airplanes"), "✈️ Airplanes");
assert.equal(forumPostTitle("general"), "General");
assert.equal(forumPostTitle("🤖ai"), "🤖 AI");
assert.equal(forumPostTitle("🎮"), "🎮");
assert.deepEqual(splitMessageText("a".repeat(2500)).map(part => part.length), [2000, 500]);
assert.ok(splitMessageText(`${"word ".repeat(700)}`).every(part => part.length <= 2000));
assert.equal(webhookAuthorName("Discord Dave"), "disc0rd Dave");

const dataDirectory = await mkdtemp(path.join(os.tmpdir(), "urage-forum-move-"));
const hourAgo = Date.now() - 3_600_000;
let sequence = 0;
const nextId = (offset = 0) => String(SnowflakeUtil.generate({ timestamp: hourAgo + (sequence += 1000) + offset }));
const readable = new PermissionsBitField([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory]);
const hidden = new PermissionsBitField(0n);

type Sent = { threadId: string; username?: string; content: string; files?: unknown[]; parse: unknown };
const sent: Sent[] = [];
const order: string[] = [];
let webhooksOpen = 0;
let allowWebhooks = true;
let failThreadFor = "";

function message(content: string, extra: Record<string, unknown> = {}) {
  const id = nextId();
  return {
    id, content, system: false, url: `https://discord.com/channels/g/c/${id}`, createdTimestamp: hourAgo,
    author: { id: "u1", displayName: "Pixel", displayAvatarURL: () => "https://cdn/avatar.png" },
    member: { displayName: "Pixel Pete" }, attachments: new Collection<string, unknown>(), stickers: new Collection<string, unknown>(), embeds: [], poll: null, ...extra
  };
}

function textChannel(id: string, name: string, rawPosition: number, messages: Array<ReturnType<typeof message>>, options: { private?: boolean; type?: ChannelType } = {}) {
  const channel = {
    id, name, rawPosition, type: options.type ?? ChannelType.GuildText, parentId: "cat", nsfw: false, topic: `About ${name}`,
    edits: [] as unknown[], posted: [] as string[],
    permissionsFor: (target: { id: string }) => target.id === "everyone" && options.private ? hidden : readable,
    permissionOverwrites: { edit: async (_role: unknown, change: unknown) => { channel.edits.push(change); } },
    send: async ({ content }: { content: string }) => { channel.posted.push(content); messages.push(message(content, { author: { id: "bot", displayName: "URage", displayAvatarURL: () => "" } })); },
    messages: {
      fetch: async ({ after, limit }: { after?: string; limit: number }) => {
        const matching = messages.filter(entry => after === undefined || BigInt(entry.id) > BigInt(after));
        const page = after === undefined ? matching.slice(-limit) : matching.slice(0, limit);
        return new Collection([...page].reverse().map(entry => [entry.id, entry]));
      }
    }
  };
  return channel;
}

const longHistory = Array.from({ length: 230 }, (_, index) => message(`line ${index}`));
const tooLarge = message("big file", { attachments: new Collection([["a", { url: "https://cdn/big.zip", name: "big.zip", description: null }]]) });
const cars = textChannel("c1", "🚗cars", 1, longHistory);
const shaders = textChannel("c2", "shaders", 2, [message("hi @everyone"), message("joined", { system: true }), tooLarge, message("x".repeat(2000))]);
const staff = textChannel("c3", "staff-notes", 3, [message("secret")], { private: true });
const voice = textChannel("c4", "voice", 4, [], { type: ChannelType.GuildVoice });

const threads = new Map<string, { id: string; name: string; archived: boolean; send: (payload: { content: string; files?: unknown[]; allowedMentions: { parse: unknown } }) => Promise<void> }>();
const forumCreates: Array<{ permissionOverwrites: unknown }> = [];
const deliver = (threadId: string, payload: { content: string; files?: unknown[]; username?: string; allowedMentions: { parse: unknown } }) => {
  if (payload.files?.some(file => (file as { name: string }).name === "big.zip")) throw Object.assign(new Error("Request entity too large"), { code: 40005, status: 413 });
  assert.ok(payload.content.length <= 2000, "Discord rejects messages above 2000 characters");
  sent.push({ threadId, username: payload.username, content: payload.content, files: payload.files, parse: payload.allowedMentions.parse });
};
function createForum(name: string) {
  return {
    id: "forum", name, type: ChannelType.GuildForum, parentId: "cat", rawPosition: 9,
    threads: {
      fetch: async (id: string) => threads.get(id) ?? Promise.reject(Object.assign(new Error("Unknown Channel"), { code: 10003 })),
      create: async ({ name: title, message: starter }: { name: string; message: { content: string } }) => {
        if (title === failThreadFor) throw new Error("Missing Permissions");
        assert.ok(starter.content.trim(), "A post needs text");
        const id = `t${threads.size + 1}`;
        const thread = { id, name: title, archived: false, send: async (payload: Parameters<typeof deliver>[1]) => deliver(id, payload) };
        threads.set(id, thread);
        order.push(title);
        return thread;
      }
    },
    createWebhook: async () => {
      webhooksOpen += 1;
      return { send: async (payload: Parameters<typeof deliver>[1] & { threadId: string }) => deliver(payload.threadId, payload), delete: async () => { webhooksOpen -= 1; } };
    }
  };
}
const category = { id: "cat", name: "Resources", type: ChannelType.GuildCategory, rawPosition: 0, parentId: null, permissionsFor: () => readable, permissionOverwrites: { cache: new Collection([["r", { id: "r", type: 0, allow: 1n, deny: 2n }]]) } };
const cache = new Collection<string, any>([category, voice, staff, shaders, cars].map(channel => [channel.id, channel]));
const guild = {
  id: "g", roles: { everyone: { id: "everyone" } },
  channels: { cache, fetch: async () => cache, create: async (options: { name: string; permissionOverwrites: unknown }) => { forumCreates.push(options); const forum = createForum(options.name); cache.set(forum.id, forum); return forum; } }
};
const member = { id: "bot", permissions: { has: (permission: bigint) => permission !== PermissionFlagsBits.ManageWebhooks || allowWebhooks } };
const createService = () => createForumMigrationService({
  client: { user: { id: "bot" }, guilds: { cache: new Map([["g", guild]]) } } as never,
  dataDirectory, requireGuildBotMember: async () => member as never, ensureGuildPermission: () => undefined
});
const finished = async (service: ReturnType<typeof createService>) => {
  for (let tries = 0; tries < 2000 && service.getJob("g")?.status === "running"; tries += 1) await new Promise(resolve => setTimeout(resolve, 5));
  return service.getJob("g")!;
};

try {
  let service = createService();
  const plan = await service.getPlan("g");
  assert.deepEqual(plan.categories[0]?.channels.map(channel => [channel.name, channel.private]), [["🚗cars", false], ["shaders", false], ["staff-notes", true]], "Text channels in order, private ones marked, voice left out");

  const input = { categoryId: "cat", forumName: "resources", channels: [{ id: "c1" }, { id: "c2", title: "Shader library" }], messages: "all" as const, oldChannels: "read-only" as const };
  await service.start("g", input);
  await assert.rejects(service.start("g", input), /already running/);
  let job = await finished(service);
  assert.equal(job.status, "done", JSON.stringify(job));
  assert.deepEqual(order, ["Shader library", "🚗 Cars"], "The last channel is posted first, so the forum shows the category's order");
  assert.deepEqual(forumCreates[0]?.permissionOverwrites, [{ id: "r", type: 0, allow: 1n, deny: 2n }], "The forum keeps the category's permissions");
  const carPost = [...threads.values()].find(thread => thread.name === "🚗 Cars")!;
  const carMessages = sent.filter(entry => entry.threadId === carPost.id);
  assert.equal(carMessages.length, 230, "Histories longer than one page are copied completely");
  assert.ok(carMessages.every((entry, index) => entry.content.startsWith(`line ${index}\n`)), "Messages keep their order");
  assert.ok(sent.every(entry => Array.isArray(entry.parse) && entry.parse.length === 0), "Copies never ping anyone");
  assert.equal(carMessages[0]?.username, "Pixel Pete");
  const shaderItem = job.items.find(item => item.channelId === "c2")!;
  assert.deepEqual([shaderItem.copied, shaderItem.linkedFiles], [3, 1], "System messages are skipped, large files are linked");
  assert.ok(sent.some(entry => entry.content.includes(tooLarge.url)));
  assert.equal(cars.posted[0], `This channel moved to <#${carPost.id}>.`);
  assert.equal((cars.edits[0] as { SendMessages: boolean }).SendMessages, false);
  assert.equal(staff.posted.length + staff.edits.length, 0, "Channels that were not picked stay untouched");
  assert.equal(webhooksOpen, 0, "The temporary webhook is removed");

  // Second run after a restart: only the new message is added, no new posts.
  longHistory.push(message("a new message"));
  const before = sent.length;
  service = createService();
  await service.start("g", input);
  job = await finished(service);
  assert.equal(threads.size, 2, "A second run continues in the same posts");
  assert.deepEqual(sent.slice(before).map(entry => entry.content.split("\n")[0]), ["a new message"], "Only messages that were not copied yet, and not the bot's own link");
  assert.equal(cars.posted.length, 1, "The link is posted once");
  assert.ok(job.items.every(item => item.reused));

  // Without webhooks the author is written on top; one failing channel does not stop the others.
  allowWebhooks = false;
  failThreadFor = "Staff notes";
  shaders.name = "shaders";
  threads.delete([...threads.values()].find(thread => thread.name === "Shader library")!.id);
  const third = sent.length;
  await service.start("g", { ...input, channels: [{ id: "c2" }, { id: "c3" }], messages: "recent", oldChannels: "keep" });
  job = await finished(service);
  assert.deepEqual(job.items.map(item => item.status), ["done", "failed"]);
  assert.match(job.items[1]!.error ?? "", /Missing Permissions/);
  assert.ok(sent[third]!.content.startsWith("**Pixel Pete**\nhi @everyone"), "A deleted post is created and filled again");

  const stored = JSON.parse(await readFile(path.join(dataDirectory, "discord-forum-migrations.json"), "utf8"));
  assert.deepEqual(Object.keys(stored.g).sort(), ["c1", "c2"]);
} finally {
  await rm(dataDirectory, { recursive: true, force: true });
}

console.log("Discord forum move validation passed.");
