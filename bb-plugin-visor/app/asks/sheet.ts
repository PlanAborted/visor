import type { ComponentType } from "react";
import type { Task } from "../../model";

/**
 * A kind of ask on the sheet: it draws itself whole, from the task. Its caller draws it only while the ask waits.
 * `decision` names one of several commands that wait; without it the sheet takes the first.
 */
export type AskSheet = ComponentType<{ threadId: string; task: Task; decision?: string }>;
