import assert from "node:assert/strict";
import {
  getProviderLabel,
  getProviderPriority,
  parseModelSelectionValue,
  resolveLlmConnectionSettings,
  resolveOpenAiCompatibleSettings
} from "@urage/server/services/llm/runtime";
import { optionalAliasedString } from "@urage/server/config/appConfig";

assert.deepEqual(parseModelSelectionValue("llamacpp::local-model", "ollama"), {
  provider: "llamacpp",
  model: "local-model"
});
assert.equal(getProviderLabel("llamacpp"), "llama.cpp");
assert.deepEqual(getProviderPriority("llamacpp"), ["llamacpp", "ollama", "lmstudio", "strata", "basalt", "basaltampere"]);
assert.deepEqual(parseModelSelectionValue("strata::gemma-4-26b", "ollama"), {
  provider: "strata",
  model: "gemma-4-26b"
});
assert.equal(getProviderLabel("strata"), "Strata");
assert.deepEqual(getProviderPriority("strata"), ["strata", "ollama", "lmstudio", "llamacpp", "basalt", "basaltampere"]);
const strataSettings = resolveOpenAiCompatibleSettings("strata", resolveLlmConnectionSettings({ strataBaseUrl: "http://127.0.0.1:8080/v1" }));
assert.equal(strataSettings.lmStudioBaseUrl, "http://127.0.0.1:8080/v1");
assert.equal(resolveOpenAiCompatibleSettings("lmstudio", strataSettings).lmStudioBaseUrl, "http://127.0.0.1:8080/v1");
const lmStudioSettings = resolveLlmConnectionSettings({ lmStudioBaseUrl: "http://127.0.0.1:1234/v1", strataBaseUrl: "http://127.0.0.1:8080/v1" });
assert.equal(resolveOpenAiCompatibleSettings("lmstudio", lmStudioSettings).lmStudioBaseUrl, "http://127.0.0.1:1234/v1");

// Basalt and Basalt Ampere each use their own URL.
const basaltSettings = resolveLlmConnectionSettings({ basaltBaseUrl: "http://127.0.0.1:8088/v1", basaltAmpereBaseUrl: "http://127.0.0.1:8089/v1" });
for (const [provider, label, url] of [["basalt", "Basalt", "http://127.0.0.1:8088/v1"], ["basaltampere", "Basalt Ampere", "http://127.0.0.1:8089/v1"]] as const) {
  assert.deepEqual(parseModelSelectionValue(`${provider}::qwen4`, "ollama"), { provider, model: "qwen4" });
  assert.equal(getProviderLabel(provider), label);
  assert.equal(getProviderPriority(provider)[0], provider);
  assert.equal(resolveOpenAiCompatibleSettings(provider, basaltSettings).lmStudioBaseUrl, url);
}

const primaryName = "URAGE_TEST_OPENAI_COMPATIBLE_VALUE";
const legacyName = "URAGE_TEST_LMSTUDIO_VALUE";
const originalPrimary = process.env[primaryName];
const originalLegacy = process.env[legacyName];
try {
  process.env[legacyName] = "legacy";
  delete process.env[primaryName];
  assert.equal(optionalAliasedString(primaryName, legacyName, "fallback"), "legacy");
  process.env[primaryName] = "preferred";
  assert.equal(optionalAliasedString(primaryName, legacyName, "fallback"), "preferred");
} finally {
  if (originalPrimary === undefined) delete process.env[primaryName];
  else process.env[primaryName] = originalPrimary;
  if (originalLegacy === undefined) delete process.env[legacyName];
  else process.env[legacyName] = originalLegacy;
}

console.log("LLM provider validation passed.");
