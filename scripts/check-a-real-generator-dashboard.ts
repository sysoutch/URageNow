// The A Real Generator controls in the real dashboard, with stand-ins for its
// engine programs: the engine choice in Image Studio and 3D Studio, progress,
// stopping, and Settings > Setup > Generators.
// Set URAGE_GENERATOR_SHOTS to a folder to keep screenshots.
import assert from "node:assert/strict";
import {mkdirSync, rmSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {chromium, type Page} from "playwright";
import sharp from "sharp";
import {release, removeWork, started} from "./a-real-generator-fixture.js";

const shotsDir = process.env.URAGE_GENERATOR_SHOTS?.trim() || "";
if (shotsDir) mkdirSync(shotsDir, {recursive: true});
const generator = await import("@urage/server/services/aRealGenerator/generator");
const {readGeneratorSettings, saveGeneratorSettings} = await import("@urage/server/services/aRealGenerator/settings");
const facade = await import("@urage/server/services/generationFacade");
const media = await import("@urage/server/services/generatedMediaLibrary");
const models = await import("@urage/server/services/model3d");
const {RuntimeState} = await import("@urage/server/runtime/runtimeState");
const {startDashboardServer} = await import("@urage/dashboard/server");
const orangePicture = await sharp({create: {width: 256, height: 256, channels: 3, background: "#e07820"}}).png().toBuffer();

await saveGeneratorSettings({folder: release});
const imageCalls: Array<Record<string, unknown>> = [];
const modelCalls: Array<Record<string, unknown>> = [];
const server = startDashboardServer({
  port: 0,
  host: "127.0.0.1",
  runtimeState: new RuntimeState(),
  saveDashboardSettings: async () => {},
  generateImageFromPrompt: async (input: Record<string, unknown>) => {
    imageCalls.push(input);
    return await facade.generateImageWithExecution(input as never);
  },
  generate3dModelFromImage: async (input: Record<string, unknown>) => {
    modelCalls.push(input);
    return await facade.generate3dModelWithExecution(input as never, input.executionTarget as "local");
  },
  listGeneratedImages: media.listGeneratedImages,
  readGeneratedImageFile: media.readGeneratedImageFile,
  listGeneratedModels: models.listGeneratedModels,
  readGeneratedModelFile: models.readGeneratedModelFile,
  getMessengerRuntimeSnapshot: () => ({runtimes: [], events: []}),
  controlMessengerRuntime: async () => {
    throw new Error("Messenger runtimes are not part of this check.");
  },
  getBotSnapshot: () => ({id: null, tag: null, avatarUrl: null, guildCount: 0, startedAt: new Date().toISOString(), dashboardPort: 0})
} as never);
const browser = await chromium.launch({headless: true});
const sizes = [["2560", 2560, 1300], ["1920", 1920, 1080], ["1440", 1440, 900], ["1280", 1280, 800], ["430", 430, 900]] as const;
let failure: unknown = null;
let page: Page | null = null;
const shot = async (name: string) => {
  if (shotsDir) await page!.screenshot({path: path.join(shotsDir, `${name}.png`)});
};
const spills = (selector: string) => page!.locator(selector).evaluate(element => {
  const edge = element.getBoundingClientRect().right + 1;
  return [...element.querySelectorAll("*")].filter(child => child.getBoundingClientRect().width > 0 && child.getBoundingClientRect().right > edge).map(child => child.outerHTML.slice(0, 80));
});
try {
  await server.ready;
  const address = server.address();
  assert.ok(address);
  const base = `http://${address.address}:${address.port}`;
  page = await browser.newPage({viewport: {width: 1440, height: 900}});
  const pageErrors: string[] = [];
  // Lists this check does not provide (servers, videos and so on) fail with this message.
  page.on("pageerror", error => error.message === "Dashboard request failed." || pageErrors.push(error.message));
  await page.goto(base, {waitUntil: "domcontentloaded"});

  const openStudio = async (card: string) => {
    await page!.evaluate(id => (document.querySelector(`[data-ai-scroll-target="${id}"]`) as HTMLElement).click(), card);
    await page!.locator(`#${card}`).waitFor({state: "visible"});
  };
  const saved = async (test: (settings: Awaited<ReturnType<typeof readGeneratorSettings>>) => boolean, what: string) => {
    for (let tries = 0; tries < 100; tries += 1) {
      if (test(await readGeneratorSettings())) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.fail(`${what} was not saved`);
  };

  // Image Studio.
  await openStudio("image-studio-card");
  const field = (kind: string) => page!.locator(`[data-generation-engine-field="${kind}"]`);
  await field("image").scrollIntoViewIfNeeded();
  assert.equal(await field("image").locator("select").inputValue(), "comfyui");
  assert.equal(await page.locator("#image-editor-steps").isEnabled(), true);
  assert.equal(await field("image").locator("[data-generation-engine-options]").isVisible(), false, "no generator options with ComfyUI");
  await shot("image-comfyui");
  await field("image").locator("select").selectOption("a-real-generator");
  await saved(settings => settings.imageEngine === "a-real-generator", "the picture engine");
  await page.waitForFunction(() => (document.getElementById("image-editor-resolution-select") as HTMLSelectElement).value === "1024x1024");
  for (const id of ["image-editor-steps", "image-editor-cfg", "imagegen-negative-prompt"]) assert.equal(await page.locator(`#${id}`).isDisabled(), true, id);
  await page.locator('[data-image-aspect-ratio="16:9"]').click();
  assert.equal(await page.locator("#image-editor-resolution-select").inputValue(), "1536x864");
  await page.locator('[data-image-aspect-ratio="1:1"]').click();
  await field("image").locator("[data-generator-setting=frameForModel]").check();
  await saved(settings => settings.frameForModel, "the framing");
  for (const [name, width, height] of sizes) {
    await page.setViewportSize({width, height});
    await page.waitForTimeout(250);
    await field("image").scrollIntoViewIfNeeded();
    assert.deepEqual(await spills('[data-generation-engine-field="image"]'), [], `the image engine fits at ${name}`);
    await shot(`image-generator-${name}`);
  }
  await page.setViewportSize({width: 1440, height: 900});
  await page.locator('[data-image-studio-tab="edit"], [data-image-action-tab="edit"]').locator("visible=true").first().click();
  assert.equal(await field("image").isVisible(), false, "edits only have ComfyUI");
  assert.equal(await page.locator("#image-editor-steps").isDisabled(), false);
  await shot("image-edit");
  await page.locator('[data-image-studio-tab="generate"], [data-image-action-tab="generate"]').locator("visible=true").first().click();
  assert.equal(await field("image").isVisible(), true);

  process.env.URAGE_FAKE_ENGINE_MS = "500";
  await page.locator("#imagegen-prompt").fill("an orange cube");
  await page.locator("#generate-image-button").click();
  await page.waitForFunction(() => /^Generating image: drawing the picture, \d+%$/.test(document.getElementById("imagegen-status")?.textContent || ""), null, {timeout: 20_000});
  await shot("image-progress");
  await page.waitForFunction(() => /^Generated .* successfully|Waiting for LLM/.test(document.getElementById("imagegen-status")?.textContent || ""), null, {timeout: 30_000});
  assert.deepEqual([imageCalls[0]!.engine, imageCalls[0]!.width, imageCalls[0]!.height], ["a-real-generator", 1024, 1024]);
  await page.waitForTimeout(500);
  await shot("image-done");

  // A failed picture says why.
  await page.locator("#imagegen-prompt").fill("out of memory");
  await page.locator("#generate-image-button").click();
  await page.waitForFunction(() => /^Image generation failed: .*ran out of graphics memory.*draw a smaller picture/.test(document.getElementById("imagegen-status")?.textContent || ""));
  assert.equal(await page.locator("#generate-image-button").isEnabled(), true);
  await shot("image-error");

  // Back to ComfyUI: its own size and controls return.
  await field("image").locator("select").selectOption("comfyui");
  await page.waitForFunction(() => (document.getElementById("image-editor-resolution-select") as HTMLSelectElement).value === "512x512");
  assert.equal(await page.locator("#image-editor-steps").isEnabled(), true);

  // 3D Studio.
  await openStudio("model3d-studio-card");
  await shot("model3d-comfyui");
  assert.equal(await field("model3d").locator("[data-generation-engine-options]").isVisible(), false, "no generator options with ComfyUI");
  await field("model3d").locator("select[data-generation-engine]").selectOption("a-real-generator");
  await saved(settings => settings.model3dEngine === "a-real-generator", "the 3D engine");
  await field("model3d").locator("[data-generator-setting=versions]").fill("40");
  await field("model3d").locator("[data-generator-setting=versions]").press("Tab");
  await saved(settings => settings.versions === 8, "the versions");
  await page.waitForFunction(() => (document.querySelector('[data-generation-engine-field="model3d"] [data-generator-setting=versions]') as HTMLInputElement).value === "8");
  await field("model3d").locator("[data-generator-setting=versions]").fill("2");
  await field("model3d").locator("[data-generator-setting=versions]").press("Tab");
  await field("model3d").locator("[data-generator-setting=quality]").selectOption("fine");
  await saved(settings => settings.versions === 2 && settings.quality === "fine", "the model options");
  await page.locator("#model3d-image-file").setInputFiles({name: "orange cube.png", mimeType: "image/png", buffer: orangePicture});
  for (const [name, width, height] of sizes) {
    await page.setViewportSize({width, height});
    await page.waitForTimeout(250);
    await field("model3d").scrollIntoViewIfNeeded();
    assert.deepEqual(await spills('[data-generation-engine-field="model3d"]'), [], `the 3D engine fits at ${name}`);
    await shot(`model3d-generator-${name}`);
  }
  await page.setViewportSize({width: 1440, height: 900});
  await page.locator("#model3d-generate-workflow-select").selectOption("multiview");
  assert.equal(await field("model3d").locator("select[data-generation-engine]").isDisabled(), true);
  assert.match(await field("model3d").locator("[data-generation-engine-hint]").textContent() || "", /MultiView always runs in ComfyUI/);
  await shot("model3d-multiview");
  await page.locator("#model3d-generate-workflow-select").selectOption("single-image");
  assert.equal(await field("model3d").locator("select[data-generation-engine]").inputValue(), "a-real-generator");
  await page.locator("#generate-model3d-button").click();
  await page.waitForFunction(() => /^Generating 3D model: building the shape, \d+%$/.test(document.getElementById("model3d-status")?.textContent || ""), null, {timeout: 20_000});
  await shot("model3d-progress");
  await page.locator("#stop-model3d-generation-button").click();
  await page.waitForFunction(() => !/^(Generating|Stopping)/.test(document.getElementById("model3d-status")?.textContent || ""), null, {timeout: 20_000});
  await shot("model3d-stopped");
  assert.equal(await page.locator("#model3d-status-state").textContent(), "Stopped");
  while (generator.getGeneratorActivity()) await page.waitForTimeout(50);
  process.env.URAGE_FAKE_ENGINE_MS = "0";
  await page.locator("#generate-model3d-button").click();
  // The turntable takes about half a minute to render, so the settings are checked meanwhile.
  await page.waitForFunction(() => /^3D model ready\. Rendering its preview/.test(document.getElementById("model3d-status")?.textContent || ""), null, {timeout: 60_000});
  assert.deepEqual([modelCalls.at(-1)!.engine, modelCalls.length], ["a-real-generator", 2]);

  // The button beside the engine opens the settings card.
  await field("model3d").locator("[data-generation-engine-settings]").click();
  const card = page.locator("#a-real-generator-card");
  await card.locator(".is-running").waitFor();
  assert.equal(await card.locator("[data-generator-setting=versions]").inputValue(), "2", "the card shows what the studio saved");
  // ComfyUI and A Real Generator share one tab, with the choice between them on top.
  const panel = '[data-settings-subpanel="generators"]';
  assert.equal(await page.locator(panel).evaluate(element => element.scrollTop), 0, "the tab opens from its heading");
  assert.equal(await page.locator("[data-settings-subtab].active").textContent(), "Generators");
  assert.equal(await page.locator(`${panel} #comfy-runtime-start-button`).isVisible(), true);
  assert.equal(await page.locator('[data-settings-subpanel="local-ai"] [data-generation-engine], [data-settings-subpanel="local-ai"] #a-real-generator-card').count(), 0);
  assert.equal(await page.locator("#settings-model3d-engine").inputValue(), "a-real-generator");
  await page.locator("#settings-image-engine").selectOption("comfyui");
  await saved(settings => settings.imageEngine === "comfyui", "the picture engine from the settings");
  for (const [name, width, height] of sizes) {
    await page.setViewportSize({width, height});
    await page.waitForTimeout(250);
    await page.locator(panel).evaluate(element => element.scrollTo(0, 0));
    assert.deepEqual(await spills(panel), [], `the Generators tab fits at ${name}`);
    assert.deepEqual(await page.locator(`${panel} .hint, ${panel} article`).evaluateAll(nodes => nodes.filter(node => node.scrollWidth > node.clientWidth + 1).map(node => node.id || node.textContent)), [], `no text is cut off at ${name}`);
    await shot(`generators-${name}`);
    await card.evaluate(element => element.scrollIntoView({block: "start"}));
    assert.deepEqual(await spills("#a-real-generator-card"), [], `the settings card fits at ${name}`);
    await shot(`settings-${name}`);
  }
  await page.setViewportSize({width: 1440, height: 900});
  await card.locator("[data-generator-setting=folder]").fill(path.join(os.tmpdir(), "nothing-here"));
  await card.locator("[data-generator-setting=folder]").press("Tab");
  await page.waitForFunction(() => /is not in/.test(document.querySelector("[data-generator-message]")?.textContent || ""));
  assert.equal((await readGeneratorSettings()).folder, release, "a wrong folder is not saved");
  await shot("settings-wrong-folder");
  await card.locator("[data-generator-open]").click();
  await page.waitForFunction(() => /is opening/.test(document.querySelector("[data-generator-message]")?.textContent || ""));
  assert.equal(started.at(-1)!.name, "a-real-generator");

  // Files that went missing show in the card and in the studio.
  rmSync(path.join(release, "models/trellis/dino_f16.gguf"));
  await card.locator("[data-generator-search]").click();
  await card.locator(".is-starting").waitFor();
  assert.match(await card.locator("[data-generator-message]").textContent() || "", /dino_f16\.gguf/);
  await shot("settings-missing");
  await page.keyboard.press("Escape");
  assert.match(await field("model3d").locator("[data-generation-engine-hint]").textContent() || "", /still needs its AI files/);
  await field("model3d").scrollIntoViewIfNeeded();
  await shot("model3d-missing");
  await page.waitForFunction(() => /^Generated /.test(document.getElementById("model3d-status")?.textContent || ""), null, {timeout: 90_000});
  await page.waitForTimeout(1500);
  await shot("model3d-done");
  await page.locator("#generate-model3d-button").click();
  await page.waitForFunction(() => /still needs dino_f16\.gguf/.test(document.getElementById("model3d-status")?.textContent || ""), null, {timeout: 20_000});
  await shot("model3d-error");

  // The light theme.
  await page.evaluate(() => (document.querySelector('[data-dashboard-theme-button="light"]') as HTMLElement).click());
  await page.waitForFunction(() => document.body.dataset.dashboardTheme === "light");
  await page.waitForTimeout(400);
  await shot("model3d-light");
  await openStudio("image-studio-card");
  await field("image").locator("select").selectOption("a-real-generator");
  await saved(settings => settings.imageEngine === "a-real-generator", "the picture engine");
  await page.waitForTimeout(400);
  await shot("image-light");
  await field("image").locator("[data-generation-engine-settings]").click();
  await page.waitForTimeout(400);
  await shot("settings-light");
  await page.locator('[data-settings-subtab="local-ai"]').click();
  await page.waitForTimeout(300);
  await shot("local-ai-light");
  assert.deepEqual(pageErrors, []);
} catch (error) {
  failure = error;
  await shot("failure").catch(() => {});
} finally {
  await browser.close();
  removeWork();
}
if (failure) {
  console.error(failure);
  process.exit(1);
}
console.log("A Real Generator dashboard check passed.");
process.exit(0);
