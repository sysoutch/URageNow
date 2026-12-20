import { access, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { toolsRoot } from "@urage/server/config/repositoryPaths";
import { buildToolFileDiff, type ToolFileDiff } from "./toolFileDiff.js";

export type ToolScaffoldOutputKind = "text" | "image" | "json";

export type ToolScaffoldSpec = {
  category: string;
  slug: string;
  title: string;
  description: string;
  purpose: string;
  outputKind: ToolScaffoldOutputKind;
  acceptsFiles: boolean;
  includeSidebar: boolean;
  persistState: boolean;
};

export type ToolScaffoldAudit = {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
};

export type ToolScaffoldImplementation = {
  summary: string;
  files: Record<string, string>;
  diffs: ToolFileDiff[];
};

const validSlugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const outputKinds = new Set<ToolScaffoldOutputKind>(["text", "image", "json"]);
const modelEditableScaffoldFiles = new Set(["index.html", "app.js", "style.css"]);

function normalizeSlug(value: unknown, fallback = ""): string {
  const normalized = String(value || fallback)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return validSlugPattern.test(normalized) ? normalized : fallback;
}

function normalizeText(value: unknown, fallback: string, maxLength: number): string {
  return String(value || fallback).replace(/\s+/g, " ").trim().slice(0, maxLength) || fallback;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;")
    .replaceAll("'", "&#39;");
}

function extractJsonObject(value: string): Record<string, unknown> {
  const raw = String(value || "").trim();
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end < start) return {};
  try {
    return JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export function normalizeToolScaffoldSpec(value: unknown): ToolScaffoldSpec {
  const record = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const title = normalizeText(record.title, "New Dashboard Tool", 80);
  const outputKind = String(record.outputKind || "text") as ToolScaffoldOutputKind;
  return {
    category: normalizeSlug(record.category, "dev"),
    slug: normalizeSlug(record.slug || title, "new-dashboard-tool"),
    title,
    description: normalizeText(record.description, `A dashboard-integrated tool for ${title.toLowerCase()}.`, 180),
    purpose: normalizeText(record.purpose, `Help the user complete a focused ${title.toLowerCase()} workflow.`, 500),
    outputKind: outputKinds.has(outputKind) ? outputKind : "text",
    acceptsFiles: record.acceptsFiles === true,
    includeSidebar: record.includeSidebar !== false,
    persistState: record.persistState === true
  };
}

export function getToolScaffoldInputIssues(value: unknown): string[] {
  const record = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const requiredTextFields = ["category", "slug", "title", "description", "purpose"] as const;
  const issues = requiredTextFields
    .filter(field => !String(record[field] || "").trim())
    .map(field => `${field} is required`);
  if (record.category && !validSlugPattern.test(String(record.category).trim())) issues.push("category must use lowercase kebab-case");
  if (record.slug && !validSlugPattern.test(String(record.slug).trim())) issues.push("slug must use lowercase kebab-case");
  if (!outputKinds.has(String(record.outputKind || "") as ToolScaffoldOutputKind)) issues.push("outputKind must be text, image, or json");
  return issues;
}

export function buildToolScaffoldPlanningPrompt(userRequest: string): string {
  return [
    "Design a small local web tool for URage NOW.",
    "Return only one compact JSON object with these fields:",
    "{\"category\":\"dev\",\"slug\":\"kebab-case\",\"title\":\"...\",\"description\":\"...\",\"purpose\":\"...\",\"outputKind\":\"text|image|json\",\"acceptsFiles\":false,\"includeSidebar\":true,\"persistState\":false}",
    "Integration rules are non-negotiable and handled by the server template: dashboard theme host, shared theme script, current-output descriptor, tool bridge, README, manifest, accessible controls, and optional dashboard sidebar.",
    "Choose image output only when the primary result is a canvas/image. Choose JSON for structured machine-readable results. Otherwise choose text.",
    "Do not return HTML, JavaScript, Markdown, paths, shell commands, dependencies, or extra keys.",
    "User request:",
    normalizeText(userRequest, "Create a useful development tool.", 1500)
  ].join("\n");
}

export function parseToolScaffoldPlan(answer: string): ToolScaffoldSpec {
  return normalizeToolScaffoldSpec(extractJsonObject(answer));
}

export function buildToolScaffoldImplementationPrompt(specInput: unknown, userRequest: string): string {
  const spec = normalizeToolScaffoldSpec(specInput);
  const baseline = renderToolScaffoldFiles(spec);
  return [
    "Implement the actual behavior of this small URage NOW web tool.",
    "Return only valid JSON in this shape:",
    "{\"summary\":\"short implementation summary\",\"files\":{\"index.html\":\"full file\",\"app.js\":\"full file\",\"style.css\":\"full file\"}}",
    "Return complete replacement contents for all three files. Do not add paths, dependencies, Markdown fences, or extra keys.",
    "Preserve these exact dashboard integration contracts:",
    "- index.html keeps data-dashboard-theme and loads ../../shared/dashboard-theme.js, ../../shared/dashboard-current-output-autodescribe.js, ../../shared/dashboard-tool-bridge.js, and app.js.",
    "- app.js keeps window.__urageToolDescribeCurrentAsset and window.__urageToolLoadAssetPayload.",
    "- index.html keeps data-tool-ui on <html> and loads ../../shared/css/tool-ui.css before style.css. Build the page from its classes: tool-app, tool-head, tool-title, tool-actions, tool-editor with tool-side (tool-side-scroll, tool-section, tool-side-foot) and tool-stage (tool-stage-bar, tool-canvas), tool-field, tool-check, tool-switch, tool-grid, tool-row, tool-segments, tool-drop, tool-empty, tool-hint, tool-status, tool-code, and button classes primary, ghost, danger, small, icon.",
    "- style.css only holds what is special about this tool. Use the --ui-* colour variables, never fixed colours, and make it work from 360px to 2300px wide.",
    "- Icons are Bootstrap Icons (<i class=\"bi bi-download\" aria-hidden=\"true\"></i>), never emojis. Labels are plain sentence case.",
    "- Use accessible native controls and keep the tool fully local/offline.",
    "- Implement the requested workflow; do not leave placeholder text or TODO-only behavior.",
    `Specification: ${JSON.stringify(spec)}`,
    `User request: ${normalizeText(userRequest, spec.purpose, 1500)}`,
    "Audited baseline files to improve:",
    JSON.stringify({
      "index.html": baseline["index.html"],
      "app.js": baseline["app.js"],
      "style.css": baseline["style.css"]
    })
  ].join("\n");
}

export function parseToolScaffoldImplementation(answer: string, specInput: unknown): ToolScaffoldImplementation {
  const record = extractJsonObject(answer);
  const rawFiles = record.files && typeof record.files === "object"
    ? record.files as Record<string, unknown>
    : {};
  const missingFiles = Array.from(modelEditableScaffoldFiles)
    .filter(fileName => typeof rawFiles[fileName] !== "string" || !String(rawFiles[fileName]).trim());
  if (missingFiles.length > 0) {
    throw new Error(`LazyDev did not return complete implementation files: ${missingFiles.join(", ")}.`);
  }
  const files = renderToolScaffoldFiles(specInput);
  for (const [fileName, content] of Object.entries(rawFiles)) {
    if (modelEditableScaffoldFiles.has(fileName) && typeof content === "string" && content.trim()) {
      files[fileName] = content.replace(/\r\n/g, "\n");
    }
  }
  return {
    summary: normalizeText(record.summary, "LazyDev implemented the requested tool behavior.", 240),
    files,
    diffs: Array.from(modelEditableScaffoldFiles).map(fileName =>
      buildToolFileDiff(fileName, renderToolScaffoldFiles(specInput)[fileName] || "", files[fileName] || "")
    )
  };
}

export function renderToolScaffoldFiles(specInput: unknown): Record<string, string> {
  const spec = normalizeToolScaffoldSpec(specInput);
  const escapedTitle = escapeHtml(spec.title);
  const escapedDescription = escapeHtml(spec.description);
  const titleJs = JSON.stringify(spec.title);
  const outputMarkup = spec.outputKind === "image"
    ? '<canvas id="tool-output" width="900" height="560" aria-label="Generated output"></canvas>'
    : spec.outputKind === "json"
      ? '<pre id="tool-output" class="tool-code tool-fill" aria-live="polite">{}</pre>'
      : '<textarea id="tool-output" class="tool-code tool-fill" aria-label="Tool output" readonly></textarea>';
  const stageMarkup = spec.outputKind === "image" ? `<div class="tool-canvas tool-checker">${outputMarkup}</div>` : outputMarkup;
  const fileMarkup = spec.acceptsFiles
    ? '<label class="tool-drop compact" for="tool-file-input"><input id="tool-file-input" class="visually-hidden" type="file"><i class="bi bi-folder2-open" aria-hidden="true"></i><strong>Choose a file</strong></label>'
    : "";
  const sidebarOpen = spec.includeSidebar ? '<aside class="tool-side" data-dashboard-tool-sidebar>' : '<section class="tool-side" aria-label="Settings">';
  const sidebarClose = spec.includeSidebar ? "</aside>" : "</section>";
  const indexHtml = `<!doctype html>
<html lang="en" data-tool-ui data-dashboard-theme="fire">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="${escapedDescription}">
  <title>${escapedTitle}</title>
  <script src="../../shared/dashboard-theme.js"></script>
  <link rel="stylesheet" href="../../shared/css/tool-ui.css">
  <link rel="stylesheet" href="style.css">
</head>
<body data-dashboard-theme="fire">
  <div class="tool-app">
    <header class="tool-head"><div class="tool-title"><h1>${escapedTitle}</h1><p>${escapedDescription}</p></div></header>
    <div class="tool-editor">
      ${sidebarOpen}
        <div class="tool-side-scroll">
          <section class="tool-section">
            ${fileMarkup}
            <label class="tool-field"><span>Input</span><textarea id="tool-input" placeholder="${escapeHtml(spec.purpose)}"></textarea></label>
            <p id="tool-status" class="tool-status" role="status">Ready.</p>
          </section>
        </div>
        <div class="tool-side-foot"><button id="tool-run-button" class="primary" type="button"><i class="bi bi-play-fill" aria-hidden="true"></i>Run</button></div>
      ${sidebarClose}
      <main class="tool-stage" aria-label="Result">${stageMarkup}</main>
    </div>
  </div>
  <script src="../../shared/dashboard-current-output-autodescribe.js"></script>
  <script src="../../shared/dashboard-tool-bridge.js"></script>
  <script src="app.js"></script>
</body>
</html>
`;
  const outputSetup = spec.outputKind === "image"
    ? `const context = output.getContext("2d");
    context.clearRect(0, 0, output.width, output.height);
    context.fillStyle = "#171b26";
    context.fillRect(0, 0, output.width, output.height);
    context.fillStyle = "#f6edf8";
    context.font = "32px system-ui";
    context.fillText(inputValue || ${titleJs}, 40, 80);`
    : spec.outputKind === "json"
      ? `output.textContent = JSON.stringify({input: inputValue, generatedAt: new Date().toISOString()}, null, 2);`
      : `output.value = inputValue ? "Result: " + inputValue : "Add your " + ${titleJs} + " logic here.";`;
  const descriptor = spec.outputKind === "image"
    ? `return {kind: "image", label: ${titleJs} + " output", fileName: "${spec.slug}-output.png", dataUrl: output.toDataURL("image/png")};`
    : `return {kind: "${spec.outputKind}", label: ${titleJs} + " output", fileName: "${spec.slug}-output.${spec.outputKind === "json" ? "json" : "txt"}", text: output.${spec.outputKind === "text" ? "value" : "textContent"} || ""};`;
  const persistenceWrite = spec.persistState
    ? `localStorage.setItem("urage-tool-${spec.slug}-input", inputNode.value);`
    : "";
  const persistenceRead = spec.persistState
    ? `inputNode.value = localStorage.getItem("urage-tool-${spec.slug}-input") || "";`
    : "";
  const fileSupport = spec.acceptsFiles
    ? `document.getElementById("tool-file-input").addEventListener("change", event => {
    const file = event.target.files?.[0];
    if (file) status.textContent = "Selected " + file.name + ".";
  });`
    : "";
  const appJs = `(function startTool() {
  "use strict";
  const inputNode = document.getElementById("tool-input");
  const output = document.getElementById("tool-output");
  const status = document.getElementById("tool-status");
  ${persistenceRead}

  function run() {
    const inputValue = inputNode.value.trim();
    ${outputSetup}
    ${persistenceWrite}
    status.textContent = "Output updated.";
  }

  document.getElementById("tool-run-button").addEventListener("click", run);
  ${fileSupport}
  window.__urageToolDescribeCurrentAsset = function describeCurrentAsset() {
    ${descriptor}
  };
  window.__urageToolLoadAssetPayload = function loadAsset(payload) {
    const name = String(payload?.fileName || payload?.name || "dashboard asset");
    inputNode.value = "Received " + name;
    status.textContent = "Loaded " + name + " from the dashboard.";
    return {accepted: true};
  };
}());
`;
  const styleCss = `/* Layout and controls come from shared/css/tool-ui.css, see shared/TOOL_UI.md. */
#tool-input { min-height: 160px; }
.tool-stage > .tool-code { border: 0; border-radius: 0; white-space: pre-wrap; }
`;
  const readme = `# ${spec.title}

${spec.description}

## Purpose

${spec.purpose}

## Dashboard integration

- Uses \`data-dashboard-theme\` and the shared dashboard theme bridge.
- Uses \`dashboard-current-output-autodescribe.js\` and provides an explicit current-output descriptor.
- Uses \`dashboard-tool-bridge.js\` and accepts dashboard asset payloads.
- ${spec.includeSidebar ? "Exposes one dashboard sidebar marker." : "Uses a single-stage layout without a dashboard sidebar marker."}
- Primary output: \`${spec.outputKind}\`.
- File input: ${spec.acceptsFiles ? "enabled" : "disabled"}.
- Local state persistence: ${spec.persistState ? "enabled" : "disabled"}.

Replace the placeholder transformation inside \`app.js\` while preserving these integration hooks.

See [the canonical tool integration contract](../../TOOL_TEMPLATE.md) for every supported option and validation command.
`;
  const manifest = JSON.stringify({
    schemaVersion: 1,
    id: `${spec.category}__${spec.slug}`,
    title: spec.title,
    description: spec.description,
    integration: {
      theme: true,
      currentOutput: true,
      toolBridge: true,
      dashboardSidebar: spec.includeSidebar,
      acceptsFiles: spec.acceptsFiles,
      outputKind: spec.outputKind,
      persistState: spec.persistState
    }
  }, null, 2) + "\n";
  return {"index.html": indexHtml, "app.js": appJs, "style.css": styleCss, "README.md": readme, "tool.json": manifest};
}

export function auditToolScaffoldFiles(files: Record<string, string>): ToolScaffoldAudit[] {
  const html = files["index.html"] || "";
  const app = files["app.js"] || "";
  return [
    {id: "entry", label: "Runnable index.html", passed: /<html[\s>]/i.test(html), detail: "A catalog tool requires index.html."},
    {id: "look", label: "Shared design", passed: html.includes("data-tool-ui") && html.includes("shared/css/tool-ui.css"), detail: "The tool needs data-tool-ui and shared/css/tool-ui.css to look like the others."},
    {id: "theme", label: "Dashboard theme", passed: html.includes("data-dashboard-theme") && html.includes("dashboard-theme.js"), detail: "Theme host and bridge are required."},
    {id: "output", label: "Current output contract", passed: html.includes("dashboard-current-output-autodescribe.js") && app.includes("__urageToolDescribeCurrentAsset"), detail: "Send Resource needs a current-output descriptor."},
    {id: "bridge", label: "Dashboard tool bridge", passed: html.includes("dashboard-tool-bridge.js") && app.includes("__urageToolLoadAssetPayload"), detail: "Tool-to-dashboard and dashboard-to-tool handoff must be wired."},
    {id: "readme", label: "Integration documentation", passed: Boolean(files["README.md"]?.includes("## Dashboard integration")), detail: "The LLM and developers need durable integration guidance."},
    {id: "manifest", label: "Machine-readable manifest", passed: Boolean(files["tool.json"]), detail: "Tool capabilities must be explicit."}
  ];
}

function mergeSubmittedScaffoldFiles(spec: ToolScaffoldSpec, submittedFiles: unknown): Record<string, string> {
  const files = renderToolScaffoldFiles(spec);
  const record = submittedFiles && typeof submittedFiles === "object"
    ? submittedFiles as Record<string, unknown>
    : {};
  for (const [fileName, content] of Object.entries(record)) {
    if (modelEditableScaffoldFiles.has(fileName) && typeof content === "string" && content.trim()) {
      files[fileName] = content.replace(/\r\n/g, "\n");
    }
  }
  return files;
}

export async function createToolFromScaffold(specInput: unknown, submittedFiles?: unknown): Promise<{spec: ToolScaffoldSpec; directory: string; files: string[]; audit: ToolScaffoldAudit[]}> {
  const inputIssues = getToolScaffoldInputIssues(specInput);
  if (inputIssues.length > 0) {
    throw new Error(`Tool specification is incomplete: ${inputIssues.join("; ")}.`);
  }
  const spec = normalizeToolScaffoldSpec(specInput);
  const root = path.resolve(toolsRoot);
  const directory = path.resolve(root, spec.category, spec.slug);
  const relative = path.relative(root, directory);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error("Tool path must stay inside the tools directory.");
  }
  try {
    await access(directory);
    throw new Error(`Tool ${spec.category}/${spec.slug} already exists.`);
  } catch (error) {
    if (error instanceof Error && error.message.includes("already exists")) throw error;
  }
  const files = mergeSubmittedScaffoldFiles(spec, submittedFiles);
  const audit = auditToolScaffoldFiles(files);
  const missing = audit.filter(item => !item.passed);
  if (missing.length > 0) {
    throw new Error(`Tool template is incomplete: ${missing.map(item => item.label).join(", ")}.`);
  }
  await mkdir(directory, {recursive: false});
  await Promise.all(Object.entries(files).map(([fileName, content]) => writeFile(path.join(directory, fileName), content, "utf8")));
  return {spec, directory, files: Object.keys(files), audit};
}
