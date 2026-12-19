import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { resolve } from "node:path";
import { access, readdir, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

const cwd = resolve(process.argv[2]);
const port = "24782";
// The desktop app ships one prebuilt file, the web package runs the sources.
const bundledEntrypoint = "runtime/dashboardRuntime.bundle.mjs";
const isDesktop = existsSync(resolve(cwd, bundledEntrypoint));
for (const file of [
  "dashboard/src/generated.css",
  "node_modules/three/build/three.module.js",
  "blender-scripts/merge_vertices.py",
  ...(isDesktop ? [] : ["node_modules/tsx/package.json"])
]) {
  await access(resolve(cwd, file));
}
if (isDesktop) {
  const toolsDirectory = resolve(cwd, "workers/rust/target/release");
  const validator = (await readdir(toolsDirectory)).find(name => name.startsWith("asset-validator"));
  if (!validator) throw new Error("The packaged model validator is missing");
  const sample = resolve(cwd, "smoke-triangle.obj");
  await writeFile(sample, "v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n");
  const report = JSON.parse(execFileSync(resolve(toolsDirectory, validator), ["--input", sample], { encoding: "utf8" }));
  if (report.valid !== true) throw new Error("The packaged model validator rejected a valid model");
  console.log("Packaged model validator works");
}
const executable = resolve(process.argv[3] || process.execPath);
const child = spawn(executable, isDesktop ? [bundledEntrypoint] : ["--import", "tsx", "runtime/dashboardRuntime.ts"], {
  cwd,
  stdio: "inherit",
  env: { ...process.env, DASHBOARD_BIND_HOST: "127.0.0.1", DASHBOARD_PORT: port, DASHBOARD_ENABLED: "true" }
});
try {
  const deadline = Date.now() + 60000;
  while (true) {
    if (child.exitCode !== null || child.signalCode) throw new Error("Dashboard exited during startup");
    const response = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(5000) })
      .catch(error => {
        if (error.cause?.code !== "ECONNREFUSED") throw error;
      });
    if (response) {
      if (!response.ok || !/<html/i.test(await response.text())) throw new Error(`Invalid dashboard response (${response.status})`);
      console.log("Packaged dashboard served HTML");
      break;
    }
    if (Date.now() > deadline) throw new Error("Dashboard startup timed out");
    await delay(500);
  }
} finally {
  child.kill();
}
