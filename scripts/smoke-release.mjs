import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { resolve } from "node:path";
import { access } from "node:fs/promises";

const cwd = resolve(process.argv[2]);
const port = "24782";
for (const file of ["dashboard/src/generated.css", "node_modules/three/build/three.module.js", "node_modules/tsx/package.json"]) {
  await access(resolve(cwd, file));
}
const executable = resolve(process.argv[3] || process.execPath);
const child = spawn(executable, ["--import", "tsx", "runtime/dashboardRuntime.ts"], {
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
