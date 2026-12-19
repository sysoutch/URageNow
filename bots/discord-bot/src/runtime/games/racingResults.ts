import type { EmbedBuilder } from "discord.js";
import { formatCredits, signedCredits } from "./gameArt.js";
import { buildResultPages } from "./resultPages.js";

export type RacingRoundLedger = {
  round: number;
  racerIndex: number;
  racerName: string;
  amount: number;
  payout: number;
  net: number;
};
export type PlayerLedger = { userId: string; rounds: RacingRoundLedger[] };

export function rankRacingPlayers(players: PlayerLedger[]): Array<PlayerLedger & { net: number }> {
  return players
    .map(player => ({ ...player, net: player.rounds.reduce((sum, entry) => sum + entry.net, 0) }))
    .sort((left, right) => right.net - left.net || left.userId.localeCompare(right.userId));
}

export function buildRacingResultsEmbeds(gameName: string, roundSummaries: string[], players: PlayerLedger[]): EmbedBuilder[] {
  return buildResultPages({
    title: `🏆 ${gameName}: final results`,
    summary: roundSummaries.join("\n") || "No races were run.",
    color: 0xf5c65b,
    empty: "Nobody placed a bet this game.",
    rows: rankRacingPlayers(players).map(player => ({
      userId: player.userId,
      score: `${signedCredits(player.net)} credits`,
      lines: player.rounds.map(entry => `${entry.net > 0 ? "🟢" : "🔴"} R${entry.round} ${entry.racerName}, ${formatCredits(entry.amount)} bet: **${signedCredits(entry.net)}**`)
    }))
  });
}
