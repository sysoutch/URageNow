import {
  getOwnServerBaseUrl,
  getProviderLabel,
  buildLmStudioUrl,
  getDefaultProvider,
  getActiveLlmProvider,
  resolveLlmConnectionSettings,
  resolveOpenAiCompatibleSettings,
  type LlmProvider,
  type ResolvedLlmConnectionSettings
} from "./runtime.js";

// Basalt runs on NVIDIA Blackwell cards, Basalt Ampere on RTX 30, RTX 40
// and A-series cards. Both answer the same API and call themselves "basalt".

export type BasaltProvider = "basalt" | "basaltampere";

export function isBasaltProvider(provider: LlmProvider): provider is BasaltProvider {
  return provider === "basalt" || provider === "basaltampere";
}

/**
 * Whether a server's model entry belongs to this provider. Strata and both
 * Basalts default to port 8080, so each must skip the other's server.
 */
export function isModelOwnedByProvider(provider: LlmProvider, ownedBy: unknown): boolean {
  const owner = typeof ownedBy === "string" ? ownedBy.trim().toLowerCase() : "";
  if (isBasaltProvider(provider)) return !owner || owner === "basalt";
  if (provider === "strata") return owner !== "basalt";
  return true;
}

export function isBlackwellGpuName(name: string): boolean {
  return /\bRTX\s*50[5-9]0\b|blackwell|\bspark\b|\bGB\d{2,3}\b|\bB[23]00\b/i.test(name);
}

function comparableUrl(url: string): string {
  return url.trim().toLowerCase().replace("//localhost", "//127.0.0.1").replace(/\/+$/, "").replace(/\/v1$/, "");
}

async function readGpuName(settings: ResolvedLlmConnectionSettings): Promise<string> {
  try {
    const response = await fetch(buildLmStudioUrl("/status", settings), {signal: AbortSignal.timeout(2_500)});
    const payload = await response.json() as {machine?: {gpu?: {name?: unknown}}};
    return response.ok && typeof payload.machine?.gpu?.name === "string" ? payload.machine.gpu.name : "";
  } catch {
    return "";
  }
}

/**
 * When both Basalt providers point at one address there is only one server.
 * Says which provider it counts as: the selected one, otherwise the one that
 * fits its graphics card. Returns null when the addresses differ.
 */
export async function resolveSharedBasaltProvider(settings = resolveLlmConnectionSettings()): Promise<BasaltProvider | null> {
  if (comparableUrl(settings.basaltBaseUrl) !== comparableUrl(settings.basaltAmpereBaseUrl)) return null;
  for (const selected of [getActiveLlmProvider(), getDefaultProvider()]) {
    if (isBasaltProvider(selected)) return selected;
  }
  return isBlackwellGpuName(await readGpuName(resolveOpenAiCompatibleSettings("basalt", settings))) ? "basalt" : "basaltampere";
}

/** Whether a Basalt server answers at this provider's address, also while it still loads its model. */
export async function isBasaltServerRunning(provider: BasaltProvider, baseUrl?: string): Promise<boolean> {
  const settings = resolveLlmConnectionSettings();
  const url = baseUrl ?? getOwnServerBaseUrl(provider, settings) ?? "";
  try {
    const health = `${url.replace(/\/+$/, "").replace(/\/v1$/i, "")}/health`;
    const response = await fetch(health, {signal: AbortSignal.timeout(1_500)});
    const payload = await response.json() as {service?: unknown};
    if (payload.service !== "basalt") return false;
  } catch {
    return false;
  }
  const shared = await resolveSharedBasaltProvider(settings);
  return shared === null || shared === provider;
}

/** Loads a model, or unloads it to free the graphics card. Basalt loads it again on the next request. */
export async function controlBasaltModel(provider: BasaltProvider, action: "load" | "unload", model: string): Promise<void> {
  const settings = resolveOpenAiCompatibleSettings(provider, resolveLlmConnectionSettings());
  const response = await fetch(buildLmStudioUrl(`/${action}`, settings), {
    method: "POST",
    headers: {"content-type": "application/json"},
    body: JSON.stringify({model})
  });
  const payload = await response.json().catch(() => null) as {status?: unknown; error?: {message?: unknown}} | null;
  if (!response.ok) {
    const detail = typeof payload?.error?.message === "string" ? payload.error.message : `status ${response.status}`;
    throw new Error(`${getProviderLabel(provider)} could not ${action} "${model}": ${detail}`);
  }
  if (payload?.status === "unsupported") {
    throw new Error(`${getProviderLabel(provider)} cannot ${action} "${model}" while it is running.`);
  }
}
