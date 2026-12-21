// Looks for a newer URage NOW release and newer catalogue tools shortly after
// start and then once a day. Both checks stay silent when offline.
import { checkForAppUpdate } from "./appUpdateCheck.js";
import { checkForToolUpdates, isDevelopmentToolCheckout } from "./resourceHub/toolCatalogDownloadManager.js";

const FIRST_CHECK_DELAY_MS = 20_000;
const CHECK_INTERVAL_MS = 24 * 60 * 60_000;
let scheduled = false;

function enabled(name: string, fallback: boolean): boolean {
  const value = process.env[name]?.trim().toLowerCase();
  if (!value) return fallback;
  return !["0", "false", "off", "no"].includes(value);
}

async function runChecks(): Promise<void> {
  if (!enabled("URAGE_UPDATE_CHECKS", true)) return;
  await checkForAppUpdate();
  // A development checkout is the catalogue repository itself: git keeps it current.
  if (enabled("URAGE_TOOL_UPDATE_CHECKS", !isDevelopmentToolCheckout())) await checkForToolUpdates();
}

export function scheduleUpdateChecks(): void {
  if (scheduled) return;
  scheduled = true;
  const delay = Number(process.env.URAGE_UPDATE_CHECK_DELAY_MS);
  setTimeout(() => {
    void runChecks().catch(() => undefined);
    setInterval(() => void runChecks().catch(() => undefined), CHECK_INTERVAL_MS).unref();
  }, Number.isFinite(delay) && delay >= 0 ? delay : FIRST_CHECK_DELAY_MS).unref();
}
