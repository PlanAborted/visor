// The change domain: what the user did on the page of a task's change, kept on the server so the laptop and the phone
// agree: the files they read, and the notes on its lines, which one press sends to the task's session (read/notes.ts).
import { randomUUID } from "node:crypto";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { serial, type Kernel } from "../../kernel/index.js";
import { CHANGE_CHANGED, changeKey, changeStateSchema, count, type ChangeState, type RpcInput, type Task } from "../../model/index.js";
import { notesMessage, notesSaid, notesWay, NotesWay } from "../../read/notes.js";
import type { Tasks } from "../tasks/index.js";

const stateKey = (threadId: string) => `change:${threadId}`;

export interface ChangeDeps {
  requireTask: Tasks["requireTask"];
  tell: Kernel["tell"];
  /** Send the waiting report back with the user's words (the build domain). */
  sendBack(input: RpcInput<"built_decide">): Promise<Task>;
}

export function createChange(bb: BbPluginApi, { requireTask, tell, sendBack }: ChangeDeps) {
  /** The phone and the laptop can write at once: one write of a thread at a time, so neither loses the other's. */
  const turn = serial();
  const read = async (threadId: string): Promise<ChangeState> => changeStateSchema.parse((await bb.storage.kv.get<unknown>(stateKey(threadId))) ?? {});
  async function write(threadId: string, change: (before: ChangeState) => ChangeState): Promise<void> {
    await bb.storage.kv.set(stateKey(threadId), change(await read(threadId)));
    bb.realtime.publish(CHANGE_CHANGED, { threadId });
  }
  bb.events.on("thread.deleted", ({ thread }) => bb.storage.kv.delete(stateKey(thread.id)).catch((cause) => bb.log.warn(`what the user did on the change of ${thread.id} is not forgotten: ${String(cause)}`)));

  const handlers = {
    change_state: ({ threadId }: RpcInput<"change_state">) => read(threadId),
    change_read: ({ threadId, repo, path, mark }: RpcInput<"change_read">) => turn(threadId, async () => {
      await write(threadId, (before) => ({ ...before, read: { ...before.read, [changeKey({ repo, path })]: mark } }));
      return null;
    }),
    change_note: ({ threadId, note }: RpcInput<"change_note">) => turn(threadId, async () => {
      await write(threadId, (before) => ({ ...before, notes: [...before.notes, { ...note, id: randomUUID() }] }));
      return null;
    }),
    change_unnote: ({ threadId, id }: RpcInput<"change_unnote">) => turn(threadId, async () => {
      await write(threadId, (before) => ({ ...before, notes: before.notes.filter((note) => note.id !== id) }));
      return null;
    }),
    // In the thread's turn, so a second press, on the other device, finds no note to send again. A send that fails keeps them.
    change_send: ({ threadId }: RpcInput<"change_send">) => turn(threadId, async () => {
      const { notes } = await read(threadId);
      if (notes.length === 0) throw new Error("These notes were sent already.");
      const task = await requireTask(threadId);
      const to = notesWay(task, (await bb.sdk.threads.get({ threadId })).archivedAt != null);
      if ("refusal" in to) throw new Error(to.refusal);
      if (to.way === NotesWay.sendBack) await sendBack({ threadId, version: task.built!.version, decision: "send-back", note: `${count(notes.length, "note")} on its lines:\n${notesSaid(notes)}` });
      else await tell(threadId, notesMessage(notes, to.way), "steer-if-active");
      await write(threadId, (before) => ({ ...before, notes: [] }));
      return null;
    }),
  };
  return { handlers };
}
