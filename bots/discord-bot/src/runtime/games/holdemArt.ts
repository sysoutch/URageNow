// Ultimate Texas Hold'em pictures: drawn playing cards, the public table and
// the private hand.
import { rankCodes, type PlayingCard } from "./ultimateTexasHoldemEngine.js";
import { avatarSvg, loadAvatars, renderPng, svgDocument, text, type GamePlayer } from "./gameArt.js";

export type TableSeatView = { player: GamePlayer; status: string; total: string; tone: "idle" | "active" | "win" | "lose" };
export type TableView = { title: string; subtitle: string; community: PlayingCard[]; dealer: PlayingCard[]; dealerNote: string; seats: TableSeatView[]; dealt: boolean };

const suitPaths = [
  "M0 -46C16 -46 24 -33 19 -21C34 -24 45 -12 41 2C37 17 18 20 7 9C8 24 12 33 20 40H-20C-12 33 -8 24 -7 9C-18 20 -37 17 -41 2C-45 -12 -34 -24 -19 -21C-24 -33 -16 -46 0 -46Z",
  "M0 -48L34 0L0 48L-34 0Z",
  "M0 42C-18 24 -42 8 -42 -15C-42 -32 -30 -42 -18 -42C-9 -42 -3 -37 0 -29C3 -37 9 -42 18 -42C30 -42 42 -32 42 -15C42 8 18 24 0 42Z",
  "M0 -46C16 -28 41 -14 41 6C41 21 19 25 7 12C8 25 12 33 20 40H-20C-12 33 -8 25 -7 12C-19 25 -41 21 -41 6C-41 -14 -16 -28 0 -46Z"
];

function suitSvg(suit: number, x: number, y: number, scale: number): string {
  return `<path d="${suitPaths[suit]}" transform="translate(${x} ${y}) scale(${scale})" fill="${suit === 1 || suit === 2 ? "#d8303c" : "#1c2230"}"/>`;
}

function cardSvg(card: PlayingCard | undefined, x: number, y: number, scale: number): string {
  const body = card
    ? `<rect width="120" height="168" rx="13" fill="#fff"/><rect x=".75" y=".75" width="118.5" height="166.5" rx="12.5" fill="none" stroke="#00000030" stroke-width="1.5"/>
      ${text(card.rank === 10 ? 29 : 24, 43, card.rank === 10 ? 34 : 38, rankCodes[card.rank] === "T" ? "10" : rankCodes[card.rank]!, { anchor: "middle", weight: 800, fill: card.suit === 1 || card.suit === 2 ? "#d8303c" : "#1c2230" })}
      ${suitSvg(card.suit, 24, 63, 0.24)}${suitSvg(card.suit, 68, 108, 0.86)}`
    : `<rect width="120" height="168" rx="13" fill="#fff"/><rect x="7" y="7" width="106" height="154" rx="8" fill="#c8402c"/><rect x="15" y="15" width="90" height="138" rx="5" fill="none" stroke="#ffffff70" stroke-width="2"/>
      <path d="M60 50C66 66 84 74 84 96C84 112 73 122 60 122S36 112 36 96C36 84 44 78 46 66C52 70 54 74 54 80C60 74 62 62 60 50Z" fill="#ffd36a"/>`;
  return `<g transform="translate(${x} ${y}) scale(${scale})"><rect x="3" y="6" width="120" height="168" rx="13" fill="#000" opacity=".28"/>${body}</g>`;
}

function emptySlotSvg(x: number, y: number, scale: number): string {
  return `<rect x="${x}" y="${y}" width="${120 * scale}" height="${168 * scale}" rx="${13 * scale}" fill="#00000018" stroke="#ffffff38" stroke-width="2" stroke-dasharray="9 8"/>`;
}

function rowSvg(cards: PlayingCard[], count: number, centerX: number, y: number, scale: number, dealt: boolean): string {
  const step = 132 * scale;
  return Array.from({ length: count }, (_, index) => {
    const x = centerX - (count * step - 12 * scale) / 2 + index * step;
    return cards[index] || dealt ? cardSvg(cards[index], x, y, scale) : emptySlotSvg(x, y, scale);
  }).join("");
}

const felt = `<defs><radialGradient id="felt" cx=".5" cy=".4" r=".75"><stop offset="0" stop-color="#23835a"/><stop offset="1" stop-color="#0e4430"/></radialGradient></defs>`;
const toneColors = { idle: "#ffffffa8", active: "#ffd36a", win: "#7cf0b2", lose: "#ff9d94" };

export async function renderHoldemTable(view: TableView): Promise<Buffer> {
  const width = 1100;
  const height = 780;
  const avatars = await loadAvatars(view.seats.map(seat => seat.player));
  const columns = Math.min(3, Math.max(1, view.seats.length));
  const seats = view.seats.map((seat, index) => {
    const row = Math.floor(index / 3);
    const inRow = Math.min(3, view.seats.length - row * 3);
    const cell = 924 / columns;
    const x = width / 2 + (index % 3 - (inRow - 1) / 2) * cell - 149;
    const y = 546 + row * 93 + (view.seats.length <= 3 ? 46 : 0);
    const color = toneColors[seat.tone];
    return `<rect x="${x}" y="${y}" width="298" height="86" rx="43" fill="#06231a" opacity=".72"/><rect x="${x + 1.5}" y="${y + 1.5}" width="295" height="83" rx="41.5" fill="none" stroke="${color}" stroke-width="3" opacity="${seat.tone === "idle" ? 0.35 : 0.9}"/>
      ${avatarSvg(seat.player, avatars.get(seat.player.userId) ?? "", x + 43, y + 43, 31, color)}${text(x + 86, y + 38, 24, seat.player.name, { weight: 700, maxWidth: 130 })}
      ${text(x + 86, y + 65, 18, seat.status, { fill: color, maxWidth: 132 })}${seat.total ? `${text(x + 276, y + 32, 15, "Total", { anchor: "end", fill: "#ffffffa0" })}${text(x + 276, y + 60, 24, seat.total, { anchor: "end", weight: 800, maxWidth: 80 })}` : ""}`;
  }).join("");
  return await renderPng(svgDocument(width, height, `${felt}<rect width="${width}" height="${height}" fill="#1d120d"/>
    <rect x="16" y="16" width="1068" height="748" rx="130" fill="#5b3420"/><rect x="38" y="38" width="1024" height="704" rx="112" fill="url(#felt)"/><rect x="56" y="56" width="988" height="668" rx="98" fill="none" stroke="#ffffff22" stroke-width="3"/>
    ${text(112, 124, 28, view.title, { weight: 800, maxWidth: 300 })}${text(112, 156, 21, view.subtitle, { fill: "#ffffffb8", maxWidth: 270 })}
    ${rowSvg(view.dealer, 2, 550, 84, 0.95, view.dealt)}${text(988, 124, 24, "Dealer", { anchor: "end", weight: 700 })}${text(988, 154, 20, view.dealerNote, { anchor: "end", fill: "#ffffffb8", maxWidth: 270 })}
    ${rowSvg(view.community, 5, 550, 296, 1.25, view.dealt)}
    ${seats || text(550, 640, 28, "The table is open. Take a seat!", { anchor: "middle", fill: "#ffffffc8" })}`));
}

export async function renderHoldemHand(hole: PlayingCard[], community: PlayingCard[], label: string): Promise<Buffer> {
  return await renderPng(svgDocument(1100, 330, `${felt}<rect width="1100" height="330" rx="26" fill="url(#felt)"/>
    ${text(40, 48, 25, "Your cards", { weight: 700 })}${rowSvg(hole, 2, 190, 72, 1.3, true)}
    <path d="M386 60V290" stroke="#ffffff30" stroke-width="2"/>
    ${text(420, 48, 25, "Table", { weight: 700 })}${text(1062, 48, 24, label, { anchor: "end", weight: 700, fill: "#ffd36a" })}${rowSvg(community, 5, 741, 86, 0.99, true)}`));
}

export type PlayersSeatView = { player: GamePlayer; status: string; total: string; tone: "idle" | "active" | "win" | "lose"; cards: PlayingCard[] | "hidden" | "none" };

/** The table of a game between players: pot, open cards and everyone's seat. */
export async function renderPlayersTable(view: { title: string; subtitle: string; pot: string; community: PlayingCard[]; dealt: boolean; seats: PlayersSeatView[] }): Promise<Buffer> {
  const avatars = await loadAvatars(view.seats.map(seat => seat.player));
  const rows = view.seats.length > 3 ? 2 : 1;
  const seats = view.seats.map((seat, index) => {
    const row = Math.floor(index / 3);
    const inRow = Math.min(3, view.seats.length - row * 3);
    const x = 550 + (index % 3 - (inRow - 1) / 2) * 308 - 148;
    const y = (rows === 2 ? 396 : 464) + row * 158;
    const color = toneColors[seat.tone];
    const cards = seat.cards === "none" ? "" : [0, 1].map(card => cardSvg(seat.cards === "hidden" ? undefined : seat.cards[card] as PlayingCard | undefined, x + 168 + card * 42, y + 22, 0.62)).join("");
    return `<g${seat.cards === "none" && view.dealt ? ' opacity=".72"' : ""}><rect x="${x}" y="${y}" width="296" height="150" rx="24" fill="#06231a" opacity=".76"/><rect x="${x + 1.5}" y="${y + 1.5}" width="293" height="147" rx="22.5" fill="none" stroke="${color}" stroke-width="${seat.tone === "idle" ? 2 : 4}" opacity="${seat.tone === "idle" ? 0.35 : 1}"/>
      ${avatarSvg(seat.player, avatars.get(seat.player.userId) ?? "", x + 37, y + 40, 22, color)}${text(x + 67, y + 48, 25, seat.player.name, { weight: 700, maxWidth: cards ? 98 : 214 })}
      ${text(x + 16, y + 98, 23, seat.status, { fill: color, weight: 600, maxWidth: cards ? 146 : 264 })}${text(x + 16, y + 130, 21, `Total ${seat.total}`, { fill: "#ffffffc8", maxWidth: cards ? 146 : 264 })}${cards}</g>`;
  }).join("");
  return await renderPng(svgDocument(1100, 780, `${felt}<rect width="1100" height="780" fill="#1d120d"/>
    <rect x="16" y="16" width="1068" height="748" rx="130" fill="#5b3420"/><rect x="38" y="38" width="1024" height="704" rx="112" fill="url(#felt)"/><rect x="56" y="56" width="988" height="668" rx="98" fill="none" stroke="#ffffff22" stroke-width="3"/>
    ${text(112, 124, 28, view.title, { weight: 800, maxWidth: 300 })}${text(112, 154, 20, view.subtitle, { fill: "#ffffffb8", maxWidth: 300 })}
    <rect x="440" y="82" width="220" height="82" rx="41" fill="#06231a" opacity=".72"/>${text(550, 112, 18, "Pot", { anchor: "middle", fill: "#ffd36a", weight: 600 })}${text(550, 147, 32, view.pot, { anchor: "middle", weight: 800, maxWidth: 180 })}
    ${rowSvg(view.community, 5, 550, 184, 1.18, view.dealt)}
    ${seats || text(550, 590, 28, "The table is open. Take a seat!", { anchor: "middle", fill: "#ffffffc8" })}`));
}
