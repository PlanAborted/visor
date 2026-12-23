import type { ComponentType } from "react";
import type { Task } from "../../model";

/** A kind of ask on the new sheet: it draws itself whole, from the task. Its caller draws it only while the ask waits. */
export type AskSheet = ComponentType<{ threadId: string; task: Task }>;
