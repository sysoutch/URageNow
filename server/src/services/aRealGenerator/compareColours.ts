// Finds the painted version whose colour tones are closest to the picture.
// The engine's colours change a lot from seed to seed. Each version is drawn
// from the angle the picture was taken at and compared cell by cell, ignoring
// brightness: pictures carry the light they were taken in, models should not.
// Port of crates/core/src/compare.rs of A Real Generator.
import { setImmediate as nextTurn } from "node:timers/promises";
import { getSharpRuntime } from "../sharpRuntime.js";
import { drawModel, loadFinishedModel, toLinear, type FinishedModel, type Pixels, type View } from "./finishedModel.js";

const size = 512;
const searchSize = 128;
/** Alpha above which a pixel belongs to the object. */
const solid = 0.9;
/** Pixels along a cell; small shifts between picture and model stay inside one. */
const cell = 16;
/** Share of a cell that both must cover. */
const filled = 0.6;
const toXyz = [[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]] as const;

export interface ColourComparison {
  closest: number;
  /** Per version: 0 is equal, about 5 is easy to see. Null when nothing could be compared. */
  off: Array<number | null>;
}

/** Cuts out the object, scales its longer side to `target`, and centres it on a square. */
function framed(pixels: Pixels, width: number, height: number, target: number): Pixels | null {
  let [left, right, top, bottom] = [width, -1, height, -1];
  for (let index = 0; index < width * height; index += 1) {
    if (pixels[index * 4 + 3]! > solid) {
      const [x, y] = [index % width, Math.trunc(index / width)];
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (right < 0) {
    return null;
  }
  const [w, h] = [right - left + 1, bottom - top + 1];
  const scale = target / Math.max(w, h);
  const [newW, newH] = [Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))];
  const [startX, startY] = [Math.trunc((target - newW) / 2), Math.trunc((target - newH) / 2)];
  const out = new Float32Array(target * target * 4);
  for (let y = 0; y < newH; y += 1) {
    const fromY = top + Math.min(Math.trunc((y + 0.5) / scale), h - 1);
    for (let x = 0; x < newW; x += 1) {
      const from = (fromY * width + left + Math.min(Math.trunc((x + 0.5) / scale), w - 1)) * 4;
      out.set(pixels.subarray(from, from + 4), ((startY + y) * target + startX + x) * 4);
    }
  }
  return out;
}

/** How badly outline and colours fit; the outline alone cannot tell front from back. */
function misfit(model: FinishedModel, target: Pixels, view: View): number {
  const seen = framed(drawModel(model, view, searchSize), searchSize, searchSize, searchSize);
  if (!seen) {
    return Infinity;
  }
  let [both, either, colour] = [0, 0, 0];
  for (let at = 0; at < seen.length; at += 4) {
    const [inSeen, inTarget] = [seen[at + 3]! > solid, target[at + 3]! > solid];
    either += Number(inSeen || inTarget);
    if (inSeen && inTarget) {
      both += 1;
      colour += (Math.abs(seen[at]! - target[at]!) + Math.abs(seen[at + 1]! - target[at + 1]!) + Math.abs(seen[at + 2]! - target[at + 2]!)) / 3;
    }
  }
  return 1 - both / Math.max(either, 1) + colour / Math.max(both, 1);
}

async function findView(model: FinishedModel, target: Pixels, signal?: AbortSignal): Promise<View> {
  const bestOf = async (views: View[]): Promise<View> => {
    let best: View = [0, 0];
    let bestScore = Infinity;
    for (const view of views) {
      // The dashboard keeps answering while this runs.
      await nextTurn();
      signal?.throwIfAborted();
      const score = misfit(model, target, view);
      if (score < bestScore) {
        [best, bestScore] = [view, score];
      }
    }
    return best;
  };
  const turns = Array.from({ length: 18 }, (_, turn) => [0, 20, 40].map((height): View => [turn * 20, height])).flat();
  let best = await bestOf(turns);
  for (const step of [10, 5, 3]) {
    const around = [-step, 0, step];
    const [turn, height] = best;
    best = await bestOf(around.flatMap(i => around.map((j): View => [turn + i, height + j])));
  }
  return best;
}

/** The two colour axes of CIE Lab: green to red, and blue to yellow. */
function tone(srgb: number[]): [number, number] {
  const linear = srgb.map(toLinear);
  const [x, y, z] = toXyz.map(row => {
    const value = (row[0] * linear[0]! + row[1] * linear[1]! + row[2] * linear[2]!) / (row[0] + row[1] + row[2]);
    return value > 0.008856 ? Math.cbrt(value) : 7.787 * value + 16 / 116;
  }) as [number, number, number];
  return [500 * (x - y), 200 * (y - z)];
}

export function toneDistance(a: Pixels, b: Pixels, width: number): number | null {
  const cells = Math.trunc(width / cell);
  const apart: number[] = [];
  for (let index = 0; index < cells * cells; index += 1) {
    const [sumA, sumB] = [[0, 0, 0], [0, 0, 0]];
    let count = 0;
    for (let i = 0; i < cell * cell; i += 1) {
      const at = ((Math.trunc(index / cells) * cell + Math.trunc(i / cell)) * width + index % cells * cell + i % cell) * 4;
      if (a[at + 3]! > solid && b[at + 3]! > solid) {
        count += 1;
        for (let part = 0; part < 3; part += 1) {
          sumA[part]! += a[at + part]!;
          sumB[part]! += b[at + part]!;
        }
      }
    }
    if (count >= filled * cell * cell) {
      const [p, q] = [tone(sumA.map(sum => sum / count)), tone(sumB.map(sum => sum / count))];
      apart.push(Math.hypot(p[0] - q[0], p[1] - q[1]));
    }
  }
  return apart.length > 0 ? apart.reduce((sum, value) => sum + value, 0) / apart.length : null;
}

/** `versions` are GLB files of one shape, `picture` the cut-out object they were made from. */
export async function compareColours(picture: Buffer, versions: Buffer[], signal?: AbortSignal): Promise<ColourComparison> {
  const { data, info } = await getSharpRuntime()(picture).ensureAlpha().toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
  const pixels = Float32Array.from(data as Buffer, value => value / 255);
  const searchTarget = framed(pixels, info.width, info.height, searchSize);
  const target = framed(pixels, info.width, info.height, size);
  if (!searchTarget || !target || !versions[0]) {
    return { closest: 0, off: versions.map(() => null) };
  }
  const view = await findView(await loadFinishedModel(versions[0], searchSize * 2), searchTarget, signal);
  const off: Array<number | null> = [];
  for (const version of versions) {
    await nextTurn();
    signal?.throwIfAborted();
    const drawn = framed(drawModel(await loadFinishedModel(version, size * 2), view, size), size, size, size);
    off.push(drawn && toneDistance(drawn, target, size));
  }
  const score = (index: number): number => off[index] ?? Infinity;
  const closest = off.reduce<number>((best, _, index) => score(index) < score(best) ? index : best, 0);
  return { closest, off };
}
