// Texas Hold'em between players: one shared pot, betting before the flop and
// after the flop, turn and river, then the best hand wins. There are no chip
// stacks, so raises come in two sizes and are capped per betting round.
import type { GamePlayer } from "./gameArt.js";
import { bestHandScore, buildDeck, handCategoryLabel, shuffleDeck, type PlayingCard } from "./ultimateTexasHoldemEngine.js";

export const playersPokerMinPlayers = 2;
export const playersPokerMaxPlayers = 6;
export const playersPokerMaxRaises = 3;
export type PlayersPokerAction = "call" | "raise" | "pot" | "fold";

export type PlayersPokerSeat = {
  player: GamePlayer;
  hole: PlayingCard[];
  /** "waiting" sits out until the next hand, "playing" is still in this one. */
  stage: "waiting" | "playing" | "folded";
  /** Paid into the pot in this betting round and in the whole hand. */
  roundBet: number;
  paid: number;
  hasActed: boolean;
  isLeaving: boolean;
  lastAction: string;
  net: number | null;
  isWinner: boolean;
};

const streetCards = [0, 3, 4, 5];
const streetNames = ["Before the flop", "Flop", "Turn", "River"];

export class PlayersPokerTable {
  readonly ante: number;
  readonly totalHands: number;
  readonly seats = new Map<string, PlayersPokerSeat>();
  readonly totals = new Map<string, number>();
  readonly players = new Map<string, GamePlayer>();
  handNumber = 0;
  isRunning = false;
  /** True when the last hand ended by comparing cards. */
  isShowdown = false;
  pot = 0;
  street = 0;
  raises = 0;
  currentBet = 0;
  turnUserId: string | null = null;
  /** Grows with every decision, so an old button can never act on a new price. */
  turnNumber = 0;
  #board: PlayingCard[] = [];
  #order: string[] = [];
  #startIndex = 0;

  constructor(ante: number, totalHands: number) {
    this.ante = ante;
    this.totalHands = totalHands;
  }

  readyPlayers(): PlayersPokerSeat[] {
    return [...this.seats.values()].filter(seat => !seat.isLeaving);
  }

  sit(player: GamePlayer): boolean {
    const seat = this.seats.get(player.userId);
    if (seat) {
      if (!seat.isLeaving) return false;
      seat.isLeaving = false;
      return true;
    }
    if (this.seats.size >= playersPokerMaxPlayers) return false;
    this.seats.set(player.userId, { player, hole: [], stage: "waiting", roundBet: 0, paid: 0, hasActed: false, isLeaving: false, lastAction: "", net: null, isWinner: false });
    this.players.set(player.userId, player);
    return true;
  }

  /** Leaving a running hand folds; the seat stays visible until the next deal. */
  leave(userId: string): boolean {
    const seat = this.seats.get(userId);
    if (!seat || seat.isLeaving) return false;
    if (!this.isRunning || seat.stage === "waiting") return this.seats.delete(userId);
    seat.isLeaving = true;
    if (seat.stage === "playing") this.#fold(seat, "Left");
    return true;
  }

  deal(deck: PlayingCard[] = shuffleDeck(buildDeck())): boolean {
    if (this.isRunning || this.handNumber >= this.totalHands || this.readyPlayers().length < playersPokerMinPlayers) return false;
    for (const [userId, seat] of this.seats) if (seat.isLeaving) this.seats.delete(userId);
    this.handNumber += 1;
    this.isRunning = true;
    this.isShowdown = false;
    this.#board = deck.splice(0, 5);
    this.#order = [...this.seats.keys()];
    this.#startIndex = (this.handNumber - 1) % this.#order.length;
    this.pot = 0;
    this.street = 0;
    for (const seat of this.seats.values()) {
      Object.assign(seat, { hole: deck.splice(0, 2), stage: "playing", roundBet: 0, paid: 0, hasActed: false, lastAction: "", net: null, isWinner: false });
      this.#pay(seat, this.ante);
      seat.roundBet = 0;
    }
    this.#startRound();
    return true;
  }

  community(): PlayingCard[] {
    return this.#board.slice(0, streetCards[this.street]);
  }

  streetName(): string {
    return streetNames[this.street]!;
  }

  toCall(userId: string): number {
    return Math.max(0, this.currentBet - (this.seats.get(userId)?.roundBet ?? 0));
  }

  /** What a raise adds on top of the current bet. */
  raiseBy(action: "raise" | "pot", userId: string): number {
    return action === "pot" ? this.pot + this.toCall(userId) : this.ante * (this.street < 2 ? 1 : 2);
  }

  canRaise(): boolean {
    return this.raises < playersPokerMaxRaises;
  }

  act(userId: string, action: PlayersPokerAction): boolean {
    const seat = this.seats.get(userId);
    if (!this.isRunning || !seat || this.turnUserId !== userId) return false;
    if (action === "fold") {
      this.#fold(seat, "Folded");
      return true;
    }
    const call = this.toCall(userId);
    if (action === "call") {
      this.#pay(seat, call);
      seat.lastAction = call ? `Called ${call.toLocaleString("en-US")}` : "Checked";
    } else {
      if (!this.canRaise()) return false;
      const increase = this.raiseBy(action, userId);
      const isBet = this.currentBet === 0;
      this.currentBet += increase;
      this.#pay(seat, call + increase);
      this.raises += 1;
      for (const other of this.seats.values()) other.hasActed = false;
      seat.lastAction = `${isBet ? "Bet" : "Raised to"} ${this.currentBet.toLocaleString("en-US")}`;
    }
    seat.hasActed = true;
    this.#advance();
    return true;
  }

  /** The turn of a player who does not answer: check if it is free, else fold. */
  skip(isAway: boolean): void {
    const userId = this.turnUserId;
    const seat = userId ? this.seats.get(userId) : undefined;
    if (!userId || !seat) return;
    if (isAway) seat.isLeaving = true;
    this.act(userId, this.toCall(userId) ? "fold" : "call");
    if (isAway) seat.lastAction = "Away";
  }

  handLabel(userId: string): string {
    const seat = this.seats.get(userId);
    const community = this.community();
    return seat && community.length ? handCategoryLabel(bestHandScore([...seat.hole, ...community])) : "";
  }

  standings(): Array<{ player: GamePlayer; total: number }> {
    return [...this.totals.entries()]
      .map(([userId, total]) => ({ player: this.players.get(userId)!, total }))
      .sort((left, right) => right.total - left.total);
  }

  #pay(seat: PlayersPokerSeat, amount: number): void {
    seat.roundBet += amount;
    seat.paid += amount;
    this.pot += amount;
  }

  #active(): PlayersPokerSeat[] {
    return [...this.seats.values()].filter(seat => seat.stage === "playing");
  }

  #fold(seat: PlayersPokerSeat, lastAction: string): void {
    seat.stage = "folded";
    seat.lastAction = lastAction;
    const active = this.#active();
    if (active.length === 1) this.#finish(active);
    else if (this.turnUserId === seat.player.userId) this.#advance();
  }

  #startRound(): void {
    this.currentBet = 0;
    this.raises = 0;
    for (const seat of this.seats.values()) Object.assign(seat, { roundBet: 0, hasActed: false, lastAction: seat.stage === "playing" ? "" : seat.lastAction });
    this.#giveTurn(this.#startIndex);
  }

  #giveTurn(fromIndex: number): void {
    for (let step = 0; step < this.#order.length; step += 1) {
      const userId = this.#order[(fromIndex + step) % this.#order.length]!;
      if (this.seats.get(userId)?.stage !== "playing") continue;
      this.turnUserId = userId;
      this.turnNumber += 1;
      return;
    }
  }

  #advance(): void {
    const active = this.#active();
    if (active.some(seat => !seat.hasActed)) {
      this.#giveTurn(this.#order.indexOf(this.turnUserId!) + 1);
    } else if (this.street < streetCards.length - 1) {
      this.street += 1;
      this.#startRound();
    } else {
      this.isShowdown = true;
      const scores = active.map(seat => bestHandScore([...seat.hole, ...this.#board]));
      const best = Math.max(...scores);
      this.#finish(active.filter((_, index) => scores[index] === best));
    }
  }

  #finish(winners: PlayersPokerSeat[]): void {
    this.isRunning = false;
    this.turnUserId = null;
    this.turnNumber += 1;
    const share = Math.floor(this.pot / winners.length);
    const rest = this.pot - share * winners.length;
    for (const [userId, seat] of this.seats) {
      if (seat.stage === "waiting") continue;
      const place = winners.indexOf(seat);
      seat.isWinner = place >= 0;
      // Credits that cannot be split evenly go to the first winners in order.
      seat.net = (seat.isWinner ? share + (place < rest ? 1 : 0) : 0) - seat.paid;
      this.totals.set(userId, (this.totals.get(userId) ?? 0) + seat.net);
    }
  }
}
