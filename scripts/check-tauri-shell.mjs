import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [configSource, rustModules, runtimeSource, packagerSource, chromeSource, pageSource, serverSource] = await Promise.all([
  readFile(path.join(repoRoot, "src-tauri", "tauri.conf.json"), "utf8"),
  Promise.all(["main.rs", "lib.rs", "paths.rs", "runtime.rs", "tray.rs", "window.rs"].map(file =>
    readFile(path.join(repoRoot, "src-tauri", "src", file), "utf8"))),
  readFile(path.join(repoRoot, "runtime", "dashboardRuntime.ts"), "utf8"),
  readFile(path.join(repoRoot, "scripts", "prepare-tauri-runtime.mjs"), "utf8"),
  readFile(path.join(repoRoot, "dashboard", "src", "client", "modules", "desktopWindowChrome.js"), "utf8"),
  readFile(path.join(repoRoot, "dashboard", "src", "page.ts"), "utf8"),
  readFile(path.join(repoRoot, "dashboard", "src", "server.ts"), "utf8")
]);
const rustSource = rustModules.join("\n");
const config = JSON.parse(configSource);
const [bootstrapIconCss, bootstrapIconWoff2] = await Promise.all([
  readFile(path.join(repoRoot, "dashboard", "assets", "vendor", "bootstrap-icons", "bootstrap-icons.min.css")),
  readFile(path.join(repoRoot, "dashboard", "assets", "vendor", "bootstrap-icons", "fonts", "bootstrap-icons.woff2"))
]);

assert.equal(config.build.devUrl, "http://127.0.0.1:4782");
assert.equal(config.build.frontendDist, "startup");
assert.match(await readFile(path.join(repoRoot, "src-tauri", "startup", "index.html"), "utf8"), /Starting your workspace/);
assert.equal(config.bundle.windows.webviewInstallMode.type, "downloadBootstrapper");
assert.equal(config.bundle.windows.webviewInstallMode.silent, true);
assert.equal(config.app.windows[0].decorations, false);
assert.deepEqual(config.bundle.externalBin, [
  "binaries/urage-dashboard-runtime",
  "binaries/urage-native-application-broker"
]);
assert.equal(config.bundle.resources["runtime-bundle/"], "runtime-bundle/");

assert.match(rustSource, /thread::spawn\(move \|\| start_dashboard_runtime\(app_handle\)\)/);
assert.match(rustSource, /URAGE_STUDIO_REPO_ROOT/);
assert.match(rustSource, /runtime-bundle/);
assert.match(rustSource, /DASHBOARD_DATA_DIR/);
assert.match(rustSource, /URAGE_NATIVE_APPLICATION_BROKER_PATH/);
assert.match(rustSource, /find_packaged_native_application_broker/);
assert.match(rustSource, /window\s*\.navigate\(dashboard_url\)/);
assert.match(rustSource, /fn show_startup_error/);
// A sidecar still being written by an installer must not fail startup at once.
assert.match(rustSource, /fn wait_for_packaged_sidecar/);
assert.match(rustSource, /SIDECAR_APPEAR_TIMEOUT/);
assert.match(rustSource, /Looked for:/);
// The error text sits inside the card, escaped as plain text.
assert.match(rustSource, /ERROR_PAGE_TAIL: &str = "%3C%2Fpre%3E%3C%2Fmain%3E"/);
assert.match(rustSource, /replace\('<', "&lt;"\)/);
assert.match(rustSource, /Command::new\("taskkill"\)/);
// The dashboard is a remote origin for Tauri (it loads from 127.0.0.1:4782 after
// the bundled startup page), so every app command it invokes needs a generated
// permission in build.rs and a grant in the capability, or the title bar dies.
{
  const [buildScript, capabilitySource] = await Promise.all([
    readFile(path.join(repoRoot, "src-tauri", "build.rs"), "utf8"),
    readFile(path.join(repoRoot, "src-tauri", "capabilities", "default.json"), "utf8")
  ]);
  const capability = JSON.parse(capabilitySource);
  const handlerBlock = rustSource.match(/generate_handler!\[([\s\S]*?)\]/)?.[1] || "";
  const commands = handlerBlock.split(",").map(name => name.trim()).filter(Boolean);
  assert.ok(commands.length >= 5, "Expected the desktop window commands in generate_handler!");
  assert.ok(capability.remote?.urls?.includes("http://127.0.0.1:4782/*"));
  for (const command of commands) {
    assert.ok(buildScript.includes(`"${command}"`), `build.rs must generate a permission for ${command}`);
    assert.ok(capability.permissions.includes(`allow-${command.replaceAll("_", "-")}`), `capability must allow ${command}`);
  }
}
// Fast start: the shell prefers the prebuilt runtime bundle and a compile cache.
assert.match(rustSource, /BUNDLED_RUNTIME_ENTRYPOINT: &str = "runtime\/dashboardRuntime\.bundle\.mjs"/);
assert.match(rustSource, /\.env\("NODE_COMPILE_CACHE"/);
assert.match(rustSource, /\.env\("URAGE_CONFIG_ROOT"/);
assert.match(packagerSource, /bundle-dashboard-runtime\.mjs/);
// Release size and privacy: no private .env files, no messenger bot modules.
assert.match(packagerSource, /isPrivateEnvironmentFile\(normalized\)/);
assert.ok(packagerSource.includes('relativePath === "bots" && /\\/bots\\/(?!discord-bot\\/)'), "Messenger bot node_modules must stay out of the bundle");
// Release size: no tools catalogue, no TypeScript toolchain, trimmed three.js.
assert.ok(!/^\s*"tools"\s*,?$/m.test(packagerSource) && !packagerSource.includes('? ["tools"]'), "The tools catalogue must not be bundled");
assert.match(packagerSource, /for \(const unusedAtRuntime of \["tsx", "esbuild", "@esbuild", "@types", "@urage"/);
assert.match(packagerSource, /await pruneThreeToServedFiles\(\);/);
assert.doesNotMatch(rustSource, /"--import", "tsx"/, "The packaged runtime must start from the prebuilt bundle");
// Updates move old .env settings to app data and clear the old runtime folder.
assert.equal(config.bundle?.windows?.nsis?.installerHooks, "windows/installer-hooks.nsh");
{
  const hooks = await readFile(path.join(repoRoot, "src-tauri", "windows", "installer-hooks.nsh"), "utf8");
  assert.match(hooks, /!macro NSIS_HOOK_PREINSTALL/);
  assert.match(hooks, /\$APPDATA\\com\.uragestudio\.dashboard/);
  assert.ok(hooks.includes(`"\\${config.identifier}"`) || hooks.includes(config.identifier), "The hook must use the app identifier");
  assert.match(hooks, /RMDir \/r "\$UrageOldRuntime\.old"/);
  // Closing the app comes before the old files go; check-installer-update.ts runs it.
  assert.match(hooks, /!macro NSIS_HOOK_PREINSTALL\s+!insertmacro URAGE_CLOSE_APP/);
  assert.match(hooks, /!macro NSIS_HOOK_PREUNINSTALL\s+!insertmacro URAGE_CLOSE_APP/);
}
// No console windows: the shell is a GUI app and hides its console children.
assert.match(rustSource, /windows_subsystem = "windows"/);
assert.match(rustSource, /CREATE_NO_WINDOW: u32 = 0x0800_0000/);
assert.equal((rustSource.match(/hide_console_window\(&mut /g) || []).length, 3, "Sidecar, npm and taskkill must hide their console");
// Packaged runtimes resolve their root and keep tools with user data.
assert.match(rustSource, /\.env\("URAGE_RUNTIME_ROOT"/);
assert.match(rustSource, /\.env\("URAGE_TOOLS_ROOT"/);
assert.match(rustSource, /TrayIconBuilder/);
for (const item of ["Open Dashboard", "Restart Runtime", "View Logs", "Quit"]) {
  assert.match(rustSource, new RegExp(item));
}
for (const command of ["desktop_minimize", "desktop_start_dragging", "desktop_toggle_maximize", "desktop_hide"]) {
  assert.match(rustSource, new RegExp(command));
  assert.match(chromeSource, new RegExp(command));
}
assert.match(chromeSource, /desktop-window-drag-region/);
assert.match(chromeSource, /pointerdown/);
assert.match(chromeSource, /dblclick/);
assert.match(rustSource, /window\.start_dragging\(\)/);
assert.match(pageSource, /\/assets\/vendor\/bootstrap-icons\/bootstrap-icons\.min\.css/);
assert.match(serverSource, /servesDashboardVendorAsset/);
assert.match(serverSource, /font\/woff2/);
assert.ok(bootstrapIconCss.length > 80_000);
assert.ok(bootstrapIconWoff2.length > 100_000);
assert.doesNotMatch(runtimeSource, /DISCORD_RUNTIME_AUTOSTART\s*=/);
assert.doesNotMatch(runtimeSource, /DASHBOARD_ENABLED\s*=/);
assert.match(runtimeSource, /await import\("\.\.\/bots\/discord-bot\/src\/index\.js"\)/);
assert.match(packagerSource, /copyFileIfChanged\(process\.execPath/);
assert.match(packagerSource, /native-application-broker/);
assert.match(packagerSource, /npm\.cmd[\s\S]*ls[\s\S]*--omit=dev/);
assert.match(packagerSource, /dependencyBytes/);
assert.match(packagerSource, /runtime-manifest\.json/);
assert.doesNotMatch(rustSource, /\.setup\(\|app\| \{[\s\S]{0,300}wait_for_dashboard_runtime\(\)/);

console.log("Tauri shell configuration validation passed.");
