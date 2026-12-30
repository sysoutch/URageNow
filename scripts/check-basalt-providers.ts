// Basalt and Basalt Ampere as LLM providers, against fake servers and the
// real dashboard: model lists, one shared address, Strata on the same port,
// chat, load and unload, finding the program and its config file, and the
// settings screens in a browser.
// Set URAGE_BASALT_SHOTS to a folder to keep screenshots. Set
// URAGE_LIVE_BASALT to a real server's base URL to also send it one chat.
import assert from "node:assert/strict";
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "node:fs";
import http from "node:http";
import type {AddressInfo} from "node:net";
import os from "node:os";
import path from "node:path";
import {chromium, type Page} from "playwright";

const work = mkdtempSync(path.join(os.tmpdir(), "urage-basalt-"));
const shotsDir = process.env.URAGE_BASALT_SHOTS?.trim() || "";
if (shotsDir) mkdirSync(shotsDir, {recursive: true});
process.env.DASHBOARD_DATA_DIR = path.join(work, "data");
process.env.OLLAMA_URL = "http://127.0.0.1:9";
process.env.OPENAI_COMPATIBLE_BASE_URL = "http://127.0.0.1:9/v1";

type Fake = {url: string; calls: Array<{path: string; body: Record<string, unknown>}>; close: () => void};
async function startFake(owner: "basalt" | "strata", model: string, gpu = "NVIDIA GeForce RTX 3090"): Promise<Fake> {
  const calls: Fake["calls"] = [];
  const server = http.createServer((request, response) => {
    let text = "";
    request.on("data", chunk => text += chunk);
    request.on("end", () => {
      const send = (status: number, body: unknown) => {
        response.writeHead(status, {"content-type": "application/json"});
        response.end(JSON.stringify(body));
      };
      const route = request.url || "";
      const body = text ? JSON.parse(text) : {};
      if (request.method === "POST") calls.push({path: route, body});
      if (route === "/v1/models") return send(200, {data: [{id: model, owned_by: owner}]});
      if (route === "/v1/chat/completions") return send(200, {choices: [{message: {role: "assistant", content: `hello from ${model}`}}]});
      if (owner === "basalt" && route === "/health") return send(200, {status: "ok", service: "basalt", loaded: true});
      if (owner === "basalt" && route === "/v1/status") return send(200, {service: "basalt", machine: {gpu: {name: gpu}}});
      if (owner === "basalt" && route === "/v1/unload") return body.model === model ? send(200, {status: "unloaded"}) : send(404, {error: {message: "model not found"}});
      if (owner === "basalt" && route === "/v1/load") return send(200, {status: "loaded"});
      return send(404, {error: {message: "not found"}});
    });
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  return {url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, calls, close: () => server.close()};
}

const basalt = await startFake("basalt", "qwen-50", "NVIDIA GeForce RTX 5090");
const ampere = await startFake("basalt", "qwen-30");
const strata = await startFake("strata", "gemma");
const nothing = "http://127.0.0.1:9/v1";

const llm = await import("@urage/server/services/llm/ollama");
const {isBlackwellGpuName, isBasaltServerRunning} = await import("@urage/server/services/llm/basalt");
const manager = await import("@urage/dashboard/server/localModelServers/localModelServerManager");
const {RuntimeState} = await import("@urage/server/runtime/runtimeState");
const {startDashboardServer} = await import("@urage/dashboard/server");

type Connection = Parameters<typeof llm.setLlmConnectionSettings>[0];
const connect = (input: Connection) => llm.setLlmConnectionSettings({llmProvider: "ollama", strataBaseUrl: nothing, basaltBaseUrl: nothing, basaltAmpereBaseUrl: nothing, ...input});
const listed = async () => (await llm.listOllamaModels()).available;

for (const name of ["NVIDIA GeForce RTX 5090", "NVIDIA RTX PRO 6000 Blackwell"]) assert.ok(isBlackwellGpuName(name), name);
for (const name of ["NVIDIA GeForce RTX 3090", "NVIDIA RTX A5000", "NVIDIA GeForce RTX 4090", "NVIDIA RTX 5000 Ada Generation", ""]) assert.ok(!isBlackwellGpuName(name), name);

// Three servers at three addresses.
connect({strataBaseUrl: strata.url, basaltBaseUrl: basalt.url, basaltAmpereBaseUrl: ampere.url});
assert.deepEqual(await listed(), ["strata::gemma", "basalt::qwen-50", "basaltampere::qwen-30"]);

// All three at their shared default port: only the server that runs is listed, once.
connect({strataBaseUrl: ampere.url, basaltBaseUrl: ampere.url, basaltAmpereBaseUrl: ampere.url.replace("127.0.0.1", "localhost")});
assert.deepEqual(await listed(), ["basaltampere::qwen-30"], "an RTX 30 card means Basalt Ampere");
assert.equal(await isBasaltServerRunning("basaltampere"), true);
assert.equal(await isBasaltServerRunning("basalt"), false);
assert.equal((await manager.getLocalModelServerStatus("strata")).reachable, false, "Basalt does not pass for Strata");
connect({strataBaseUrl: basalt.url, basaltBaseUrl: basalt.url, basaltAmpereBaseUrl: basalt.url});
assert.deepEqual(await listed(), ["basalt::qwen-50"], "an RTX 50 card means Basalt");
connect({llmProvider: "basaltampere", basaltBaseUrl: basalt.url, basaltAmpereBaseUrl: basalt.url});
assert.deepEqual(await listed(), ["basaltampere::qwen-50"], "the selected provider wins");
connect({strataBaseUrl: strata.url, basaltBaseUrl: strata.url, basaltAmpereBaseUrl: strata.url});
assert.deepEqual(await listed(), ["strata::gemma"]);
assert.equal((await manager.getLocalModelServerStatus("strata")).reachable, true);

// Chat, also with "LM Studio reasoning" off, which uses an LM Studio-only route.
connect({strataBaseUrl: strata.url, basaltBaseUrl: basalt.url, basaltAmpereBaseUrl: ampere.url, lmStudioTextModelReasoningEnabled: false});
for (const [textModel, answer] of [["basalt::qwen-50", "qwen-50"], ["basaltampere::qwen-30", "qwen-30"], ["strata::gemma", "gemma"]] as const) {
  llm.setActiveOllamaModels({textModel, visionModel: textModel});
  assert.equal(await llm.askOllama("hi"), `hello from ${answer}`);
}
llm.setLlmConnectionSettings({lmStudioTextModelReasoningEnabled: true});

// Unload frees the graphics card, load brings the model back.
llm.setActiveOllamaModels({textModel: "basaltampere::qwen-30", visionModel: "basaltampere::qwen-30"});
assert.deepEqual((await llm.ejectActiveOllamaModels()).unloaded, [{provider: "basaltampere", model: "qwen-30"}]);
assert.deepEqual((await llm.loadActiveOllamaModels()).loaded, [{provider: "basaltampere", model: "qwen-30"}]);
assert.deepEqual(ampere.calls.slice(-2), [{path: "/v1/unload", body: {model: "qwen-30"}}, {path: "/v1/load", body: {model: "qwen-30"}}]);
llm.setActiveOllamaModels({textModel: "basaltampere::gone", visionModel: "basaltampere::gone"});
assert.match((await llm.ejectActiveOllamaModels()).failed[0]?.error || "", /Basalt Ampere could not unload "gone": model not found/);

// Choosing a program fills in the config file next to it.
const folder = path.join(work, "my basalt");
mkdirSync(path.join(folder, "bin"), {recursive: true});
mkdirSync(path.join(folder, "models"));
const program = path.join(folder, "bin", "basalt.exe");
const config = path.join(folder, "models", "qwen.json");
writeFileSync(program, "");
writeFileSync(path.join(folder, "models", "qwen.totals.json"), "{}");
writeFileSync(config, JSON.stringify({version: 2, models: [{model: "qwen.basalt"}]}));
const before = await manager.getLocalModelServerStatus("basalt");
const saved = await manager.saveLocalModelServer("basalt", {command: program, args: before.args});
assert.equal(saved.args, `serve --config "${config}"`);
assert.equal((await manager.saveLocalModelServer("basalt", {args: "serve --config mine.json"})).args, "serve --config mine.json", "typed arguments stay");

// Starting on a port another server holds says so instead of opening a window that fails.
connect({basaltBaseUrl: strata.url});
await assert.rejects(manager.startLocalModelServer("basalt"), /Another server already uses port \d+/);

// The settings screens.
llm.setActiveOllamaModels({textModel: "basaltampere::qwen-30", visionModel: "basaltampere::qwen-30"});
connect({strataBaseUrl: strata.url, basaltBaseUrl: basalt.url, basaltAmpereBaseUrl: ampere.url});
const runtimeState = new RuntimeState();
runtimeState.updateLlmConnectionSettings({llmProvider: "ollama", strataBaseUrl: strata.url, basaltBaseUrl: basalt.url, basaltAmpereBaseUrl: ampere.url});
const server = startDashboardServer({
  port: 0,
  host: "127.0.0.1",
  runtimeState,
  saveDashboardSettings: async () => {},
  setLlmConnectionSettings: llm.setLlmConnectionSettings,
  listOllamaModels: llm.listOllamaModels,
  getMessengerRuntimeSnapshot: () => ({runtimes: [], events: []}),
  controlMessengerRuntime: async () => {
    throw new Error("Messenger runtimes are not part of this check.");
  },
  getBotSnapshot: () => ({id: null, tag: null, avatarUrl: null, guildCount: 0, startedAt: new Date().toISOString(), dashboardPort: 0})
} as never);
const browser = await chromium.launch({headless: true});
const shot = async (page: Page, name: string) => {
  if (shotsDir) await page.screenshot({path: path.join(shotsDir, `${name}.png`)});
};
let failure: unknown = null;
try {
  await server.ready;
  const address = server.address();
  assert.ok(address);
  const page = await browser.newPage({viewport: {width: 1440, height: 900}});
  await page.goto(`http://${address.address}:${address.port}`, {waitUntil: "domcontentloaded"});
  await page.locator("#rail-settings-button").click();
  await page.locator('[data-settings-tab="setup"]').click();
  await page.locator('[data-settings-subtab="local-ai"]').click();
  for (const [id, label] of [["basalt", "Basalt"], ["basaltampere", "Basalt Ampere"]] as const) {
    const card = page.locator(`[data-local-server="${id}"]`);
    await card.locator(".is-running").waitFor({timeout: 15_000});
    assert.equal(await card.locator("h4").textContent(), label);
    assert.equal(await card.locator("[data-local-server-start]").isDisabled(), true);
  }
  for (const [name, width, height] of [["2560", 2560, 1300], ["1440", 1440, 900], ["1280", 1280, 800], ["430", 430, 900]] as const) {
    await page.setViewportSize({width, height});
    const card = page.locator('[data-local-server="basaltampere"]');
    await card.scrollIntoViewIfNeeded();
    const spill = await card.evaluate(element => [...element.querySelectorAll("*")].some(child => child.getBoundingClientRect().right > element.getBoundingClientRect().right + 1));
    assert.equal(spill, false, `the Basalt Ampere card fits at ${width}`);
    await shot(page, `local-ai-${name}`);
  }
  await page.setViewportSize({width: 1440, height: 900});
  await page.keyboard.press("Escape");

  const openPanel = async (panel: string) => {
    await page.evaluate(name => {
      const button = [...document.querySelectorAll<HTMLElement>("[data-workflow-settings-open]")].find(entry => (entry.dataset.workflowSettingsOpen || "").split(/\s+/).includes(name));
      if (!button) throw new Error(`No button opens ${name}`);
      button.click();
    }, panel);
    await page.waitForTimeout(400);
  };
  const mainPanel = await page.locator("#llm-provider-select").evaluate(node => node.closest("[data-workflow-settings-panel]")?.getAttribute("data-workflow-settings-panel") || "");
  for (const [panel, select, field] of [[mainPanel, "#llm-provider-select", true], ["image-llm", "#image-llm-provider-select", false], ["model3d-llm", "#model3d-llm-provider-select", false]] as const) {
    await openPanel(panel);
    for (const id of ["basalt", "basaltampere"]) {
      await page.locator(select).selectOption(id);
      const shown = await page.locator(`[data-workflow-settings-panel="${panel}"] [data-llm-providers]:visible`).evaluateAll(nodes => nodes.map(node => node.getAttribute("data-llm-providers")));
      assert.deepEqual(shown, [id], `${panel} shows only the ${id} field`);
      await page.locator(select).scrollIntoViewIfNeeded();
      await shot(page, `${panel}-${id}`);
    }
    if (field) {
      await page.locator("#save-llm-connection-settings-button").click();
      await page.waitForFunction(() => /^Saved/.test(document.getElementById("llm-connection-settings-status")?.textContent || ""));
      assert.equal(runtimeState.getGlobalDashboardSettings().llmProvider, "basaltampere");
      assert.equal(runtimeState.getGlobalDashboardSettings().basaltAmpereBaseUrl, ampere.url);
      await page.locator("#refresh-ollama-models-button").click();
      await page.waitForFunction(() => document.querySelector("#ollama-text-model-select option[value='basaltampere::qwen-30']"));
      const groups = await page.locator("#ollama-text-model-select optgroup").evaluateAll(nodes => nodes.map(node => (node as HTMLOptGroupElement).label));
      assert.deepEqual(groups.filter(label => /Strata|Basalt/.test(label)), ["Strata", "Basalt", "Basalt Ampere"]);
      await shot(page, "models-refreshed");
    }
    if (!field) {
      const prefix = panel === "image-llm" ? "image" : "model3d";
      await page.locator(`#save-${prefix}-llm-connection-settings-button`).click();
      await page.waitForFunction(id => /^Saved/.test(document.getElementById(id)?.textContent || ""), `${prefix}-llm-connection-settings-status`);
      const settings = runtimeState.getGlobalDashboardSettings();
      assert.equal(prefix === "image" ? settings.imageLlmProvider : settings.model3dLlmProvider, "basaltampere");
      await page.locator(`[data-workflow-settings-panel="${panel}"] [data-llm-providers="basaltampere"]`).scrollIntoViewIfNeeded();
      await shot(page, `${panel}-saved`);
    }
    await page.keyboard.press("Escape");
  }
} catch (error) {
  failure = error;
} finally {
  await browser.close();
  for (const fake of [basalt, ampere, strata]) fake.close();
  rmSync(work, {recursive: true, force: true});
}

if (failure) {
  console.error(failure);
  process.exit(1);
}

const live = process.env.URAGE_LIVE_BASALT?.trim();
if (live) {
  connect({strataBaseUrl: live, basaltBaseUrl: live, basaltAmpereBaseUrl: live});
  const models = await listed();
  console.log("Live models:", models.join(", "));
  assert.equal(models.length, 1);
  llm.setActiveOllamaModels({textModel: models[0], visionModel: models[0]});
  const started = Date.now();
  console.log("Live answer:", (await llm.askOllama("Reply with only the word ready.")).trim(), `(${Date.now() - started} ms)`);
  let pieces = 0;
  const streamed = await llm.askOllamaDetailedStream("Count from 1 to 5, digits only.", {onResponseDelta: () => pieces += 1} as never);
  console.log("Live stream:", JSON.stringify(streamed.response), `in ${pieces} pieces`);
}
console.log("Basalt provider check passed.");
process.exit(0);
