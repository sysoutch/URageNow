// Reads the GLB files A Real Generator writes (one mesh, textures inside)
// and draws them without a graphics card, standing in even white light.
// Port of crates/core/src/snapshot.rs of A Real Generator.
import { getSharpRuntime } from "../sharpRuntime.js";

/** RGBA, 0 to 1, four numbers per pixel. */
export type Pixels = Float32Array;
/** Turn and height in degrees; turn 0 looks at the front. */
export type View = readonly [turn: number, height: number];

interface Texture {
  width: number;
  height: number;
  pixels: Float32Array;
}

export interface FinishedModel {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  corners: Uint32Array;
  colours: Texture;
  metal: Texture;
  centre: [number, number, number];
  radius: number;
}

interface GltfDocument {
  accessors: Array<{ bufferView: number; byteOffset?: number; componentType: number; count: number; type: string }>;
  bufferViews: Array<{ byteOffset?: number; byteLength: number; byteStride?: number }>;
  images?: Array<{ bufferView?: number }>;
  textures?: Array<{ source: number }>;
  materials?: Array<{ pbrMetallicRoughness?: { baseColorTexture?: { index: number }; metallicRoughnessTexture?: { index: number } } }>;
  meshes: Array<{ primitives: Array<{ attributes: Record<string, number>; indices: number; material?: number }> }>;
}

const glbHeaderLength = 12;
const chunkHeaderLength = 8;
const floatType = 5126;
const shortType = 5123;
/** Share of light any non-metal reflects when seen head on. */
const reflectedHeadOn = 0.04;

function parseGlb(glb: Buffer): { document: GltfDocument; blob: Buffer } {
  if (glb.toString("latin1", 0, 4) !== "glTF") {
    throw new Error("The generator wrote a file that is not a GLB.");
  }
  const jsonLength = glb.readUInt32LE(glbHeaderLength);
  const jsonStart = glbHeaderLength + chunkHeaderLength;
  return {
    document: JSON.parse(glb.toString("utf8", jsonStart, jsonStart + jsonLength)) as GltfDocument,
    blob: glb.subarray(jsonStart + jsonLength + chunkHeaderLength)
  };
}

function readFloats(document: GltfDocument, blob: Buffer, index: number | undefined, width: number): Float32Array {
  const accessor = index === undefined ? undefined : document.accessors[index];
  const view = accessor && document.bufferViews[accessor.bufferView];
  if (!accessor || !view || accessor.componentType !== floatType) {
    throw new Error("The generated model has an unexpected layout.");
  }
  const start = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const stride = view.byteStride ?? width * 4;
  const values = new Float32Array(accessor.count * width);
  for (let item = 0; item < accessor.count; item += 1) {
    for (let part = 0; part < width; part += 1) {
      values[item * width + part] = blob.readFloatLE(start + item * stride + part * 4);
    }
  }
  return values;
}

function readCorners(document: GltfDocument, blob: Buffer, index: number): Uint32Array {
  const accessor = document.accessors[index]!;
  const view = document.bufferViews[accessor.bufferView]!;
  const start = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  return Uint32Array.from({ length: accessor.count }, (_, item) => accessor.componentType === shortType
    ? blob.readUInt16LE(start + item * 2)
    : blob.readUInt32LE(start + item * 4));
}

function readImage(document: GltfDocument, blob: Buffer, textureIndex: number | undefined): Buffer {
  const source = textureIndex === undefined ? undefined : document.textures?.[textureIndex]?.source;
  const viewIndex = source === undefined ? undefined : document.images?.[source]?.bufferView;
  const view = viewIndex === undefined ? undefined : document.bufferViews[viewIndex];
  if (!view) {
    throw new Error("The generated model has no textures.");
  }
  const start = view.byteOffset ?? 0;
  return blob.subarray(start, start + view.byteLength);
}

/** Half as wide and high, each pixel the mean of four. */
function halved(texture: Texture): Texture {
  const width = Math.max(1, texture.width >> 1);
  const height = Math.max(1, texture.height >> 1);
  const pixels = new Float32Array(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const right = Math.min(x * 2 + 1, texture.width - 1);
      const below = Math.min(y * 2 + 1, texture.height - 1);
      for (let c = 0; c < 3; c += 1) {
        const at = (column: number, row: number): number => texture.pixels[(row * texture.width + column) * 3 + c]!;
        pixels[(y * width + x) * 3 + c] = (at(x * 2, y * 2) + at(right, y * 2) + at(x * 2, below) + at(right, below)) / 4;
      }
    }
  }
  return { width, height, pixels };
}

async function decodeTexture(image: Buffer, widest: number): Promise<Texture> {
  const { data, info } = await getSharpRuntime()(image).removeAlpha().toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
  let texture: Texture = { width: info.width, height: info.height, pixels: Float32Array.from(data as Buffer, value => value / 255) };
  while (texture.width > widest) {
    texture = halved(texture);
  }
  return texture;
}

/** The paint of a generated model as an image file, just as it is inside the GLB. */
export function readColourTexture(glb: Buffer): Buffer {
  const { document, blob } = parseGlb(glb);
  return readImage(document, blob, document.materials?.[0]?.pbrMetallicRoughness?.baseColorTexture?.index);
}

/** Reads a model with its textures brought down to `widest` pixels. */
export async function loadFinishedModel(glb: Buffer, widest: number): Promise<FinishedModel> {
  const { document, blob } = parseGlb(glb);
  const primitive = document.meshes[0]?.primitives[0];
  if (!primitive) {
    throw new Error("The generated model is empty.");
  }
  const material = document.materials?.[primitive.material ?? 0]?.pbrMetallicRoughness;
  const positions = readFloats(document, blob, primitive.attributes.POSITION, 3);
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  positions.forEach((value, index) => {
    low[index % 3] = Math.min(low[index % 3]!, value);
    high[index % 3] = Math.max(high[index % 3]!, value);
  });
  return {
    positions,
    normals: readFloats(document, blob, primitive.attributes.NORMAL, 3),
    uvs: readFloats(document, blob, primitive.attributes.TEXCOORD_0, 2),
    corners: readCorners(document, blob, primitive.indices),
    colours: await decodeTexture(readImage(document, blob, material?.baseColorTexture?.index), widest),
    metal: await decodeTexture(readImage(document, blob, material?.metallicRoughnessTexture?.index), widest),
    centre: [(low[0]! + high[0]!) / 2, (low[1]! + high[1]!) / 2, (low[2]! + high[2]!) / 2],
    radius: Math.hypot(high[0]! - low[0]!, high[1]! - low[1]!, high[2]! - low[2]!) / 2
  };
}

export function toLinear(value: number): number {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function toSrgb(value: number): number {
  return value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055;
}

function texelOffset(texture: Texture, u: number, v: number): number {
  const texel = (value: number, limit: number): number => Math.min(Math.trunc(Math.max(value * limit, 0)), limit - 1);
  return (texel(v, texture.height) * texture.width + texel(u, texture.width)) * 3;
}

/** Turns every corner into picture coordinates plus its nearness to the viewer. */
function project(model: FinishedModel, view: View, size: number): { seen: Float32Array; towards: number[] } {
  const [turn, height] = view.map(degrees => degrees * Math.PI / 180) as [number, number];
  const [sinA, cosA, sinE, cosE] = [Math.sin(turn), Math.cos(turn), Math.sin(height), Math.cos(height)];
  const towards = [sinA * cosE, sinE, cosA * cosE];
  const scale = size / 2 / model.radius;
  const seen = new Float32Array(model.positions.length);
  for (let at = 0; at < seen.length; at += 3) {
    const x = model.positions[at]! - model.centre[0];
    const y = model.positions[at + 1]! - model.centre[1];
    const z = model.positions[at + 2]! - model.centre[2];
    seen[at] = size / 2 + (x * cosA - z * sinA) * scale;
    seen[at + 1] = size / 2 - (-x * sinA * sinE + y * cosE - z * cosA * sinE) * scale;
    seen[at + 2] = x * towards[0]! + y * towards[1]! + z * towards[2]!;
  }
  return { seen, towards };
}

/** Draws the model as a camera would see it: paint, plus the white light its surface reflects. */
export function drawModel(model: FinishedModel, view: View, size: number): Pixels {
  const { seen, towards } = project(model, view, size);
  const { corners, uvs, normals, colours, metal } = model;
  const nearest = new Float32Array(size * size).fill(-Infinity);
  const picture = new Float32Array(size * size * 4);
  for (let at = 0; at < corners.length; at += 3) {
    const [a, b, c] = [corners[at]!, corners[at + 1]!, corners[at + 2]!];
    const [ax, ay, bx, by, cx, cy] = [seen[a * 3]!, seen[a * 3 + 1]!, seen[b * 3]!, seen[b * 3 + 1]!, seen[c * 3]!, seen[c * 3 + 1]!];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-9) {
      continue;
    }
    const right = Math.min(size, Math.ceil(Math.max(ax, bx, cx)));
    const bottom = Math.min(size, Math.ceil(Math.max(ay, by, cy)));
    for (let y = Math.trunc(Math.max(0, Math.min(ay, by, cy))); y < bottom; y += 1) {
      for (let x = Math.trunc(Math.max(0, Math.min(ax, bx, cx))); x < right; x += 1) {
        const [px, py] = [x + 0.5 - ax, y + 0.5 - ay];
        const wb = (px * (cy - ay) - py * (cx - ax)) / area;
        const wc = ((bx - ax) * py - (by - ay) * px) / area;
        const wa = 1 - wb - wc;
        const depth = wa * seen[a * 3 + 2]! + wb * seen[b * 3 + 2]! + wc * seen[c * 3 + 2]!;
        const pixel = y * size + x;
        if (wa < 0 || wb < 0 || wc < 0 || depth <= nearest[pixel]!) {
          continue;
        }
        nearest[pixel] = depth;
        const mix = (values: Float32Array, width: number, part: number): number =>
          values[a * width + part]! * wa + values[b * width + part]! * wb + values[c * width + part]! * wc;
        const [u, v] = [mix(uvs, 2, 0), mix(uvs, 2, 1)];
        const facing = Math.min(1, Math.max(0, mix(normals, 3, 0) * towards[0]! + mix(normals, 3, 1) * towards[1]! + mix(normals, 3, 2) * towards[2]!));
        const metalness = metal.pixels[texelOffset(metal, u, v) + 2]!;
        const edge = (1 - facing) ** 5;
        const paintAt = texelOffset(colours, u, v);
        for (let part = 0; part < 3; part += 1) {
          const paint = toLinear(colours.pixels[paintAt + part]!);
          const headOn = reflectedHeadOn + (paint - reflectedHeadOn) * metalness;
          const reflected = headOn + (1 - headOn) * edge;
          picture[pixel * 4 + part] = toSrgb(reflected + (1 - reflected) * paint * (1 - metalness));
        }
        picture[pixel * 4 + 3] = 1;
      }
    }
  }
  return picture;
}
