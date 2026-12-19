import { EmbedBuilder } from "discord.js";
import { placeMedals, plural } from "./gameArt.js";

const MAX_FIELDS_PER_EMBED = 20;
const MAX_EMBED_TEXT = 5_500;
const MAX_FIELD_VALUE = 1_000;

export type ResultRow = { userId: string; score: string; lines: string[] };

/** The final ranking as embeds that stay inside Discord's limits. */
export function buildResultPages(options: { title: string; summary: string; color: number; rows: ResultRow[]; empty: string }): EmbedBuilder[] {
  const newPage = (description: string) => new EmbedBuilder().setColor(options.color).setTitle(options.title).setDescription(description);
  const pages = [newPage(options.summary)];
  let fieldCount = 0;
  let textLength = options.title.length + options.summary.length + 100;
  if (!options.rows.length) pages[0]!.addFields({ name: "Players", value: options.empty });
  for (const [index, row] of options.rows.entries()) {
    const name = `${placeMedals[index] ?? `${index + 1}.`} ${row.score}`;
    let value = `<@${row.userId}>`;
    for (const [lineIndex, line] of row.lines.entries()) {
      if (value.length + line.length > MAX_FIELD_VALUE - 30) {
        value += `\nand ${plural(row.lines.length - lineIndex, "more line")}`;
        break;
      }
      value += `\n${line}`;
    }
    if (fieldCount >= MAX_FIELDS_PER_EMBED || textLength + name.length + value.length > MAX_EMBED_TEXT) {
      pages.push(newPage("More players"));
      fieldCount = 0;
      textLength = options.title.length + 100;
    }
    pages.at(-1)!.addFields({ name, value, inline: true });
    fieldCount += 1;
    textLength += name.length + value.length;
  }
  if (pages.length > 1) pages.forEach((embed, index) => embed.setFooter({ text: `Page ${index + 1} of ${pages.length}` }));
  return pages;
}
