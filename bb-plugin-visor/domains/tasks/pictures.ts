// The sizes of the pictures a task shows, kept on the task before what shows them: a page then holds each one's room
// from its first draw.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import type { HostClient, Task } from "../../model/index.js";
import { messageOf } from "../../kernel/index.js";

export type KeepPictures = ReturnType<typeof createKeepPictures>;

export function createKeepPictures(bb: BbPluginApi, { host, updateTask }: { host: HostClient; updateTask: (threadId: string, change: (task: Task) => Task) => Promise<Task> }) {
  const sizesOf = async (threadId: string, files: string[]): Promise<Task["pictures"]> => {
    try {
      const storage = await bb.sdk.threads.storageLocation({ threadId });
      const { sizes, unread } = await host.call("pictureSizes", { root: storage.storageRootPath, files }, { hostId: storage.hostId });
      if (unread.length > 0) bb.log.warn(`no size read of ${unread.join(", ")}, for ${threadId}`);
      return sizes;
    } catch (cause) {
      bb.log.warn(`the sizes of the pictures of ${threadId} not read: ${messageOf(cause)}`);
      return {};
    }
  };
  /** Files are absolute, or paths in the thread's storage folder. One whose size cannot be read refuses nothing, and keeps no size an older file of its name had. */
  return async (threadId: string, files: readonly string[]): Promise<void> => {
    if (files.length === 0) return;
    const sizes = await sizesOf(threadId, [...new Set(files)]);
    await updateTask(threadId, (latest) => ({ ...latest, pictures: { ...Object.fromEntries(Object.entries(latest.pictures).filter(([file]) => !files.includes(file))), ...sizes } }));
  };
}
