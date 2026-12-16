// Bundles the dashboard runtime (runtime/dashboardRuntime.ts and everything it
// imports) into one ES module for the packaged desktop app.
//
// Why: on Windows the first start after an install or reboot opens thousands
// of freshly written source and dependency files, and Defender scans each one.
// That took ~20 s while a warm start takes ~1.5 s. One prebuilt file also skips
// the tsx compile step.
//
// Modules that find files next to themselves (page HTML, client scripts,
// skills, the logo) keep working: every import.meta.url / __dirname /
// __filename is rewritten to the module's ORIGINAL location under the runtime
// root, and the runtime bundle still ships those source folders.
import { build } from "esbuild";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const workspaceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const withSourceMap = !args.includes("--no-sourcemap");
const positional = args.filter(arg => !arg.startsWith("--"));
const outfile = path.resolve(positional[0] || path.join(workspaceRoot, "runtime", "dashboardRuntime.bundle.mjs"));
// The bundle lives in <runtime root>/runtime/, so the root is one level up.
const ROOT_EXPRESSION = 'new URL("../", import.meta.url)';

const moduleLocationPlugin = {
  name: "urage-module-location",
  setup(pluginBuild) {
    pluginBuild.onLoad({filter: /\.(?:[cm]?[jt]s)$/}, async args => {
      const relative = path.relative(workspaceRoot, args.path).replaceAll("\\", "/");
      // Only rewrite our own workspace sources; dependencies are left alone.
      if (relative.startsWith("..") || relative.startsWith("node_modules/")) return undefined;
      const source = await readFile(args.path, "utf8");
      if (!/import\.meta\.(?:url|dirname|filename)|__dirname|__filename/.test(source)) return undefined;
      const fileUrl = `new URL(${JSON.stringify(relative)}, globalThis.__urageRuntimeRootUrl).href`;
      const filePath = `__urageFileURLToPath(${fileUrl})`;
      const contents = source
        .replace(/\bimport\.meta\.url\b/g, fileUrl)
        .replace(/\bimport\.meta\.filename\b/g, filePath)
        .replace(/\bimport\.meta\.dirname\b/g, `__urageDirname(${filePath})`)
        .replace(/(?<![.\w$])__filename\b/g, filePath)
        .replace(/(?<![.\w$])__dirname\b/g, `__urageDirname(${filePath})`);
      const loader = path.extname(args.path).replace(/^\.[cm]?/, "") === "ts" ? "ts" : "js";
      return {contents, loader, resolveDir: path.dirname(args.path)};
    });
  }
};

const result = await build({
  entryPoints: [path.join(workspaceRoot, "runtime", "dashboardRuntime.ts")],
  outfile,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  absWorkingDir: workspaceRoot,
  // Native addons and packages that load files relative to themselves stay
  // as normal node_modules imports.
  packages: "bundle",
  external: [
    "*.node",
    // These load native addons or optional binaries by computed paths.
    "@napi-rs/keyring",
    "@snazzah/davey",
    "playwright",
    "playwright-core",
    "chromium-bidi",
    "ffmpeg-static",
    // Loads its native addon by platform name.
    "sharp",
    // Its worker sharding finds a worker file next to itself (__dirname).
    "@discordjs/ws"
  ],
  mainFields: ["module", "main"],
  conditions: ["node", "import"],
  legalComments: "none",
  sourcemap: withSourceMap ? "linked" : false,
  logLevel: "warning",
  metafile: true,
  plugins: [moduleLocationPlugin],
  banner: {
    js: [
      'import { createRequire as __urageCreateRequire } from "node:module";',
      'import { fileURLToPath as __urageFileURLToPath } from "node:url";',
      'import { dirname as __urageDirname } from "node:path";',
      `globalThis.__urageRuntimeRootUrl ??= ${ROOT_EXPRESSION};`,
      // CommonJS dependencies inside an ES module bundle still call require().
      "const require = __urageCreateRequire(import.meta.url);"
    ].join("\n")
  }
});

const inputs = Object.keys(result.metafile.inputs).length;
const bytes = Object.values(result.metafile.outputs).reduce((total, output) => total + output.bytes, 0);
console.log(`Bundled the dashboard runtime: ${inputs} modules -> ${path.relative(workspaceRoot, outfile)} (${(bytes / 1048576).toFixed(1)} MB incl. source map).`);
