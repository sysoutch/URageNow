import type { EmbedBuilder } from "discord.js";
import { buildResultPages } from "./resultPages.js";

export type RoundGuess = { round: number; guess: number; score: number };
export type PlayerScore = { userId: string; guesses: RoundGuess[] };

/** Best average accuracy across the rounds a player guessed in. */
export function rankTypingPlayers(players: PlayerScore[]): Array<PlayerScore & { average: number }> {
  return players
    .map(player => ({ ...player, average: player.guesses.reduce((sum, entry) => sum + entry.score, 0) / player.guesses.length }))
    .sort((left, right) => right.average - left.average || left.userId.localeCompare(right.userId));
}

export function buildTypingResultsEmbeds(gameName: string, roundSpeeds: number[], players: PlayerScore[]): EmbedBuilder[] {
  return buildResultPages({
    title: `🏆 ${gameName}: final results`,
    summary: roundSpeeds.map((speed, index) => `**${index + 1}.** ${speed.toFixed(1)} tokens per second`).join("\n") || "No rounds were played.",
    color: 0xff8957,
    empty: "Nobody guessed this game.",
    rows: rankTypingPlayers(players).map(player => ({
      userId: player.userId,
      score: `${player.average.toFixed(1)}% right`,
      lines: player.guesses.map(entry => `R${entry.round} guessed ${entry.guess.toFixed(1)}: **${entry.score.toFixed(0)}%**`)
    }))
  });
}
