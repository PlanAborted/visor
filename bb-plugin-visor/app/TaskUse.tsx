// The quiet line under a done task's stages that says the tokens it used, a swarm's sessions taken together.
import type { Task } from "../model";
import { useLine } from "../read/tokens";
import { useMove, useUses } from "./data";
import { PartLine } from "./ui";

export function TaskUse({ threadId, task, closed }: { threadId: string; task: Task; closed: boolean }) {
  const done = useMove(threadId, task).group === "resting" || closed;
  const sessions = [threadId, ...Object.values(task.swarm?.threads ?? {})];
  const uses = useUses(done ? sessions : [], closed);
  if (!done || uses[threadId] === undefined) return null;
  return (
    <div data-task-use="">
      <PartLine>{useLine(sessions.map((session) => uses[session] ?? null))}</PartLine>
    </div>
  );
}
