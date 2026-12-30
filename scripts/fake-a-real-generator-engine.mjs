// Stands in for the engine programs of A Real Generator in
// check-a-real-generator.ts: same arguments and output lines, tiny results.
// Usage: node fake-a-real-generator-engine.mjs <program name> <its arguments>
import {readFile, writeFile} from "node:fs/promises";
import sharp from "sharp";

const [program, ...args] = process.argv.slice(2);
const option = name => args[args.indexOf(name) + 1];
const delay = Number(process.env.URAGE_FAKE_ENGINE_MS || 0);
const pause = () => new Promise(resolve => setTimeout(resolve, delay));
const colour = (width, height, background) => sharp({create: {width, height, channels: 4, background}}).png().toBuffer();
// The first version comes out blue, the second as orange as the picture, the third green.
const versionColours = ["#2040d0", "#e07820", "#20a040"];

async function glb(background) {
  const texture = await colour(8, 8, background);
  const metal = await colour(8, 8, "#00ff00");
  // Six separate faces of a cube, so every side has its own normal.
  const positions = [], normals = [], uvs = [], corners = [];
  for (const [axis, side] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) {
    const first = positions.length / 3;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const point = [0, 0, 0], normal = [0, 0, 0];
      point[axis] = side / 2;
      normal[axis] = side;
      point[(axis + 1) % 3] = u * side / 2;
      point[(axis + 2) % 3] = v / 2;
      positions.push(...point);
      normals.push(...normal);
      uvs.push((u + 1) / 2, (v + 1) / 2);
    }
    corners.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  const parts = [Buffer.from(new Float32Array(positions).buffer), Buffer.from(new Float32Array(normals).buffer), Buffer.from(new Float32Array(uvs).buffer), Buffer.from(new Uint32Array(corners).buffer), texture, metal];
  const views = [];
  let offset = 0;
  const padded = parts.map(part => {
    views.push({buffer: 0, byteOffset: offset, byteLength: part.length});
    const whole = Buffer.concat([part, Buffer.alloc((4 - part.length % 4) % 4)]);
    offset += whole.length;
    return whole;
  });
  const document = Buffer.from(JSON.stringify({
    asset: {version: "2.0"}, scene: 0, scenes: [{nodes: [0]}], nodes: [{mesh: 0}],
    meshes: [{primitives: [{attributes: {POSITION: 0, NORMAL: 1, TEXCOORD_0: 2}, indices: 3, material: 0}]}],
    accessors: [
      {bufferView: 0, componentType: 5126, count: 24, type: "VEC3", min: [-.5, -.5, -.5], max: [.5, .5, .5]},
      {bufferView: 1, componentType: 5126, count: 24, type: "VEC3"},
      {bufferView: 2, componentType: 5126, count: 24, type: "VEC2"},
      {bufferView: 3, componentType: 5125, count: 36, type: "SCALAR"}
    ],
    images: [{bufferView: 4, mimeType: "image/png"}, {bufferView: 5, mimeType: "image/png"}],
    textures: [{source: 0}, {source: 1}],
    materials: [{pbrMetallicRoughness: {baseColorTexture: {index: 0}, metallicRoughnessTexture: {index: 1}}}],
    buffers: [{byteLength: offset}], bufferViews: views
  }));
  const json = Buffer.concat([document, Buffer.alloc((4 - document.length % 4) % 4, " ")]);
  const chunk = (type, data) => {
    const head = Buffer.alloc(8);
    head.writeUInt32LE(data.length, 0);
    head.writeUInt32LE(type, 4);
    return [head, data];
  };
  const body = Buffer.concat([...chunk(0x4e4f534a, json), ...chunk(0x004e4942, Buffer.concat(padded))]);
  const head = Buffer.alloc(12);
  head.write("glTF", 0, "latin1");
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(body.length + 12, 8);
  return Buffer.concat([head, body]);
}

const stages = async list => {
  for (const [stage, count] of list) {
    for (let step = 1; step <= count; step += 1) {
      await pause();
      console.log(`stage ${stage}  step ${step}/${count}`);
    }
  }
};

if (program === "sd-cli") {
  if (option("--prompt").includes("out of memory")) {
    console.error("ggml_cuda: failed to allocate 4096 MB");
    process.exit(1);
  }
  for (let step = 1; step <= 8; step += 1) {
    await pause();
    process.stdout.write(`\r  |=====>    | ${step}/8 - 1.20it/s`);
  }
  await writeFile(option("--output"), await colour(Number(option("--width")), Number(option("--height")), "#e07820"));
} else if (program === "cutout") {
  await readFile(args[1]);
  const square = await colour(64, 64, "#e07820");
  await writeFile(args[2], await sharp({create: {width: 96, height: 96, channels: 4, background: "#00000000"}}).composite([{input: square}]).png().toBuffer());
} else if (program === "t2_generate") {
  await readFile(option("--input"));
  await stages([[2, 4], [4, 4], [10, 4]]);
  await writeFile(option("--out-mesh"), versionColours[0]);
  await writeFile(option("--save-grid"), "grid");
} else if (program === "t2_texture") {
  await readFile(option("--grid"));
  await stages([[10, 4]]);
  await writeFile(option("--out-mesh"), versionColours[Number.parseInt(option("--out-mesh"), 10)]);
} else if (program === "mesh-finish") {
  await pause();
  await writeFile(args[1], await glb(await readFile(args[0], "utf8")));
} else {
  throw new Error(`Unknown engine program: ${program}`);
}
