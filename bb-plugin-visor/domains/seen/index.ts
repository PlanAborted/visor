// The seen domain: which asks of a task the user looked at, kept on the server so the laptop and the phone agree.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { serial } from "../../kernel/index.js";
import { SEEN_CHANGED, seenSchema, type RpcInput, type Seen } from "../../model/index.js";

const PREFIX = "seen:";
const seenKey = (threadId: string) => `${PREFIX}${threadId}`;

export function createSeen(bb: BbPluginApi) {
  /** The phone and the laptop can write at once: one write of a thread at a time, so neither loses the other's. */
  const turn = serial();
  bb.events.on("thread.deleted", ({ thread }) => bb.storage.kv.delete(seenKey(thread.id)).catch((cause) => bb.log.warn(`what the user saw of ${thread.id} is not forgotten: ${String(cause)}`)));
  const handlers = {
    seen_all: async (): Promise<Record<string, Seen>> => {
      const seen: Record<string, Seen> = {};
      for (const key of await bb.storage.kv.list(PREFIX)) seen[key.slice(PREFIX.length)] = seenSchema.parse(await bb.storage.kv.get<unknown>(key));
      return seen;
    },
    // The page names every ask that waits, so one decided since is forgotten here.
    seen_set: ({ threadId, keys, waits }: RpcInput<"seen_set">) => turn(threadId, async () => {
      const before = seenSchema.parse((await bb.storage.kv.get<unknown>(seenKey(threadId))) ?? {});
      const kept = Object.entries(before).filter(([key]) => waits.includes(key));
      const now = Date.now();
      await bb.storage.kv.set(seenKey(threadId), { ...Object.fromEntries(kept), ...Object.fromEntries(keys.map((key) => [key, now])) });
      bb.realtime.publish(SEEN_CHANGED, { threadId });
      return null;
    }),
  };
  return { handlers };
}
