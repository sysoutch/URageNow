import { randomBytes } from "node:crypto";
import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  type Interaction
} from "discord.js";
import {
  getInstalledGamePackage,
  type InstalledGamePackage
} from "@urage/server/services/games/gamePackageStore";
import {
  resolveTypingTextConfig,
  selectTypingRoundTexts
} from "@urage/server/services/games/typingSpeedTextConfig";
import { joinLimited, placeMedals, playerFrom, plural, renderPodium, type GamePlayer } from "./gameArt.js";
import { LiveGameMessage } from "./liveGameMessage.js";
import { renderSpeedGauge, renderTypingCover, renderTypingGif, typingMaxSpeed, typingMinSpeed } from "./typingArt.js";
import { buildTypingResultsEmbeds, rankTypingPlayers, type PlayerScore } from "./typingSpeedResults.js";

type GamePackage = { packageInfo: InstalledGamePackage; configuration: Record<string, unknown> };
type TypingSession = {
  id: string;
  gameId: string;
  gameName: string;
  hostId: string;
  guildId: string;
  channelId: string;
  rounds: number;
  round: number;
  roundTexts: string[];
  speed: number;
  roundSpeeds: number[];
  scores: Map<string, PlayerScore>;
  players: Map<string, GamePlayer>;
  guessesThisRound: Map<string, number>;
  /** The public message of this round; every guess edits it. */
  board: LiveGameMessage | null;
  activeAt: number;
  /** A round is being finished; its buttons no longer count. */
  busy: boolean;
  ended: boolean;
};

const sessions = new Map<string, TypingSession>();
const SESSION_TTL_MS = 15 * 60 * 1000;
const MAX_SESSIONS = 100;
const noMentions = { parse: [] };

function getRoundCount(configuration: Record<string, unknown>): number {
  const rounds = Number(configuration.rounds);
  return Number.isInteger(rounds) ? Math.max(1, Math.min(10, rounds)) : 5;
}

function randomSpeed(): number {
  return Math.round((typingMinSpeed + Math.random() * (typingMaxSpeed - typingMinSpeed)) * 10) / 10;
}

function isExpired(session: TypingSession): boolean {
  return session.ended || Date.now() - session.activeAt > SESSION_TTL_MS;
}

function expireOldSessions(): void {
  for (const [id, session] of sessions) if (isExpired(session)) sessions.delete(id);
  while (sessions.size >= MAX_SESSIONS) {
    const oldest = sessions.keys().next().value as string | undefined;
    if (!oldest) break;
    sessions.delete(oldest);
  }
}

function roundPayload(session: TypingSession) {
  const guessers = [...session.guessesThisRound.keys()].map(userId => `<@${userId}>`);
  const button = (action: string, label: string, emoji: string, style: ButtonStyle) => new ButtonBuilder()
    .setCustomId(`urage-game:${session.gameId}:${action}:${session.id}:${session.round}`).setLabel(label).setEmoji(emoji).setStyle(style);
  return {
    content: [
      `## ⌨️ ${session.gameName} · Round ${session.round} of ${session.rounds}`,
      `How fast is the bot typing? Guess from ${typingMinSpeed} to ${typingMaxSpeed} tokens per second, the closest guess wins.`,
      guessers.length ? `🎯 **${plural(guessers.length, "guess")}** in  ${joinLimited(guessers, "  ", 1200)}` : "🎯 No guesses yet. Who goes first?",
      `-# Guesses stay secret until the round ends. <@${session.hostId}> ends the round.`
    ].join("\n"),
    components: [new ActionRowBuilder<ButtonBuilder>().addComponents(
      button("guess", "Guess the speed", "🎯", ButtonStyle.Success),
      button("next", session.round < session.rounds ? "Reveal and next round (host)" : "Reveal and finish (host)", "⏭️", ButtonStyle.Primary),
      button("end", "End game (host)", "✖️", ButtonStyle.Secondary)
    )],
    allowedMentions: noMentions
  };
}

async function replyEphemeral(interaction: any, content: string): Promise<void> {
  if (interaction.deferred || interaction.replied) await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
  else await interaction.reply({ content, flags: MessageFlags.Ephemeral });
}

function renderFailure(error: unknown): string {
  return `The animation could not be created: ${error instanceof Error ? error.message : "GIF rendering failed."} Check that FFmpeg is installed and configured.`;
}

export function createTypingSpeedGameAdapter(renderRound: typeof renderTypingGif = renderTypingGif) {
  async function openSettings(interaction: any, game: GamePackage): Promise<void> {
    const rounds = new TextInputBuilder().setCustomId("rounds").setLabel("Rounds (1-10)").setStyle(TextInputStyle.Short)
      .setRequired(true).setMinLength(1).setMaxLength(2).setValue(String(getRoundCount(game.configuration)));
    const modal = new ModalBuilder().setCustomId(`urage-game:${game.packageInfo.id}:start`).setTitle(`Start ${game.packageInfo.name}`)
      .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(rounds));
    await interaction.showModal(modal);
  }

  /** Draws and posts the current round, then keeps its message for edits. */
  async function postRound(session: TypingSession, interaction: any, post: (payload: any) => Promise<any>): Promise<void> {
    session.speed = randomSpeed();
    const gif = await renderRound(session.roundTexts[session.round - 1]!, session.speed, session.round, session.rounds);
    const message = await post({ ...roundPayload(session), files: [new AttachmentBuilder(gif, { name: `token-typing-round-${session.round}.gif` })] });
    session.board = new LiveGameMessage(message, interaction, () => roundPayload(session));
  }

  async function start(interaction: any, game: GamePackage): Promise<void> {
    const rounds = Number(interaction.fields.getTextInputValue("rounds"));
    if (!Number.isInteger(rounds) || rounds < 1 || rounds > 10) {
      await replyEphemeral(interaction, "Enter a round count from 1 to 10.");
      return;
    }
    if (!interaction.guildId || !interaction.channel) {
      await replyEphemeral(interaction, "Start this game in a Discord server text channel.");
      return;
    }
    const roundTexts = selectTypingRoundTexts(resolveTypingTextConfig(game.configuration), rounds);
    expireOldSessions();
    const session: TypingSession = {
      id: randomBytes(6).toString("hex"), gameId: game.packageInfo.id, gameName: game.packageInfo.name,
      hostId: interaction.user.id, guildId: interaction.guildId, channelId: interaction.channelId,
      rounds, round: 1, roundTexts, speed: 0, roundSpeeds: [], scores: new Map(), players: new Map(),
      guessesThisRound: new Map(), board: null, activeAt: Date.now(), busy: false, ended: false
    };
    sessions.set(session.id, session);
    await interaction.deferReply();
    try {
      await postRound(session, interaction, payload => interaction.editReply(payload));
    } catch (error) {
      sessions.delete(session.id);
      await interaction.editReply({ content: renderFailure(error) });
    }
  }

  async function submitGuess(interaction: any, session: TypingSession): Promise<void> {
    const guess = Number(interaction.fields.getTextInputValue("speed").trim().replace(",", "."));
    if (!Number.isFinite(guess) || guess < typingMinSpeed || guess > typingMaxSpeed) {
      await replyEphemeral(interaction, `Enter a speed from ${typingMinSpeed} to ${typingMaxSpeed} tokens per second.`);
      return;
    }
    const userId = interaction.user.id;
    session.guessesThisRound.set(userId, guess);
    session.players.set(userId, playerFrom(interaction));
    const player: PlayerScore = session.scores.get(userId) ?? { userId, guesses: [] };
    player.guesses.push({ round: session.round, guess, score: Math.max(0, 100 - Math.abs(guess - session.speed) / session.speed * 100) });
    session.scores.set(userId, player);
    await replyEphemeral(interaction, `🔒 Your guess for round ${session.round}: **${guess.toFixed(1)} tokens per second**. The answer comes when the round ends.`);
    await session.board?.refresh();
  }

  /** Turns the round's message into its answer: the speedometer and ranking. */
  async function revealRound(session: TypingSession): Promise<void> {
    session.roundSpeeds.push(session.speed);
    const ranked = [...session.scores.values()]
      .flatMap(player => player.guesses.filter(entry => entry.round === session.round).map(entry => ({ userId: player.userId, ...entry })))
      .sort((left, right) => right.score - left.score);
    let files: AttachmentBuilder[] = [];
    try {
      const guesses = ranked.map(entry => ({ player: session.players.get(entry.userId)!, guess: entry.guess }));
      files = [new AttachmentBuilder(await renderSpeedGauge(session.speed, guesses, session.round, session.rounds), { name: `token-typing-answer-${session.round}.png` })];
    } catch (error) {
      console.warn(`Token Typing gauge for ${session.id} failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    await session.board?.close({
      content: [
        `## 🎯 Round ${session.round}: ${session.speed.toFixed(1)} tokens per second`,
        ranked.length
          ? joinLimited(ranked.map((entry, index) => `${placeMedals[index] ?? `${index + 1}.`} <@${entry.userId}> guessed **${entry.guess.toFixed(1)}**, ${entry.score.toFixed(0)}% right`), "\n", 1500)
          : "Nobody guessed this round."
      ].join("\n"),
      // Without the gauge the animation stays.
      ...(files.length ? { attachments: [], files } : {}),
      components: [],
      allowedMentions: noMentions
    });
  }

  async function postFinalResults(session: TypingSession, interaction: any): Promise<void> {
    const scores = [...session.scores.values()];
    const [firstPage, ...morePages] = buildTypingResultsEmbeds(session.gameName, session.roundSpeeds, scores);
    const files: AttachmentBuilder[] = [];
    const podium = rankTypingPlayers(scores).slice(0, 3)
      .map(entry => ({ player: session.players.get(entry.userId)!, score: `${entry.average.toFixed(1)}% right` }));
    if (podium.length) {
      try {
        files.push(new AttachmentBuilder(await renderPodium(session.gameName, podium, { top: "#16213e", bottom: "#6b2f5c" }), { name: "typing-podium.png" }));
        firstPage!.setImage("attachment://typing-podium.png");
      } catch (error) {
        console.warn(`Token Typing podium for ${session.id} failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    await interaction.followUp({ embeds: [firstPage], files, allowedMentions: noMentions });
    for (const page of morePages) await interaction.followUp({ embeds: [page], allowedMentions: noMentions });
  }

  async function finishRound(interaction: any, session: TypingSession, endGame: boolean): Promise<void> {
    session.busy = true;
    await interaction.deferUpdate();
    await revealRound(session);
    if (endGame || session.round >= session.rounds) {
      session.ended = true;
      sessions.delete(session.id);
      await postFinalResults(session, interaction);
      return;
    }
    session.round += 1;
    session.guessesThisRound.clear();
    try {
      await postRound(session, interaction, payload => interaction.followUp(payload));
      session.busy = false;
    } catch (error) {
      session.ended = true;
      sessions.delete(session.id);
      await interaction.followUp({ content: `${renderFailure(error)} The game has ended.` });
      await postFinalResults(session, interaction);
    }
  }

  async function handleInteraction(interaction: Interaction | any): Promise<boolean> {
    if (!("customId" in interaction)) return false;
    const [prefix, gameId, action, sessionId, roundText] = String(interaction.customId || "").split(":");
    if (prefix !== "urage-game" || !gameId || !action) return false;
    expireOldSessions();
    const game = await getInstalledGamePackage(gameId);
    const isPlayable = game?.packageInfo.enabledRuntimes.includes("discord");
    if (action === "start" && interaction.isModalSubmit()) {
      if (!game || !isPlayable) {
        await replyEphemeral(interaction, "That game has been removed or disabled.");
        return true;
      }
      // A modal for another game type belongs to that game's adapter.
      if (game.packageInfo.gameType !== "typing-speed") return false;
      await start(interaction, game);
      return true;
    }
    if (!sessionId) return false;
    const session = sessions.get(sessionId);
    if (!session || session.gameId !== gameId || session.guildId !== interaction.guildId || session.channelId !== interaction.channelId || isExpired(session)) {
      await replyEphemeral(interaction, "This game has ended. Start a new one from the games menu.");
      return true;
    }
    if (!isPlayable) {
      sessions.delete(sessionId);
      await replyEphemeral(interaction, "This game has been disabled or removed by an administrator.");
      return true;
    }
    if (session.busy || Number(roundText) !== session.round) {
      await replyEphemeral(interaction, "That round is over. Use the newest message.");
      return true;
    }
    session.activeAt = Date.now();

    const isGuess = (action === "guess" && interaction.isButton()) || (action === "guess-submit" && interaction.isModalSubmit());
    if (isGuess && session.guessesThisRound.has(interaction.user.id)) {
      await replyEphemeral(interaction, `You already guessed **${session.guessesThisRound.get(interaction.user.id)!.toFixed(1)}** this round.`);
    } else if (isGuess && action === "guess") {
      const input = new TextInputBuilder().setCustomId("speed").setLabel("Tokens per second").setStyle(TextInputStyle.Short)
        .setRequired(true).setMinLength(1).setMaxLength(8).setPlaceholder(`${typingMinSpeed} to ${typingMaxSpeed}, for example 42.5`);
      await interaction.showModal(new ModalBuilder().setCustomId(`urage-game:${gameId}:guess-submit:${sessionId}:${session.round}`).setTitle(`Round ${session.round}: your guess`)
        .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(input)));
    } else if (isGuess) {
      await submitGuess(interaction, session);
    } else if ((action === "next" || action === "end") && interaction.isButton()) {
      if (interaction.user.id !== session.hostId) await replyEphemeral(interaction, "Only the player who started this game can end its rounds.");
      else await finishRound(interaction, session, action === "end");
    }
    return true;
  }

  return { openSettings, start, handleInteraction, renderCover: renderTypingCover };
}

export { renderTypingGif } from "./typingArt.js";
