// Plays every Discord game from the menu to the final results on a fake
// channel. Set GAME_TRANSCRIPT to a folder to keep all messages and pictures.
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { FakeChannel, type FakeMessage } from "./fakeDiscord.js";

const scratch = await mkdtemp(path.join(tmpdir(), "urage-games-"));
process.env.DASHBOARD_DATA_DIR = scratch;
const { importGamePackage, listGamePackages, setGameRuntimeEnabled } = await import("../server/src/services/games/gamePackageStore.js");
const { createDiscordGameRuntime } = await import("../bots/discord-bot/src/runtime/discordGameRuntime.js");
const { createRacingGameAdapter } = await import("../bots/discord-bot/src/runtime/games/racingGameAdapter.js");
const { createTypingSpeedGameAdapter } = await import("../bots/discord-bot/src/runtime/games/typingSpeedGameAdapter.js");
const { createUltimateTexasHoldemGameAdapter, UltimateTexasHoldemTable } = await import("../bots/discord-bot/src/runtime/games/ultimateTexasHoldemGameAdapter.js");

const { createPlayersPokerGame } = await import("../bots/discord-bot/src/runtime/games/playersPokerGame.js");
const { PlayersPokerTable } = await import("../bots/discord-bot/src/runtime/games/playersPokerTable.js");

const transcriptFolder = process.env.GAME_TRANSCRIPT ?? "";
const runtime = createDiscordGameRuntime();
type Handler = { handleInteraction: (interaction: any) => Promise<boolean> };

async function send(handler: Handler, interaction: any): Promise<any> {
  await handler.handleInteraction(interaction);
  interaction.finish();
  return interaction;
}

async function saveTranscript(name: string, channel: FakeChannel): Promise<void> {
  if (!transcriptFolder) return;
  const folder = path.join(transcriptFolder, name);
  await mkdir(folder, { recursive: true });
  const messages = [];
  for (const message of channel.messages) {
    const files = [];
    for (const file of message.files) {
      const fileName = `${message.id}-${file.name}`;
      await writeFile(path.join(folder, fileName), file.data);
      files.push({ name: file.name, path: `${name}/${fileName}` });
    }
    messages.push({ ...message, files });
  }
  await writeFile(path.join(transcriptFolder, `${name}.json`), JSON.stringify(messages));
}

/** Opens a game through the shared menu, the way a player does. */
async function openGame(channel: FakeChannel, userId: string, gameId: string): Promise<{ message: FakeMessage; opened: any }> {
  const command = channel.command(userId);
  await runtime.handleGamesCommand(command);
  command.finish();
  const message = channel.privateMessage(userId);
  await send(runtime, channel.select(userId, message, "urage-game:select", gameId));
  assert.equal(message.files.length, 1, "The chosen game shows its picture");
  return { message, opened: await send(runtime, channel.button(userId, message, "open")) };
}

/** Public messages whose newest state still has buttons. */
const openBoards = (channel: FakeChannel) => channel.publicMessages().filter(message => message.components.length);

async function checkDerby(): Promise<void> {
  const channel = new FakeChannel();
  const derby = createRacingGameAdapter(undefined, async () => undefined);
  const { message: setup } = await openGame(channel, "1", "derby-lab");
  const modal = (await send(derby, channel.select("1", setup, "species", "penguin"))).modal;
  await send(derby, channel.submit("1", setup, modal, { rounds: "2" }));
  const board = channel.publicMessages()[0]!;
  assert.match(board.content, /Derby Lab · Round 1 of 2/);
  assert.equal(board.files.length, 1);

  async function bet(userId: string, message: FakeMessage, racer: string, amount: string): Promise<void> {
    await send(derby, channel.button(userId, message, "bet"));
    const picker = channel.privateMessage(userId);
    const amountModal = (await send(derby, channel.select(userId, picker, "bet-pick", racer))).modal;
    await send(derby, channel.submit(userId, picker, amountModal, { amount }));
    assert.equal(channel.privateMessage(userId), picker, "The private picker is edited, not repeated");
  }
  await send(derby, channel.button("1", board, "race"));
  assert.match(channel.privateMessage("1").content, /No bets/);
  for (const [player, racer, amount] of [["1", "0", "100"], ["2", "1", "250"], ["3", "2", "75"], ["2", "3", "50"], ["2", "1", "300"]] as const) await bet(player, board, racer, amount);
  assert.equal(channel.publicMessages().length, 1, "Bets edit the round's message instead of adding new ones");
  assert.match(board.content, /\*\*4 bets\*\* in, purse \*\*1,025\*\*/, board.content);
  assert.match(board.content, /<@1> .*<@2> ×2 .*<@3>/);
  assert.doesNotMatch(board.content, /Icebreaker|Snowball/, "Picks stay secret");
  assert.equal(board.files.length, 1, "The picture stays through every edit");
  await bet("3", board, "2", "0");
  assert.match(channel.privateMessage("3").content, /whole credits/);
  await send(derby, channel.button("2", board, "board"));
  assert.match(channel.privateMessage("2").content, /Snowball Express\*\* {2}\*\*300\*\* credits/);
  await send(derby, channel.button("2", board, "race"));
  assert.match(channel.privateMessage("2").content, /Only the player who started/);

  // Many bets at the same moment still end in one correct message.
  await Promise.all(Array.from({ length: 12 }, (_, index) => bet(`9${index}`, board, String(index % 6), "10")));
  assert.match(board.content, /\*\*16 bets\*\* in/);

  await send(derby, channel.button("1", board, "race"));
  const [, race, nextBoard, ...rest] = channel.publicMessages();
  assert.equal(rest.length, 0, "A round leaves its board and its race, then the next board follows");
  assert.equal(board.components.length, 0);
  assert.match(board.content, /Bets are closed/);
  assert.match(race!.content, /wins round 1/);
  assert.equal(race!.files[0]!.data.toString("latin1", 0, 6), "GIF89a");
  assert.match(nextBoard!.content, /Round 2 of 2/);
  assert.deepEqual(openBoards(channel), [nextBoard]);
  await bet("3", nextBoard!, "0", "500");
  await send(derby, channel.button("1", nextBoard!, "race"));
  const results = channel.publicMessages().at(-1)!;
  assert.match(results.embeds[0].title, /final results/);
  assert.ok(results.embeds[0].image, "The results show the podium");
  assert.deepEqual(openBoards(channel), []);
  await saveTranscript("derby", channel);

  // A cancelled game leaves no working buttons behind.
  const { message: secondSetup } = await openGame(channel, "1", "derby-lab");
  const secondModal = (await send(derby, channel.select("1", secondSetup, "species", "horse"))).modal;
  await send(derby, channel.submit("1", secondSetup, secondModal, { rounds: "1" }));
  const cancelled = channel.publicMessages().at(-1)!;
  await send(derby, channel.button("1", cancelled, "cancel"));
  assert.match(cancelled.content, /cancelled/);
  assert.equal(cancelled.components.length + cancelled.files.length, 0);

  // A missing FFmpeg costs the animation, not the game.
  const broken = createRacingGameAdapter(async () => { throw new Error("no ffmpeg"); }, async () => undefined);
  await send(broken, channel.submit("1", secondSetup, secondModal, { rounds: "1" }));
  const plain = channel.publicMessages().at(-1)!;
  await send(broken, channel.button("2", plain, "bet"));
  const picker = channel.privateMessage("2");
  await send(broken, channel.submit("2", picker, (await send(broken, channel.select("2", picker, "bet-pick", "0"))).modal, { amount: "5" }));
  await send(broken, channel.button("1", plain, "race"));
  assert.match(channel.publicMessages().at(-2)!.content, /wins round 1/);
}

async function checkTyping(): Promise<void> {
  const channel = new FakeChannel();
  const typing = createTypingSpeedGameAdapter();
  const { message: setup, opened } = await openGame(channel, "1", "token-typing");
  await send(typing, channel.submit("1", setup, opened.modal, { rounds: "2" }));
  const board = channel.publicMessages()[0]!;
  assert.equal(board.files[0]!.data.toString("latin1", 0, 6), "GIF89a");
  async function guess(userId: string, message: FakeMessage, speed: string): Promise<void> {
    await send(typing, channel.submit(userId, message, (await send(typing, channel.button(userId, message, "guess"))).modal, { speed }));
  }
  for (const [player, speed] of [["1", "42.5"], ["2", "80"], ["3", "12,5"]] as const) await guess(player, board, speed);
  assert.equal(channel.publicMessages().length, 1, "Guesses edit the round's message");
  assert.match(board.content, /\*\*3 guesses\*\* in {2}<@1> {2}<@2> {2}<@3>/);
  assert.doesNotMatch(board.content, /42\.5|\b80\b/, "Guesses stay secret");
  await send(typing, channel.button("2", board, "guess"));
  assert.match(channel.privateMessage("2").content, /already guessed \*\*80\.0/);
  await send(typing, channel.button("1", board, "next"));
  assert.match(board.content, /Round 1: [\d.]+ tokens per second\n🥇 <@\d>/);
  assert.match(board.files[0]!.name, /answer/);
  const nextBoard = channel.publicMessages()[1]!;
  assert.deepEqual(openBoards(channel), [nextBoard]);
  assert.match(nextBoard.content, /No guesses yet/);
  await guess("2", nextBoard, "100");
  await send(typing, channel.button("1", nextBoard, "next"));
  assert.ok(channel.publicMessages().at(-1)!.embeds[0].image, "The results show the podium");
  assert.deepEqual(openBoards(channel), []);
  await saveTranscript("typing", channel);
}

async function checkPoker(): Promise<void> {
  const channel = new FakeChannel();
  const poker = createUltimateTexasHoldemGameAdapter();
  const { message: setup } = await openGame(channel, "1", "ultimate-texas-holdem");
  // The runtime's own adapter only opened the setup; tables live per process.
  const modal = (await send(poker, channel.select("1", setup, "ante", "100"))).modal;
  await send(poker, channel.submit("1", setup, modal, { hands: "2" }));
  const table = channel.publicMessages()[0]!;
  assert.ok(table, "The table is public, so others can sit down");
  for (const player of ["1", "2", "3"]) await send(poker, channel.button(player, table, player === "2" ? "join-blind" : "join"));
  await send(poker, channel.button("2", table, "deal"));
  assert.match(channel.privateMessage("2").content, /Only the player who opened/);
  await send(poker, channel.button("1", table, "deal"));
  assert.match(table.content, /Waiting for <@1> <@2> <@3>/);

  const hands = new Map<string, FakeMessage>();
  for (const player of ["1", "2", "3"]) {
    await send(poker, channel.button(player, table, "cards"));
    hands.set(player, channel.privateMessage(player));
    assert.match(hands.get(player)!.content, /Play or Call/);
  }
  await send(poker, channel.button("1", hands.get("1")!, "play"));
  assert.match(hands.get("1")!.content, /You have \*\*/);
  await send(poker, channel.button("1", hands.get("1")!, "bet"));
  assert.match(hands.get("1")!.content, /dealer shows once everyone is done/);
  assert.doesNotMatch(table.content, /The dealer has/, "The dealer stays hidden while someone decides");
  await send(poker, channel.button("2", hands.get("2")!, "fold"));
  await send(poker, channel.button("4", table, "cards"));
  assert.match(channel.privateMessage("4").content, /not in this hand/);
  await send(poker, channel.button("1", table, "showdown"));
  assert.match(table.content, /The dealer has \*\*/);
  assert.match(table.content, /<@2> \*\*−200\*\* {2}Folded/, "A fold costs ante and blind");
  assert.match(table.content, /<@3> \*\*−100\*\* {2}Folded/, "Players who do not answer fold");
  assert.equal(channel.publicMessages().length, 1, "One hand is one message");

  await send(poker, channel.button("3", table, "leave"));
  await send(poker, channel.button("1", table, "deal"));
  const second = channel.publicMessages()[1]!;
  assert.deepEqual(openBoards(channel), [second]);
  assert.match(table.content, /The dealer has/, "The finished hand keeps its result");
  for (const player of ["1", "2"]) {
    await send(poker, channel.button(player, second, "cards"));
    const hand = channel.privateMessage(player);
    await send(poker, channel.button(player, hand, "call"));
    await send(poker, channel.button(player, hand, "check"));
  }
  assert.match(second.content, /The dealer has/, "The last decision turns the dealer's cards over");
  await send(poker, channel.button("1", second, "end-game"));
  assert.match(channel.publicMessages().at(-1)!.content, /final standings/);
  assert.deepEqual(openBoards(channel), []);
  await saveTranscript("poker", channel);

  // What the table shows publicly must never help someone still deciding.
  const model = new UltimateTexasHoldemTable(10, 1, { royalFlush: 100, straightFlush: 20, quads: 2, trips: 1 });
  const player = (userId: string) => ({ userId, name: userId, avatarUrl: "" });
  model.sit(player("a"), false);
  model.sit(player("b"), false);
  model.deal();
  assert.ok(model.play("a", 3));
  assert.equal(model.publicCommunity().length, 0);
  assert.ok(!model.sit(player("a"), true), "A running hand cannot change its blind");
  model.sit(player("c"), false);
  assert.equal(model.seats.get("c")!.hole.length, 0, "Late players wait for the next hand");
  assert.ok(model.play("b", 1));
  assert.deepEqual([model.publicCommunity().length, model.publicDealer().length], [5, 0]);
  model.leave("b");
  assert.equal(model.totals.has("b"), true, "Leaving does not undo a running bet");
  assert.ok(model.bet("a", 0) && !model.bet("a", 2), "A hand is decided once");
  assert.equal(model.publicDealer().length, 2);
}

const seatPlayer = (userId: string) => ({ userId, name: userId, avatarUrl: "" });
const card = (text: string) => ({ rank: "23456789TJQKA".indexOf(text[0]!) + 2, suit: "cdhs".indexOf(text[1]!) });
/** Five table cards first, then two cards per player in seat order. */
const deckOf = (text: string) => text.split(" ").map(card);

function checkPlayersPokerRules(): void {
  const table = new PlayersPokerTable(10, 50);
  table.sit(seatPlayer("a"));
  assert.equal(table.deal(), false, "Nobody plays alone");
  table.sit(seatPlayer("b"));
  table.sit(seatPlayer("c"));
  assert.ok(table.deal(deckOf("2c 7d 9h Js 3d As Ah Ks Kh Qs Qh")));
  assert.deepEqual([table.pot, table.turnUserId, table.community().length], [30, "a", 0]);
  assert.equal(table.act("b", "call"), false, "Only the player in turn can act");
  table.act("a", "raise");
  assert.deepEqual([table.pot, table.toCall("b")], [40, 10]);
  table.act("b", "pot");
  assert.deepEqual([table.currentBet, table.pot, table.toCall("a")], [60, 100, 50], "A pot raise adds the pot after the call");
  table.act("c", "fold");
  table.act("a", "call");
  assert.deepEqual([table.street, table.community().length, table.turnUserId, table.currentBet], [1, 3, "a", 0]);
  for (let round = 0; round < 3; round += 1) for (const player of ["a", "b"]) table.act(player, "call");
  assert.ok(!table.isRunning && table.isShowdown);
  assert.deepEqual(["a", "b", "c"].map(player => table.totals.get(player)), [80, -70, -10], "Aces win the pot");

  // The first turn moves on every hand; a fold ends a duel without a showdown.
  table.leave("c");
  table.deal(deckOf("2c 7d 9h Js 3d As Ah Ks Kh"));
  assert.equal(table.turnUserId, "b");
  table.act("b", "fold");
  assert.ok(!table.isRunning && !table.isShowdown);
  assert.equal(table.seats.get("a")!.net, 10);

  // Equal hands split the pot; raises stop at the cap.
  table.deal(deckOf("Ac Kd Qh Js Td 2s 3h 2h 3s"));
  for (const player of ["a", "b", "a"]) assert.ok(table.act(player, "raise"));
  assert.ok(!table.canRaise() && !table.act("b", "pot"));
  while (table.isRunning) table.act(table.turnUserId!, "call");
  assert.deepEqual([table.seats.get("a")!.net, table.seats.get("b")!.net], [0, 0]);

  // Random games: the pot is always paid out exactly, and every hand ends.
  for (let game = 0; game < 400; game += 1) {
    const random = new PlayersPokerTable(7, 20);
    const count = 2 + game % 5;
    for (let index = 0; index < count; index += 1) random.sit(seatPlayer(`p${index}`));
    while (random.deal()) {
      let steps = 0;
      while (random.isRunning) {
        assert.ok(++steps < 200, "A hand must end");
        const action = (["call", "call", "raise", "pot", "fold"] as const)[Math.floor(Math.random() * 5)]!;
        if (Math.random() < 0.03) random.leave(`p${Math.floor(Math.random() * count)}`);
        else if (Math.random() < 0.03) random.skip(true);
        else if (!random.act(random.turnUserId!, action)) random.act(random.turnUserId!, "call");
      }
      assert.equal([...random.totals.values()].reduce((sum, value) => sum + value, 0), 0);
      for (let index = 0; index < count; index += 1) random.sit(seatPlayer(`p${index}`));
    }
    assert.equal(random.handNumber, 20);
  }
}

async function checkPlayersPoker(): Promise<void> {
  const channel = new FakeChannel();
  const poker = createUltimateTexasHoldemGameAdapter(createPlayersPokerGame(60_000));
  const { message: setup } = await openGame(channel, "1", "ultimate-texas-holdem");
  const modal = (await send(poker, channel.select("1", setup, "ante-players", "25"))).modal;
  await send(poker, channel.submit("1", setup, modal, { hands: "2" }));
  const table = channel.publicMessages()[0]!;
  assert.match(table.content, /Table open/);
  assert.throws(() => channel.button("1", table, "p-deal"), /disabled/, "One player cannot start");
  for (const player of ["2", "3"]) await send(poker, channel.button(player, table, "p-join"));
  await send(poker, channel.button("2", table, "p-deal"));
  assert.match(channel.privateMessage("2").content, /Only the player who opened/);
  await send(poker, channel.button("1", table, "p-deal"));
  assert.match(table.content, /pot \*\*75\*\*/);
  assert.match(table.content, /<@1> can check for free/);
  for (const player of ["1", "2", "3"]) await send(poker, channel.button(player, table, "p-cards"));
  assert.equal(channel.privateMessage("2").files.length, 1);
  await send(poker, channel.button("2", table, "p-call"));
  assert.match(channel.privateMessage("2").content, /It is <@1>'s turn/);

  // A button from before a raise never pays the higher price.
  const outdated = channel.button("2", table, "p-call");
  await send(poker, channel.button("1", table, "p-call"));
  await send(poker, outdated);
  assert.match(channel.privateMessage("2").content, /bet has changed/);
  await send(poker, channel.button("2", table, "p-raise"));
  assert.match(table.content, /<@3> pays \*\*25\*\* to stay in/);
  await send(poker, channel.button("3", table, "p-fold"));
  await send(poker, channel.button("1", table, "p-call"));
  assert.match(table.content, /\*\*Flop\*\*, pot \*\*125\*\*/);
  if (transcriptFolder) await saveTranscript("players-running", channel);
  for (let round = 0; round < 3; round += 1) for (const player of ["1", "2"]) await send(poker, channel.button(player, table, "p-call"));
  assert.match(table.content, /🏆 <@\d>/);
  assert.equal(channel.publicMessages().length, 1, "A whole hand is one message");
  for (const message of channel.publicMessages()) assert.doesNotMatch(message.content, /[♣♦♥♠]/, "No cards in the public text");

  await send(poker, channel.button("3", table, "p-leave"));
  await send(poker, channel.button("1", table, "p-deal"));
  const second = channel.publicMessages()[1]!;
  assert.deepEqual(openBoards(channel), [second]);
  await send(poker, channel.button("4", second, "p-join"));
  await send(poker, channel.button("4", second, "p-cards"));
  assert.match(channel.privateMessage("4").content, /cards in the next hand/);
  await send(poker, channel.button("2", second, "p-pot"));
  await send(poker, channel.button("1", second, "p-leave"));
  assert.match(second.content, /🏆 <@2> .*Everyone else folded/);
  await send(poker, channel.button("1", second, "p-end"));
  assert.match(channel.publicMessages().at(-1)!.content, /final standings/);
  assert.deepEqual(openBoards(channel), []);
  await saveTranscript("players", channel);

  // A player who does not answer is skipped, so the table never hangs.
  const quickChannel = new FakeChannel();
  const quick = createUltimateTexasHoldemGameAdapter(createPlayersPokerGame(40));
  const { message: quickSetup } = await openGame(quickChannel, "1", "ultimate-texas-holdem");
  const quickModal = (await send(quick, quickChannel.select("1", quickSetup, "ante-players", "5"))).modal;
  await send(quick, quickChannel.submit("1", quickSetup, quickModal, { hands: "1" }));
  const quickTable = quickChannel.publicMessages()[0]!;
  await send(quick, quickChannel.button("2", quickTable, "p-join"));
  await send(quick, quickChannel.button("1", quickTable, "p-deal"));
  for (let wait = 0; wait < 100 && !/🏆/.test(quickTable.content); wait += 1) await new Promise(resolve => setTimeout(resolve, 50));
  assert.match(quickTable.content, /🏆/);
}

try {
  for (const gameId of ["derby-lab", "token-typing", "ultimate-texas-holdem"]) {
    await importGamePackage(gameId);
    await setGameRuntimeEnabled(gameId, "discord", true);
  }
  // A poker copy installed before the cards moved into the channel shows the
  // current text, while a description the owner wrote stays.
  const bundledPoker = JSON.parse(await readFile("bots/discord-bot/game-packs/ultimate-texas-holdem.uragegame.json", "utf8")).manifest.description;
  const catalogPath = path.join(scratch, "games", "catalog.json");
  const currentCatalog = await readFile(catalogPath, "utf8");
  const pokerTextFor = async (description: string) => {
    const catalog = JSON.parse(currentCatalog);
    catalog.games.find((game: any) => game.id === "ultimate-texas-holdem").description = description;
    await writeFile(catalogPath, JSON.stringify(catalog));
    const game = (await listGamePackages()).installed.find(entry => entry.id === "ultimate-texas-holdem")!;
    assert.deepEqual(game.enabledRuntimes, ["discord"], "The game stays turned on");
    return game.description;
  };
  assert.equal(await pokerTextFor("Seat at a casino table, get your hole cards in a private message, then Play, Call, or Fold before the flop and Bet or Check after it."), bundledPoker);
  assert.equal(await pokerTextFor("Friday poker at our place."), "Friday poker at our place.");
  await writeFile(catalogPath, currentCatalog);

  // Adapters must leave the start of another game type alone.
  const foreign = new FakeChannel();
  const start = (gameId: string) => foreign.submit("1", null, { custom_id: `urage-game:${gameId}:start` }, { rounds: "3", hands: "3" });
  assert.equal(await createTypingSpeedGameAdapter().handleInteraction(start("derby-lab")), false);
  assert.equal(await createRacingGameAdapter().handleInteraction(start("ultimate-texas-holdem")), false);
  assert.equal(await createUltimateTexasHoldemGameAdapter().handleInteraction(start("token-typing")), false);
  assert.equal(foreign.messages.length, 0);

  await checkDerby();
  await checkTyping();
  await checkPoker();
  checkPlayersPokerRules();
  await checkPlayersPoker();
  console.log("Discord games play through on one message per round.");
} finally {
  await rm(scratch, { recursive: true, force: true });
}
