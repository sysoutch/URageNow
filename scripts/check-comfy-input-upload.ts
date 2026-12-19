import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { resolveRepoPath } from "../server/src/config/repositoryPaths.js";
import { uploadComfyInputFile } from "../server/src/services/comfyInputUpload.js";
import { createComfyRequestError } from "../server/src/services/comfyRequestError.js";
import { updateComfyRuntimeSettings } from "../server/src/services/comfyRuntimeSettings.js";

let status = 200;
let received = "";
const server = createServer((request, response) => {
  const chunks: Buffer[] = [];
  request.on("data", chunk => chunks.push(chunk));
  request.on("end", () => {
    received = `${request.url} ${Buffer.concat(chunks).toString("latin1")}`;
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify({ name: "wobble (1).png", subfolder: "", type: "input" }));
  });
});
await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
const address = server.address();
assert.ok(address && typeof address === "object");
const baseUrl = `http://127.0.0.1:${address.port}`;
const sharedDirectory = await mkdtemp(path.join(os.tmpdir(), "urage-comfy-input-"));
const upload = () => uploadComfyInputFile({ target: "model", fileName: "wobble.png", data: Buffer.from("picture") });

try {
  // The installed app once saved a folder inside itself; ComfyUI never saw files written there.
  const insideApp = resolveRepoPath("server");
  updateComfyRuntimeSettings({ comfyUiModelBaseUrl: baseUrl, comfyUiInputDir: insideApp });
  assert.equal(await upload(), "wobble (1).png", "The name ComfyUI stored the file under must be used.");
  assert.match(received, /^\/upload\/image [\s\S]*filename="wobble\.png"[\s\S]*picture/);

  status = 413;
  await assert.rejects(upload(), /rejected the upload of wobble\.png \(413\)/);
  assert.equal(existsSync(path.join(insideApp, "wobble.png")), false, "Never fall back to a folder inside the app.");
  updateComfyRuntimeSettings({ comfyUiInputDir: sharedDirectory });
  assert.equal(await upload(), "wobble.png");
  assert.equal(await upload(), "wobble_1.png");
  assert.deepEqual((await readdir(sharedDirectory)).sort(), ["wobble.png", "wobble_1.png"]);

  assert.equal(updateComfyRuntimeSettings({ comfyUiInputDir: "" }).comfyUiInputDir, "", "The optional folder can be cleared.");
  updateComfyRuntimeSettings({ comfyUiModelBaseUrl: "http://127.0.0.1:9" });
  await assert.rejects(upload(), /not reachable/);

  const refusal = new Response(JSON.stringify({
    error: { message: "Prompt outputs failed validation" },
    node_errors: { 204: { errors: [{ message: "Custom validation failed for node", details: "Invalid image file: wobble.png" }] } }
  }), { status: 400 });
  assert.match((await createComfyRequestError(refusal, "/prompt")).message, /\(400\) for \/prompt\. Custom validation failed for node: Invalid image file/);
} finally {
  server.close();
  await rm(sharedDirectory, { recursive: true, force: true });
}

console.log("ComfyUI input upload validation passed.");
