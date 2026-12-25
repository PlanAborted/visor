// What the user did on the page of a task's change, read and written: the files they read and the notes they left, on any device.
import { useCallback, useEffect, useRef } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { CHANGE_CHANGED, changeKey, type ChangeNote, type ChangeState } from "../model";
import { patchMark } from "../model/patch";
import { useReadAgain, type Read } from "./data";
import { useLive } from "./live";

export function useChangeState(threadId: string): Read<ChangeState> {
  const rpc = useRpc<typeof rpcContract>();
  const [state, again] = useReadAgain(() => rpc.call("change_state", { threadId }), [rpc, threadId]);
  const heard = useCallback((payload: unknown) => {
    if ((payload as { threadId?: string } | null)?.threadId === threadId) again();
  }, [again, threadId]);
  useLive([CHANGE_CHANGED], again, heard);
  return state;
}

/** Whether the user read the file as it is now: one that changed since stands as not read. */
export const isRead = (state: Read<ChangeState>, file: { repo: string; path: string; patch: string }): boolean =>
  state.at === "ready" && state.data.read[changeKey(file)] === patchMark(file.patch);

/** The notes not sent yet, on one file or on the whole change. */
export const notesOf = (state: Read<ChangeState>, file?: { repo: string; path: string }): readonly ChangeNote[] =>
  state.at === "ready" ? state.data.notes.filter((note) => !file || changeKey(note) === changeKey(file)) : [];

/** Marks the file the user opened as read, once for each change of it. */
export function useMarkRead(threadId: string, state: Read<ChangeState>, file: { repo: string; path: string; patch: string } | null): void {
  const rpc = useRpc<typeof rpcContract>();
  const sent = useRef(new Set<string>());
  useEffect(() => {
    if (!file || state.at !== "ready" || isRead(state, file) || document.visibilityState !== "visible") return;
    const mark = patchMark(file.patch);
    const once = `${changeKey(file)} ${mark}`;
    if (sent.current.has(once)) return;
    sent.current.add(once);
    // A mark that is not kept leaves the file as not read, and the next look at it tries again.
    rpc.call("change_read", { threadId, repo: file.repo, path: file.path, mark }).catch(() => sent.current.delete(once));
  });
}
