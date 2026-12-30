// Runs the real installer hooks on a small fake install, in a temp folder with
// its own app data: updating while the app and its background runtime run, a
// file held open by another program, and uninstalling.
// Needs Tauri's NSIS and the utils.nsh of an earlier desktop build; says so and
// passes when they are missing.
import assert from "node:assert/strict";
import {execFileSync, spawn, spawnSync, type ChildProcess} from "node:child_process";
import {copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import os from "node:os";
import path from "node:path";

const repo = process.cwd();
const nsis = path.join(process.env.LOCALAPPDATA || "", "tauri", "NSIS");
const makensis = path.join(nsis, "makensis.exe");
const utils = path.join(repo, "src-tauri", "target", "release", "nsis", "x64", "utils.nsh");
if (process.platform !== "win32" || !existsSync(makensis) || !existsSync(utils)) {
  console.log("Installer update check skipped: run a desktop build first (it needs Tauri's NSIS on Windows).");
  process.exit(0);
}

// The space and the quote are deliberate: install folders can have both.
const work = mkdtempSync(path.join(os.tmpdir(), "urage installer's "));
const install = path.join(work, "URage Test");
const elsewhere = path.join(work, "Other copy");
const appData = path.join(work, "app-data");
const bundle = path.join(install, "runtime-bundle");
const setup = path.join(work, "setup.exe");
const children: ChildProcess[] = [];

writeFileSync(path.join(work, "setup.nsi"), `Unicode true
RequestExecutionLevel user
SilentInstall silent
!include LogicLib.nsh
!include FileFunc.nsh
!include x64.nsh
!define INSTALLMODE "currentUser"
!define PRODUCTNAME "URage Test"
!define MAINBINARYNAME "urage-hook-test"
!define URAGE_APP_DATA "${appData}"
!addplugindir "${path.join(nsis, "Plugins", "x86-unicode", "additional")}"
!include "Win\\COM.nsh"
!include "Win\\Propkey.nsh"
!include "${utils}"
!include "${path.join(repo, "src-tauri", "windows", "installer-hooks.nsh")}"
Name "URage Test"
OutFile "${setup}"
LangString appRunning 1033 "{{product_name}} is running"
LangString appRunningOkKill 1033 "{{product_name}} is running"
LangString failedToKillApp 1033 "Failed to close {{product_name}}"
Var PassiveMode
Section
  StrCpy $INSTDIR "${install}"
  ClearErrors
  \${GetParameters} $R9
  \${If} $R9 == "/uninstall-hook"
    !insertmacro NSIS_HOOK_PREUNINSTALL
  \${Else}
    !insertmacro NSIS_HOOK_PREINSTALL
    ; The same order as Tauri's installer.
    !insertmacro CheckIfAppIsRunning "\${MAINBINARYNAME}.exe" "\${PRODUCTNAME}"
    SetOutPath "$INSTDIR\\runtime-bundle"
    File /oname=new.txt "${path.join(repo, "package.json")}"
  \${EndIf}
SectionEnd
`);

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const running = (child: ChildProcess) => child.exitCode === null && child.signalCode === null;

// Keeps a file of the old version open the way a loaded DLL is: undeletable.
async function hold(exe: string, folder: string): Promise<ChildProcess> {
  mkdirSync(path.dirname(exe), {recursive: true});
  if (!existsSync(exe)) copyFileSync(process.execPath, exe);
  mkdirSync(folder, {recursive: true});
  const child = spawn(exe, ["-e", "process.stdout.write('up'); setInterval(() => {}, 1000)"], {cwd: folder, stdio: ["ignore", "pipe", "ignore"], windowsHide: true});
  children.push(child);
  await new Promise(resolve => child.stdout?.once("data", resolve));
  return child;
}

function oldVersion(): void {
  rmSync(bundle, {recursive: true, force: true});
  mkdirSync(path.join(bundle, "node_modules"), {recursive: true});
  writeFileSync(path.join(bundle, "node_modules", "old.txt"), "old");
  writeFileSync(path.join(bundle, ".env.public"), "FROM_OLD_INSTALL=1\n");
}

function runSetup(...args: string[]): number | null {
  const started = Date.now();
  const result = spawnSync(setup, args, {timeout: 40_000, windowsHide: true});
  console.log(`setup ${args.join(" ") || "update"}: exit ${result.status} in ${Date.now() - started} ms`);
  return result.status;
}

try {
  execFileSync(makensis, ["/V2", path.join(work, "setup.nsi")], {stdio: ["ignore", "inherit", "inherit"]});

  // Updating while everything runs.
  oldVersion();
  const app = await hold(path.join(install, "urage-hook-test.exe"), work);
  const runtime = await hold(path.join(install, "urage-dashboard-runtime.exe"), path.join(bundle, "node_modules"));
  const broker = await hold(path.join(install, "urage-native-application-broker.exe"), bundle);
  const otherCopy = await hold(path.join(elsewhere, "urage-dashboard-runtime.exe"), elsewhere);
  assert.equal(runSetup(), 0);
  await sleep(200);
  assert.deepEqual([app, runtime, broker].map(running), [false, false, false], "the app and its background programs are closed");
  assert.equal(running(otherCopy), true, "a copy in another folder keeps running");
  assert.equal(existsSync(path.join(bundle, "node_modules")), false, "nothing of the old version stays");
  assert.equal(existsSync(`${bundle}.old`), false);
  assert.ok(existsSync(path.join(bundle, "new.txt")));
  assert.equal(readFileSync(path.join(appData, ".env.public"), "utf8"), "FROM_OLD_INSTALL=1\n");

  // A program that is not ours holds a file: the old version stays complete.
  oldVersion();
  const stranger = await hold(path.join(elsewhere, "stranger.exe"), path.join(bundle, "node_modules"));
  assert.notEqual(runSetup(), 0);
  assert.equal(running(stranger), true);
  assert.equal(readFileSync(path.join(bundle, "node_modules", "old.txt"), "utf8"), "old");
  assert.equal(existsSync(path.join(bundle, "new.txt")), false);
  stranger.kill();
  await sleep(300);
  assert.equal(runSetup(), 0, "the update works once the file is free");
  assert.equal(existsSync(path.join(bundle, "node_modules")), false);

  // Uninstalling and a first install.
  const again = await hold(path.join(install, "urage-dashboard-runtime.exe"), bundle);
  assert.equal(runSetup("/uninstall-hook"), 0);
  await sleep(200);
  assert.equal(running(again), false);
  assert.equal(running(otherCopy), true);
  rmSync(install, {recursive: true, force: true});
  assert.equal(runSetup(), 0);
  assert.ok(existsSync(path.join(bundle, "new.txt")));
} finally {
  for (const child of children) child.kill();
  await sleep(300);
  rmSync(work, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
}
console.log("Installer update check passed.");
