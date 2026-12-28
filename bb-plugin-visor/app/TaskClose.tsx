// Closing a task from its pane: the press, and what a first press found left in its worktrees.
import { useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import { count, type Left } from "../model";
import { useTaskClosed } from "./data";
import { Failed, ink, space, tone, type, useAct, useArming } from "./ui";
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
  const act = useAct();
  // A press counts as the second one only once the warning was on screen for a moment: a press
  // already on its way when the warning appears, as in a double press, could not have read it.
  const [unread, setUnread] = useArming(false, 1500);
  // The task that a press ended, until the page reads that its thread closed: the button stands there until then, and
  // must not end it twice. Cleared after that, so a task the user opens again can be ended again.
  const [ended, setEnded] = useState<string | null>(null);
  const closed = useTaskClosed(threadId);
  if (closed && ended === threadId) setEnded(null);
  const left = found?.threadId === threadId ? found.left : null;
  const error = act.errorOn(threadId);
  const ending = act.pending || ended === threadId;
  const busy = ending || unread;
  const press = () => {
    if (busy) return;
    act.run(async () => {
      const result = await rpc.call("task_close", { threadId, anyway: left !== null });
      setFound(result.closed ? null : { threadId, left: result.left });
      if (result.closed) setEnded(threadId);
      else setUnread(true);
    }, { key: threadId });
  };
  // Every moment it takes no press it is shown shut: one that looks open and does nothing reads as broken.
  return { press, busy, left, error, label: ending ? "Ending…" : left ? "End it anyway" : "End the task" };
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
