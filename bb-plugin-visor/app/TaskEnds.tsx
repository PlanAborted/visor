// The line under a task's stages that says it is closed, or set aside and until when, with the press that brings it back.
import type { Task } from "../model";
import { untilText } from "./deferrals";
import { useSetAside } from "./TaskMenu";
import { Failed, PartActs, QuietPress, useAct } from "./ui";

export function TaskEnds({ threadId, task, closed }: { threadId: string; task: Task; closed: boolean }) {
  const { aside, until, onWord, bringBack } = useSetAside(threadId, task);
  const press = useAct();
  if (closed) return <PartActs><span>This task is closed. Unarchive the thread to open it again.</span></PartActs>;
  if (!aside) return null;
  return (
    <PartActs>
      <span>{onWord ? "Until you bring it back" : untilText(until)}</span>
      <QuietPress disabled={press.pending} onClick={() => press.run(() => bringBack())}>Bring it back</QuietPress>
      <Failed reason={press.error} />
    </PartActs>
  );
}
