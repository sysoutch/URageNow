// The Discord side of Texas Hold'em between players. The table and its buttons
// are one public message; hole cards only go to their owner.
import { randomBytes } from "node:crypto";
import { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, MessageFlags } from "discord.js";
import { formatCredits, playerFrom, plural, signedCredits } from "./gameArt.js";
import { renderHoldemHand, renderPlayersTable, type PlayersSeatView } from "./holdemArt.js";
import { LiveGameMessage } from "./liveGameMessage.js";
import { PlayersPokerTable, playersPokerMaxPlayers, playersPokerMaxRaises, playersPokerMinPlayers, type PlayersPokerAction, type PlayersPokerSeat } from "./playersPokerTable.js";
import { noMentions, postPokerStandings, replyEphemeral } from "./pokerShared.js";
import { cardLabel } from "./ultimateTexasHoldemEngine.js";

const gameName = "Texas Hold'em";
const IDLE_MS = 30 * 60 * 1000;
const DEFAULT_TURN_MS = 90 * 1000;
export const playersPokerPrefix = "p-";

type Session = {
  id: string;
  gameId: string;
  hostId: string;
  channelId: string;
  table: PlayersPokerTable;
  board: LiveGameMessage | null;
  turnTimer: NodeJS.Timeout | null;
  turnEndsAt: number;
  timedTurn: number;
  activeAt: number;
};

const sessions = new Map<string, Session>();

function expireOldSessions(): void {
  for (const [id, session] of sessions) {
    if (Date.now() - session.activeAt <= IDLE_MS) continue;
    if (session.turnTimer) clearTimeout(session.turnTimer);
    sessions.delete(id);
  }
}

function seatView(table: PlayersPokerTable, seat: PlayersPokerSeat): PlayersSeatView {
  const base = { player: seat.player, total: signedCredits(table.totals.get(seat.player.userId) ?? 0) };
  if (seat.stage === "waiting") return { ...base, status: table.isRunning ? "Next hand" : "Ready", tone: "idle", cards: "none" };
  if (seat.stage === "folded") return { ...base, status: seat.lastAction || "Folded", tone: "idle", cards: "none" };
  if (table.isRunning) {
    const isTurn = table.turnUserId === seat.player.userId;
    return { ...base, status: isTurn ? "Their turn" : seat.lastAction || "In the hand", tone: isTurn ? "active" : "idle", cards: "hidden" };
  }
  // Cards are only compared, and shown, when the last betting round was called.
  const status = table.isShowdown ? table.handLabel(seat.player.userId) : "Wins the pot";
  return { ...base, status, tone: seat.isWinner ? "win" : "lose", cards: table.isShowdown ? seat.hole : "hidden" };
}

function boardContent(session: Session): string {
  const { table } = session;
  const lines = [`## 🃏 ${gameName} · ${table.handNumber ? `Hand ${table.handNumber} of ${table.totalHands}` : "Table open"}`];
  if (table.isRunning) {
    const call = table.toCall(table.turnUserId!);
    lines.push(
      `**${table.streetName()}**, pot **${formatCredits(table.pot)}**. Press **My cards** to see your hand, only you can see it.`,
      `👉 <@${table.turnUserId}> ${call ? `pays **${formatCredits(call)}** to stay in` : "can check for free"}, time runs out <t:${Math.ceil(session.turnEndsAt / 1000)}:R>`
    );
  } else if (table.handNumber) {
    const seats = [...table.seats.values()].filter(seat => seat.net !== null).sort((left, right) => right.net! - left.net!);
    lines.push(...seats.map(seat => {
      const hand = table.isShowdown && seat.stage === "playing" ? table.handLabel(seat.player.userId) : seat.isWinner ? "Everyone else folded" : seat.lastAction;
      return `${seat.isWinner ? "🏆" : seat.stage === "folded" ? "🏳️" : "💸"} <@${seat.player.userId}> **${signedCredits(seat.net!)}**  ${hand}`;
    }));
  } else {
    lines.push(
      "You play against each other: one pot, and the best hand or the best bluff takes it.",
      `🪑 ${table.seats.size ? [...table.seats.keys()].map(userId => `<@${userId}>`).join("  ") : `Take a seat, ${playersPokerMinPlayers} to ${playersPokerMaxPlayers} players.`}`
    );
  }
  lines.push(`-# Everyone pays ${formatCredits(table.ante)} per hand, up to ${playersPokerMaxRaises} raises per betting round. <@${session.hostId}> deals.`);
  return lines.join("\n");
}

function boardComponents(session: Session): ActionRowBuilder<ButtonBuilder>[] {
  const { table } = session;
  const button = (action: string, label: string, emoji: string, style: ButtonStyle) => new ButtonBuilder()
    .setCustomId(`urage-game:${session.gameId}:${playersPokerPrefix}${action}:${session.id}:${table.handNumber}:${table.turnNumber}`)
    .setLabel(label).setEmoji(emoji).setStyle(style);
  const row = (...buttons: ButtonBuilder[]) => new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons);
  const leave = button("leave", "Leave", "🚪", ButtonStyle.Secondary);
  const end = button("end", "End game (host)", "✖️", ButtonStyle.Secondary);
  if (table.isRunning) {
    const userId = table.turnUserId!;
    const call = table.toCall(userId);
    const raise = (action: "raise" | "pot", label: string, emoji: string) => button(action, `${label} ${formatCredits(table.raiseBy(action, userId))}`, emoji, ButtonStyle.Primary).setDisabled(!table.canRaise());
    return [
      row(
        button("cards", "My cards", "🃏", ButtonStyle.Success),
        button("call", call ? `Call ${formatCredits(call)}` : "Check", call ? "👍" : "✋", ButtonStyle.Primary),
        raise("raise", table.currentBet ? "Raise" : "Bet", "💰"),
        raise("pot", table.currentBet ? "Raise pot" : "Bet pot", "🔥"),
        button("fold", "Fold", "🏳️", ButtonStyle.Danger)
      ),
      row(button("join", "Join next hand", "🪑", ButtonStyle.Secondary), leave, end)
    ];
  }
  if (table.handNumber >= table.totalHands) return [row(button("end", "Final standings (host)", "🏆", ButtonStyle.Primary))];
  return [row(
    button("join", "Take a seat", "🪑", ButtonStyle.Success),
    button("deal", table.handNumber ? "Next hand (host)" : "Deal cards (host)", "🃏", ButtonStyle.Primary).setDisabled(table.readyPlayers().length < playersPokerMinPlayers),
    leave,
    end
  )];
}

async function boardPayload(session: Session) {
  const { table } = session;
  const payload = { content: boardContent(session), components: boardComponents(session), allowedMentions: noMentions };
  const community = table.handNumber ? table.community() : [];
  try {
    const picture = await renderPlayersTable({
      title: gameName,
      subtitle: table.handNumber ? `Hand ${table.handNumber} of ${table.totalHands}` : `${plural(table.totalHands, "hand")}, ${formatCredits(table.ante)} each`,
      pot: formatCredits(table.pot), community, dealt: table.handNumber > 0,
      seats: [...table.seats.values()].map(seat => seatView(table, seat))
    });
    return { ...payload, attachments: [], files: [new AttachmentBuilder(picture, { name: "poker-table.png", description: community.map(cardLabel).join(" ") || "Poker table" })] };
  } catch (error) {
    console.warn(`Poker table ${session.id} could not be drawn: ${error instanceof Error ? error.message : String(error)}`);
    const cards = [
      ...(community.length ? [`Table: **${community.map(cardLabel).join(" ")}**`] : []),
      ...(table.isShowdown ? [...table.seats.values()].filter(seat => seat.stage === "playing").map(seat => `<@${seat.player.userId}>: **${seat.hole.map(cardLabel).join(" ")}**`) : [])
    ];
    return { ...payload, content: [payload.content, ...cards].join("\n") };
  }
}

export function createPlayersPokerGame(turnMs = DEFAULT_TURN_MS) {
  /** Gives every new turn its own deadline, so one absent player cannot block the table. */
  function watchTurn(session: Session): void {
    const { table } = session;
    if (table.isRunning && session.timedTurn === table.turnNumber) return;
    if (session.turnTimer) clearTimeout(session.turnTimer);
    session.turnTimer = null;
    session.timedTurn = table.turnNumber;
    if (!table.isRunning) return;
    session.turnEndsAt = Date.now() + turnMs;
    session.turnTimer = setTimeout(() => {
      if (sessions.get(session.id) !== session || !table.isRunning) return;
      table.skip(true);
      watchTurn(session);
      void session.board?.refresh().catch(error => console.warn(`Poker table ${session.id} could not be updated: ${error instanceof Error ? error.message : String(error)}`));
    }, turnMs);
    session.turnTimer.unref();
  }

  async function postBoard(session: Session, interaction: any, post: (payload: any) => Promise<any>): Promise<void> {
    const { attachments: _none, ...payload } = { attachments: [], ...await boardPayload(session) };
    session.board = new LiveGameMessage(await post(payload), interaction, () => boardPayload(session));
  }

  async function start(interaction: any, gameId: string, ante: number, hands: number): Promise<void> {
    expireOldSessions();
    const session: Session = {
      id: randomBytes(6).toString("hex"), gameId, hostId: interaction.user.id, channelId: interaction.channelId,
      table: new PlayersPokerTable(ante, hands), board: null, turnTimer: null, turnEndsAt: 0, timedTurn: -1, activeAt: Date.now()
    };
    // Whoever opens the table wants to play.
    session.table.sit(playerFrom(interaction));
    await interaction.deferReply();
    await postBoard(session, interaction, payload => interaction.editReply(payload));
    sessions.set(session.id, session);
  }

  async function deal(interaction: any, session: Session): Promise<void> {
    const { table } = session;
    await interaction.deferUpdate();
    session.board?.useInteraction(interaction);
    const previous = table.handNumber ? { board: session.board, payload: await boardPayload(session) } : null;
    if (!table.deal()) return;
    watchTurn(session);
    const firstTurn = table.turnNumber;
    if (previous) {
      // The finished hand keeps its message; the new one starts below it.
      await previous.board?.close({ ...previous.payload, components: [] });
      await postBoard(session, interaction, payload => interaction.followUp(payload));
      // Someone may have acted on the new message before it was registered.
      if (table.turnNumber !== firstTurn) await session.board?.refresh();
    } else {
      await session.board?.refresh();
    }
  }

  async function end(interaction: any, session: Session): Promise<void> {
    const { table } = session;
    await interaction.deferUpdate();
    session.board?.useInteraction(interaction);
    sessions.delete(session.id);
    if (session.turnTimer) clearTimeout(session.turnTimer);
    const payload = await boardPayload(session);
    // An unfinished hand does not count, its pot goes back to the players.
    const content = table.isRunning ? `## 🃏 ${gameName} · Hand ${table.handNumber}\nThe host ended the game. This hand does not count.` : payload.content;
    await session.board?.close({ ...payload, content, components: [] });
    await postPokerStandings(gameName, table.standings(), interaction);
  }

  async function showCards(interaction: any, table: PlayersPokerTable, seat: PlayersPokerSeat | undefined): Promise<void> {
    if (!seat || seat.stage === "waiting") {
      await replyEphemeral(interaction, seat ? "You get cards in the next hand." : "You are not in this hand. Press **Join next hand** to play.");
      return;
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const community = table.community();
    const label = table.handLabel(seat.player.userId);
    const content = `### 🃏 Your hand ${table.handNumber}\n${seat.stage === "folded" ? "🏳️ You are out of this hand." : label ? `You have **${label}**.` : "The first table cards come after this betting round."}`;
    try {
      const picture = await renderHoldemHand(seat.hole, community, label);
      await interaction.editReply({ content, files: [new AttachmentBuilder(picture, { name: "your-hand.png", description: seat.hole.map(cardLabel).join(" ") })] });
    } catch {
      await interaction.editReply({ content: `${content}\n**${seat.hole.map(cardLabel).join(" ")}**` });
    }
  }

  async function handleInteraction(interaction: any, action: string, sessionId: string, handText: string, turnText: string): Promise<void> {
    expireOldSessions();
    const session = sessions.get(sessionId);
    if (!session || session.channelId !== interaction.channelId) {
      await replyEphemeral(interaction, "That table is closed. Open a new one with `/game`.");
      return;
    }
    const { table } = session;
    const userId = interaction.user.id;
    const seat = table.seats.get(userId);
    session.activeAt = Date.now();
    if (Number(handText) !== table.handNumber) {
      await replyEphemeral(interaction, "That hand is over. Use the newest message.");
    } else if (action === "deal" || action === "end") {
      if (userId !== session.hostId) await replyEphemeral(interaction, "Only the player who opened the table can do that.");
      else if (action === "end") await end(interaction, session);
      else await deal(interaction, session);
    } else if (action === "cards") {
      await showCards(interaction, table, seat);
    } else if (action === "join") {
      if (!table.sit(playerFrom(interaction))) {
        await replyEphemeral(interaction, seat ? "You already have a seat." : "The table is full.");
        return;
      }
      await replyEphemeral(interaction, table.isRunning ? "🪑 You have a seat and play from the next hand." : "🪑 You have a seat. The host deals when everyone is ready.");
      await session.board?.refresh();
    } else if (action === "leave") {
      const isFolding = table.isRunning && seat?.stage === "playing";
      if (!table.leave(userId)) {
        await replyEphemeral(interaction, "You do not have a seat at this table.");
        return;
      }
      watchTurn(session);
      await replyEphemeral(interaction, `🚪 You left the table${isFolding ? " and folded your hand" : ""}.`);
      await session.board?.refresh();
    } else {
      if (!table.isRunning || table.turnUserId !== userId) {
        await replyEphemeral(interaction, seat?.stage === "playing" && table.isRunning ? `It is <@${table.turnUserId}>'s turn.` : "You are not in this hand.");
        return;
      }
      // A button from before someone's raise must not pay the new price.
      if (Number(turnText) !== table.turnNumber || !table.act(userId, action as PlayersPokerAction)) {
        await replyEphemeral(interaction, "The bet has changed. Look at the table and choose again.");
        return;
      }
      watchTurn(session);
      await interaction.deferUpdate();
      session.board?.useInteraction(interaction);
      await session.board?.refresh();
    }
  }

  return { start, handleInteraction };
}
