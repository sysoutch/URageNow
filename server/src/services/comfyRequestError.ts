import { asArray, asRecord } from "./model3d/primitives.js";

/** ComfyUI explains a refused workflow per node; a bare status code tells the user nothing. */
export async function createComfyRequestError(response: Response, pathname: string): Promise<Error> {
  const body = asRecord(await response.json().catch(() => null));
  const reasons = Object.values(asRecord(body?.node_errors) ?? {}).flatMap(node =>
    asArray(asRecord(node)?.errors).map(entry => {
      const error = asRecord(entry);
      return [error?.message, error?.details].filter(part => typeof part === "string" && part).join(": ");
    })
  ).filter(Boolean);
  const general = asRecord(body?.error)?.message;
  const reason = [...new Set(reasons)].slice(0, 3).join("; ") || (typeof general === "string" ? general : "");
  return new Error(`ComfyUI request failed (${response.status}) for ${pathname}.${reason ? ` ${reason}` : ""}`);
}
