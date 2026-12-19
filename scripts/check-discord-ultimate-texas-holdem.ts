import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const gameId = "ultimate-texas-holdem";
const scratch = await mkdtemp(path.join(tmpdir(), "urage-uth-"));
try {
  process.env.DASHBOARD_DATA_DIR = scratch;
  const { validateGamePackageDocument } =
    await import("../server/src/services/games/gamePackageStore.js");
  const engine = await import("../bots/discord-bot/src/runtime/games/ultimateTexasHoldemEngine.js");

  const { buildDeck, evaluateFive, bestHandScore, handCategoryLabel, dealerQualifies, resolveHand, tripsBonusMultiplier } = engine;

  function cardOf(notation: string): { rank: number; suit: number } {
    const rankCode = notation.slice(0, -1);
    const suitCode = notation.slice(-1);
    const ranks = ["", "", "2", "3", "4", "5", "6", "7", "8", "9", "T", "J", "Q", "K", "A"];
    const suits = ["C", "D", "H", "S"];
    const rank = ranks.indexOf(rankCode);
    const suit = suits.indexOf(suitCode);
    if (rank < 2 || suit < 0) throw new Error(`Unknown card ${notation}`);
    return { rank, suit };
  }

  // =========================================================
  // ENGINE CONTRACTS
  // =========================================================
  const royal = ["TC", "JC", "QC", "KC", "AC"].map(cardOf);
  const kingStraightFlush = ["9D", "TD", "JD", "QD", "KD"].map(cardOf);
  const quads = ["2H", "2S", "2D", "2C", "9S"].map(cardOf);
  const fullHouse = ["7H", "7S", "7D", "4C", "4H"].map(cardOf);
  const flush = ["2H", "5H", "8H", "9H", "KH"].map(cardOf);
  const sixHighStraight = ["2C", "3D", "4H", "5S", "6C"].map(cardOf);
  const wheel = ["AC", "2D", "3H", "4S", "5C"].map(cardOf);
  const trips = ["TH", "TS", "TD", "2C", "7H"].map(cardOf);
  const twoPair = ["9H", "9S", "5D", "5C", "2H"].map(cardOf);
  const pair = ["KH", "KS", "2D", "5C", "7H"].map(cardOf);
  const highCard = ["2C", "5D", "7H", "9S", "JC"].map(cardOf);

  const ladder = [royal, kingStraightFlush, quads, fullHouse, flush, sixHighStraight, trips, twoPair, pair, highCard];
  for (let index = 0; index + 1 < ladder.length; index += 1) {
    assert(
      evaluateFive(ladder[index]) > evaluateFive(ladder[index + 1]),
      `The evaluator ranked ${handCategoryLabel(evaluateFive(ladder[index]))} at or below ${handCategoryLabel(evaluateFive(ladder[index + 1]))}.`
    );
  }
  assert(handCategoryLabel(evaluateFive(royal)) === "Straight Flush", "The royal flush lost its category.");
  assert(evaluateFive(royal) > evaluateFive(kingStraightFlush), "A royal flush must beat a king-high straight flush.");
  assert(evaluateFive(sixHighStraight) > evaluateFive(wheel), "The Ace-low wheel must be the lowest straight, not the highest.");
  assert(bestHandScore([...royal, ...highCard]) === evaluateFive(royal), "A wider card set must still find the royal flush.");

  const deck = buildDeck();
  assert(deck.length === 52 && new Set(deck.map((card) => `${card.rank}${card.suit}`)).size === 52, "The deck must be 52 unique cards.");

  // =========================================================
  // DEALER QUALIFICATION + PAYOUTS
  // =========================================================
  const ante = 10;
  const paytable = { royalFlush: 100, straightFlush: 20, quads: 2, trips: 1 };
  const kingHigh = ["KH", "QD", "JC", "TD", "9S", "8C"].map(cardOf);
  const queenHigh = ["QH", "JD", "TC", "9C", "8S", "7C"].map(cardOf);
  assert(dealerQualifies(kingHigh), "A King high dealer hand must qualify.");
  assert(!dealerQualifies(queenHigh), "A Queen high dealer hand must not qualify.");

  const playerWin = resolveHand([...royal, ...queenHigh], [...kingHigh], ante, 3, 2, ante, 0, paytable);
  assert(playerWin.kind === "win" && playerWin.net === 60, "Play plus Bet plus Blind must pay even money on a win.");
  const playerLoss = resolveHand([...highCard], [...kingHigh], ante, 3, 2, ante, 0, paytable);
  assert(playerLoss.kind === "lose" && playerLoss.net === -60, "A losing Play and Blind must be lost outright.");
  const push = resolveHand([...royal, ...queenHigh], [...royal], ante, 3, 2, ante, 0, paytable);
  assert(push.kind === "push" && push.net === 0, "A tied hand must push every bet.");
  const folded = resolveHand([...royal, ...queenHigh], [...kingHigh], ante, 0, 0, ante, 0, paytable);
  assert(folded.kind === "fold" && folded.net === -20, "A fold must lose the ante and the blind.");
  const nonQualified = resolveHand([...sixHighStraight, ...queenHigh], [...queenHigh], ante, 3, 2, ante, 0, paytable);
  assert(
    nonQualified.kind === "dealer-fails" && nonQualified.net === 60,
    "A non-qualifying dealer must lose Play, Bet, and Blind even money while the ante pushes."
  );

  assert(tripsBonusMultiplier(evaluateFive(trips), paytable) === 1, "Trips pays the trips bet even money.");
  assert(tripsBonusMultiplier(evaluateFive(quads), paytable) === 2, "Quads pay double the trips bet.");
  assert(tripsBonusMultiplier(evaluateFive(kingStraightFlush), paytable) === 20, "A non-royal straight flush pays 20x.");
  assert(tripsBonusMultiplier(evaluateFive(royal), paytable) === 100, "A royal flush pays 100x.");
  assert(tripsBonusMultiplier(evaluateFive(twoPair), paytable) === 0, "Two pair must not pay the trips bonus.");


  // =========================================================
  // PACKAGE + ADAPTER FLOW
  // =========================================================
  const bundledPath = path.join(root, "bots", "discord-bot", "game-packs", `${gameId}.uragegame.json`);
  const bundled = JSON.parse(await readFile(bundledPath, "utf8"));
  const document = validateGamePackageDocument(bundled);
  assert(document.manifest.gameType === gameId, "The bundled package must declare the poker game type.");
  assert(document.manifest.runtimes.includes("discord"), "The poker package must offer the Discord runtime.");

  console.log("Discord Ultimate Texas Hold'em rules validation passed.");
} finally {
  await rm(scratch, { recursive: true, force: true });
}

