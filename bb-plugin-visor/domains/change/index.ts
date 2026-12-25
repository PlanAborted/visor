// The change domain: what the user did on the page of a task's change, kept on the server so the laptop and the phone agree.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { serial } from "../../kernel/index.js";
import { CHANGE_CHANGED, changeKey, changeStateSchema, type ChangeState, type RpcInput } from "../../model/index.js";

const stateKey = (threadId: string) => `change:${threadId}`;

export function createChange(bb: BbPluginApi) {
  /** The phone and the laptop can write at once: one write of a thread at a time, so neither loses the other's. */
  const turn = serial();
  const read = async (threadId: string): Promise<ChangeState> => changeStateSchema.parse((await bb.storage.kv.get<unknown>(stateKey(threadId))) ?? {});
  bb.events.on("thread.deleted", ({ thread }) => bb.storage.kv.delete(stateKey(thread.id)).catch((cause) => bb.log.warn(`what the user did on the change of ${thread.id} is not forgotten: ${String(cause)}`)));
  const handlers = {
    change_state: ({ threadId }: RpcInput<"change_state">) => read(threadId),
    change_read: ({ threadId, repo, path, mark }: RpcInput<"change_read">) => turn(threadId, async () => {
      const before = await read(threadId);
      await bb.storage.kv.set(stateKey(threadId), { ...before, read: { ...before.read, [changeKey({ repo, path })]: mark } });
      bb.realtime.publish(CHANGE_CHANGED, { threadId });
      return null;
    }),
  };
  return { handlers };
}
