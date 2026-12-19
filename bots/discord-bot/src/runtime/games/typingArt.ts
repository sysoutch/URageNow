// Token Typing pictures: the animated reply and the speedometer that reveals
// a round's real speed next to the players' guesses.
import { typingGameMaxWords, typingGameMinWords } from "@urage/server/services/games/typingSpeedTextConfig";
import { avatarSvg, escapeXml, loadAvatars, renderGif, renderPng, scatter, svgDocument, text, type GamePlayer } from "./gameArt.js";

export const typingMinSpeed = 5;
export const typingMaxSpeed = 150;
export type GaugeGuess = { player: GamePlayer; guess: number };

const width = 800;
const height = 450;
const backdrop = `<defs><linearGradient id="typing-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#16213e"/><stop offset="1" stop-color="#3b1f4a"/></linearGradient></defs>`;

function wrapText(value: string, maxColumns = 48): string[] {
  const lines: string[] = [];
  for (const paragraph of value.replace(/\r/g, "").split("\n")) {
    let line = "";
    for (const originalWord of paragraph.split(/\s+/).filter(Boolean)) {
      let word = originalWord;
      while (word.length > maxColumns) {
        if (line) lines.push(line);
        lines.push(word.slice(0, maxColumns));
        word = word.slice(maxColumns);
        line = "";
      }
      const next = line ? `${line} ${word}` : word;
      if (next.length <= maxColumns) {
        line = next;
      } else {
        lines.push(line);
        line = word;
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

function backgroundSvg(round: number, rounds: number): string {
  const sparks = Array.from({ length: 40 }, (_, index) => `<circle cx="${scatter(index, 1) * width}" cy="${scatter(index, 2) * height}" r="${1 + scatter(index, 3) * 2}" fill="#fff" opacity=".12"/>`).join("");
  return svgDocument(width, height, `${backdrop}<rect width="${width}" height="${height}" fill="url(#typing-bg)"/>${sparks}
    ${text(32, 50, 27, "Token Typing", { weight: 800 })}
    ${rounds ? `<rect x="636" y="24" width="136" height="36" rx="18" fill="#ffffff1c"/>${text(704, 48, 17, `Round ${round} of ${rounds}`, { anchor: "middle" })}` : ""}
    <path d="M150 84H752q20 0 20 20V372q0 20 -20 20H150q-20 0 -20 -20V196l-18 -14l18 -14V104q0 -20 20 -20z" fill="#f6f4fb"/>`);
}

/** The bot that types: it blinks, and its arms move while words appear. */
function robotSvg(index: number, phase: "ready" | "typing" | "complete"): string {
  const bob = Math.sin(index * 0.5) * (phase === "typing" ? 2 : 1);
  const eyes = phase === "complete"
    ? `<path d="M38 172q7 -10 14 0M66 172q7 -10 14 0" stroke="#7ff0d0" stroke-width="5" fill="none" stroke-linecap="round"/>`
    : `<rect x="39" y="${index % 23 === 0 ? 170 : 163}" width="12" height="${index % 23 === 0 ? 3 : 15}" rx="5" fill="#7ff0d0"/><rect x="67" y="${index % 23 === 0 ? 170 : 163}" width="12" height="${index % 23 === 0 ? 3 : 15}" rx="5" fill="#7ff0d0"/>`;
  const arm = (side: number) => phase === "typing" ? Math.sin(index * 2.2 + side * Math.PI) * 6 : 0;
  return `<g transform="translate(0 ${bob.toFixed(1)})"><path d="M59 140V122" stroke="#c9b8f2" stroke-width="5"/><circle cx="59" cy="118" r="7" fill="${phase === "typing" && index % 4 < 2 ? "#ffd36a" : "#ff8957"}"/>
      <rect x="22" y="138" width="74" height="64" rx="18" fill="#c9b8f2"/><rect x="31" y="148" width="56" height="44" rx="12" fill="#1c1b38"/>${eyes}
      <rect x="32" y="208" width="54" height="46" rx="14" fill="#a893e0"/></g>
    <path d="M34 226Q14 ${240 + arm(0)} 34 ${262 + arm(0)}M84 226Q104 ${240 + arm(1)} 84 ${262 + arm(1)}" stroke="#c9b8f2" stroke-width="9" fill="none" stroke-linecap="round"/>
    <rect x="14" y="268" width="90" height="26" rx="7" fill="#2b2a52"/>${Array.from({ length: 14 }, (_, key) => `<rect x="${20 + (key % 7) * 11.4}" y="${273 + Math.floor(key / 7) * 9}" width="9" height="6" rx="1.5" fill="${phase === "typing" && key === (index * 5) % 14 ? "#ffd36a" : "#7c78b8"}"/>`).join("")}`;
}

function frameSvg(index: number, words: string[], visibleWords: number, phase: "ready" | "typing" | "complete"): string {
  const lines = wrapText(words.slice(0, visibleWords).join(" "));
  const shown = lines.slice(-8);
  const rows = shown.map((line, row) => `<text x="158" y="${130 + row * 31}" font-family="Consolas, 'DejaVu Sans Mono', monospace" font-size="22" fill="#23203a" xml:space="preserve">${escapeXml(line)}</text>`).join("");
  const cursor = phase === "typing" ? `<rect x="${161 + (shown.at(-1)?.length ?? 0) * 12.1}" y="${112 + Math.max(0, shown.length - 1) * 31}" width="11" height="23" rx="2" fill="#ff7a3d"/>` : "";
  const intro = phase === "ready"
    ? `${text(451, 226, 38, "Watch closely", { anchor: "middle", weight: 800, fill: "#23203a" })}${text(451, 264, 21, "How fast does the bot type?", { anchor: "middle", fill: "#6c6788" })}`
    : "";
  return svgDocument(width, height, `${robotSvg(index, phase)}${rows}${cursor}${intro}
    <rect x="130" y="412" width="642" height="10" rx="5" fill="#ffffff24"/><rect x="130" y="412" width="${Math.max(10, 642 * visibleWords / words.length).toFixed(0)}" height="10" rx="5" fill="#ff8957"/>
    ${text(112, 423, 17, phase === "complete" ? "Done" : phase === "typing" ? "Typing" : "Ready", { anchor: "end", fill: "#ffffffc0" })}`);
}

export async function renderTypingCover(): Promise<Buffer> {
  const frame = frameSvg(1, ["Ready"], 0, "ready");
  return await renderPng(svgDocument(width, height, backgroundSvg(0, 0) + frame));
}

export async function renderTypingGif(textToType: string, speed: number, round: number, rounds: number): Promise<Buffer> {
  const words = textToType.match(/\S+/gu) ?? [];
  if (words.length < typingGameMinWords || words.length > typingGameMaxWords) {
    throw new Error(`Typing game text must contain ${typingGameMinWords}-${typingGameMaxWords} words.`);
  }
  const duration = words.length * 1.3 / speed;
  const frameRate = duration < 1 ? 30 : duration < 3 ? 20 : duration < 10 ? 12 : 6;
  const readyFrames = Math.ceil(frameRate * 1.2);
  const typingFrames = Math.max(2, Math.ceil(duration * frameRate) + 1);
  const completeFrames = Math.ceil(frameRate * 1.6);
  return await renderGif({
    frameCount: readyFrames + typingFrames + completeFrames,
    frameRate,
    backgroundSvg: backgroundSvg(round, rounds),
    frameSvg: index => {
      if (index < readyFrames) return frameSvg(index, words, 0, "ready");
      if (index >= readyFrames + typingFrames) return frameSvg(index, words, words.length, "complete");
      const elapsed = (index - readyFrames) / frameRate;
      return frameSvg(index, words, Math.min(words.length, 1 + Math.floor(elapsed * speed / 1.3)), "typing");
    }
  });
}

// ---------------------------------------------------------------- speedometer

const gauge = { x: 500, y: 430, radius: 300 };
const maxGaugeGuesses = 8;

function gaugePoint(speed: number, radius: number): { x: number; y: number } {
  const angle = Math.PI * (1 - (speed - typingMinSpeed) / (typingMaxSpeed - typingMinSpeed));
  return { x: gauge.x + Math.cos(angle) * radius, y: gauge.y - Math.sin(angle) * radius };
}

function arcSvg(from: number, to: number, color: string): string {
  const start = gaugePoint(from, gauge.radius);
  const end = gaugePoint(to, gauge.radius);
  return `<path d="M${start.x.toFixed(1)} ${start.y.toFixed(1)}A${gauge.radius} ${gauge.radius} 0 0 1 ${end.x.toFixed(1)} ${end.y.toFixed(1)}" stroke="${color}" stroke-width="34" fill="none"/>`;
}

export async function renderSpeedGauge(speed: number, guesses: GaugeGuess[], round: number, rounds: number): Promise<Buffer> {
  const closest = [...guesses].sort((left, right) => Math.abs(left.guess - speed) - Math.abs(right.guess - speed)).slice(0, maxGaugeGuesses);
  const avatars = await loadAvatars(closest.map(entry => entry.player));
  const zones = ["#4aa8ff", "#43d6a3", "#f5c65b", "#ff8957", "#f0476a"].map((color, index, all) => {
    const size = (typingMaxSpeed - typingMinSpeed) / all.length;
    return arcSvg(typingMinSpeed + size * index, typingMinSpeed + size * (index + 1), color);
  }).join("");
  const labels = [5, 25, 50, 75, 100, 125, 150].map(value => {
    const point = gaugePoint(value, gauge.radius - 48);
    return text(Number(point.x.toFixed(1)), Number((point.y + 7).toFixed(1)), 20, String(value), { anchor: "middle", fill: "#ffffffb0" });
  }).join("");
  // Guesses next to each other step outwards instead of hiding each other.
  const placed: Array<{ x: number; y: number }> = [];
  const pointers: string[] = [];
  const markers = closest.map(entry => {
    let ring = 0;
    let point = gaugePoint(entry.guess, gauge.radius + 46);
    while (ring < 2 && placed.some(other => Math.hypot(other.x - point.x, other.y - point.y) < 46)) {
      ring += 1;
      point = gaugePoint(entry.guess, gauge.radius + 46 + ring * 48);
    }
    placed.push(point);
    const tip = gaugePoint(entry.guess, gauge.radius + 12);
    pointers.push(`<path d="M${tip.x.toFixed(1)} ${tip.y.toFixed(1)}L${point.x.toFixed(1)} ${point.y.toFixed(1)}" stroke="#fff" stroke-width="3"/>`);
    return avatarSvg(entry.player, avatars.get(entry.player.userId) ?? "", Number(point.x.toFixed(1)), Number(point.y.toFixed(1)), 21, entry === closest[0] ? "#f5c65b" : "#ffffff");
  }).join("");
  const needle = gaugePoint(speed, gauge.radius - 78);
  const angle = Math.atan2(needle.y - gauge.y, needle.x - gauge.x);
  const side = { x: Math.sin(angle) * 12, y: -Math.cos(angle) * 12 };
  return await renderPng(svgDocument(1000, 560, `${backdrop}<rect width="1000" height="560" fill="url(#typing-bg)"/>
    ${text(34, 52, 30, "Token Typing", { weight: 800 })}${text(34, 84, 21, `Round ${round} of ${rounds}`, { fill: "#ffffffb0" })}
    ${zones}${labels}${pointers.join("")}${markers}
    <path d="M${(gauge.x + side.x).toFixed(1)} ${(gauge.y + side.y).toFixed(1)}L${needle.x.toFixed(1)} ${needle.y.toFixed(1)}L${(gauge.x - side.x).toFixed(1)} ${(gauge.y - side.y).toFixed(1)}Z" fill="#fff"/><circle cx="${gauge.x}" cy="${gauge.y}" r="22" fill="#fff"/><circle cx="${gauge.x}" cy="${gauge.y}" r="9" fill="#3b1f4a"/>
    ${text(500, 510, 54, speed.toFixed(1), { anchor: "middle", weight: 800 })}${text(500, 542, 22, "tokens per second", { anchor: "middle", fill: "#ffffffb0" })}`));
}
