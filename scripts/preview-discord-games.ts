// Writes every picture the Discord games post to a folder, for a visual check:
//   tsx scripts/preview-discord-games.ts <output folder> [name filter]
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderPodium } from "../bots/discord-bot/src/runtime/games/gameArt.js";
import { renderHoldemHand, renderHoldemTable, renderPlayersTable, type TableSeatView } from "../bots/discord-bot/src/runtime/games/holdemArt.js";
import { renderRacingBoard, renderRacingGif } from "../bots/discord-bot/src/runtime/games/racingArt.js";
import { renderSpeedGauge, renderTypingGif } from "../bots/discord-bot/src/runtime/games/typingArt.js";
import { resolveRacingRosterConfig } from "../server/src/services/games/racingRosterConfig.js";

const outputFolder = path.resolve(process.argv[2] ?? "discord-game-previews");
const filter = process.argv[3] ?? "";
const packs = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "bots", "discord-bot", "game-packs");
const { rosters } = resolveRacingRosterConfig(JSON.parse(await readFile(path.join(packs, "derby-lab.uragegame.json"), "utf8")).configuration);
const players = ["Pixel Pete", "Anna", "A very long display name here", "Zoe", "Mo", "Kim"].map((name, index) => ({ userId: `10${index}`, name, avatarUrl: "" }));

const board = [{ rank: 14, suit: 1 }, { rank: 10, suit: 0 }, { rank: 10, suit: 2 }, { rank: 12, suit: 3 }, { rank: 4, suit: 1 }];
const seats: TableSeatView[] = players.map((player, index) => ({
  player,
  total: ["600", "−1,200", "0", "45,000", "", "−100"][index]!,
  status: ["Won: Full House", "Lost: Three of a Kind", "Tie: Two Pair", "Deciding", "Waiting", "Folded"][index]!,
  tone: (["win", "lose", "idle", "active", "idle", "lose"] as const)[index]!
}));

const pictures: Record<string, () => Promise<Buffer>> = {
  "podium.png": () => renderPodium("Derby Lab", players.slice(0, 3).map((player, index) => ({ player, score: `${["+1,240", "+310", "−90"][index]} credits` })), { top: "#40305f", bottom: "#a4492c" }),
  "typing-round.gif": () => renderTypingGif(Array.from({ length: 5 }, () => "Every token takes a tiny moment, so a longer answer shows its real pace best.").join(" "), 42, 2, 5),
  "typing-answer.png": () => renderSpeedGauge(84.3, players.map((player, index) => ({ player, guess: [80, 84, 86, 20, 149, 5][index]! })), 2, 5),
  "poker-open.png": () => renderHoldemTable({ title: "Ultimate Texas Hold'em", subtitle: "Ante 100", community: [], dealer: [], dealerNote: "", dealt: false, seats: [] }),
  "poker-running.png": () => renderHoldemTable({ title: "Ultimate Texas Hold'em", subtitle: "Hand 1 of 10, ante 100", community: [], dealer: [], dealerNote: "", dealt: true, seats: seats.slice(0, 2) }),
  "poker-showdown.png": () => renderHoldemTable({ title: "Ultimate Texas Hold'em", subtitle: "Hand 1 of 10, ante 100", community: board, dealer: [{ rank: 13, suit: 0 }, { rank: 4, suit: 2 }], dealerNote: "Two Pair", dealt: true, seats }),
  "poker-players-6.png": () => renderPlayersTable({ title: "Texas Hold'em", subtitle: "Hand 1 of 10", pot: "12,450", community: board, dealt: true, seats: seats.slice(0, 6).map((seat, index) => ({ ...seat, total: seat.total || "0", status: ["Full House", "Three of a Kind", "Straight Flush", "Two Pair", "Folded", "Next hand"][index]!, cards: [[board[0]!, board[1]!], [board[2]!, board[3]!], [board[4]!, board[0]!], [board[1]!, board[2]!], "none" as const, "none" as const][index]! })) }),
  "poker-players-3.png": () => renderPlayersTable({ title: "Texas Hold'em", subtitle: "Hand 1 of 10", pot: "12,450", community: board.slice(0, 3), dealt: true, seats: seats.slice(0, 3).map((seat, index) => ({ ...seat, total: seat.total || "0", status: ["Raised to 12,000", "Their turn", "Folded"][index]!, cards: ["hidden" as const, "hidden" as const, "none" as const][index]! })) }),
  "poker-hand.png": () => renderHoldemHand([{ rank: 14, suit: 3 }, { rank: 14, suit: 2 }], board, "Full House")
};
for (const species of ["horse", "penguin", "emu"] as const) {
  const roster = rosters.find(entry => entry.species === species)!;
  pictures[`derby-board-${species}.png`] = () => renderRacingBoard(roster, "Round 1 of 3");
  pictures[`derby-race-${species}.gif`] = () => renderRacingGif(roster, 1, 1, 3);
}

await mkdir(outputFolder, { recursive: true });
for (const [name, render] of Object.entries(pictures)) {
  if (!name.includes(filter)) continue;
  const started = Date.now();
  const image = await render();
  await writeFile(path.join(outputFolder, name), image);
  console.log(`${name}: ${Math.round(image.length / 1024)} KB in ${Date.now() - started} ms`);
}
