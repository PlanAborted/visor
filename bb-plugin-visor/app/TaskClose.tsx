// Closing a task from its pane: the press, and what a first press found left in its worktrees.
import { useEffect, useRef, useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import { count, type Left } from "../model";
import { Failed, ink, reasonOf, space, tone, type, useArming } from "./ui";
import { RepoChip } from "./glyphs";

/**
 * Close a task: its thread is archived, and its session is told nothing.
 * While a worktree holds work the first press only names it, and a second
 * press within a few seconds closes.
 */
export function useClose(threadId: string) {
  const rpc = useRpc<typeof rpcContract>();
  // What the first press found is held for the thread it was found on: it never arms a press on another task.
  const [found, setFound] = useArming<{ threadId: string; left: Left[] } | null>(null);
  const [failed, setFailed] = useState<{ threadId: string; text: string } | null>(null);
  const [pending, setPending] = useState(false);
  // A press counts as the second one only once the warning was on screen for a moment: a press
  // already on its way when the warning appears, as in a double press, could not have read it.
  // In the chief's pane the next task's pane arrives under the same finger after a close: a late second
  // press of a double tap must not close it. Close takes no press for a moment after it appears,
  // and after its task changed.
  const [unread, setUnread] = useArming(false, 1500, true);
  const shownFor = useRef(threadId);
  useEffect(() => {
    if (shownFor.current === threadId) return;
    shownFor.current = threadId;
    setUnread(true);
  }, [threadId, setUnread]);
  const left = found?.threadId === threadId ? found.left : null;
  const error = failed?.threadId === threadId ? failed.text : null;
  const busy = pending || unread;
  const press = () => {
    if (busy) return;
    setPending(true);
    setFailed(null);
    rpc
      .call("task_close", { threadId, anyway: left !== null })
      .then((result) => {
        setFound(result.closed ? null : { threadId, left: result.left });
        // Only a warning starts the hold here. A close answer can arrive after the next task is
        // already under the button, and must not end the hold that task's arrival started.
        if (!result.closed) setUnread(true);
      })
      .catch((cause) => setFailed({ threadId, text: reasonOf(cause) }))
      .finally(() => setPending(false));
  };
  // Shown shut only while the warning is new: a page that just came keeps its look, and takes no press yet.
  return { press, busy: pending || (unread && left !== null), left, error, label: pending ? "Ending…" : left ? "End it anyway" : "End the task" };
}


/** What the first press found, in the words the second press is taken on. */
export function CloseNotice({ left, error }: { left: Left[] | null; error: string | null }) {
  if (error) return <Failed reason={error} />;
  if (!left) return null;
  return (
    <div role="alert" className={cn("flex flex-col", space.gap[1], type.label, tone.warn)}>
      <p className={cn("flex items-center", space.gap[2])}>
        <Icon name="AlertTriangle" aria-hidden="true" className="size-3.5 shrink-0" />
        Work is left. Press again to end it anyway.
      </p>
      <ul className={cn("flex flex-col", space.gap[1], ink[1])}>
        {left.map((each) => (
          <li key={each.repo} className={cn("flex flex-wrap items-center", space.gapX[2])}>
            <RepoChip name={each.repo} />
            {each.problem ??
              [
                each.files > 0 ? `${count(each.files, "file")} not committed` : null,
                each.commits > 0 ? `${count(each.commits, "commit")} not on ${each.base}` : null,
              ]
                .filter(Boolean)
                .join(", ")}
          </li>
        ))}
      </ul>
      <p className={ink[2]}>
        Commits stay on their branch. Files not committed in the thread's own worktree are deleted with it, five
        minutes after the end.
      </p>
    </div>
  );
}
