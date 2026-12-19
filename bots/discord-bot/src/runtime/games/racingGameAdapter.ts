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
import {
  getInstalledGamePackage,
  type InstalledGamePackage
} from "@urage/server/services/games/gamePackageStore";
import {
  racingGameMaxBet,
  racingMultiplier,
  racingPreviewMultiplier,
  racingStakeOnRacer,
  racingTotalStake,
  racingBetPayout,
  racingWinChance,
  racingWinnerIndex,
  resolveRacingRosterConfig,
  selectRacingRoundRosters,
  type RacingRoster,
  type RacingRosterConfig,
  type RacingSpecies,
  type RacingBet
} from "@urage/server/services/games/racingRosterConfig";
import { formatCredits, joinLimited, playerFrom, plural, renderPodium, signedCredits, type GamePlayer } from "./gameArt.js";
import { LiveGameMessage } from "./liveGameMessage.js";
import { racingReplayDurationMs, renderRacingBoard, renderRacingGif } from "./racingArt.js";
import {
  buildRacingResultsEmbeds,
  rankRacingPlayers,
  type PlayerLedger,
  type RacingRoundLedger
} from "./racingResults.js";

type GamePackage = { packageInfo: InstalledGamePackage; configuration: Record<string, unknown> };
type RacingSession = {
  id: string;
  gameId: string;
  gameName: string;
  hostId: string;
  guildId: string;
  channelId: string;
  rounds: number;
  round: number;
  rosters: RacingRoster[];
  roster: RacingRoster;
  species: RacingSpecies;
  houseFee: number;
  bonusPool: number;
  bets: Map<string, Map<number, RacingBet>>;
  players: Map<string, GamePlayer>;
  ledgers: Map<string, RacingRoundLedger[]>;
  roundSummaries: string[];
  /** The public message of this round; every bet edits it. */
  board: LiveGameMessage | null;
  activeAt: number;
  racing: boolean;
  ended: boolean;
};

const sessions = new Map<string, RacingSession>();
const SESSION_TTL_MS = 15 * 60 * 1000;
const MAX_SESSIONS = 100;
const speciesInfo: Record<RacingSpecies, { label: string; emoji: string }> = {
  horse: { label: "Horses", emoji: "🏇" },
  penguin: { label: "Penguins", emoji: "🐧" },
  emu: { label: "Emus", emoji: "🪶" }
};
const noMentions = { parse: [] };

function getRoundCount(configuration: Record<string, unknown>): number {
  const rounds = Number(configuration.rounds);
  return Number.isInteger(rounds) ? Math.max(1, Math.min(10, rounds)) : 3;
}

function isRacingSpecies(value: unknown): value is RacingSpecies {
  return value === "horse" || value === "penguin" || value === "emu";
}

function isExpired(session: RacingSession): boolean {
  return session.ended || (!session.racing && Date.now() - session.activeAt > SESSION_TTL_MS);
}

function expireOldSessions(): void {
  for (const [id, session] of sessions) if (isExpired(session)) sessions.delete(id);
  while (sessions.size >= MAX_SESSIONS) {
    const oldest = sessions.keys().next().value as string | undefined;
    if (!oldest) break;
    sessions.delete(oldest);
  }
}

function allBets(session: RacingSession): RacingBet[] {
  return [...session.bets.values()].flatMap(playerBets => [...playerBets.values()]);
}

function playerBets(session: RacingSession, userId: string): RacingBet[] {
  return [...(session.bets.get(userId)?.values() ?? [])];
}

async function replyEphemeral(interaction: any, content: string): Promise<void> {
  if (interaction.deferred || interaction.replied) await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
  else await interaction.reply({ content, flags: MessageFlags.Ephemeral });
}

// =========================================================
// SESSION PRESENTATION
// =========================================================

/** The lane number, as it is drawn on the racer. */
function laneEmoji(index: number): string {
  return `${index + 1}\uFE0F\u20E3`;
}

function racerLabel(roster: RacingRoster, index: number): string {
  return `${laneEmoji(index)} **${roster.racers[index]!.name}**`;
}

function boardContent(session: RacingSession): string {
  const bets = allBets(session);
  const players = [...session.bets.entries()].map(([userId, own]) => `<@${userId}>${own.size > 1 ? ` ×${own.size}` : ""}`);
  return [
    `## ${speciesInfo[session.species].emoji} ${session.gameName} · Round ${session.round} of ${session.rounds}`,
    session.racing
      ? "🔒 **Bets are closed, they're off!**"
      : "Back one racer or several. Nobody sees your picks until the race is over.",
    bets.length
      ? `🎟️ **${plural(bets.length, "bet")}** in, purse **${formatCredits(racingTotalStake(bets) + session.bonusPool)}** credits`
      : "🎟️ No bets yet. Who goes first?",
    ...(players.length ? [joinLimited(players, "  ", 1200)] : []),
    `-# ${session.bonusPool ? `${formatCredits(session.bonusPool)} bonus credits in every purse, ` : ""}${session.houseFee}% house fee, up to ${formatCredits(racingGameMaxBet)} credits per bet. <@${session.hostId}> starts the race.`
  ].join("\n");
}

function boardComponents(session: RacingSession): ActionRowBuilder<ButtonBuilder>[] {
  const button = (action: string, label: string, emoji: string, style: ButtonStyle) => new ButtonBuilder()
    .setCustomId(`urage-game:${session.gameId}:${action}:${session.id}:${session.round}`).setLabel(label).setEmoji(emoji).setStyle(style);
  return [new ActionRowBuilder<ButtonBuilder>().addComponents(
    button("bet", "Place a bet", "🎟️", ButtonStyle.Success),
    button("board", "My bets and odds", "📊", ButtonStyle.Secondary),
    button("race", session.round < session.rounds ? "Start race (host)" : "Start final race (host)", "🏁", ButtonStyle.Primary),
    button("cancel", "Cancel (host)", "✖️", ButtonStyle.Secondary)
  )];
}

// Edits after the first post leave the picture out, so Discord keeps it.
function boardPayload(session: RacingSession) {
  return { content: boardContent(session), components: session.racing ? [] : boardComponents(session), allowedMentions: noMentions };
}

function ownBetLines(session: RacingSession, userId: string): string[] {
  const bets = allBets(session);
  return playerBets(session, userId).map(bet =>
    `${racerLabel(session.roster, bet.racerIndex)}  **${formatCredits(bet.amount)}** credits, pays **${racingMultiplier(bets, bet.racerIndex, session.bonusPool, session.houseFee).toFixed(2)}×** right now`
  );
}

function betPicker(session: RacingSession, userId: string, notice = "") {
  const own = ownBetLines(session, userId);
  const options = session.roster.racers.map((racer, index) => {
    const bet = session.bets.get(userId)?.get(index);
    return {
      label: racer.name,
      description: `${Math.round(racingWinChance(session.roster, index) * 100)}% to win, strength ${racer.power}${bet ? `, your bet: ${formatCredits(bet.amount)}` : ""}`,
      value: String(index),
      emoji: laneEmoji(index)
    };
  });
  const menu = new StringSelectMenuBuilder()
    .setCustomId(`urage-game:${session.gameId}:bet-pick:${session.id}:${session.round}`)
    .setPlaceholder(own.length ? "Add a racer or change a bet" : "Choose your racer")
    .addOptions(options);
  return {
    content: [
      `### 🎟️ Your bets for round ${session.round}`,
      ...(notice ? [notice] : []),
      ...(own.length ? own : ["Choose a racer, then enter your credits. Only you can see this."])
    ].join("\n"),
    components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu)]
  };
}

function oddsContent(session: RacingSession, userId: string): string {
  const bets = allBets(session);
  const own = ownBetLines(session, userId);
  return [
    `### 📊 Round ${session.round} odds`,
    ...session.roster.racers.map((_, index) => {
      const staked = racingStakeOnRacer(bets, index);
      return `${racerLabel(session.roster, index)}  ${staked ? `${formatCredits(staked)} staked, pays **${racingMultiplier(bets, index, session.bonusPool, session.houseFee).toFixed(2)}×**` : "no bets yet"}`;
    }),
    "### 🎟️ Your bets",
    ...(own.length ? own : ["None yet. Press **Place a bet** to join this round."])
  ].join("\n");
}

function speciesSelectMenu(game: GamePackage): StringSelectMenuBuilder {
  const config = resolveRacingRosterConfig(game.configuration);
  const species = (["horse", "penguin", "emu"] as RacingSpecies[]).filter(value =>
    config.rosters.some(roster => roster.species === value)
  );
  return new StringSelectMenuBuilder()
    .setCustomId(`urage-game:${game.packageInfo.id}:species`)
    .setPlaceholder("Who should race?")
    .addOptions(species.map(value => ({
      label: speciesInfo[value].label,
      value,
      emoji: speciesInfo[value].emoji,
      description: config.rosters.filter(roster => roster.species === value).flatMap(roster => roster.racers.map(racer => racer.name)).join(", ").slice(0, 100)
    })));
}

function betModal(session: RacingSession, racerIndex: number, previous: RacingBet | undefined): ModalBuilder {
  const amount = new TextInputBuilder().setCustomId("amount").setLabel("Credits to bet")
    .setStyle(TextInputStyle.Short).setRequired(true).setMinLength(1).setMaxLength(9)
    .setPlaceholder(`1 to ${formatCredits(racingGameMaxBet)}`);
  if (previous) amount.setValue(String(previous.amount));
  return new ModalBuilder()
    .setCustomId(`urage-game:${session.gameId}:bet-amount:${session.id}:${session.round}:${racerIndex}`)
    .setTitle(`Bet on ${session.roster.racers[racerIndex]!.name}`)
    .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(amount));
}

function roundResultContent(session: RacingSession, winnerIndex: number, bets: RacingBet[]): string {
  const { roster } = session;
  const multiplier = racingMultiplier(bets, winnerIndex, session.bonusPool, session.houseFee);
  const nets = [...session.ledgers.entries()]
    .map(([userId, entries]) => ({ userId, entries: entries.filter(entry => entry.round === session.round) }))
    .filter(player => player.entries.length)
    .map(player => ({ ...player, net: player.entries.reduce((sum, entry) => sum + entry.net, 0) }))
    .sort((left, right) => right.net - left.net);
  return [
    `## 🏆 ${roster.racers[winnerIndex]!.name} wins round ${session.round}`,
    multiplier
      ? `Winning bets pay **${multiplier.toFixed(2)}×** from a purse of **${formatCredits(racingTotalStake(bets) + session.bonusPool)}** credits.`
      : "Nobody backed the winner, so the house keeps the purse.",
    joinLimited(nets.map(player =>
      `${player.net > 0 ? "💰" : "💸"} <@${player.userId}> **${signedCredits(player.net)}**  ${player.entries.map(entry => `${laneEmoji(entry.racerIndex)} ${entry.racerName} ${formatCredits(entry.amount)}`).join(", ")}`
    ), "\n", 1500)
  ].join("\n");
}

// =========================================================
// DISCORD ADAPTER
// =========================================================

export function createRacingGameAdapter(
  renderReplay: typeof renderRacingGif = renderRacingGif,
  waitForReplay: (durationMs: number) => Promise<void> = durationMs => new Promise(resolve => setTimeout(resolve, durationMs))
) {
  async function openSettings(interaction: any, game: GamePackage): Promise<void> {
    try {
      await interaction.update({
        content: `## 🏁 ${game.packageInfo.name}\nWho should race today?`,
        components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(speciesSelectMenu(game))]
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : "The roster configuration is invalid.";
      await replyEphemeral(interaction, `This derby cannot be started: ${detail}`);
    }
  }

  async function openRoundSettings(interaction: any, game: GamePackage, species: RacingSpecies): Promise<void> {
    const rounds = new TextInputBuilder().setCustomId("rounds").setLabel("Rounds (1-10)")
      .setStyle(TextInputStyle.Short).setRequired(true).setMinLength(1).setMaxLength(2)
      .setValue(String(getRoundCount(game.configuration)));
    const modal = new ModalBuilder().setCustomId(`urage-game:${game.packageInfo.id}:start:${species}`)
      .setTitle(`${game.packageInfo.name}: ${speciesInfo[species].label}`)
      .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(rounds));
    await interaction.showModal(modal);
  }

  /** Posts the round's board with its picture and keeps the message for edits. */
  async function postBoard(session: RacingSession, interaction: any, post: (payload: any) => Promise<any>): Promise<void> {
    let files: AttachmentBuilder[] = [];
    try {
      const picture = await renderRacingBoard(session.roster, `${session.gameName}, round ${session.round} of ${session.rounds}`);
      files = [new AttachmentBuilder(picture, { name: `derby-round-${session.round}.png`, description: session.roster.racers.map((racer, index) => `${index + 1}. ${racer.name}, ${Math.round(racingWinChance(session.roster, index) * 100)}%`).join("; ") })];
    } catch (error) {
      console.warn(`Derby Lab board for ${session.id} failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    const message = await post({ ...boardPayload(session), files });
    session.board = new LiveGameMessage(message, interaction, () => boardPayload(session));
  }

  async function start(interaction: any, game: GamePackage, requestedSpecies?: string): Promise<void> {
    const rounds = Number(interaction.fields.getTextInputValue("rounds"));
    if (!Number.isInteger(rounds) || rounds < 1 || rounds > 10) {
      await replyEphemeral(interaction, "Enter a round count from 1 to 10.");
      return;
    }
    if (!interaction.guildId || !interaction.channel) {
      await replyEphemeral(interaction, "Start this derby in a Discord server text channel.");
      return;
    }
    let config: RacingRosterConfig;
    let rosters: RacingRoster[];
    let species: RacingSpecies;
    try {
      config = resolveRacingRosterConfig(game.configuration);
      species = isRacingSpecies(requestedSpecies) ? requestedSpecies : config.rosters[0]!.species;
      const matchingRosters = config.rosters.filter(roster => roster.species === species);
      if (!matchingRosters.length) throw new Error(`No ${speciesInfo[species].label.toLowerCase()} roster is configured.`);
      rosters = selectRacingRoundRosters({ ...config, rosters: matchingRosters }, rounds);
    } catch (error) {
      const detail = error instanceof Error ? error.message : "The roster configuration is invalid.";
      await replyEphemeral(interaction, `This derby cannot be started: ${detail} Fix the roster configuration in the dashboard's Games view.`);
      return;
    }
    expireOldSessions();
    const session: RacingSession = {
      id: randomBytes(6).toString("hex"), gameId: game.packageInfo.id, gameName: game.packageInfo.name,
      hostId: interaction.user.id, guildId: interaction.guildId, channelId: interaction.channelId,
      rounds, round: 1, rosters, roster: rosters[0]!, houseFee: config.houseFee, bonusPool: config.bonusPool, species,
      bets: new Map(), players: new Map(), ledgers: new Map(), roundSummaries: [], board: null,
      activeAt: Date.now(), racing: false, ended: false
    };
    sessions.set(session.id, session);
    await interaction.deferReply();
    await postBoard(session, interaction, payload => interaction.editReply(payload));
  }

  async function handleSetup(interaction: any, gameId: string, action: string, species: string | undefined): Promise<boolean> {
    const game = await getInstalledGamePackage(gameId);
    if (!game || !game.packageInfo.enabledRuntimes.includes("discord")) {
      await replyEphemeral(interaction, "That game has been removed or disabled.");
      return true;
    }
    // A modal for another game type belongs to that game's adapter.
    if (game.packageInfo.gameType !== "animal-racing") return false;
    if (action === "start") {
      await start(interaction, game, species);
      return true;
    }
    const chosen = interaction.values[0];
    if (isRacingSpecies(chosen)) await openRoundSettings(interaction, game, chosen);
    else await replyEphemeral(interaction, "Choose a supported racer species.");
    return true;
  }

  async function placeBet(interaction: any, session: RacingSession, racerIndex: number): Promise<void> {
    const amountText = interaction.fields.getTextInputValue("amount").trim();
    const amount = Number(amountText);
    if (!session.roster.racers[racerIndex]) {
      await replyEphemeral(interaction, "That racer is not in this round.");
      return;
    }
    const userId = interaction.user.id;
    const showPicker = async (notice: string) => {
      const picker = betPicker(session, userId, notice);
      if (interaction.isFromMessage?.()) await interaction.update(picker);
      else await interaction.reply({ ...picker, flags: MessageFlags.Ephemeral });
    };
    if (!/^\d{1,9}$/.test(amountText) || amount < 1 || amount > racingGameMaxBet) {
      await showPicker(`⚠️ Enter whole credits from 1 to ${formatCredits(racingGameMaxBet)}.`);
      return;
    }
    const own = session.bets.get(userId) ?? new Map<number, RacingBet>();
    const previous = own.get(racerIndex);
    const multiplier = racingPreviewMultiplier(allBets(session).filter(bet => bet !== previous), racerIndex, amount, session.bonusPool, session.houseFee);
    own.set(racerIndex, { racerIndex, amount });
    session.bets.set(userId, own);
    session.players.set(userId, playerFrom(interaction));
    // The private picker shows the bet; the public board is edited, never reposted.
    await showPicker(`✅ ${previous ? "Changed" : "Placed"}. A win would pay about **${formatCredits(amount * multiplier)}** credits.`);
    await session.board?.refresh();
  }

  function settleRound(session: RacingSession, winnerIndex: number, bets: RacingBet[]): void {
    for (const [userId, own] of session.bets) {
      const entries = [...own.values()].map(bet => {
        const payout = racingBetPayout(bet, winnerIndex, bets, session.bonusPool, session.houseFee);
        return { round: session.round, racerIndex: bet.racerIndex, racerName: session.roster.racers[bet.racerIndex]!.name, amount: bet.amount, payout, net: payout - bet.amount };
      });
      session.ledgers.set(userId, [...(session.ledgers.get(userId) ?? []), ...entries]);
    }
    const multiplier = racingMultiplier(bets, winnerIndex, session.bonusPool, session.houseFee);
    session.roundSummaries.push(`**${session.round}.** ${racerLabel(session.roster, winnerIndex)} ${multiplier ? `paid ${multiplier.toFixed(2)}×` : "had no bets"}, ${formatCredits(racingTotalStake(bets))} staked`);
  }

  async function postFinalResults(session: RacingSession, interaction: any): Promise<void> {
    const ledgers: PlayerLedger[] = [...session.ledgers.entries()].map(([userId, rounds]) => ({ userId, rounds }));
    const [firstPage, ...morePages] = buildRacingResultsEmbeds(session.gameName, session.roundSummaries, ledgers);
    const files: AttachmentBuilder[] = [];
    const podium = rankRacingPlayers(ledgers).slice(0, 3).flatMap(entry => {
      const player = session.players.get(entry.userId);
      return player ? [{ player, score: `${signedCredits(entry.net)} credits` }] : [];
    });
    try {
      const picture = await renderPodium(session.gameName, podium, { top: "#40305f", bottom: "#a4492c" });
      files.push(new AttachmentBuilder(picture, { name: "derby-podium.png" }));
      firstPage!.setImage("attachment://derby-podium.png");
    } catch (error) {
      console.warn(`Derby Lab podium for ${session.id} failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    await interaction.followUp({ embeds: [firstPage], files, allowedMentions: noMentions });
    for (const page of morePages) await interaction.followUp({ embeds: [page], allowedMentions: noMentions });
  }

  async function runRace(interaction: any, session: RacingSession): Promise<void> {
    session.racing = true;
    await interaction.update(boardPayload(session));
    await session.board?.close(boardPayload(session));
    const bets = allBets(session);
    const winnerIndex = racingWinnerIndex(session.roster);
    let replayMessage: any = null;
    try {
      const replay = await renderReplay(session.roster, winnerIndex, session.round, session.rounds);
      replayMessage = await interaction.followUp({
        content: `### 🏁 Round ${session.round}: and they're off!`,
        files: [new AttachmentBuilder(replay, { name: `derby-race-${session.round}.gif` })],
        allowedMentions: noMentions
      });
      await waitForReplay(racingReplayDurationMs);
    } catch (error) {
      console.warn(`Derby Lab replay for ${session.id} round ${session.round} failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    settleRound(session, winnerIndex, bets);
    const result = { content: roundResultContent(session, winnerIndex, bets), allowedMentions: noMentions };
    // The result goes onto the race's own message once its first run is over.
    if (replayMessage) await new LiveGameMessage(replayMessage, interaction, () => result).refresh();
    else await interaction.followUp(result);

    if (session.round >= session.rounds) {
      session.ended = true;
      sessions.delete(session.id);
      await postFinalResults(session, interaction);
      return;
    }
    session.round += 1;
    session.roster = session.rosters[session.round - 1]!;
    session.bets = new Map();
    session.racing = false;
    session.activeAt = Date.now();
    await postBoard(session, interaction, payload => interaction.followUp(payload));
  }

  async function handleInteraction(interaction: Interaction | any): Promise<boolean> {
    if (!("customId" in interaction)) return false;
    const parts = String(interaction.customId || "").split(":");
    const [prefix, gameId, action, sessionId, roundText] = parts;
    if (prefix !== "urage-game" || !gameId || !action) return false;
    expireOldSessions();
    if ((action === "species" && interaction.isStringSelectMenu()) || (action === "start" && interaction.isModalSubmit())) {
      return await handleSetup(interaction, gameId, action, sessionId);
    }
    if (!sessionId) return false;
    const session = sessions.get(sessionId);
    if (!session || session.gameId !== gameId || session.guildId !== interaction.guildId || session.channelId !== interaction.channelId || isExpired(session)) {
      await replyEphemeral(interaction, "This derby has ended. Start a new one from the games menu.");
      return true;
    }
    const installedGame = await getInstalledGamePackage(gameId);
    if (!installedGame || !installedGame.packageInfo.enabledRuntimes.includes("discord")) {
      sessions.delete(sessionId);
      await replyEphemeral(interaction, "This game has been disabled or removed by an administrator.");
      return true;
    }
    if (session.racing) {
      await replyEphemeral(interaction, "The race is on! You can bet again in the next round.");
      return true;
    }
    if (Number(roundText) !== session.round) {
      await replyEphemeral(interaction, "That round is over. Use the newest message.");
      return true;
    }
    session.activeAt = Date.now();

    if (action === "bet" && interaction.isButton()) {
      await interaction.reply({ ...betPicker(session, interaction.user.id), flags: MessageFlags.Ephemeral });
    } else if (action === "bet-pick" && interaction.isStringSelectMenu()) {
      const racerIndex = Number(interaction.values[0] ?? "");
      if (!session.roster.racers[racerIndex]) await replyEphemeral(interaction, "That racer is not in this round.");
      else await interaction.showModal(betModal(session, racerIndex, session.bets.get(interaction.user.id)?.get(racerIndex)));
    } else if (action === "bet-amount" && interaction.isModalSubmit()) {
      await placeBet(interaction, session, Number(parts[5] ?? ""));
    } else if (action === "board" && interaction.isButton()) {
      await interaction.reply({ content: oddsContent(session, interaction.user.id), flags: MessageFlags.Ephemeral });
    } else if (action === "cancel" && interaction.isButton()) {
      if (interaction.user.id !== session.hostId) {
        await replyEphemeral(interaction, "Only the player who started this derby can cancel it.");
        return true;
      }
      session.ended = true;
      sessions.delete(session.id);
      const cancelled = { content: `## ✖️ ${session.gameName} was cancelled\nRound ${session.round} was not raced, so its bets do not count.`, components: [], attachments: [], allowedMentions: noMentions };
      await interaction.update(cancelled);
      await session.board?.close(cancelled);
      if (session.ledgers.size) await postFinalResults(session, interaction);
    } else if (action === "race" && interaction.isButton()) {
      if (interaction.user.id !== session.hostId) await replyEphemeral(interaction, "Only the player who started this derby can start the race.");
      else if (!session.bets.size) await replyEphemeral(interaction, "No bets are in yet. Ask players to place theirs first.");
      else await runRace(interaction, session);
    }
    return true;
  }

  const renderCover = (game: GamePackage) => renderRacingBoard(resolveRacingRosterConfig(game.configuration).rosters[0]!, game.packageInfo.name);

  return { openSettings, start, handleInteraction, renderCover };
}

export { racingFinishRanks, racingReplayDurationMs, renderRacingGif } from "./racingArt.js";
