// The head of the task's list: what the task does, in a sentence or two (read/asked.ts). A task nothing describes yet
// draws no head, and its list opens on its stages.
import type { Task } from "../model";
import { headOf } from "../read/asked";
import { Text } from "./ui";

export function TaskHead({ task }: { task: Task }) {
  const head = headOf(task);
  return head ? <Text as="p" className="[overflow-wrap:anywhere]">{head}</Text> : null;
}
