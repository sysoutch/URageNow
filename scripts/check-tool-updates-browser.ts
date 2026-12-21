// Clicks through the tool and app update notices in the real dashboard, with
// a fake GitHub: the rail dot, the Tools bar and its list, the per-tool
// choice for an edited tool, the result after the reload, a tool waiting for
// a newer app, and the "new URage Now" notice with Later.
// Set URAGE_UPDATE_SHOTS to a folder to keep screenshots of every state.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium, type Page } from "playwright";
import { catalogJson, type Files, html, startFakeGithub, writeFiles } from "./fakeToolCatalogGithub.ts";

const work = mkdtempSync(path.join(os.tmpdir(), "urage-tool-updates-browser-"));
const dataDir = path.join(work, "data");
const toolsDir = path.join(dataDir, "tools");
const shotsDir = process.env.URAGE_UPDATE_SHOTS?.trim() || "";
if (shotsDir) mkdirSync(shotsDir, { recursive: true });

const tools = [
  ["audio/beat-maker", "Beat Maker"],
  ["plan/kanban", "Kanban Board"],
  ["game/billards", "Billiards"],
  ["video/wave-animation", "Wave Animation"],
  ["art/background-remover", "Background Remover"],
  ["art/normalmap", "Normal Map Generator"],
  ["art/poker-chip-generator", "Poker Chip Generator"],
  ["dev/house-generator", "House Generator"],
  ["art/texture-map-painter", "Texture Map Painter"],
  ["plan/old-sketchpad", "Old Sketchpad"],
  ["game/snake", "Snake"]
] as const;

function catalog(version: number, keys: readonly string[], waiting: Record<string, string> = {}): Files {
  const files: Files = {
    "catalog.json": catalogJson(tools.filter(([key]) => keys.includes(key)).map(([key, title]) => ({ key, title, ...(waiting[key] ? { minAppVersion: waiting[key] } : {}) }))),
    "shared/tool.css": `body{margin:${version}px}`
  };
  for (const [key, title] of tools) {
    if (!keys.includes(key)) continue;
    files[`${key}/index.html`] = html(title, version);
    files[`${key}/README.md`] = `# ${title}\n\n${title} for URage tests.\n`;
    if (waiting[key]) files[`${key}/tool.json`] = JSON.stringify({ minAppVersion: waiting[key] });
  }
  return files;
}

const allKeys = tools.map(([key]) => key);
const v1 = catalog(1, allKeys.filter(key => key !== "game/snake"));
// Seven tools change, Snake is new, the old sketchpad leaves, and Beat Maker's
// new version needs URage Now 0.1.6.
const v2 = catalog(2, allKeys.filter(key => key !== "plan/old-sketchpad"), { "audio/beat-maker": "0.1.6" });
v2["game/billards/index.html"] = v1["game/billards/index.html"] ?? "";

const github = await startFakeGithub(work);
github.publish("stable", "browser-v2", v2);
writeFiles(toolsDir, v1);
writeFiles(toolsDir, { ".urage-tool-catalog.json": JSON.stringify({ source: "download", repository: "test/URageTools", installedAt: "2026-12-19T00:00:00.000Z" }) });
writeFiles(toolsDir, { "plan/kanban/index.html": "<!doctype html><title>Kanban Board</title><p>my own columns</p>" });
mkdirSync(path.join(dataDir, "tool-edit-backups", "plan__kanban", "2026-12-10"), { recursive: true });

Object.assign(process.env, {
  DASHBOARD_DATA_DIR: dataDir,
  URAGE_TOOLS_ROOT: toolsDir,
  URAGE_APP_VERSION: "0.1.5",
  URAGE_UPDATE_CHECK_DELAY_MS: "600000",
  URAGE_TOOL_UPDATE_CHECKS: "1",
  ...github.env
});

const { RuntimeState } = await import("@urage/server/runtime/runtimeState");
const { startDashboardServer } = await import("@urage/dashboard/server");
const dependencies = {
  port: 0,
  host: "127.0.0.1",
  runtimeState: new RuntimeState(),
  saveDashboardSettings: async () => {},
  setLlmConnectionSettings: () => {},
  getMessengerRuntimeSnapshot: () => ({ runtimes: [], events: [] }),
  controlMessengerRuntime: async () => {
    throw new Error("Messenger runtimes are not part of this check.");
  },
  getBotSnapshot: () => ({ id: null, tag: null, avatarUrl: null, guildCount: 0, startedAt: new Date().toISOString(), dashboardPort: 0 })
};
const server = startDashboardServer(dependencies as never);
const browser = await chromium.launch({ headless: true });

async function shot(page: Page, name: string): Promise<void> {
  if (shotsDir) await page.screenshot({ path: path.join(shotsDir, `${name}.png`) });
}

async function openTools(page: Page): Promise<void> {
  await page.locator(".server-rail .rail-tools-button:visible").first().click();
  await page.waitForSelector(".tools-view [data-tools-update-bar]:not([hidden])", { timeout: 15_000 });
}

let failure: unknown = null;
try {
  await server.ready;
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const post = (url: string) => fetch(`${base}${url}`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }).then(response => response.json());
  const check = await post("/api/tools/catalog/updates/check");
  assert.equal(check.error, null, String(check.error));
  assert.equal(check.available, true);
  const app = await post("/api/app/update/check");
  assert.equal(app.available, true);

  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(20_000);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(base, { waitUntil: "domcontentloaded" });

  // The rail dot and the app notice show everywhere.
  await page.waitForSelector(".server-rail .rail-tools-button.has-update .rail-update-dot", { timeout: 15_000 });
  await page.waitForSelector("#app-update-notice:not([hidden])", { timeout: 15_000 });
  assert.match(await page.locator("#app-update-notice").innerText(), /URage Now 0\.1\.6 is available/);
  await shot(page, "01-home-dot-and-app-notice");

  await openTools(page);
  const barText = await page.locator("[data-tools-update-bar]").innerText();
  assert.match(barText, /7 tools got better, 1 new tool, 1 tool leaves/);
  assert.match(barText, /Update tools/);
  await shot(page, "02-tools-bar");

  await page.locator("[data-tools-update-toggle]").click();
  await page.waitForSelector("[data-tools-update-list]:not([hidden]) .tools-update-chip");
  const listText = await page.locator("[data-tools-update-list]").innerText();
  for (const label of ["Updated", "New", "Leaving the catalog", "Waiting for a newer URage Now", "Snake", "Old Sketchpad", "Beat Maker"]) {
    assert.ok(listText.includes(label), `the list shows ${label}`);
  }
  await shot(page, "03-tools-bar-list");

  // Kanban was edited before tracking existed: the update asks about it.
  await page.locator("[data-tools-update-button]").click();
  await page.waitForSelector(".dashboard-popup-overlay .tool-update-choice", { timeout: 60_000 });
  assert.match(await page.locator(".dashboard-popup-overlay").innerText(), /Kanban Board/);
  assert.equal(await page.locator(".tool-update-choice [aria-checked='true']").innerText(), "Take the new one");
  await shot(page, "04-choice-popup");
  await page.locator(".tool-update-choice [data-tool-update-choice='keep']").click();
  assert.equal(await page.locator(".tool-update-choice [aria-checked='true']").innerText(), "Keep mine");
  await shot(page, "05-choice-keep");
  await page.locator(".dashboard-popup-overlay .dashboard-popup-confirm").click();

  // The page reloads and says what changed.
  await page.waitForSelector(".dashboard-popup-overlay .dashboard-popup-title:has-text('Tools are up to date')", { timeout: 60_000 });
  const summary = await page.locator(".dashboard-popup-overlay").innerText();
  assert.match(summary, /6 tools updated, 1 new tool, 1 tool removed, 1 changed tool kept as it was/);
  assert.match(summary, /1 tool waits for a newer URage Now/);
  assert.ok(await page.evaluate(() => document.body.classList.contains("view-tools-active")), "the reload returns to the Tools view");
  await shot(page, "06-summary");
  await page.locator(".dashboard-popup-overlay .dashboard-popup-confirm").click();

  assert.equal(readFileSync(path.join(toolsDir, "plan/kanban/index.html"), "utf8").includes("my own columns"), true, "Keep mine kept the edit");
  assert.ok(!existsSync(path.join(toolsDir, "plan/old-sketchpad")), "the tool that left is gone");
  assert.ok(existsSync(path.join(toolsDir, "game/snake/index.html")), "the new tool is installed");
  assert.ok(readFileSync(path.join(toolsDir, "audio/beat-maker/index.html"), "utf8").includes("v1"), "Beat Maker keeps its working version");

  // Only the tool that waits for 0.1.6 is left: no dot, a hint with the app link.
  await page.waitForFunction(() => {
    const bar = document.querySelector("[data-tools-update-bar]");
    return bar && !bar.hasAttribute("hidden") && bar.classList.contains("is-waiting-only");
  }, undefined, { timeout: 20_000 });
  await openTools(page);
  assert.equal(await page.locator(".server-rail .rail-tools-button .rail-update-dot").count(), 0);
  const waitingText = await page.locator("[data-tools-update-bar]").innerText();
  assert.match(waitingText, /Beat Maker has an update for a newer URage Now/);
  assert.match(waitingText, /Get URage Now 0\.1\.6/);
  assert.equal(await page.locator("[data-tools-update-button]").isVisible(), false);
  await shot(page, "07-waiting-for-app");

  // "Later" hides the app notice until the next version.
  await page.locator("[data-app-update-later]").click();
  assert.equal(await page.locator("#app-update-notice").isVisible(), false);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  assert.equal(await page.locator("#app-update-notice").isVisible(), false, "Later survives a reload");

  // Narrow and light versions of the same states.
  await page.evaluate(() => window.localStorage.removeItem("urage.appUpdateDismissedVersion"));
  for (const [width, height] of [[1280, 800], [430, 860]] as const) {
    await page.setViewportSize({ width, height });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector("#app-update-notice:not([hidden])", { timeout: 15_000 });
    await shot(page, `08-app-notice-${width}`);
    await page.locator("[data-app-update-later]").click();
    await openTools(page).catch(() => undefined);
    await shot(page, `09-waiting-${width}`);
    await page.evaluate(() => window.localStorage.removeItem("urage.appUpdateDismissedVersion"));
  }
  // Light theme: the bar with its list and the app notice.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.reload({ waitUntil: "domcontentloaded" });
  // The same button the theme picker uses.
  await page.evaluate(() => (document.querySelector('[data-dashboard-theme-button="light"]') as HTMLElement | null)?.click());
  await page.waitForFunction(() => document.body.getAttribute("data-dashboard-theme") === "light");
  await openTools(page);
  await page.waitForSelector("#app-update-notice:not([hidden])", { timeout: 15_000 });
  await shot(page, "10-light-waiting-and-notice");
  assert.deepEqual(errors, [], errors.join("\n"));
  console.log("Tool update browser check passed.");
} catch (error) {
  failure = error;
} finally {
  await browser.close();
  await server.close();
  await github.close();
  rmSync(work, { recursive: true, force: true });
}
if (failure) {
  console.error(failure);
  process.exit(1);
}
process.exit(0);
