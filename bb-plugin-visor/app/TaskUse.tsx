// The quiet line under a done task's stages that says what it used, a swarm's sessions taken together, with the press
// that says how the share of the limits is estimated.
import { useId, useState } from "react";
import type { Task } from "../model";
import { USE_EXPLAINED, useLine } from "../read/tokens";
import { useMinute, useMove, useUses } from "./data";
import { PartLine, QuietPress } from "./ui";

export function TaskUse({ threadId, task, closed }: { threadId: string; task: Task; closed: boolean }) {
  const done = useMove(threadId, task).group === "resting" || closed;
  const sessions = [threadId, ...Object.values(task.swarm?.threads ?? {})];
  const uses = useUses(done ? sessions : [], useMinute());
  const [open, setOpen] = useState(false);
  const how = useId();
  if (!done || uses[threadId] === undefined) return null;
  const used = sessions.map((session) => uses[session] ?? null);
  return (
    <div data-task-use="">
      <PartLine>
        <span>{useLine(used)}</span>
        {used.some((use) => use !== null) ? <QuietPress aria-expanded={open} aria-controls={how} onClick={() => setOpen(!open)}>How this is estimated</QuietPress> : null}
      </PartLine>
      <div id={how}>{open ? <PartLine>{USE_EXPLAINED}</PartLine> : null}</div>
    </div>
  );
}
