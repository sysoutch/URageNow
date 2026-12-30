// A throwaway copy of A Real Generator for the checks: an unpacked release
// whose programs are empty files. Starting one runs fake-a-real-generator-engine.mjs.
// Import this before any server module, which read the data folder once.
import childProcess from "node:child_process";
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {syncBuiltinESMExports} from "node:module";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";

export const work = mkdtempSync(path.join(os.tmpdir(), "urage-generator-"));
export const data = path.join(work, "data");
process.env.DASHBOARD_DATA_DIR = data;
process.env.COMFYUI_BASE_URL = "http://127.0.0.1:9";
process.env.OLLAMA_URL = "http://127.0.0.1:9";
process.env.OPENAI_COMPATIBLE_BASE_URL = "http://127.0.0.1:9/v1";

// An unpacked release whose programs are empty files; starting one runs the stand-in.
export const release = path.join(work, "A-Real-Generator-test");
const ending = process.platform === "win32" ? ".exe" : "";
export const put = (name: string) => {
  mkdirSync(path.dirname(path.join(release, name)), {recursive: true});
  writeFileSync(path.join(release, name), "");
};
const programs = ["a-real-generator", "cutout", "mesh-finish", "engine-3d/t2_generate", "engine-3d/t2_texture", "engine-pictures/sd-cli"];
programs.forEach(name => put(name + ending));
put("engine-pictures/cublasLt64_12.dll");
["z_image_turbo-Q8_0.gguf", "Qwen3-4B-Q8_0.gguf", "ae.safetensors"].forEach(name => put(`models/image/${name}`));
put("models/cutout/birefnet_fp16.onnx");
["dino", "ss_dec", "ss_flow", "slat_flow", "slat_flow_1024", "shape_dec", "shape_enc", "tex_dec", "tex_slat_flow_512", "tex_slat_flow_1024"].forEach(name => put(`models/trellis/${name}_f16.gguf`));

const standIn = fileURLToPath(new URL("./fake-a-real-generator-engine.mjs", import.meta.url));
export const started: Array<{name: string; args: string[]}> = [];
const realSpawn = childProcess.spawn;
childProcess.spawn = ((program: string, args: string[], options: object) => {
  if (!program.startsWith(release)) return realSpawn(program, args, options);
  const name = path.basename(program, ending);
  started.push({name, args});
  return name === "a-real-generator"
    ? realSpawn(process.execPath, ["-e", ""], options)
    : realSpawn(process.execPath, [standIn, name, ...args], options);
}) as typeof childProcess.spawn;
syncBuiltinESMExports();
export const removeWork = () => rmSync(work, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
