// Shared drawing helpers for the Discord games: SVG basics, PNG and GIF
// output, player avatars and the final podium.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { appConfig } from "@urage/server/config/appConfig";

export const gameFont = "'Segoe UI', 'Noto Sans', 'DejaVu Sans', sans-serif";
export const placeMedals = ["🥇", "🥈", "🥉"];
const MAX_GIF_BYTES = 7 * 1024 * 1024;
const FRAME_BATCH = 8;

export type GamePlayer = { userId: string; name: string; avatarUrl: string };
export type PodiumEntry = { player: GamePlayer; score: string };

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function formatCredits(value: number): string {
  return Math.round(value).toLocaleString("en-US");
}

export function signedCredits(value: number): string {
  return `${value < 0 ? "−" : value > 0 ? "+" : ""}${formatCredits(Math.abs(value))}`;
}

export function plural(count: number, word: string): string {
  return `${formatCredits(count)} ${word}${count === 1 ? "" : word.endsWith("s") ? "es" : "s"}`;
}

/** Joins entries for one message and says how many did not fit. */
export function joinLimited(entries: string[], separator: string, maxLength: number): string {
  const kept: string[] = [];
  let length = 0;
  for (const entry of entries) {
    if (length + entry.length + separator.length > maxLength) break;
    kept.push(entry);
    length += entry.length + separator.length;
  }
  const hidden = entries.length - kept.length;
  return kept.join(separator) + (hidden ? `${separator}and ${hidden} more` : "");
}

export type TextOptions = { fill?: string; weight?: number; anchor?: "start" | "middle" | "end"; maxWidth?: number };

export function text(x: number, y: number, size: number, value: string, options: TextOptions = {}): string {
  // Long names shrink a little and are then cut, instead of running over
  // their neighbours.
  let fitted = size;
  if (options.maxWidth) {
    const letters = [...value];
    fitted = Math.max(size * 0.75, Math.min(size, options.maxWidth / (letters.length * 0.52)));
    const room = Math.floor(options.maxWidth / (fitted * 0.52));
    if (letters.length > room) value = `${letters.slice(0, room - 1).join("").trimEnd()}…`;
  }
  return `<text x="${x}" y="${y}" font-family="${gameFont}" font-size="${fitted.toFixed(1)}" font-weight="${options.weight ?? 600}" text-anchor="${options.anchor ?? "start"}" fill="${options.fill ?? "#fff"}">${escapeXml(value)}</text>`;
}

export function svgDocument(width: number, height: number, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`;
}

export async function renderPng(svg: string): Promise<Buffer> {
  return await sharp(Buffer.from(svg)).png().toBuffer();
}

/** A repeatable 0..1 value, so decoration stays in place between frames. */
export function scatter(index: number, salt = 1): number {
  const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

/** Text colour that stays readable on a configured background colour. */
export function inkOn(color: string): string {
  const [red, green, blue] = [1, 3, 5].map(start => Number.parseInt(color.slice(start, start + 2), 16));
  return red! * 0.299 + green! * 0.587 + blue! * 0.114 > 150 ? "#14181c" : "#ffffff";
}

export function confettiSvg(width: number, height: number, time: number, count = 60): string {
  const colors = ["#ff6a35", "#f5c65b", "#5ad1a4", "#6db7ff", "#f07ab8"];
  return Array.from({ length: count }, (_, index) => {
    const fall = (scatter(index, 2) + time * (0.12 + scatter(index, 3) * 0.16)) % 1;
    const x = scatter(index, 4) * width + Math.sin(time * 2 + index) * 10;
    return `<rect x="-4" y="-2.5" width="8" height="5" fill="${colors[index % colors.length]}" transform="translate(${x.toFixed(1)} ${(fall * height).toFixed(1)}) rotate(${Math.round(scatter(index, 5) * 360 + time * 160)})"/>`;
  }).join("");
}

async function runFfmpeg(args: string[]): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(appConfig.ffmpegExecutablePath || "ffmpeg", args, { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    const timeout = setTimeout(() => child.kill(), 45_000);
    child.stderr?.on("data", chunk => { stderr = (stderr + String(chunk)).slice(-4000); });
    child.once("error", error => { clearTimeout(timeout); reject(error); });
    child.once("close", code => {
      clearTimeout(timeout);
      if (code === 0) resolve();
      else reject(new Error(stderr.trim() || `FFmpeg exited with code ${code ?? "unknown"}.`));
    });
  });
}

/**
 * Encodes frames to a GIF that Discord accepts. The background is drawn once;
 * `frameSvg` only draws what moves.
 */
export async function renderGif(options: { frameCount: number; frameRate: number; backgroundSvg: string; frameSvg: (index: number) => string }): Promise<Buffer> {
  const jobDir = path.resolve(appConfig.dataDirectory, "games", "gif-temp", `${Date.now()}-${randomBytes(6).toString("hex")}`);
  await mkdir(jobDir, { recursive: true });
  try {
    const background = await renderPng(options.backgroundSvg);
    const drawFrame = (index: number) => sharp(background)
      .composite([{ input: Buffer.from(options.frameSvg(index)) }])
      .png({ compressionLevel: 1 })
      .toFile(path.join(jobDir, `frame-${String(index).padStart(4, "0")}.png`));
    for (let first = 0; first < options.frameCount; first += FRAME_BATCH) {
      await Promise.all(Array.from({ length: Math.min(FRAME_BATCH, options.frameCount - first) }, (_, offset) => drawFrame(first + offset)));
    }
    const outputPath = path.join(jobDir, "game.gif");
    await runFfmpeg([
      "-y", "-framerate", String(options.frameRate), "-i", path.join(jobDir, "frame-%04d.png"),
      "-filter_complex", "[0:v]split[s0][s1];[s0]palettegen=max_colors=200[p];[s1][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle",
      "-loop", "0", outputPath
    ]);
    if ((await stat(outputPath)).size > MAX_GIF_BYTES) throw new Error("The animation exceeded Discord's 7 MiB game limit.");
    return await readFile(outputPath);
  } finally {
    await rm(jobDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

// ---------------------------------------------------------------- players

export function playerFrom(interaction: any): GamePlayer {
  const user = interaction.user;
  return {
    userId: user.id,
    name: interaction.member?.displayName || user.displayName || user.username || "Player",
    avatarUrl: typeof user.displayAvatarURL === "function" ? user.displayAvatarURL({ extension: "png", size: 128 }) : ""
  };
}

const avatarCache = new Map<string, string>();
const MAX_CACHED_AVATARS = 200;

async function avatarDataUri(url: string): Promise<string> {
  if (!url) return "";
  const cached = avatarCache.get(url);
  if (cached !== undefined) return cached;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!response.ok) return "";
    const image = await sharp(Buffer.from(await response.arrayBuffer())).resize(128, 128).png().toBuffer();
    if (avatarCache.size >= MAX_CACHED_AVATARS) avatarCache.clear();
    const uri = `data:image/png;base64,${image.toString("base64")}`;
    avatarCache.set(url, uri);
    return uri;
  } catch {
    // The initial on a coloured circle stands in for the picture.
    return "";
  }
}

export async function loadAvatars(players: GamePlayer[]): Promise<Map<string, string>> {
  return new Map(await Promise.all(players.map(async player => [player.userId, await avatarDataUri(player.avatarUrl)] as const)));
}

const avatarColors = ["#e2563b", "#2f8f6b", "#3f74c8", "#9a56c4", "#c98a1f", "#c2477f"];

export function avatarSvg(player: GamePlayer, image: string, x: number, y: number, radius: number, ring: string): string {
  const color = avatarColors[[...player.userId].reduce((sum, digit) => sum + digit.charCodeAt(0), 0) % avatarColors.length]!;
  const id = `avatar-${player.userId.replace(/\W/g, "")}`;
  const face = image
    ? `<clipPath id="${id}"><circle cx="${x}" cy="${y}" r="${radius}"/></clipPath><image href="${image}" x="${x - radius}" y="${y - radius}" width="${radius * 2}" height="${radius * 2}" clip-path="url(#${id})"/>`
    : `<circle cx="${x}" cy="${y}" r="${radius}" fill="${color}"/>${text(x, y + radius * 0.36, radius, ([...player.name][0] ?? "?").toUpperCase(), { anchor: "middle", weight: 700 })}`;
  return `${face}<circle cx="${x}" cy="${y}" r="${radius}" fill="none" stroke="${ring}" stroke-width="${Math.max(2, radius * 0.1)}"/>`;
}

// ---------------------------------------------------------------- podium

export async function renderPodium(title: string, entries: PodiumEntry[], colors: { top: string; bottom: string }): Promise<Buffer> {
  const width = 1000;
  const height = 560;
  const top = entries.slice(0, 3);
  const avatars = await loadAvatars(top.map(entry => entry.player));
  const metals = ["#f5c65b", "#c9d3dc", "#d08a55"];
  const places = [{ x: 500, blockTop: 330 }, { x: 210, blockTop: 392 }, { x: 790, blockTop: 428 }];
  const steps = top.map((entry, index) => {
    const place = places[index]!;
    const radius = index === 0 ? 66 : 52;
    const avatarY = place.blockTop - radius - 82;
    return `<path d="M${place.x - 135} ${place.blockTop + 14}q0 -14 14 -14h242q14 0 14 14V${height}h-270z" fill="${metals[index]}"/>
      ${text(place.x, place.blockTop + 88, 72, String(index + 1), { anchor: "middle", weight: 800, fill: "#1c1710" })}
      ${avatarSvg(entry.player, avatars.get(entry.player.userId) ?? "", place.x, avatarY, radius, metals[index]!)}
      ${index === 0 ? `<path d="M${place.x - 36} ${avatarY - radius - 8}l-6 -36 22 16 20 -28 20 28 22 -16 -6 36z" fill="#f5c65b"/>` : ""}
      ${text(place.x, place.blockTop - 46, 28, entry.player.name, { anchor: "middle", weight: 700, maxWidth: 260 })}
      ${text(place.x, place.blockTop - 16, 23, entry.score, { anchor: "middle", fill: "#ffffffd0", maxWidth: 260 })}`;
  }).join("");
  const rays = Array.from({ length: 12 }, (_, index) => {
    const [from, to] = [index * Math.PI / 6, index * Math.PI / 6 + 0.24];
    return `<path d="M500 300L${500 + Math.cos(from) * 900} ${300 + Math.sin(from) * 900}L${500 + Math.cos(to) * 900} ${300 + Math.sin(to) * 900}z" fill="#fff" opacity=".045"/>`;
  }).join("");
  return await renderPng(svgDocument(width, height, `<defs><linearGradient id="podium-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${colors.top}"/><stop offset="1" stop-color="${colors.bottom}"/></linearGradient></defs>
    <rect width="${width}" height="${height}" fill="url(#podium-bg)"/>${rays}${confettiSvg(width, 300, 1.3, 46)}
    ${text(36, 56, 32, title, { weight: 700, maxWidth: 360 })}${steps}`));
}
