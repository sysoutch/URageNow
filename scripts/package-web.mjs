import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";

// Use tracked paths and their current contents so the fresh CSS is included,
// while local data, installed dependencies and private environment files stay out.
const files = execFileSync("git", ["ls-files", "-z", "--",
  "package.json", "package-lock.json", ".env.public.example", "docs/releases.md", "runtime", "bots",
  "dashboard", "server", "shared", "comfyui-workflows", "blender-scripts",
  "3dsmax-scripts", "cinema4d-scripts", "houdini-scripts", "maya-scripts", "addons",
  "scripts/run-dashboard-runtime.mjs", "scripts/ensure-dashboard-css.mjs", "scripts/build-dashboard-css.mjs"
]);
mkdirSync("release", { recursive: true });
execFileSync("tar", ["-czf", "release/URage-NOW-web.tar.gz", "--null", "-T", "-"], { input: files });
