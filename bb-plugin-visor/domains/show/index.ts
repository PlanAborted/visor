// The show domain: the user records what to change instead of typing it. A pane starts a show, show-tell records it on
// the Mac (host/show.ts) into the thread's storage, and its result becomes the user's message: the transcript as text
// and the frames as images, with the show's video and mic for the session alone.
import { basename, dirname, join } from "node:path";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { serial, THREAD_NOT_FOUND, untilAborted, type Kernel, type ShownPart } from "../../kernel/index.js";
import {
  SHOW_HOST_MARGIN_MS,
  SHOW_KEEP_MS,
  SHOW_WAIT_SLICE_MS,
  SHOWS,
  ShowStatus,
  showDetail,
  showLines,
  showWords,
  type HostClient,
  type RpcInput,
  type ShowFolder,
  type ShowResult,
} from "../../model/index.js";

/** show-tell writes each frame as a JPEG. */
const FRAME_MIME = "image/jpeg";

/** The pill names the thread it shows for; a thread with no title yet is this one. */
const UNTITLED = "this thread";

/** The one queue of the cleanups: two never list and delete the same folders at once. */
const SWEEP_KEY = "show-sweep";
/** The background service that cleans up at load, for what closed or aged while the plugin was down. */
export const SHOW_SWEEP_SERVICE = "show-sweep";

export interface ShowDeps {
  host: HostClient;
  tell: Kernel["tell"];
  showing: Kernel["showing"];
  /** The threads of the open tasks. */
  openThreads: () => Promise<string[]>;
  /** The chief's thread, whose storage the cleanup lists from, null while there is no chief. */
  chiefId: () => string | null;
  /** show-tell's built binary, as the tools setting names it. */
  showTell: () => Promise<string>;
}

/** What a press carries that a show changes: its words, under `note` on a decide or a card, `words` on an intent answer. */
type Shown<Key extends string> = { threadId: string; showId?: string | undefined } & Record<Key, string | null>;

export function createShow(bb: BbPluginApi, { host, tell, showing, openThreads, chiefId, showTell }: ShowDeps) {
  const placeOf = async (threadId: string, showId: string) => {
    const storage = await bb.sdk.threads.storageLocation({ threadId });
    return { hostId: storage.hostId, out: `${storage.storageRootPath}/${SHOWS}/${showId}` };
  };

  /**
   * A sent show as the user's message: the lines they see, then its frames uploaded as the thread's project
   * attachments, as a pasted image is, since bb draws a message's image only from an attachment, and its detail for
   * the session alone. `said` is what the user said in it, which the quote checks take for their words.
   */
  async function message(threadId: string, showId: string, result: ShowResult): Promise<{ lines: string[]; parts: ShownPart[]; said: string[] }> {
    const frames = result.frames ?? [];
    const [{ hostId }, { projectId }] = await Promise.all([bb.sdk.threads.storageLocation({ threadId }), bb.sdk.threads.get({ threadId })]);
    const { frames: bytes } = await host.call("showFrames", { paths: frames.map((frame) => frame.path) }, { hostId });
    const images = await Promise.all(
      bytes.map(async (base64, index) => {
        const uploaded = await bb.sdk.projects.attachments.upload({
          projectId,
          clientFile: Buffer.from(base64, "base64"),
          filename: basename(frames[index]!.path),
          mimeType: FRAME_MIME,
        });
        return { type: "localImage" as const, path: uploaded.path };
      }),
    );
    const detail = showDetail(result, showId);
    const forSession: ShownPart[] = detail ? [{ type: "text", text: detail, mentions: [], visibility: "agent-only" }] : [];
    return { lines: showLines(result), parts: [...images, ...forSession], said: showWords(result) };
  }

  /** A show's result once it was sent, read again from its folder; refused while it records or when it was not sent. */
  async function sentResult(threadId: string, showId: string): Promise<ShowResult> {
    const { hostId, out } = await placeOf(threadId, showId);
    const { result } = await host.call("showWait", { out, waitMs: 0 }, { hostId, timeoutMs: SHOW_HOST_MARGIN_MS });
    if (result?.status !== ShowStatus.sent) {
      const why = result ? [result.status, ...(result.error ? [result.error] : [])].join(": ") : "still recording";
      throw new Error(`Show ${showId} has no sent result to send (${why}).`);
    }
    return result;
  }

  /**
   * A pane's press that can carry a show: its words (the note, or an intent answer's words) gain what the user said,
   * and the message the press sends the session carries the frames and the show's detail. A press with no show runs as it is.
   */
  function withShow<Key extends string, Input extends Shown<Key>, Output>(
    press: (input: Input) => Promise<Output>,
    key: Key,
  ): (input: Input) => Promise<Output> {
    return async (input) => {
      if (!input.showId) return press(input);
      const { lines, parts, said } = await message(input.threadId, input.showId, await sentResult(input.threadId, input.showId));
      const typed = input[key];
      const words = [...(typed ? [typed, ""] : []), ...lines].join("\n");
      return showing(input.threadId, parts, [...(typed ? [typed] : []), ...said], () => press({ ...input, [key]: words }));
    };
  }

  const turn = serial();

  /**
   * Record that a task started from a show: the cleanup keeps its files until every such task closed. It runs in the
   * cleanup's queue, so a cleanup never deletes the folder while the record is written.
   */
  function started(threadId: string, showId: string, taskId: string): Promise<void> {
    return turn(SWEEP_KEY, async () => {
      const { hostId, out } = await placeOf(threadId, showId);
      await host.call("showStarted", { out, taskId }, { hostId });
    });
  }

  /** A thread bb archived, deleted or no longer holds; a read that fails otherwise fails the cleanup. */
  const closedOf = () => {
    const known = new Map<string, Promise<boolean>>();
    return (threadId: string) => {
      const read = known.get(threadId) ??
        bb.sdk.threads.get({ threadId }).then(
          (thread) => Boolean(thread.archivedAt || thread.deletedAt),
          (cause: { code?: string }) => {
            if (cause.code === THREAD_NOT_FOUND) return true;
            throw cause;
          },
        );
      known.set(threadId, read);
      return read;
    };
  };

  /**
   * Why a show's folder goes, or null while it stays. A show stays while it records. One that started tasks goes once
   * every one of them closed, whatever its own thread does. Any other goes with its thread's close, stays while its
   * thread is an open task, and else goes once it is SHOW_KEEP_MS old.
   */
  async function goes(show: ShowFolder, open: Set<string>, closed: (threadId: string) => Promise<boolean>): Promise<string | null> {
    if (show.recording) return null;
    if (show.started.length > 0) return (await Promise.all(show.started.map(closed))).every(Boolean) ? "every task it started closed" : null;
    if (await closed(show.threadId)) return "its thread closed";
    if (open.has(show.threadId)) return null;
    return Date.now() - Number(show.showId) >= SHOW_KEEP_MS ? "it started no task and its age passed the keep" : null;
  }

  /**
   * Delete the folder of every show in the thread storage that the rule lets go: the storage is listed from the
   * chief's thread, or from `fromThreadId` while there is no chief. Each delete is logged with its reason.
   */
  function sweep(fromThreadId: string | null): Promise<void> {
    return turn(SWEEP_KEY, async () => {
      const from = chiefId() ?? fromThreadId;
      if (!from) return;
      const { hostId, storageRootPath } = await bb.sdk.threads.storageLocation({ threadId: from });
      const root = dirname(storageRootPath);
      const { shows } = await host.call("showFolders", { root }, { hostId });
      const open = new Set(await openThreads());
      const closed = closedOf();
      for (const show of shows) {
        const why = await goes(show, open, closed);
        if (!why) continue;
        await host.call("showDelete", { out: join(root, show.threadId, SHOWS, show.showId) }, { hostId });
        bb.log.info(`show ${show.showId} of ${show.threadId} deleted: ${why}`);
      }
    });
  }

  /** A cleanup run on an event, which never fails the event: its failure is logged. */
  const sweepOn = (why: string, fromThreadId: string | null) =>
    sweep(fromThreadId).catch((cause: unknown) => bb.log.warn(`the shows not cleaned up on ${why}: ${String(cause)}`));

  bb.events.on("thread.archived", ({ thread }) => void sweepOn(`the archive of ${thread.id}`, thread.id));
  bb.events.on("thread.deleted", ({ thread }) => void sweepOn(`the delete of ${thread.id}`, null));
  // bb refuses host calls while the factory runs: the cleanup at load runs as a service, which bb starts once the
  // factory completes. Its start holds until the abort.
  bb.background.service(SHOW_SWEEP_SERVICE, {
    start: (signal) => {
      void sweepOn("the plugin's start", null);
      return untilAborted(signal);
    },
  });

  const handlers = {
    show_start: async ({ threadId }: RpcInput<"show_start">) => {
      const showId = String(Date.now());
      const { hostId, out } = await placeOf(threadId, showId);
      const label = (await bb.sdk.threads.get({ threadId })).title || UNTITLED;
      await host.call("showStart", { out, label, bin: await showTell() }, { hostId });
      void sweepOn(`the start of show ${showId}`, threadId);
      return { showId };
    },
    show_wait: async ({ threadId, showId }: RpcInput<"show_wait">) => {
      const { hostId, out } = await placeOf(threadId, showId);
      return host.call("showWait", { out, waitMs: SHOW_WAIT_SLICE_MS }, { hostId, timeoutMs: SHOW_WAIT_SLICE_MS + SHOW_HOST_MARGIN_MS });
    },
    /** Send a sent show to its thread as the user's message, a steer of a running turn, after what they typed: the result is read again from the show's folder. */
    show_send: async ({ threadId, showId, note }: RpcInput<"show_send">) => {
      const { lines, parts, said } = await message(threadId, showId, await sentResult(threadId, showId));
      await showing(threadId, parts, [...(note ? [note] : []), ...said], () => tell(threadId, [...(note ? [note, ""] : []), ...lines], "steer-if-active"));
      return null;
    },
  };

  return { handlers, message, sentResult, started, withShow };
}
export type Show = ReturnType<typeof createShow>;
