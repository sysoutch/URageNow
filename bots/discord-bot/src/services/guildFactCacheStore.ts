import { readJsonFile, writeJsonFile } from "@urage/shared/runtime/jsonFileStore";
import path from "node:path";
import { appConfig } from "@urage/server/config/appConfig";

export interface CachedGuildFactRecord {
  guildId: string;
  key: string;
  value: string;
  checkedAt: string;
}

interface StoredGuildFactCache {
  guilds: Record<string, Record<string, CachedGuildFactRecord>>;
}

const dataDirectory = path.resolve(appConfig.dataDirectory);
const storePath = path.join(dataDirectory, "guild-fact-cache.json");
let guildFactCacheMutationQueue: Promise<unknown> = Promise.resolve();

async function readStore(): Promise<StoredGuildFactCache> {
  const parsed = await readJsonFile<Partial<StoredGuildFactCache>>(storePath, (): StoredGuildFactCache => ({ guilds: {} }));
  return {
    guilds: parsed.guilds ?? {}
  };
}

async function writeStore(store: StoredGuildFactCache): Promise<void> {
  await writeJsonFile(storePath, store);
}

export async function getCachedGuildFact(
  guildId: string,
  key: string
): Promise<CachedGuildFactRecord | null> {
  const store = await readStore();
  return store.guilds[guildId]?.[key] ?? null;
}

export async function upsertCachedGuildFact(
  input: CachedGuildFactRecord
): Promise<CachedGuildFactRecord> {
  const record: CachedGuildFactRecord = {
    guildId: input.guildId.trim(),
    key: input.key.trim(),
    value: input.value.trim(),
    checkedAt: input.checkedAt
  };

  const task = guildFactCacheMutationQueue.then(async () => {
    const store = await readStore();
    const guildFacts = store.guilds[record.guildId] ?? {};
    guildFacts[record.key] = record;
    store.guilds[record.guildId] = guildFacts;
    await writeStore(store);
  });

  guildFactCacheMutationQueue = task.catch(() => undefined);
  await task;
  return record;
}
