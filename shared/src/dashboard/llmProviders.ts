// Every LLM provider the app can talk to. Add new ones here first; the
// server, settings API and menus read this list.
export const llmProviderIds = ["ollama", "lmstudio", "llamacpp", "strata", "basalt", "basaltampere"] as const;
export type LlmProviderId = typeof llmProviderIds[number];

export const llmProviderLabels: Record<LlmProviderId, string> = {
  ollama: "Ollama",
  lmstudio: "LM Studio",
  llamacpp: "llama.cpp",
  strata: "Strata",
  basalt: "Basalt",
  basaltampere: "Basalt Ampere"
};

export function isLlmProviderId(value: unknown): value is LlmProviderId {
  return typeof value === "string" && (llmProviderIds as readonly string[]).includes(value);
}
