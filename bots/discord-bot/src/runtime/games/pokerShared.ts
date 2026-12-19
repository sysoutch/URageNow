// What both poker modes do the same way on Discord.
import { AttachmentBuilder, MessageFlags } from "discord.js";
import { placeMedals, renderPodium, signedCredits, type GamePlayer } from "./gameArt.js";

export const noMentions = { parse: [] };

export async function replyEphemeral(interaction: any, content: string): Promise<void> {
  if (interaction.deferred || interaction.replied) await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
  else await interaction.reply({ content, flags: MessageFlags.Ephemeral });
}

export async function postPokerStandings(gameName: string, standings: Array<{ player: GamePlayer; total: number }>, interaction: any): Promise<void> {
  const files: AttachmentBuilder[] = [];
  if (standings.length) {
    try {
      const podium = standings.slice(0, 3).map(entry => ({ player: entry.player, score: `${signedCredits(entry.total)} credits` }));
      files.push(new AttachmentBuilder(await renderPodium(gameName, podium, { top: "#0e4430", bottom: "#23835a" }), { name: "poker-podium.png" }));
    } catch (error) {
      console.warn(`The poker podium could not be drawn: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  await interaction.followUp({
    content: [
      `## 🏆 ${gameName}: final standings`,
      ...(standings.length
        ? standings.slice(0, 25).map((entry, index) => `${placeMedals[index] ?? `${index + 1}.`} <@${entry.player.userId}> **${signedCredits(entry.total)}** credits`)
        : ["No hand was finished."])
    ].join("\n"),
    files,
    allowedMentions: noMentions
  });
}
