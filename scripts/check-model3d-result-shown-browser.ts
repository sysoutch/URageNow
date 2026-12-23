// A finished 3D action that adds a version to the selected model (Albedo
// relief, Low poly) must show that version: in the version buttons, in Recent
// 3D models and in the viewer, also on a second run. If the user picked
// another model meanwhile, their selection stays. Set URAGE_MODEL3D_SHOTS to keep screenshots.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { chromium, type Page } from "playwright";
import type { DashboardDependencies } from "@urage/shared/dashboard/types";
import { RuntimeState } from "@urage/server/runtime/runtimeState";
import { startDashboardServer } from "@urage/dashboard/server";

const shotsDir = process.env.URAGE_MODEL3D_SHOTS?.trim() || "";
if (shotsDir) mkdirSync(shotsDir, { recursive: true });

/** A small valid GLB: a fan of `triangles` triangles, so versions differ in face count. */
function glb(triangles: number): Buffer {
  const positions: number[] = [];
  for (let index = 0; index < triangles; index += 1) {
    const from = (index / triangles) * Math.PI * 2;
    const to = ((index + 1) / triangles) * Math.PI * 2;
    positions.push(0, 1, 0, Math.cos(from), 0, Math.sin(from), Math.cos(to), 0, Math.sin(to));
  }
  const bin = Buffer.from(new Float32Array(positions).buffer);
  let json = JSON.stringify({
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    materials: [{ doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [1, 0.42, 0.2, 1] } }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [{ buffer: 0, byteLength: bin.length }],
    accessors: [{ bufferView: 0, componentType: 5126, count: triangles * 3, type: "VEC3", min: [-1, 0, -1], max: [1, 1, 1] }]
  });
  json += " ".repeat((4 - (json.length % 4)) % 4);
  const header = Buffer.alloc(20);
  header.write("glTF", 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + json.length + bin.length, 8);
  header.writeUInt32LE(json.length, 12);
  header.write("JSON", 16);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(bin.length, 0);
  binHeader.write("BIN\0", 4);
  return Buffer.concat([header, Buffer.from(json), binHeader, bin]);
}

type Model = Record<string, unknown> & { id: string; modelFileName: string };
const files = new Map<string, Buffer>([["castle.glb", glb(8)], ["barrel.glb", glb(5)]]);
const models: Model[] = [
  { id: "castle", createdAt: "2026-12-23T10:00:00.000Z", prompt: "", modelFileName: "castle.glb", multiViewFileNames: [], lodArtifacts: [] },
  { id: "barrel", createdAt: "2026-12-23T09:00:00.000Z", prompt: "", modelFileName: "barrel.glb", multiViewFileNames: [], lodArtifacts: [] }
];
let albedoRuns = 0;
let holdAlbedo: Promise<void> | null = null;
const castle = models[0]!;

const server = startDashboardServer({
  port: 0,
  host: "127.0.0.1",
  runtimeState: new RuntimeState(),
  saveDashboardSettings: async () => {},
  setLlmConnectionSettings: () => {},
  getMessengerRuntimeSnapshot: () => ({ runtimes: [], events: [] }),
  controlMessengerRuntime: async () => { throw new Error("Messenger runtimes are not part of this check."); },
  getBotSnapshot: () => ({ id: null, tag: null, avatarUrl: null, guildCount: 0, startedAt: new Date().toISOString(), dashboardPort: 0 })
} as unknown as DashboardDependencies);
const browser = await chromium.launch({ headless: true });

async function openStudio(page: Page, base: string): Promise<void> {
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => Boolean(document.querySelector('[data-ai-scroll-target="model3d-studio-card"]')));
  await page.evaluate(() => document.querySelector<HTMLElement>('[data-ai-scroll-target="model3d-studio-card"]')?.click());
  await page.locator("#model3d-studio-card").waitFor({ state: "visible" });
  await page.waitForSelector('#model3d-history-list [data-model-id="castle"]', { state: "attached" });
}

const click = (page: Page, selector: string) => page.evaluate(target => {
  const node = document.querySelector<HTMLElement>(target);
  if (!node) throw new Error(`Missing ${target}`);
  node.click();
}, selector);

const viewerStatus = (page: Page, text: string) => page.waitForFunction(
  expected => (document.getElementById("model3d-threejs-status")?.textContent || "").includes(expected), text, { timeout: 8_000 }
).catch(async () => {
  throw new Error(`The viewer should say "${text}" but says "${await page.locator("#model3d-threejs-status").textContent()}"`);
});

const activeVariant = (page: Page) => page.evaluate(() => document.querySelector('[id^="model3d-three-variant-"].active')?.id.replace("model3d-three-variant-", "") || "");

async function shot(page: Page, name: string): Promise<void> {
  if (shotsDir) await page.screenshot({ path: path.join(shotsDir, `${name}.png`) });
}

let failure: unknown = null;
try {
  await server.ready;
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(15_000);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(String(error.stack || error.message || error)));
  const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  await page.route("**/api/model3d-history*", route => route.fulfill(json(models)));
  await page.route("**/api/model3d-inspect*", route => route.fulfill({ status: 500, contentType: "application/json", body: '{"error":"no Blender here"}' }));
  await page.route("**/api/model3d-file*", route => {
    const name = new URL(route.request().url()).searchParams.get("file") || "";
    const body = files.get(name);
    if (!body) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ status: 200, contentType: "model/gltf-binary", body });
  });
  await page.route("**/api/model3d-albedo-to-geometry", async route => {
    albedoRuns += 1;
    if (holdAlbedo) await holdAlbedo;
    // Like the server: every run gets its own file name and the old file goes.
    files.delete(String(castle.albedoGeometryModelFileName || ""));
    const name = `castle_geometry_from_albedo${albedoRuns > 1 ? `_${albedoRuns}` : ""}.glb`;
    files.set(name, glb(20 * albedoRuns));
    castle.albedoGeometryModelFileName = name;
    await route.fulfill(json(castle));
  });
  await page.route("**/api/model3d-lowpoly-generate", async route => {
    files.set("castle_lowpoly.glb", glb(4));
    castle.lowPolyModelFileName = "castle_lowpoly.glb";
    await route.fulfill(json({ generated: castle, targetFaceCount: 100 }));
  });

  await openStudio(page, `http://127.0.0.1:${address.port}`);
  await click(page, '#model3d-history-list [data-model-id="castle"] .channel-row');
  await viewerStatus(page, "castle.glb (merged)");

  const runAlbedo = async () => {
    await click(page, "#model3d-albedo-to-geometry-button");
    await page.locator("#model3d-quick-action-modal:not(.hidden)").waitFor();
    await click(page, "#model3d-quick-action-run-button");
  };
  const finished = () => page.waitForFunction(() => document.getElementById("model3d-quick-action-modal")?.classList.contains("hidden"));

  // First run: the new version appears and is the one on screen.
  await shot(page, "01-before");
  await runAlbedo();
  await finished();
  await viewerStatus(page, "castle_geometry_from_albedo.glb (geometry from albedo)");
  assert.equal(await activeVariant(page), "albedo");
  assert.equal(await page.locator('#model3d-history-list [data-model-id="castle"][data-model-variant-key="albedo"]').count(), 1, "Recent 3D models lists the new version");
  assert.match(await page.locator("#model3d-bottom-queue-list").innerText(), /No active 3D model jobs/, "A finished job leaves the queue");
  await shot(page, "02-albedo-shown");

  // Second run, started from the version on screen.
  await runAlbedo();
  await finished();
  await viewerStatus(page, "castle_geometry_from_albedo_2.glb (geometry from albedo)");

  // The user moves on while it runs: their model stays selected.
  let release = () => {};
  holdAlbedo = new Promise(resolve => { release = resolve; });
  await runAlbedo();
  await click(page, '#model3d-history-list [data-model-id="barrel"] .channel-row');
  await viewerStatus(page, "barrel.glb (merged)");
  release();
  await finished();
  await viewerStatus(page, "barrel.glb (merged)");
  holdAlbedo = null;

  // Low poly behaves the same.
  await click(page, '#model3d-history-list [data-model-id="castle"][data-model-variant-key="current"] .channel-row');
  await viewerStatus(page, "castle.glb (merged)");
  const runLowPoly = async () => {
    await click(page, "#model3d-create-lowpoly-button");
    await click(page, ".model3d-lowpoly-configuration-submit");
  };
  await runLowPoly();
  await viewerStatus(page, "castle_lowpoly.glb (low poly)");
  assert.equal(await activeVariant(page), "lowpoly");
  await shot(page, "03-lowpoly-shown");
  // Ollama is not part of this check.
  const unexpected = errors.filter(error => !error.includes("loadOllamaModels"));
  assert.deepEqual(unexpected, [], unexpected.join("\n"));
  console.log("3D action results are shown in the studio.");
} catch (error) {
  failure = error;
  console.error(error);
} finally {
  await browser.close();
  await server.close();
}
process.exit(failure ? 1 : 0);
