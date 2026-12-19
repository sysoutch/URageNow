// A stand-in Discord channel for game checks. It enforces the rules the real
// service enforces, so a flow that passes here is accepted there as well: one
// first response per interaction, follow-ups only after it, message limits,
// valid components, and private messages that only their owner can use.
import assert from "node:assert/strict";

export type FakeMessage = {
  id: string;
  ephemeralFor: string | null;
  content: string;
  embeds: any[];
  components: any[];
  files: Array<{ name: string; data: Buffer }>;
  edits: number;
};

const MAX_MENU_OPTIONS = 25;

function json(value: any): any {
  return typeof value?.toJSON === "function" ? value.toJSON() : value;
}

function checkComponents(components: any[]): any[] {
  const rows = components.map(json);
  assert.ok(rows.length <= 5, "A message holds at most five rows");
  const ids = rows.flatMap(row => {
    assert.ok(row.components.length >= 1 && row.components.length <= 5, "A row holds one to five components");
    for (const component of row.components) {
      for (const emoji of [component.emoji, ...(component.options ?? []).map((option: any) => option.emoji)]) {
        if (emoji && !emoji.id) assert.match(emoji.name, new RegExp("^\\p{RGI_Emoji}$", "v"), `Discord does not know the emoji ${emoji.name}`);
      }
      assert.ok(component.custom_id.length <= 100, `Custom id too long: ${component.custom_id}`);
      if (component.type === 2) assert.ok((component.label?.length ?? 0) <= 80 && (component.label || component.emoji), "A button needs a short label");
      for (const option of component.options ?? []) assert.ok(option.label.length <= 100 && (option.description?.length ?? 0) <= 100);
      if (component.type === 3) assert.ok(component.options.length >= 1 && component.options.length <= MAX_MENU_OPTIONS);
    }
    return row.components.map((component: any) => component.custom_id);
  });
  assert.equal(new Set(ids).size, ids.length, "Custom ids must be unique in a message");
  return rows;
}

export class FakeChannel {
  readonly messages: FakeMessage[] = [];
  #nextId = 1;

  publicMessages(): FakeMessage[] {
    return this.messages.filter(message => !message.ephemeralFor);
  }

  apply(message: FakeMessage, payload: any): void {
    if (payload.content !== undefined) message.content = payload.content ?? "";
    if (payload.embeds) message.embeds = payload.embeds.map(json);
    if (payload.components) message.components = checkComponents(payload.components);
    if (payload.attachments) message.files = [];
    for (const file of payload.files ?? []) message.files.push({ name: file.name, data: file.attachment });
    assert.ok(message.content.length <= 2000, `A message holds 2000 characters, not ${message.content.length}`);
    assert.ok(message.content || message.embeds.length || message.files.length, "A message cannot be empty");
    assert.ok(message.embeds.length <= 10);
    const text = message.embeds.map(embed => [embed.title, embed.description, embed.footer?.text, ...(embed.fields ?? []).flatMap((field: any) => [field.name, field.value])].join("")).join("");
    assert.ok(text.length <= 6000, "Embeds hold 6000 characters per message");
    for (const embed of message.embeds) {
      assert.ok((embed.fields?.length ?? 0) <= 25 && (embed.fields ?? []).every((field: any) => field.name && field.value && field.name.length <= 256 && field.value.length <= 1024));
      const image = embed.image?.url?.replace("attachment://", "");
      if (image) assert.ok(message.files.some(file => file.name === image), `The embed image ${image} is not attached`);
    }
  }

  post(payload: any, ephemeralFor: string | null): FakeMessage & { edit: (payload: any) => Promise<FakeMessage> } {
    const message: any = { id: `m${this.#nextId++}`, ephemeralFor, content: "", embeds: [], components: [], files: [], edits: 0 };
    this.apply(message, payload);
    message.edit = async (next: any) => {
      if (message.ephemeralFor) throw new Error("Unknown Message");
      this.apply(message, next);
      message.edits += 1;
      return message;
    };
    this.messages.push(message);
    return message;
  }

  #interaction(userId: string, source: FakeMessage | null, customId: string, extra: Record<string, unknown>): any {
    const channel = this;
    let state: "new" | "deferred-reply" | "deferred-update" | "responded" = "new";
    let original: any = source;
    let deferredEphemeral = false;
    const respond = (next: typeof state) => {
      assert.equal(state, "new", `The interaction ${customId} was already answered`);
      state = next;
      interaction.deferred = next.startsWith("deferred");
      interaction.replied = next === "responded";
    };
    const owner = (payload: any) => payload?.flags ? userId : null;
    const interaction: any = {
      customId, guildId: "guild-1", channelId: "channel-1", channel: { id: "channel-1" }, message: source,
      user: { id: userId, username: `player-${userId}`, displayName: `Player ${userId}` },
      deferred: false, replied: false, modal: null,
      inGuild: () => true, isButton: () => false, isStringSelectMenu: () => false, isModalSubmit: () => false, isFromMessage: () => source !== null,
      webhook: { editMessage: async (id: string, payload: any) => channel.apply(channel.messages.find(message => message.id === id)!, payload) },
      reply: async (payload: any) => { respond("responded"); original = channel.post(payload, owner(payload)); },
      deferReply: async (payload?: any) => { respond("deferred-reply"); deferredEphemeral = Boolean(payload?.flags); original = null; },
      deferUpdate: async () => { assert.ok(source, "deferUpdate needs a message"); respond("deferred-update"); },
      update: async (payload: any) => { assert.ok(source, "update needs a message"); respond("responded"); channel.apply(source!, payload); source!.edits += 1; },
      editReply: async (payload: any) => {
        assert.notEqual(state, "new", "editReply needs a first response");
        if (!original) original = channel.post(payload, deferredEphemeral ? userId : null);
        else channel.apply(original, payload);
        return original;
      },
      followUp: async (payload: any) => {
        assert.notEqual(state, "new", `The interaction ${customId} sent a follow-up before its first response`);
        return channel.post(payload, owner(payload));
      },
      showModal: async (modal: any) => {
        assert.ok(!extra.isModalSubmit, "A modal cannot open another modal");
        respond("responded");
        const data = json(modal);
        assert.ok(data.title.length <= 45, `Modal title too long: ${data.title}`);
        for (const row of data.components) for (const input of row.components) {
          assert.ok(input.label && input.label.length <= 45, "A text input needs a label of at most 45 characters");
          assert.ok((input.placeholder?.length ?? 0) <= 100);
        }
        interaction.modal = data;
      },
      ...extra
    };
    return Object.assign(interaction, { finish: () => assert.notEqual(state, "new", `The interaction ${customId} was never answered, Discord shows it as failed`) });
  }

  #component(userId: string, message: FakeMessage, action: string): any {
    assert.ok(!message.ephemeralFor || message.ephemeralFor === userId, "Only the owner can use a private message");
    const component = message.components.flatMap(row => row.components).find((entry: any) => entry.custom_id.split(":")[2] === action || entry.custom_id === action);
    assert.ok(component, `The message offers no "${action}", only ${message.components.flatMap(row => row.components.map((entry: any) => entry.custom_id)).join(", ")}`);
    assert.ok(!component.disabled, `"${action}" is disabled`);
    return component;
  }

  button(userId: string, message: FakeMessage, action: string): any {
    return this.#interaction(userId, message, this.#component(userId, message, action).custom_id, { isButton: () => true });
  }

  select(userId: string, message: FakeMessage, action: string, value: string): any {
    const menu = this.#component(userId, message, action);
    assert.ok(menu.options.some((option: any) => option.value === value), `The menu has no option ${value}`);
    return this.#interaction(userId, message, menu.custom_id, { isStringSelectMenu: () => true, values: [value] });
  }

  submit(userId: string, message: FakeMessage | null, modal: any, answers: Record<string, string>): any {
    return this.#interaction(userId, message, modal.custom_id, { isModalSubmit: () => true, fields: { getTextInputValue: (field: string) => answers[field] ?? "" } });
  }

  command(userId: string): any {
    return this.#interaction(userId, null, "command", {});
  }

  /** The newest private message a player can see. */
  privateMessage(userId: string): FakeMessage {
    const message = this.messages.filter(entry => entry.ephemeralFor === userId).at(-1);
    assert.ok(message, `Player ${userId} has no private message`);
    return message;
  }
}
