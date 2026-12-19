// Derby Lab pictures: the racers, a track per species, the betting board and
// the animated race.
import { racingWinChance, type RacingRoster, type RacingSpecies } from "@urage/server/services/games/racingRosterConfig";
import { confettiSvg, inkOn, renderGif, renderPng, scatter, svgDocument, text } from "./gameArt.js";

const frameRate = 12;
const readyFrames = 6;
const countdownFramesPerStep = 8;
const countdownLabels = ["3", "2", "1", "GO!"];
const countdownFrames = countdownFramesPerStep * countdownLabels.length;
const racingFrames = 7 * frameRate;
const completeFrames = 4 * frameRate;
const frameCount = readyFrames + countdownFrames + racingFrames + completeFrames;
export const racingReplayDurationMs = Math.round(frameCount / frameRate * 1000);

type Theme = { sky: [string, string]; far: string; lanes: [string, string]; line: string; rail: string; ground: string; panel: string };
const themes: Record<RacingSpecies, Theme> = {
  horse: { sky: ["#40305f", "#f4935a"], far: "#6b4668", lanes: ["#b97c4c", "#ae7243"], line: "#e9c9a2", rail: "#fdf6ea", ground: "#3c6b3f", panel: "#241a2c" },
  penguin: { sky: ["#14305a", "#8fd3ef"], far: "#7fb3d6", lanes: ["#cfe9f6", "#bfdff0"], line: "#ffffff", rail: "#4f86ab", ground: "#e8f7fd", panel: "#10263f" },
  emu: { sky: ["#e8743c", "#ffdf9e"], far: "#b4502f", lanes: ["#dd9a5b", "#d28d4e"], line: "#f7d3a0", rail: "#7a3a22", ground: "#8d3d26", panel: "#33170f" }
};

// ---------------------------------------------------------------- racers

function shade(color: string, amount: number): string {
  const target = amount < 0 ? 0 : 255;
  return `#${[1, 3, 5].map(start => {
    const channel = Number.parseInt(color.slice(start, start + 2), 16);
    return Math.round(channel + (target - channel) * Math.abs(amount)).toString(16).padStart(2, "0");
  }).join("")}`;
}

function leg(hipX: number, hipY: number, length: number, phase: number, color: string, width: number, foot: string): string {
  const swing = Math.sin(phase) * 0.75;
  const bend = Math.max(0, Math.cos(phase)) * 0.9;
  const kneeX = hipX + Math.sin(swing) * length * 0.5;
  const kneeY = hipY + Math.cos(swing) * length * 0.5;
  const footX = kneeX + Math.sin(swing - bend) * length * 0.55;
  const footY = kneeY + Math.cos(swing - bend) * length * 0.55;
  return `<path d="M${hipX} ${hipY}L${kneeX.toFixed(1)} ${kneeY.toFixed(1)}L${footX.toFixed(1)} ${footY.toFixed(1)}" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" fill="none"/><circle cx="${footX.toFixed(1)}" cy="${footY.toFixed(1)}" r="${width * 0.6}" fill="${foot}"/>`;
}

function horseSvg(color: string, lane: number, phase: number): string {
  const dark = shade(color, -0.45);
  const far = shade(color, -0.28);
  const sway = Math.sin(phase) * 3;
  return `${leg(-22, 8, 34, phase + 2.6, far, 7, "#1b1b1f")}${leg(22, 8, 34, phase + 1, far, 7, "#1b1b1f")}
    <path d="M-34 -8C-50 -16 -56 ${-2 + sway} -62 ${10 + sway}C-52 8 -44 6 -36 2Z" fill="${dark}"/>
    <path d="M-38 -4C-38 -20 -18 -22 0 -18C14 -18 22 -26 32 -44L46 -40C44 -22 38 -2 28 8C12 16 -16 14 -30 10C-36 8 -38 2 -38 -4Z" fill="${color}"/>
    <path d="M30 -42C32 -54 42 -56 50 -50L66 -36C70 -32 66 -26 60 -27L46 -30C40 -28 34 -32 30 -42Z" fill="${color}"/>
    <path d="M34 -50L36 -62L43 -53Z" fill="${color}"/>
    <path d="M36 -56C26 -50 18 -36 12 -20L22 -22C26 -32 32 -42 40 -50Z" fill="${dark}"/>
    <circle cx="48" cy="-43" r="2.6" fill="#15171a"/><circle cx="49" cy="-44" r=".9" fill="#fff"/><circle cx="63" cy="-32" r="1.4" fill="${dark}"/>
    <path d="M-14 -20H12L9 2H-12Z" fill="#fff"/><path d="M-14 -20H12L11 -15H-14Z" fill="${dark}"/>
    ${text(-1, -1, 15, String(lane), { anchor: "middle", weight: 800, fill: "#17191d" })}
    <g transform="translate(0 ${(-sway * 0.6).toFixed(1)})"><path d="M-10 -22C-12 -38 2 -50 16 -50L20 -40C10 -38 6 -30 6 -22Z" fill="#fff"/><path d="M0 -42L12 -50L18 -42L4 -32Z" fill="${dark}"/><path d="M8 -40L26 -32" stroke="#fff" stroke-width="5" stroke-linecap="round"/><circle cx="20" cy="-56" r="8" fill="#e8b48c"/><path d="M11 -57A9 9 0 0 1 29 -58L34 -56H12Z" fill="${dark}"/></g>
    ${leg(-26, 8, 35, phase, color, 8, "#1b1b1f")}${leg(26, 6, 35, phase + 3.6, color, 8, "#1b1b1f")}`;
}

function penguinSvg(color: string, lane: number, phase: number): string {
  const tilt = Math.sin(phase) * 9;
  const step = Math.sin(phase) * 8;
  return `<ellipse cx="${(-9 + step).toFixed(1)}" cy="38" rx="13" ry="6" fill="#f2992e"/><ellipse cx="${(11 - step).toFixed(1)}" cy="38" rx="13" ry="6" fill="#f2992e"/>
    <g transform="rotate(${tilt.toFixed(1)} 0 36)">
      <path d="M-16 -14C-34 -6 -40 10 ${(-42 + step).toFixed(1)} 18C-30 18 -20 12 -14 4Z" fill="#101a24"/>
      <path d="M0 -58C20 -58 28 -42 27 -24C32 -6 30 34 2 36C-28 36 -30 -4 -25 -24C-26 -42 -18 -58 0 -58Z" fill="#1a2733"/>
      <path d="M8 -44C22 -44 24 -32 22 -22C28 -4 24 32 6 32C-12 32 -14 2 -6 -18C-8 -32 -4 -44 8 -44Z" fill="#fbfaf4"/>
      <circle cx="13" cy="-38" r="3.4" fill="#15171a"/><circle cx="14" cy="-39" r="1.2" fill="#fff"/>
      <path d="M20 -36L40 -30L20 -25Z" fill="#f2992e"/>
      <path d="M-24 -20C-6 -12 12 -12 26 -20L27 -10C12 -2 -8 -2 -25 -10Z" fill="${color}"/><path d="M-20 -13L-38 ${(-8 + step * 0.6).toFixed(1)}L-36 ${(2 + step * 0.6).toFixed(1)}L-18 -5Z" fill="${shade(color, -0.2)}"/>
      <circle cx="7" cy="11" r="12" fill="${color}"/>${text(7, 17, 16, String(lane), { anchor: "middle", weight: 800, fill: inkOn(color) })}
      <path d="M14 -10C30 -4 38 6 ${(42 - step).toFixed(1)} 14C30 16 20 12 12 6Z" fill="#101a24"/>
    </g>`;
}

function emuSvg(color: string, lane: number, phase: number): string {
  const dark = shade(color, -0.4);
  const bob = Math.sin(phase * 2) * 2;
  const feathers = [0, 1, 2, 3].map(index => `<path d="M${-32 + index * 11} ${-6 + (index % 2) * 4}q8 10 2 18" stroke="${dark}" stroke-width="3" fill="none" stroke-linecap="round"/>`).join("");
  return `${leg(-2, 6, 40, phase + Math.PI, "#b98c5e", 5, "#8a6238")}
    <g transform="translate(0 ${bob.toFixed(1)})">
      <path d="M-34 -6C-52 -8 -58 6 -56 18C-46 14 -38 12 -30 8Z" fill="${dark}"/>
      <path d="M-40 -2C-38 -26 -10 -32 12 -24C28 -18 30 -2 18 8C2 18 -30 20 -38 8Z" fill="${color}"/>${feathers}
      <path d="M14 -14C26 -22 24 -42 30 -56" stroke="${shade(color, 0.18)}" stroke-width="11" fill="none" stroke-linecap="round"/>
      <circle cx="33" cy="-60" r="10" fill="${dark}"/><path d="M27 -68L22 -78M31 -70L30 -81M35 -70L38 -79" stroke="${dark}" stroke-width="3" stroke-linecap="round"/>
      <path d="M40 -64L58 -57L40 -53Z" fill="#e0a13c"/><circle cx="36" cy="-62" r="3.6" fill="#fff"/><circle cx="37" cy="-62" r="2" fill="#15171a"/>
      <circle cx="-8" cy="-6" r="13" fill="#fff"/>${text(-8, 0, 17, String(lane), { anchor: "middle", weight: 800, fill: "#17191d" })}
    </g>${leg(4, 8, 42, phase, "#d8ab78", 6, "#8a6238")}`;
}

function racerSvg(species: RacingSpecies, color: string, lane: number, phase: number, x: number, y: number, scale: number): string {
  const art = species === "penguin" ? penguinSvg(color, lane, phase) : species === "emu" ? emuSvg(color, lane, phase) : horseSvg(color, lane, phase);
  return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${scale.toFixed(3)})"><ellipse cx="0" cy="44" rx="42" ry="7" fill="#000" opacity=".22"/>${art}</g>`;
}

// ---------------------------------------------------------------- scenery

function scenerySvg(species: RacingSpecies, width: number, horizon: number): string {
  const theme = themes[species];
  const sky = `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${theme.sky[0]}"/><stop offset="1" stop-color="${theme.sky[1]}"/></linearGradient></defs><rect width="${width}" height="${horizon}" fill="url(#sky)"/>`;
  if (species === "penguin") {
    const bergs = Array.from({ length: 7 }, (_, index) => {
      const x = index * width * 0.15 + scatter(index) * 30;
      const height = horizon * (0.3 + scatter(index, 2) * 0.35);
      return `<path d="M${x} ${horizon}L${x + 34} ${horizon - height}L${x + 62} ${horizon - height * 0.7}L${x + 92} ${horizon - height * 0.95}L${x + 138} ${horizon}Z" fill="${theme.far}"/><path d="M${x + 34} ${horizon - height}L${x + 62} ${horizon - height * 0.7}L${x + 52} ${horizon}H${x + 24}Z" fill="#fff" opacity=".55"/>`;
    }).join("");
    return `${sky}<path d="M0 ${horizon * 0.4}Q${width * 0.25} ${horizon * 0.05} ${width * 0.5} ${horizon * 0.35}T${width} ${horizon * 0.2}V${horizon * 0.42}Q${width * 0.75} ${horizon * 0.7} ${width * 0.5} ${horizon * 0.5}T0 ${horizon * 0.6}Z" fill="#64f0c0" opacity=".28"/>${bergs}`;
  }
  if (species === "emu") {
    const mesas = [{ x: -20, height: 0.34, size: 190 }, { x: width * 0.34, height: 0.52, size: 150 }, { x: width * 0.66, height: 0.4, size: 230 }].map(({ x, height, size }) =>
      `<path d="M${x} ${horizon}L${x + 22} ${horizon * (1 - height)}H${x + size - 26}L${x + size} ${horizon}Z" fill="${theme.far}"/><path d="M${x + 22} ${horizon * (1 - height)}H${x + size - 26}l6 10H${x + 18}z" fill="#d46a3c"/>`).join("");
    return `${sky}<circle cx="${width * 0.6}" cy="${horizon * 0.45}" r="${horizon * 0.26}" fill="#fff3c9"/>${mesas}`;
  }
  return `${sky}<circle cx="${width * 0.2}" cy="${horizon * 0.62}" r="${horizon * 0.22}" fill="#ffd08a"/><path d="M0 ${horizon}V${horizon * 0.66}Q${width * 0.2} ${horizon * 0.4} ${width * 0.42} ${horizon * 0.68}T${width} ${horizon * 0.55}V${horizon}Z" fill="${theme.far}"/>`;
}

function grandstandSvg(x: number, width: number, horizon: number): string {
  const shirts = ["#ffb27d", "#ffd9a0", "#8fd0ff", "#ff8f8f", "#c6f0b2", "#e8d5ff"];
  const crowd = Array.from({ length: 3 }, (_, row) => Array.from({ length: Math.floor((width - 10) / 13) }, (_, seat) =>
    scatter(seat + row * 60, 7) < 0.86
      ? `<circle cx="${(x + 9 + seat * 13 + scatter(seat, row + 3) * 4).toFixed(1)}" cy="${horizon - 43 + row * 15}" r="4.6" fill="${shirts[Math.floor(scatter(seat + row * 31, 9) * shirts.length)]}"/>`
      : "").join("")).join("");
  const flags = [0, 0.5, 1].map(at => `<path d="M${x + width * at} ${horizon - 66}v-20" stroke="#fff" stroke-width="2"/><path d="M${x + width * at} ${horizon - 86}l18 6l-18 6z" fill="#f5c65b"/>`).join("");
  return `${flags}<rect x="${x}" y="${horizon - 58}" width="${width}" height="58" fill="#2c2433"/>${crowd}<path d="M${x - 12} ${horizon - 66}H${x + width + 12}L${x + width} ${horizon - 54}H${x}Z" fill="#c8402c"/>`;
}

// ---------------------------------------------------------------- race

const frame = { width: 800, height: 450, horizon: 100, panel: 196, startX: 250, finishX: 712 };

export function racingFinishRanks(laneCount: number, winnerIndex: number, random = Math.random): number[] {
  if (!Number.isInteger(laneCount) || laneCount < 1 || !Number.isInteger(winnerIndex) || winnerIndex < 0 || winnerIndex >= laneCount) {
    throw new Error("A racing finish needs a valid winning lane.");
  }
  const otherLanes = Array.from({ length: laneCount }, (_, index) => index).filter(index => index !== winnerIndex);
  for (let index = otherLanes.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [otherLanes[index], otherLanes[swapIndex]] = [otherLanes[swapIndex]!, otherLanes[index]!];
  }
  return Array.from({ length: laneCount }, (_, lane) => lane === winnerIndex ? 0 : otherLanes.indexOf(lane) + 1);
}

// Every runner reaches the line at the time of its rank. In between, slow
// waves let the lead change until the last stretch. 1 is the finish line.
function finishTime(rank: number): number {
  return 0.84 + rank * 0.016;
}

function runnerPosition(rank: number, offset: number, time: number): number {
  const motion = Math.max(0, Math.min(1, time / finishTime(rank)));
  const eased = motion * motion * (3 - 2 * motion);
  const wave = (Math.sin(motion * 6 + offset) - Math.sin(offset)) * 0.055 + Math.sin(motion * 13 + offset * 2.3) * 0.02;
  return Math.max(0, Math.min(1, 0.6 * motion + 0.4 * eased + wave * Math.sin(Math.PI * motion)));
}

function laneLayout(laneCount: number): { top: number; height: number; scale: number } {
  const top = frame.horizon + 18;
  const height = (frame.height - top - 14) / laneCount;
  return { top, height, scale: Math.min(1.05, height / 88) };
}

function raceBackgroundSvg(roster: RacingRoster, round: number, roundCount: number): string {
  const theme = themes[roster.species];
  const { width, height, horizon, panel, finishX } = frame;
  const layout = laneLayout(roster.racers.length);
  const trackHeight = layout.height * roster.racers.length;
  const lanes = roster.racers.map((_, index) => {
    const y = layout.top + index * layout.height;
    const line = index ? `<path d="M${panel} ${y}H${width}" stroke="${theme.line}" stroke-width="1.5" stroke-dasharray="16 10" opacity=".7"/>` : "";
    return `<rect x="${panel}" y="${y}" width="${width - panel}" height="${layout.height + 0.5}" fill="${theme.lanes[index % 2]}"/>${line}`;
  }).join("");
  const tufts = Array.from({ length: 70 }, (_, index) => `<ellipse cx="${panel + scatter(index, 11) * (width - panel)}" cy="${layout.top + scatter(index, 12) * trackHeight}" rx="${3 + scatter(index, 13) * 6}" ry="1.4" fill="#000" opacity=".07"/>`).join("");
  const squares = Math.round(trackHeight / 10);
  const checkers = Array.from({ length: squares * 2 }, (_, index) => {
    const row = Math.floor(index / 2);
    const column = index % 2;
    return `<rect x="${finishX + column * 10}" y="${layout.top + row * trackHeight / squares}" width="10" height="${trackHeight / squares + 0.3}" fill="${(row + column) % 2 ? "#fff" : "#17191d"}"/>`;
  }).join("");
  const posts = Array.from({ length: 13 }, (_, index) => `<rect x="${panel + index * 52}" y="${horizon + 2}" width="5" height="16" fill="${theme.rail}"/>`).join("");
  const names = roster.racers.map((racer, index) => {
    const y = layout.top + (index + 0.5) * layout.height;
    const radius = Math.min(13, layout.height * 0.38);
    return `<circle cx="24" cy="${y}" r="${radius}" fill="${racer.color}" stroke="#fff" stroke-opacity=".5"/>${text(24, y + radius * 0.42, radius * 1.2, String(index + 1), { anchor: "middle", weight: 800, fill: inkOn(racer.color) })}${text(45, y + 6, 17, racer.name, { maxWidth: 108 })}`;
  }).join("");
  return svgDocument(width, height, `${scenerySvg(roster.species, width, horizon)}${grandstandSvg(panel + 70, 260, horizon)}
    <rect y="${horizon}" width="${width}" height="${height - horizon}" fill="${theme.ground}"/>${lanes}${tufts}${checkers}
    ${posts}<rect x="${panel}" y="${horizon + 2}" width="${width - panel}" height="6" rx="3" fill="${theme.rail}"/>
    <path d="M${finishX + 10} ${layout.top}V${horizon - 46}" stroke="#fff" stroke-width="5"/><rect x="${finishX - 38}" y="${horizon - 62}" width="98" height="28" rx="5" fill="#c8402c"/>${text(finishX + 11, horizon - 42, 17, "Finish", { anchor: "middle", weight: 800 })}
    <rect width="${panel}" height="${height}" fill="${theme.panel}"/><path d="M${panel} 0V${height}" stroke="#000" stroke-opacity=".25" stroke-width="4"/>
    ${text(18, 42, 25, "Derby Lab", { weight: 800 })}${text(18, 68, 17, `Round ${round} of ${roundCount}`, { fill: "#ffffffc8" })}${text(18, 91, 16, roster.label, { fill: "#f5c65b", maxWidth: 160 })}
    ${names}`);
}

function ordinal(place: number): string {
  return `${place}${["th", "st", "nd", "rd"][place] ?? "th"}`;
}

export async function renderRacingGif(roster: RacingRoster, winnerIndex: number, round: number, roundCount: number): Promise<Buffer> {
  const laneCount = roster.racers.length;
  if (laneCount < 3 || laneCount > 8) throw new Error("Racing rosters must hold 3-8 racers.");
  const finishRanks = racingFinishRanks(laneCount, winnerIndex);
  const offsets = roster.racers.map(() => Math.random() * Math.PI * 2);
  const layout = laneLayout(laneCount);
  const { width, height, panel, startX, finishX } = frame;
  const winner = roster.racers[winnerIndex]!;

  function racersSvg(index: number, raceIndex: number, positions: number[], order: number[]): string {
    return roster.racers.map((racer, lane) => {
      const position = positions[lane]!;
      // Runners pull up behind the line, the winner furthest.
      const overrun = Math.min(1, Math.max(0, raceIndex / (racingFrames - 1) - finishTime(finishRanks[lane]!)) / 0.16);
      const running = raceIndex > 0 && overrun < 1 && raceIndex < racingFrames + 6;
      const x = startX + position * (finishX - startX) + overrun * (52 - finishRanks[lane]! * 5);
      const middle = layout.top + (lane + 0.5) * layout.height;
      const phase = running ? index * 0.95 + offsets[lane]! : Math.sin(index * 0.25 + lane) * 0.12;
      const dust = running
        ? [0, 1, 2].map(puff => `<circle cx="${(x - (44 + puff * 13 + (index * 5 + puff * 7) % 9) * layout.scale).toFixed(1)}" cy="${(middle + (34 - puff * 4) * layout.scale).toFixed(1)}" r="${((8 - puff * 1.8) * layout.scale).toFixed(1)}" fill="#fff" opacity="${(0.4 - puff * 0.1).toFixed(1)}"/>`).join("")
        : "";
      const place = order.indexOf(lane) + 1;
      const standing = raceIndex > 8 ? text(panel - 10, middle + 6, 17, ordinal(place), { anchor: "end", weight: 800, fill: place === 1 ? "#f5c65b" : "#ffffff99" }) : "";
      return `${dust}${racerSvg(roster.species, racer.color, lane + 1, phase, x, middle - 2, layout.scale)}${standing}`;
    }).join("");
  }

  function overlaySvg(countdownIndex: number, raceIndex: number, finishIndex: number, order: number[]): string {
    if (countdownIndex >= 0 && raceIndex < 4) {
      const step = Math.min(countdownLabels.length - 1, Math.floor(countdownIndex / countdownFramesPerStep));
      const pop = 1 + Math.max(0, 3 - countdownIndex % countdownFramesPerStep) * 0.08;
      const isGo = step === countdownLabels.length - 1;
      return `<g transform="translate(${panel + (width - panel) / 2} 262) scale(${pop})"><circle r="78" fill="${isGo ? "#2f9e5f" : "#17191d"}" stroke="#fff" stroke-width="6"/>${text(0, isGo ? 18 : 30, isGo ? 52 : 86, countdownLabels[step]!, { anchor: "middle", weight: 800 })}</g>`;
    }
    if (finishIndex < 8) return "";
    const runnersUp = order.slice(1, 3).map((lane, offset) => `${ordinal(offset + 2)} ${roster.racers[lane]!.name}`).join(", ");
    return `<rect width="${width}" height="${height}" fill="#0c0f14" opacity=".8"/>${confettiSvg(width, height, finishIndex / frameRate)}
      <circle cx="${width / 2}" cy="175" r="118" fill="${winner.color}" opacity=".3"/><circle cx="${width / 2}" cy="175" r="118" fill="none" stroke="#f5c65b" stroke-width="6"/>
      ${racerSvg(roster.species, winner.color, winnerIndex + 1, finishIndex * 0.5, width / 2 - 6, 186, 1.65)}
      ${text(width / 2, 352, 46, winner.name, { anchor: "middle", weight: 800, maxWidth: 620 })}${text(width / 2, 386, 23, `wins round ${round}`, { anchor: "middle", fill: "#f5c65b" })}
      ${text(width / 2, 424, 18, runnersUp, { anchor: "middle", fill: "#ffffffb0", maxWidth: 700 })}`;
  }

  return await renderGif({
    frameCount,
    frameRate,
    backgroundSvg: raceBackgroundSvg(roster, round, roundCount),
    frameSvg: index => {
      const countdownIndex = index - readyFrames;
      const raceIndex = countdownIndex - countdownFrames;
      const time = Math.max(0, Math.min(1, raceIndex / (racingFrames - 1)));
      const positions = roster.racers.map((_, lane) => runnerPosition(finishRanks[lane]!, offsets[lane]!, time));
      const order = positions
        .map((position, lane) => ({ lane, score: position >= 1 ? 10 - finishRanks[lane]! : position }))
        .sort((left, right) => right.score - left.score)
        .map(entry => entry.lane);
      return svgDocument(width, height, racersSvg(index, raceIndex, positions, order) + overlaySvg(countdownIndex, raceIndex, raceIndex - racingFrames, order));
    }
  });
}

// ---------------------------------------------------------------- betting board

export async function renderRacingBoard(roster: RacingRoster, title: string): Promise<Buffer> {
  const width = 1000;
  const horizon = 150;
  const rowHeight = 92;
  const theme = themes[roster.species];
  const height = horizon + roster.racers.length * rowHeight + 34;
  const chances = roster.racers.map((_, index) => racingWinChance(roster, index));
  const best = Math.max(...chances);
  const rows = roster.racers.map((racer, index) => {
    const y = horizon + 34 + index * rowHeight;
    const middle = y + rowHeight / 2;
    const chance = chances[index]!;
    const pips = Array.from({ length: 10 }, (_, pip) => `<rect x="${232 + pip * 20}" y="${middle + 14}" width="15" height="9" rx="2.5" fill="${pip < Math.round(racer.power) ? "#f5c65b" : "#ffffff26"}"/>`).join("");
    const favourite = index === chances.indexOf(best) ? `<rect x="450" y="${middle + 5}" width="108" height="27" rx="13.5" fill="#f5c65b"/>${text(504, middle + 25, 18, "Favourite", { anchor: "middle", weight: 700, fill: "#1c1710" })}` : "";
    return `<rect x="0" y="${y}" width="${width}" height="${rowHeight}" fill="#fff" opacity="${index % 2 ? 0.03 : 0.075}"/><rect y="${y}" width="10" height="${rowHeight}" fill="${racer.color}"/>
      ${text(50, middle + 12, 34, String(index + 1), { anchor: "middle", weight: 800, fill: "#ffffffb0" })}${racerSvg(roster.species, racer.color, index + 1, 1.1 + index, 148, middle + (roster.species === "emu" ? 14 : 6), roster.species === "emu" ? 0.66 : 0.8)}
      ${text(232, middle - 4, 33, racer.name, { weight: 700, maxWidth: 330 })}${pips}${favourite}
      <rect x="590" y="${middle - 9}" width="260" height="18" rx="9" fill="#ffffff1f"/><rect x="590" y="${middle - 9}" width="${Math.max(18, 260 * chance / best).toFixed(0)}" height="18" rx="9" fill="${racer.color}"/>
      ${text(965, middle + 13, 36, `${Math.round(chance * 100)}%`, { anchor: "end", weight: 800 })}`;
  }).join("");
  return await renderPng(svgDocument(width, height, `<rect width="${width}" height="${height}" fill="${theme.panel}"/>${scenerySvg(roster.species, width, horizon)}${grandstandSvg(660, 300, horizon)}
    <defs><linearGradient id="fade"><stop offset="0" stop-color="${theme.panel}" stop-opacity=".75"/><stop offset="1" stop-color="${theme.panel}" stop-opacity="0"/></linearGradient></defs><rect width="620" height="${horizon}" fill="url(#fade)"/>
    ${text(34, 78, 52, roster.label, { weight: 800, maxWidth: 560 })}${text(34, 118, 27, title, { fill: "#ffffffe0", maxWidth: 560 })}
    ${text(232, horizon + 25, 18, "Racer and strength", { fill: "#ffffffa0" })}${text(965, horizon + 25, 18, "Chance to win", { anchor: "end", fill: "#ffffffa0" })}
    ${rows}`));
}
