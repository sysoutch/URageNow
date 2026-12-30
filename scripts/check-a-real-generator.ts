// A Real Generator as the engine for pictures and 3D models, with stand-ins
// for its engine programs: finding the install, saved settings, which jobs go
// where, pictures, the closest of several models, stopping and errors.
// check-a-real-generator-dashboard.ts covers the screens.
import assert from "node:assert/strict";
import {existsSync, readdirSync, rmSync} from "node:fs";
import path from "node:path";
import {data, put, release, removeWork, started, work} from "./a-real-generator-fixture.js";

const generator = await import("@urage/server/services/aRealGenerator/generator");
const {readGeneratorSettings, saveGeneratorSettings} = await import("@urage/server/services/aRealGenerator/settings");
const facade = await import("@urage/server/services/generationFacade");
const media = await import("@urage/server/services/generatedMediaLibrary");
const models = await import("@urage/server/services/model3d");
const {appConfig} = await import("@urage/server/config/appConfig");
const {readInstall} = await import("@urage/server/services/aRealGenerator/install");
const {resolveImageEngine, resolveModel3dEngine} = await import("@urage/server/services/generationEngines");
const workFolders = () => existsSync(path.join(data, "a-real-generator-work")) ? readdirSync(path.join(data, "a-real-generator-work")) : [];

// Finding it: the folder itself, one above, one inside, and with files missing.
for (const folder of [release, work, path.join(release, "engine-3d")]) assert.equal((await readInstall(folder))?.folder, release, folder);
assert.equal(await readInstall(path.join(work, "data")), null, "another folder is not taken for it");
rmSync(path.join(release, "models/image/ae.safetensors"));
await saveGeneratorSettings({folder: release});
assert.deepEqual((await generator.getGeneratorStatus()).missing.image, ["ae.safetensors"]);
await assert.rejects(facade.generateImageWithExecution({prompt: "a cup", engine: "a-real-generator"}), /still needs ae\.safetensors/);
put("models/image/ae.safetensors");
assert.equal((await generator.getGeneratorStatus()).imageReady, true);

// The folder from the environment counts while none is chosen in the settings.
appConfig.aRealGeneratorDirectory = release;
assert.equal((await generator.locateInstall(""))?.folder, release);
appConfig.aRealGeneratorDirectory = "";

// The API manifest, which the MCP server reads, offers the engine.
const { buildToolApiSchema } = await import("../dashboard/src/server/tools/toolResourceInbox.js");
const { functions } = buildToolApiSchema() as { functions: Array<{ name: string; parameters: { properties: { engine?: { enum: string[] } } } }> };
for (const name of ["urage_generate_image", "urage_generate_model3d"]) {
  assert.deepEqual(functions.find(entry => entry.name === name)?.parameters.properties.engine?.enum, ["comfyui", "a-real-generator"]);
}

// Saved settings stay within the generator's limits.
assert.equal((await saveGeneratorSettings({versions: 99, triangles: 5, texture: 3000, quality: "huge"})).versions, 8);
assert.deepEqual(await readGeneratorSettings(), {folder: release, imageEngine: "comfyui", model3dEngine: "comfyui", frameForModel: false, quality: "fast", versions: 8, triangles: 1000, texture: 2048});

// Which jobs go where.
assert.equal(await resolveImageEngine({}), "comfyui");
await saveGeneratorSettings({imageEngine: "a-real-generator", model3dEngine: "a-real-generator", versions: 3, triangles: 20_000});
assert.equal(await resolveImageEngine({}), "a-real-generator");
assert.equal(await resolveImageEngine({engine: "comfyui"}), "comfyui");
assert.equal(await resolveImageEngine({engine: "a-real-generator", imageInput: "x.png"}), "comfyui", "edits need a workflow");
assert.equal(await resolveImageEngine({workflowPathOverride: "x.json"}), "comfyui");
assert.equal(await resolveModel3dEngine({}, "local"), "a-real-generator");
assert.equal(await resolveModel3dEngine({}, "remote"), "comfyui", "the saved engine is for this PC");
assert.equal(await resolveModel3dEngine({engine: "a-real-generator"}, "remote"), "a-real-generator");
assert.equal(await resolveModel3dEngine({multiViewImageInputs: {front: "a.png", back: "b.png"}} as never), "comfyui");

// Pictures: sizes the engine takes, one seed per picture.
await saveGeneratorSettings({frameForModel: true});
const picture = await facade.generateImageWithExecution({prompt: "an orange cube.", width: 1000, height: 100, seed: 7, batchSize: 2});
const drawn = started.filter(entry => entry.name === "sd-cli");
const argument = (args: string[], name: string) => args[args.indexOf(name) + 1];
assert.deepEqual(drawn.map(entry => argument(entry.args, "--seed")), ["7", "8"]);
assert.equal(argument(drawn[0]!.args, "--width"), "1008");
assert.equal(argument(drawn[0]!.args, "--height"), "256");
assert.match(argument(drawn[0]!.args, "--prompt")!, /^an orange cube\. A single object/);
assert.equal((await media.listGeneratedImages()).length, 2);
assert.deepEqual([picture.prompt, picture.width, picture.steps], ["an orange cube.", 1008, 8]);
await assert.rejects(facade.generateImageWithExecution({prompt: "out of memory"}), /ran out of graphics memory/);

// A model: three versions, the orange one matches the picture.
const imageFile = await media.readGeneratedImageFile(picture.id, picture.imageFileName);
const imageInput = `data:image/png;base64,${imageFile!.data.toString("base64")}`;
let announced = 0;
const model = await facade.generate3dModelWithExecution({imageInput, imageFileNameHint: "Orange Cube.png", seed: 4294967295, onModelReady: () => void (announced += 1)} as never, "local");
assert.equal(model.modelFileName, "orange-cube.glb");
assert.equal(announced, 1);
assert.deepEqual(started.filter(entry => entry.name.startsWith("t2_")).map(entry => [entry.name, argument(entry.args, "--seed")]), [["t2_generate", "4294967295"], ["t2_texture", "0"], ["t2_texture", "1"]]);
assert.deepEqual(started.find(entry => entry.name === "mesh-finish")!.args.slice(2), ["--triangles", "20000", "--texture", "2048"]);
const {default: sharp} = await import("sharp");
const texture = await models.readGeneratedModelFile(model.id, model.uvMapFileName!);
assert.deepEqual([...(await sharp(texture!.data).removeAlpha().raw().toBuffer()).subarray(0, 3)], [0xe0, 0x78, 0x20], "the closest version is kept");
assert.deepEqual(workFolders(), [], "work folders are cleared");

// Stopping ends the running engine and the job that waits behind it.
process.env.URAGE_FAKE_ENGINE_MS = "150";
const [running, waiting] = [new AbortController(), new AbortController()];
const drawnBefore = started.filter(entry => entry.name === "sd-cli").length;
const runningEnded = assert.rejects(facade.generate3dModelWithExecution({imageInput, signal: running.signal}, "local"), {name: "AbortError"});
while (generator.getGeneratorActivity()?.step !== "Building the shape") await new Promise(resolve => setTimeout(resolve, 30));
const waitingEnded = assert.rejects(facade.generateImageWithExecution({prompt: "never drawn", signal: waiting.signal}), {name: "AbortError"});
waiting.abort();
await waitingEnded;
assert.equal(generator.getGeneratorActivity()?.kind, "model3d", "the running job goes on");
running.abort();
await runningEnded;
assert.equal(started.filter(entry => entry.name === "sd-cli").length, drawnBefore);
// The engine and its files take a moment to go.
for (let tries = 0; tries < 100 && (generator.getGeneratorActivity() || workFolders().length > 0); tries += 1) await new Promise(resolve => setTimeout(resolve, 50));
assert.equal(generator.getGeneratorActivity(), null);
assert.deepEqual(workFolders(), []);

removeWork();
console.log("A Real Generator check passed.");
process.exit(0);
