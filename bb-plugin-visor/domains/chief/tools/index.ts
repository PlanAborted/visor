// The chief's tools. Each exists only in the chief's thread, checks the caller, and refuses what the
// chief may not do: its limits are here, in code, and not in its prompt (see ../index.ts). One file per tool.
import type { Notice } from "../../../kernel/index.js";
import type { ChiefDeps } from "../index.js";
import type { ChiefStore } from "../state.js";
import { registerAct } from "./act.js";
import { registerAsk } from "./ask.js";
import { registerBring } from "./bring.js";
import { registerCarryOver } from "./carry.js";
import { registerDecide } from "./decide.js";
import { registerGoal } from "./goal.js";
import { registerHold } from "./hold.js";
import { toolKit } from "./kit.js";
import { registerKeep } from "./keep.js";
import { registerPriority } from "./priority.js";
import { registerRelay } from "./relay.js";
import { registerReview } from "./review.js";
import { registerStart } from "./start.js";
import { registerTasks } from "./tasks.js";
import { registerTell } from "./tell.js";

export function registerTools(deps: ChiefDeps, store: ChiefStore, notify: (threadId: string, content: Notice) => Promise<void>, forgetWake: (threadId: string) => Promise<void>): void {
  const kit = toolKit(deps, store, notify, forgetWake);
  for (const register of [registerTasks, registerStart, registerHold, registerDecide, registerAsk, registerBring, registerRelay, registerAct, registerReview, registerTell, registerCarryOver, registerKeep, registerPriority, registerGoal]) register(kit);
}
