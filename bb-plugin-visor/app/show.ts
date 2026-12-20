// A show from bb's composer: the press starts show-tell on the Mac, and once the user presses Escape the show is sent
// to the thread it was pressed in, after what they typed there, and bb opens that thread again if they moved away
// (domains/show/ sends it). One show runs at a time: a second press while one runs does nothing.
import { useSyncExternalStore } from "react";
import { ShowStatus, type ShowResult } from "../model/index.js";

export const ShowPhase = { recording: "recording", sending: "sending" } as const;
export type ShowPhase = (typeof ShowPhase)[keyof typeof ShowPhase];
export type ShowState = { threadId: string; phase: ShowPhase } | null;

/** What a show calls: the plugin's rpc, the composer it was pressed in, and bb's navigation. */
export interface ShowDeps {
  start(threadId: string): Promise<{ showId: string }>;
  wait(threadId: string, showId: string): Promise<{ result: ShowResult | null }>;
  send(threadId: string, showId: string, note: string | null): Promise<null>;
  /** The composer's text when the show ends, and a way to clear it once it went with the show. */
  draft: { text(): string; clear(): void };
  /** The thread bb shows now, or null on a page with none. */
  shownThread(): string | null;
  openThread(threadId: string): void;
  failed(error: string): void;
}

/**
 * A wait that failed is tried again after this: the show still records on the Mac, and a plugin reload, which the
 * sync job runs on each change of the plugin, answers again within about a second.
 */
const WAIT_AGAIN_MS = 1000;

let state: ShowState = null;
const listeners = new Set<() => void>();
function set(next: ShowState): void {
  state = next;
  for (const listener of listeners) listener();
}

export function useShow(): ShowState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}

/** The thread to open again when the show ends: the one pressed in, unless bb already shows it. */
export function backTo(pressed: string, shown: string | null): string | null {
  return shown === pressed ? null : pressed;
}

/** Record a show for a thread and send it there; null when another show runs, else how it ended. */
export async function runShow(threadId: string, deps: ShowDeps): Promise<ShowResult["status"] | null> {
  if (state) return null;
  set({ threadId, phase: ShowPhase.recording });
  try {
    const { showId } = await deps.start(threadId);
    let result: ShowResult | null = null;
    while (!result) {
      result = await deps.wait(threadId, showId).then(
        (answer) => answer.result,
        async () => (await new Promise((done) => setTimeout(done, WAIT_AGAIN_MS)), null),
      );
    }
    if (result.status === ShowStatus.failed) deps.failed(result.error ?? "The show failed.");
    if (result.status !== ShowStatus.sent) return result.status;
    set({ threadId, phase: ShowPhase.sending });
    const back = backTo(threadId, deps.shownThread());
    if (back) deps.openThread(back);
    const note = deps.draft.text().trim();
    await deps.send(threadId, showId, note || null);
    if (note) deps.draft.clear();
    return result.status;
  } catch (cause) {
    deps.failed(cause instanceof Error ? cause.message : String(cause));
    return ShowStatus.failed;
  } finally {
    set(null);
  }
}
