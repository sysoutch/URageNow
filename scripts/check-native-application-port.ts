import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {copyFile, mkdtemp, readFile, rm, writeFile} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {
  assertAllowlistedNativeApplicationRequest,
  isAllowlistedNativeApplicationExecutable
} from "../shared/src/runtime/nativeApplicationPort.js";
import {createRustNativeApplicationAdapter} from "../shared/src/runtime/rustNativeApplicationAdapter.js";

assert.equal(
  isAllowlistedNativeApplicationExecutable("bambu-studio", "C:\\Program Files\\Bambu Studio\\bambu-studio.exe", "win32"),
  true
);
assert.equal(
  isAllowlistedNativeApplicationExecutable("bambu-studio", "/opt/Bambu_Studio.AppImage", "linux"),
  true
);
assert.equal(
  isAllowlistedNativeApplicationExecutable("blender", "C:\\Program Files\\Blender Foundation\\Blender 4.5\\blender.exe", "win32"),
  true
);
assert.equal(isAllowlistedNativeApplicationExecutable("blender", "powershell.exe", "win32"), false);
assert.throws(() => assertAllowlistedNativeApplicationRequest({
  applicationId: "bambu-studio",
  executablePath: "cmd.exe",
  args: ["/c", "anything"]
}, "win32"), /not allowlisted/);

const [blenderService, printManager, runtimeSource, typeScriptAdapter, rustAdapter, tauriSource, packagerSource] = await Promise.all([
  readFile(new URL("../shared/src/runtime/blenderOpenService.ts", import.meta.url), "utf8"),
  readFile(new URL("../dashboard/src/server/resourceHub/model3dPrintApplicationManager.ts", import.meta.url), "utf8"),
  readFile(new URL("../shared/src/runtime/nativeApplicationRuntime.ts", import.meta.url), "utf8"),
  readFile(new URL("../shared/src/runtime/typeScriptNativeApplicationAdapter.ts", import.meta.url), "utf8"),
  readFile(new URL("../shared/src/runtime/rustNativeApplicationAdapter.ts", import.meta.url), "utf8"),
  readFile(new URL("../src-tauri/src/runtime.rs", import.meta.url), "utf8"),
  readFile(new URL("./prepare-tauri-runtime.mjs", import.meta.url), "utf8")
]);
assert.match(blenderService, /nativeApplicationPort\.launch/);
assert.doesNotMatch(blenderService, /spawn\(/);
assert.match(printManager, /getNativeApplicationPort\(\)\)\.launch/);
assert.doesNotMatch(printManager, /spawn\(/);
assert.match(runtimeSource, /process\.env\.URAGE_NATIVE_APPLICATION_BROKER_PATH/);
assert.doesNotMatch(runtimeSource, /target.*(?:debug|release)/s);
assert.match(typeScriptAdapter, /child\.once\("spawn"/);
assert.match(typeScriptAdapter, /shell:\s*false/);
assert.match(rustAdapter, /--application-id/);
assert.match(tauriSource, /URAGE_NATIVE_APPLICATION_BROKER_PATH/);
assert.match(packagerSource, /cargo[\s\S]*native-application-broker/);

// The broker refuses "--argument --python": a value that starts with a dash must stay in one token.
assert.match(rustAdapter, /`--argument=\$\{argument\}`/);

// The launched app keeps the broker's output open, so the launch must not wait for it to close.
assert.match(rustAdapter, /stdout\.includes\("\\n"\)[\s\S]*?resolve\(stdout\)/);

// Only the packaged app launches through the broker, so try the real one when it is built.
const suffix = process.platform === "win32" ? ".exe" : "";
const broker = fileURLToPath(new URL(`../workers/rust/target/release/native-application-broker${suffix}`, import.meta.url));
if (existsSync(broker)) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "urage-broker-"));
  try {
    const standIn = path.join(directory, `blender${suffix}`);
    const script = path.join(directory, "import script.py");
    const model = path.join(directory, "my model.glb");
    await copyFile(process.execPath, standIn);
    await Promise.all([writeFile(script, ""), writeFile(model, "")]);
    const launched = await createRustNativeApplicationAdapter(broker).launch({
      applicationId: "blender",
      executablePath: standIn,
      args: ["--python", script, "--", "--mode=model", `--filepath=${model}`, "--name", "-dashed name"]
    });
    assert.equal(launched.adapter, "rust");
    assert.ok(launched.pid);
  } finally {
    await rm(directory, {recursive: true, force: true, maxRetries: 10, retryDelay: 200});
  }
}

console.log("Native application port validation passed.");
