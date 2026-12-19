import { randomBytes } from "node:crypto";
import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  ModalBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  type Interaction
} from "discord.js";
import { getInstalledGamePackage, type InstalledGamePackage } from "@urage/server/services/games/gamePackageStore";
import {
  resolveUltimateTexasHoldemConfig,
  validateUltimateTexasHoldemAnte,
  validateUltimateTexasHoldemHands,
  ultimateTexasHoldemMaxPlayers,
  ultimateTexasHoldemMaxHands,
  ultimateTexasHoldemPlayMultiplier,
  ultimateTexasHoldemBetMultiplier,
  type UltimateTexasHoldemPaytable
} from "@urage/server/services/games/ultimateTexasHoldemConfig";
import { formatCredits, placeMedals, playerFrom, renderPodium, signedCredits, type GamePlayer } from "./gameArt.js";
import { renderHoldemHand, renderHoldemTable, type TableSeatView } from "./holdemArt.js";
import { LiveGameMessage } from "./liveGameMessage.js";
import {
  bestHandScore,
  buildDeck,
  cardLabel,
  handCategoryLabel,
  resolveHand,
  shuffleDeck,
  type PlayingCard,
  type UltimateTexasHoldemOutcome
} from "./ultimateTexasHoldemEngine.js";

type GamePackage = { packageInfo: InstalledGamePackage; configuration: Record<string, unknown> };

// =========================================================
// TABLE MODEL
// =========================================================
// Every player plays their own hand against the dealer. Hole cards stay on
// this object and only leave it in replies that Discord shows to their owner;
// the public table never renders them.
type SeatStage = "seated" | "preflop" | "postflop" | "resolved";
type PlayerSeat = {
  player: GamePlayer;
  hole: PlayingCard[];
  hasBlind: boolean;
  playMultiplier: number;
  stage: SeatStage;
  outcome: UltimateTexasHoldemOutcome | null;
};

export class UltimateTexasHoldemTable {
  readonly ante: number;
  readonly totalHands: number;
  readonly seats = new Map<string, PlayerSeat>();
  readonly totals = new Map<string, number>();
  readonly players = new Map<string, GamePlayer>();
  handNumber = 0;
  isDealt = false;
  community: PlayingCard[] = [];
  dealer: PlayingCard[] = [];
  #paytable: UltimateTexasHoldemPaytable;

  constructor(ante: number, totalHands: number, paytable: UltimateTexasHoldemPaytable) {
    this.ante = ante;
    this.totalHands = totalHands;
    this.#paytable = paytable;
  }

  /** A hand is running until every dealt player has settled. */
  isHandRunning(): boolean {
    return [...this.seats.values()].some(seat => seat.stage === "preflop" || seat.stage === "postflop");
  }

  sit(player: GamePlayer, hasBlind: boolean): boolean {
    const seat = this.seats.get(player.userId);
    if (seat && (seat.stage === "preflop" || seat.stage === "postflop")) return false;
    if (seat) seat.hasBlind = hasBlind;
    else if (this.seats.size >= ultimateTexasHoldemMaxPlayers) return false;
    else this.seats.set(player.userId, { player, hole: [], hasBlind, playMultiplier: 0, stage: "seated", outcome: null });
    this.players.set(player.userId, player);
    return true;
  }

  leave(userId: string): boolean {
    this.settle(userId);
    return this.seats.delete(userId);
  }

  deal(deck: PlayingCard[] = shuffleDeck(buildDeck())): void {
    this.handNumber += 1;
    this.isDealt = true;
    this.dealer = deck.splice(0, 2);
    this.community = deck.splice(0, 5);
    for (const seat of this.seats.values()) {
      Object.assign(seat, { hole: deck.splice(0, 2), playMultiplier: 0, stage: "preflop", outcome: null });
    }
  }

  play(userId: string, multiplier: number): boolean {
    const seat = this.seats.get(userId);
    if (seat?.stage !== "preflop") return false;
    seat.playMultiplier = multiplier;
    if (multiplier) seat.stage = "postflop";
    else this.#resolve(seat, 0);
    return true;
  }

  bet(userId: string, multiplier: number): boolean {
    const seat = this.seats.get(userId);
    if (seat?.stage !== "postflop") return false;
    this.#resolve(seat, multiplier);
    return true;
  }

  /** Ends a hand for someone who left or does not answer: fold, or check. */
  settle(userId: string): void {
    if (!this.play(userId, 0)) this.bet(userId, 0);
  }

  #resolve(seat: PlayerSeat, betMultiplier: number): void {
    seat.stage = "resolved";
    seat.outcome = resolveHand(
      [...seat.hole, ...this.community], [...this.dealer, ...this.community],
      this.ante, seat.playMultiplier, betMultiplier, seat.hasBlind ? this.ante : 0, 0, this.#paytable
    );
    const userId = seat.player.userId;
    this.totals.set(userId, (this.totals.get(userId) ?? 0) + seat.outcome.net + seat.outcome.tripsNet);
  }

  // The flop, turn and river turn over once nobody has to decide blind any
  // more; the dealer's cards only after the last player has settled.
  publicCommunity(): PlayingCard[] {
    return [...this.seats.values()].some(seat => seat.stage === "preflop") ? [] : this.community;
  }

  publicDealer(): PlayingCard[] {
    return this.isHandRunning() ? [] : this.dealer;
  }

  standings(): Array<{ player: GamePlayer; total: number }> {
    return [...this.totals.entries()]
      .map(([userId, total]) => ({ player: this.players.get(userId)!, total }))
      .sort((left, right) => right.total - left.total);
  }
}

// =========================================================
// PRESENTATION
// =========================================================
type TableSession = {
  id: string;
  gameId: string;
  gameName: string;
  hostId: string;
  guildId: string;
  channelId: string;
  table: UltimateTexasHoldemTable;
  board: LiveGameMessage | null;
  activeAt: number;
};

const sessions = new Map<string, TableSession>();
const SESSION_TTL_MS = 30 * 60 * 1000;
const MAX_SESSIONS = 100;
const noMentions = { parse: [] };

function expireOldSessions(): void {
  for (const [id, session] of sessions) if (Date.now() - session.activeAt > SESSION_TTL_MS) sessions.delete(id);
  while (sessions.size >= MAX_SESSIONS) sessions.delete(sessions.keys().next().value!);
}

function outcomeView(outcome: UltimateTexasHoldemOutcome): { emoji: string; label: string; tone: "win" | "lose" | "idle" } {
  if (outcome.kind === "win") return { emoji: "🏆", label: `Won: ${outcome.playerLabel}`, tone: "win" };
  if (outcome.kind === "dealer-fails") return { emoji: "🏆", label: "Dealer failed", tone: "win" };
  if (outcome.kind === "push") return { emoji: "🤝", label: `Tie: ${outcome.playerLabel}`, tone: "idle" };
  if (outcome.kind === "fold") return { emoji: "🏳️", label: "Folded", tone: "lose" };
  return { emoji: "💸", label: `Lost: ${outcome.playerLabel}`, tone: "lose" };
}

function seatView(session: TableSession, seat: PlayerSeat): TableSeatView {
  const view = { player: seat.player, total: signedCredits(session.table.totals.get(seat.player.userId) ?? 0) };
  if (seat.stage === "preflop") return { ...view, status: "Deciding", tone: "active" };
  if (seat.stage === "postflop") return { ...view, status: "Bet or check?", tone: "active" };
  if (seat.stage === "seated" || !seat.outcome) return { ...view, status: seat.hasBlind ? "Ready, with blind" : "Ready", tone: "idle" };
  // A running hand must not give away the dealer's cards through a result.
  if (session.table.isHandRunning()) return { ...view, total: "", status: seat.outcome.kind === "fold" ? "Folded" : "Waiting", tone: "idle" };
  const status = seat.outcome.kind === "fold" ? "Folded" : seat.outcome.playerLabel;
  return { ...view, status, tone: outcomeView(seat.outcome).tone };
}

function button(session: TableSession, action: string, label: string, emoji: string, style: ButtonStyle): ButtonBuilder {
  return new ButtonBuilder().setCustomId(`urage-game:${session.gameId}:${action}:${session.id}:${session.table.handNumber}`)
    .setLabel(label).setEmoji(emoji).setStyle(style);
}

function tableContent(session: TableSession): string {
  const { table } = session;
  const lines = [`## 🃏 ${session.gameName} · ${table.isDealt ? `Hand ${table.handNumber} of ${table.totalHands}` : "Table open"}`];
  if (table.isHandRunning()) {
    const deciding = [...table.seats.values()].filter(seat => seat.stage === "preflop" || seat.stage === "postflop");
    lines.push("Press **My cards** to see your hand. Only you can see it.", `⏳ Waiting for ${deciding.map(seat => `<@${seat.player.userId}>`).join(" ")}`);
  } else if (table.isDealt) {
    const settled = [...table.seats.values()].filter(seat => seat.outcome)
      .sort((left, right) => right.outcome!.net - left.outcome!.net);
    lines.push(`The dealer has **${handCategoryLabel(bestHandScore([...table.dealer, ...table.community]))}**.`);
    lines.push(...settled.map(seat => {
      const outcome = outcomeView(seat.outcome!);
      return `${outcome.emoji} <@${seat.player.userId}> **${signedCredits(seat.outcome!.net)}**  ${outcome.label}`;
    }));
  } else {
    lines.push(`Everyone plays against the dealer. Take a seat, up to ${ultimateTexasHoldemMaxPlayers} players.`);
  }
  lines.push(`-# Ante ${formatCredits(table.ante)}, a blind doubles it. Play costs ${ultimateTexasHoldemPlayMultiplier}×, Call 1×, Bet ${ultimateTexasHoldemBetMultiplier}×. <@${session.hostId}> deals.`);
  return lines.join("\n");
}

function tableComponents(session: TableSession): ActionRowBuilder<ButtonBuilder>[] {
  const { table } = session;
  const row = (...buttons: ButtonBuilder[]) => new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons);
  const end = button(session, "end-game", "End game (host)", "✖️", ButtonStyle.Secondary);
  if (table.isHandRunning()) {
    return [row(
      button(session, "cards", "My cards", "🃏", ButtonStyle.Success),
      button(session, "showdown", "Finish hand (host)", "⏩", ButtonStyle.Secondary),
      button(session, "leave", "Leave", "🚪", ButtonStyle.Secondary),
      end
    )];
  }
  const isLast = table.handNumber >= table.totalHands;
  return [
    ...(isLast ? [] : [row(
      button(session, "join", "Take a seat", "🪑", ButtonStyle.Success),
      button(session, "join-blind", "Seat with blind", "🎲", ButtonStyle.Success),
      button(session, "leave", "Leave", "🚪", ButtonStyle.Secondary)
    )]),
    row(
      isLast
        ? button(session, "end-game", "Final standings (host)", "🏆", ButtonStyle.Primary)
        : button(session, "deal", table.isDealt ? "Next hand (host)" : "Deal cards (host)", "🂠", ButtonStyle.Primary).setDisabled(!table.seats.size),
      ...(isLast ? [] : [end])
    )
  ];
}

async function tablePayload(session: TableSession) {
  const { table } = session;
  const content = { content: tableContent(session), components: tableComponents(session), allowedMentions: noMentions };
  try {
    const dealer = table.publicDealer();
    const picture = await renderHoldemTable({
      title: session.gameName,
      subtitle: `${table.isDealt ? `Hand ${table.handNumber} of ${table.totalHands}, ante` : "Ante"} ${formatCredits(table.ante)}`,
      community: table.publicCommunity(), dealer, dealt: table.isDealt,
      dealerNote: dealer.length ? handCategoryLabel(bestHandScore([...dealer, ...table.community])) : "",
      seats: [...table.seats.values()].map(seat => seatView(session, seat))
    });
    return { ...content, attachments: [], files: [new AttachmentBuilder(picture, { name: "poker-table.png" })] };
  } catch (error) {
    console.warn(`Poker table ${session.id} could not be drawn: ${error instanceof Error ? error.message : String(error)}`);
    const cards = table.publicCommunity().map(cardLabel).join(" ");
    return cards ? { ...content, content: `${content.content}\n${cards}` } : content;
  }
}

/** The owner's hand with the buttons that fit its stage. */
async function handPayload(session: TableSession, seat: PlayerSeat) {
  const { table } = session;
  const community = seat.stage === "preflop" ? [] : table.community;
  const label = community.length ? handCategoryLabel(bestHandScore([...seat.hole, ...community])) : "";
  const cost = (multiplier: number) => formatCredits(table.ante * multiplier);
  const rows: ActionRowBuilder<ButtonBuilder>[] = [];
  let hint = "";
  if (seat.stage === "preflop") {
    hint = "Play or Call to see the table cards, or fold.";
    rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(
      button(session, "play", `Play ${cost(ultimateTexasHoldemPlayMultiplier)}`, "🔥", ButtonStyle.Success),
      button(session, "call", `Call ${cost(1)}`, "👍", ButtonStyle.Primary),
      button(session, "fold", "Fold", "🏳️", ButtonStyle.Danger)
    ));
  } else if (seat.stage === "postflop") {
    hint = `You have **${label}**. Raise once more or check?`;
    rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(
      button(session, "bet", `Bet ${cost(ultimateTexasHoldemBetMultiplier)}`, "💰", ButtonStyle.Success),
      button(session, "check", "Check", "✋", ButtonStyle.Primary)
    ));
  } else if (seat.outcome && !table.isHandRunning()) {
    const outcome = outcomeView(seat.outcome);
    hint = `${outcome.emoji} ${outcome.label}, **${signedCredits(seat.outcome.net)}** credits.`;
  } else {
    hint = seat.outcome?.kind === "fold" ? "🏳️ You folded." : `You have **${label}**. The dealer shows once everyone is done.`;
  }
  const payload = { content: `### 🃏 Your hand ${table.handNumber}\n${hint}`, components: rows };
  try {
    const picture = await renderHoldemHand(seat.hole, community, label);
    return { ...payload, attachments: [], files: [new AttachmentBuilder(picture, { name: "your-hand.png", description: seat.hole.map(cardLabel).join(" ") })] };
  } catch {
    return { ...payload, content: `${payload.content}\n**${seat.hole.map(cardLabel).join(" ")}**${community.length ? `  table ${community.map(cardLabel).join(" ")}` : ""}` };
  }
}

async function replyEphemeral(interaction: any, content: string): Promise<void> {
  if (interaction.deferred || interaction.replied) await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
  else await interaction.reply({ content, flags: MessageFlags.Ephemeral });
}

// =========================================================
// DISCORD ADAPTER
// =========================================================
export function createUltimateTexasHoldemGameAdapter() {
  async function openSettings(interaction: any, game: GamePackage): Promise<void> {
    const config = resolveUltimateTexasHoldemConfig(game.configuration);
    const menu = new StringSelectMenuBuilder()
      .setCustomId(`urage-game:${game.packageInfo.id}:ante`)
      .setPlaceholder("Choose the ante")
      .addOptions(config.anteOptions.map(ante => ({
        label: `Ante ${formatCredits(ante)}`,
        description: `Play costs ${formatCredits(ante * ultimateTexasHoldemPlayMultiplier)}, a bet ${formatCredits(ante * ultimateTexasHoldemBetMultiplier)}`,
        value: String(ante),
        emoji: "🪙"
      })));
    await interaction.update({
      content: `## 🃏 ${game.packageInfo.name}\nHow much should a hand cost?`,
      components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu)]
    });
  }

  async function openHandsModal(interaction: any, game: GamePackage): Promise<void> {
    const config = resolveUltimateTexasHoldemConfig(game.configuration);
    const ante = Number(interaction.values[0] ?? "");
    if (!validateUltimateTexasHoldemAnte(ante, config.anteOptions)) {
      await replyEphemeral(interaction, `Choose one of these antes: ${config.anteOptions.map(formatCredits).join(", ")}.`);
      return;
    }
    const hands = new TextInputBuilder().setCustomId("hands").setLabel(`Hands to play (1-${ultimateTexasHoldemMaxHands})`)
      .setStyle(TextInputStyle.Short).setRequired(true).setMinLength(1).setMaxLength(2).setValue(String(config.hands));
    await interaction.showModal(new ModalBuilder().setCustomId(`urage-game:${game.packageInfo.id}:start:${ante}`)
      .setTitle(`Ante ${formatCredits(ante)}`).addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(hands)));
  }

  async function start(interaction: any, game: GamePackage, anteText?: string): Promise<void> {
    const config = resolveUltimateTexasHoldemConfig(game.configuration);
    const ante = anteText === undefined ? config.defaultAnte : Number(anteText);
    const hands = interaction.fields.getTextInputValue("hands");
    if (!validateUltimateTexasHoldemAnte(ante, config.anteOptions)) {
      await replyEphemeral(interaction, "That ante is no longer offered. Open the game again.");
      return;
    }
    if (!validateUltimateTexasHoldemHands(hands)) {
      await replyEphemeral(interaction, `Play between 1 and ${ultimateTexasHoldemMaxHands} hands.`);
      return;
    }
    if (!interaction.guildId || !interaction.channel) {
      await replyEphemeral(interaction, "Open the table in a Discord server text channel.");
      return;
    }
    expireOldSessions();
    const session: TableSession = {
      id: randomBytes(6).toString("hex"), gameId: game.packageInfo.id, gameName: game.packageInfo.name,
      hostId: interaction.user.id, guildId: interaction.guildId, channelId: interaction.channelId,
      table: new UltimateTexasHoldemTable(ante, Number(hands), config.tripsPaytable), board: null, activeAt: Date.now()
    };
    sessions.set(session.id, session);
    await interaction.deferReply();
    await postTable(session, interaction, payload => interaction.editReply(payload));
  }

  async function postTable(session: TableSession, interaction: any, post: (payload: any) => Promise<any>): Promise<void> {
    const { attachments: _none, ...payload } = { attachments: [], ...await tablePayload(session) };
    session.board = new LiveGameMessage(await post(payload), interaction, () => tablePayload(session));
  }

  async function postStandings(session: TableSession, interaction: any): Promise<void> {
    const standings = session.table.standings();
    const files: AttachmentBuilder[] = [];
    if (standings.length) {
      try {
        const podium = standings.slice(0, 3).map(entry => ({ player: entry.player, score: `${signedCredits(entry.total)} credits` }));
        files.push(new AttachmentBuilder(await renderPodium(session.gameName, podium, { top: "#0e4430", bottom: "#23835a" }), { name: "poker-podium.png" }));
      } catch (error) {
        console.warn(`Poker podium ${session.id} failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    await interaction.followUp({
      content: [
        `## 🏆 ${session.gameName}: final standings`,
        ...(standings.length
          ? standings.slice(0, 25).map((entry, index) => `${placeMedals[index] ?? `${index + 1}.`} <@${entry.player.userId}> **${signedCredits(entry.total)}** credits`)
          : ["No hand was played."])
      ].join("\n"),
      files,
      allowedMentions: noMentions
    });
  }

  async function runHostAction(interaction: any, session: TableSession, action: string): Promise<void> {
    const { table } = session;
    if (interaction.user.id !== session.hostId) {
      await replyEphemeral(interaction, "Only the player who opened the table can do that.");
      return;
    }
    if (action === "deal" && !table.seats.size) {
      await replyEphemeral(interaction, "Nobody has taken a seat yet.");
      return;
    }
    await interaction.deferUpdate();
    if (action === "showdown") {
      // Players who do not answer fold, or check when they already played.
      for (const userId of table.seats.keys()) table.settle(userId);
      await session.board?.refresh();
    } else if (action === "deal") {
      // The finished hand keeps its message; the new one starts below it.
      const previous = table.isDealt ? session.board : null;
      const { components: _buttons, ...result } = await tablePayload(session);
      table.deal();
      if (previous) {
        await previous.close({ ...result, components: [] });
        await postTable(session, interaction, payload => interaction.followUp(payload));
      } else {
        await session.board?.refresh();
      }
    } else {
      for (const userId of table.seats.keys()) table.settle(userId);
      sessions.delete(session.id);
      await session.board?.close({ ...await tablePayload(session), components: [] });
      await postStandings(session, interaction);
    }
  }

  async function runPlayerAction(interaction: any, session: TableSession, action: string): Promise<void> {
    const { table } = session;
    const userId = interaction.user.id;
    const seat = table.seats.get(userId);
    if (action === "join" || action === "join-blind") {
      if (!table.sit(playerFrom(interaction), action === "join-blind")) {
        await replyEphemeral(interaction, seat ? "You are already in this hand." : "The table is full.");
        return;
      }
      await replyEphemeral(interaction, `🪑 You have a seat${action === "join-blind" ? " and place a blind every hand" : ""}. Your cards come when the host deals.`);
      await session.board?.refresh();
    } else if (!seat) {
      await replyEphemeral(interaction, table.isHandRunning() ? "You are not in this hand. Take a seat when it ends." : "You do not have a seat at this table.");
    } else if (action === "leave") {
      const wasPlaying = seat.stage === "preflop" || seat.stage === "postflop";
      table.leave(userId);
      await replyEphemeral(interaction, `🚪 You left the table${wasPlaying ? ", and your running hand was settled" : ""}.`);
      await session.board?.refresh();
    } else if (action === "cards") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const { attachments: _none, ...payload } = { attachments: [], ...await handPayload(session, seat) };
      await interaction.editReply(payload);
    } else {
      const accepted = action === "play" ? table.play(userId, ultimateTexasHoldemPlayMultiplier)
        : action === "call" ? table.play(userId, 1)
          : action === "fold" ? table.play(userId, 0)
            : action === "bet" ? table.bet(userId, ultimateTexasHoldemBetMultiplier)
              : action === "check" ? table.bet(userId, 0) : false;
      // These buttons sit on the private hand, which is edited in place.
      await interaction.deferUpdate();
      if (!accepted) await replyEphemeral(interaction, "You already made that decision.");
      await interaction.editReply(await handPayload(session, seat));
      if (accepted) await session.board?.refresh();
    }
  }

  async function handleInteraction(interaction: Interaction | any): Promise<boolean> {
    if (!("customId" in interaction)) return false;
    const [prefix, gameId, action, sessionId, handText] = String(interaction.customId || "").split(":");
    if (prefix !== "urage-game" || !gameId || !action) return false;
    expireOldSessions();
    const game = await getInstalledGamePackage(gameId);
    const isPlayable = game?.packageInfo.enabledRuntimes.includes("discord");
    const isSetup = (action === "ante" && interaction.isStringSelectMenu()) || (action === "start" && interaction.isModalSubmit());
    const session = sessionId ? sessions.get(sessionId) : undefined;
    // Only act on this adapter's package, never for another game.
    if (game ? game.packageInfo.gameType !== "ultimate-texas-holdem" : !session) return false;
    if (!game || !isPlayable) {
      if (session) sessions.delete(session.id);
      await replyEphemeral(interaction, "This game has been disabled or removed by an administrator.");
      return true;
    }
    if (isSetup) {
      if (action === "ante") await openHandsModal(interaction, game);
      else await start(interaction, game, sessionId);
      return true;
    }
    if (!session || session.gameId !== gameId || session.guildId !== interaction.guildId || session.channelId !== interaction.channelId) {
      await replyEphemeral(interaction, "That table is closed. Open a new one from the games menu.");
      return true;
    }
    if (!interaction.isButton()) return true;
    if (Number(handText) !== session.table.handNumber) {
      await replyEphemeral(interaction, "That hand is over. Use the newest message.");
      return true;
    }
    session.activeAt = Date.now();
    if (action === "deal" || action === "showdown" || action === "end-game") await runHostAction(interaction, session, action);
    else await runPlayerAction(interaction, session, action);
    return true;
  }

  const renderCover = (game: GamePackage) => renderHoldemTable({
    title: game.packageInfo.name, subtitle: "You against the dealer", dealer: [], dealerNote: "", dealt: true, seats: [],
    community: [10, 11, 12, 13, 14].map(rank => ({ rank, suit: 2 }))
  });

  return { openSettings, start, handleInteraction, renderCover };
}
