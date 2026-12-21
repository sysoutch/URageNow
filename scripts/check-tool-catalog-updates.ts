// Runs the tool catalog update flow against a fake GitHub on this machine:
// the update check, edited tools, removed tools, tools that need a newer app,
// shared files, user-made tools, the "stable" branch and the app update check.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { catalogJson, type Files, html, startFakeGithub, writeFiles } from "./fakeToolCatalogGithub.ts";

const work = mkdtempSync(path.join(os.tmpdir(), "urage-tool-updates-"));
const dataDir = path.join(work, "data");
const toolsDir = path.join(dataDir, "tools");
const REPO = "test/URageTools";

const v1: Files = {
  "catalog.json": catalogJson([{ key: "art/alpha", title: "Alpha" }, { key: "art/beta", title: "Beta" }, { key: "game/gamma", title: "Gamma" }]),
  "shared/x.css": "body{color:red}",
  "shared/old.css": "a{}",
  "art/alpha/index.html": html("alpha", 1),
  "art/alpha/script.js": "console.log(1)",
  "art/beta/index.html": html("beta", 1),
  "game/gamma/index.html": html("gamma", 1),
  "game/gamma/tool.json": "{}"
};
const v2: Files = {
  "catalog.json": catalogJson([{ key: "art/alpha", title: "Alpha" }, { key: "game/gamma", title: "Gamma", minAppVersion: "9.9.9" }, { key: "art/delta", title: "Delta" }]),
  "shared/x.css": "body{color:blue}",
  ".github/workflows/x.yml": "on: push",
  "art/alpha/index.html": html("alpha", 2),
  "game/gamma/index.html": html("gamma", 2),
  "game/gamma/tool.json": JSON.stringify({ minAppVersion: "9.9.9" }),
  "art/delta/index.html": html("delta", 1)
};
const v3: Files = { ...v2, "art/delta/index.html": html("delta", 2) };
const v4: Files = { ...v2, "art/delta/index.html": html("delta", 3) };

const github = await startFakeGithub(work, REPO);
const publish = github.publish;

Object.assign(process.env, {
  DASHBOARD_DATA_DIR: dataDir,
  URAGE_TOOLS_ROOT: toolsDir,
  URAGE_APP_VERSION: "0.1.5",
  ...github.env
});

const manager = await import("../dashboard/src/server/resourceHub/toolCatalogDownloadManager.ts");
const appUpdates = await import("../dashboard/src/server/appUpdateCheck.ts");

const read = (file: string) => readFileSync(path.join(toolsDir, file), "utf8");
const exists = (file: string) => existsSync(path.join(toolsDir, file));
const record = () => JSON.parse(read(".urage-tool-catalog.json"));

async function waitForJob() {
  for (;;) {
    const status = await manager.getToolCatalogStatus();
    if (!status.busy) return status;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
}

try {
  // 0.1.4 state: v1 installed by "Get Tools", which kept no file list. The user
  // edited Alpha with the tool editor (a backup exists) and made a tool of their own.
  const c1 = publish("main", "c1", v1);
  writeFiles(toolsDir, v1);
  writeFileSync(path.join(toolsDir, "art/alpha/script.js"), "console.log('my edit')");
  mkdirSync(path.join(dataDir, "tool-edit-backups", "art__alpha", "2026-12-01"), { recursive: true });
  mkdirSync(path.join(toolsDir, "art/mine"), { recursive: true });
  writeFileSync(path.join(toolsDir, "art/mine/index.html"), html("mine", 1));
  writeFileSync(path.join(toolsDir, ".urage-tool-catalog.json"), JSON.stringify({ source: "download", repository: REPO, installedAt: "2026-12-19T00:00:00.000Z" }));
  assert.ok(c1);

  // The catalogue moves on; the app follows "stable" once it exists.
  publish("main", "c2-main-only", v1);
  const c2 = publish("stable", "c2", v2);

  let check = await manager.checkForToolUpdates();
  assert.equal(check.error, null, String(check.error));
  assert.equal(check.branch, "stable");
  assert.equal(check.commit, c2);
  assert.equal(check.available, true);
  assert.equal(check.sharedChanged, true);
  const kinds = Object.fromEntries(check.items.map(item => [item.toolKey, item.kind]));
  assert.deepEqual(kinds, { "art/alpha": "updated", "art/beta": "removed", "art/delta": "new", "game/gamma": "updated" });
  assert.equal(check.items.find(item => item.toolKey === "game/gamma")?.needsAppVersion, "9.9.9");
  assert.equal(check.items.find(item => item.toolKey === "art/delta")?.title, "Delta");
  assert.ok(!check.items.some(item => item.toolKey === "art/mine"), "a user-made tool is never an update");
  console.log("ok  check finds updated, new, removed and too-new tools on the stable branch");

  // Update: Alpha was edited before tracking existed, so it is asked about.
  await manager.startToolCatalogDownload();
  let status = await waitForJob();
  assert.equal(status.phase, "awaiting-decisions", status.error ?? "");
  assert.deepEqual(status.decisions.map(decision => [decision.toolId, decision.reason]), [["art__alpha", "edited"]]);
  console.log("ok  a tool edited before 0.1.5 is asked about (editor backup)");

  // Cancelling leaves everything as it was.
  status = await manager.cancelToolCatalogUpdate();
  assert.equal(status.phase, "idle");
  assert.equal(read("art/alpha/index.html"), html("alpha", 1));
  console.log("ok  cancel changes nothing");

  await manager.startToolCatalogDownload();
  status = await waitForJob();
  assert.equal(status.phase, "awaiting-decisions");
  await manager.applyToolCatalogDecisions({ art__alpha: "replace" });
  status = await waitForJob();
  assert.equal(status.phase, "done", status.error ?? "");
  assert.equal(read("art/alpha/index.html"), html("alpha", 2));
  assert.ok(!exists("art/alpha/script.js"), "files the new version dropped are gone");
  const backup = status.lastSummary?.backupFolder ?? "";
  assert.equal(readFileSync(path.join(backup, "art/alpha/script.js"), "utf8"), "console.log('my edit')", "the edited version is backed up");
  assert.ok(!exists("art/beta"), "a tool that left the catalogue is removed");
  assert.equal(read("game/gamma/index.html"), html("gamma", 1), "a tool that needs a newer app keeps its working version");
  assert.equal(read("art/delta/index.html"), html("delta", 1));
  assert.equal(read("art/mine/index.html"), html("mine", 1), "user-made tools are untouched");
  assert.equal(read("shared/x.css"), "body{color:blue}");
  assert.ok(exists("shared/old.css"), "without a file list, shared files are only added, never deleted");
  assert.ok(!exists(".github"), "repository folders are not installed");
  assert.deepEqual(status.lastSummary && { ...status.lastSummary, backupFolder: null }, { updated: 1, added: 1, removed: 1, kept: 0, waitingForApp: 1, backupFolder: null });
  assert.equal(record().commit, c2);
  assert.deepEqual(record().waitingForApp, { "game/gamma": "9.9.9" });
  console.log("ok  update replaces, backs up, removes, adds, holds back the too-new tool and keeps user tools");

  check = await manager.checkForToolUpdates();
  assert.equal(check.available, false);
  assert.deepEqual(check.items.map(item => [item.toolKey, item.needsAppVersion]), [["game/gamma", "9.9.9"]]);
  console.log("ok  after the update only the tool waiting for a newer app is listed");

  // From now on edits are recognised by the file list. The user edits Delta.
  writeFileSync(path.join(toolsDir, "art/delta/index.html"), "my delta");
  check = await manager.checkForToolUpdates();
  assert.ok(!check.items.some(item => item.toolKey === "art/delta"), "an edit alone is not an update");
  publish("stable", "c3", v3);
  await manager.startToolCatalogDownload();
  status = await waitForJob();
  assert.deepEqual(status.decisions.map(decision => decision.toolId), ["art__delta"]);
  await manager.applyToolCatalogDecisions({ art__delta: "keep" });
  status = await waitForJob();
  assert.equal(status.phase, "done", status.error ?? "");
  assert.equal(read("art/delta/index.html"), "my delta", "keep mine keeps the edit");
  assert.equal(status.lastSummary?.kept, 1);
  check = await manager.checkForToolUpdates();
  assert.ok(!check.items.some(item => item.toolKey === "art/delta"), "a version turned down is not offered again");
  console.log("ok  keep mine holds the edit and is not asked again for the same version");

  publish("stable", "c4", v4);
  check = await manager.checkForToolUpdates();
  assert.ok(check.items.some(item => item.toolKey === "art/delta" && item.kind === "updated"), "a newer version is offered again");
  await manager.startToolCatalogDownload();
  status = await waitForJob();
  assert.deepEqual(status.decisions.map(decision => decision.toolId), ["art__delta"], "still edited, so asked again");
  await manager.applyToolCatalogDecisions({});
  status = await waitForJob();
  assert.equal(read("art/delta/index.html"), html("delta", 3), "the default is to take the new one");
  assert.equal(readFileSync(path.join(status.lastSummary?.backupFolder ?? "", "art/delta/index.html"), "utf8"), "my delta");
  console.log("ok  a newer upstream version is offered again; the default takes it and backs up the edit");

  // A shared file the catalogue drops is deleted now that a file list exists.
  publish("stable", "c5", Object.fromEntries(Object.entries(v4).filter(([file]) => file !== "shared/x.css")));
  writeFileSync(path.join(toolsDir, "shared/old.css"), "a{}");
  await manager.startToolCatalogDownload();
  status = await waitForJob();
  assert.equal(status.phase, "done", status.error ?? "");
  assert.ok(!exists("shared/x.css"), "a dropped shared file is removed");
  console.log("ok  shared files the catalogue dropped are removed");

  // The app itself.
  let app = await appUpdates.checkForAppUpdate();
  assert.equal(app.currentVersion, "0.1.5");
  assert.equal(app.latestVersion, "0.1.6");
  assert.equal(app.available, true);
  github.state.latestRelease = "v0.1.5";
  app = await appUpdates.checkForAppUpdate();
  assert.equal(app.available, false);
  console.log("ok  app update notice only for a newer release");

  // Offline: checks keep the last answer and report the error quietly.
  await github.close();
  const offline = await manager.checkForToolUpdates();
  assert.ok(offline.error);
  const offlineApp = await appUpdates.checkForAppUpdate();
  assert.equal(offlineApp.latestVersion, "0.1.5");
  assert.ok(offlineApp.error);
  console.log("ok  offline checks keep the last answer");
  console.log("Tool catalog update checks passed.");
} finally {
  await github.close();
  rmSync(work, { recursive: true, force: true });
}
