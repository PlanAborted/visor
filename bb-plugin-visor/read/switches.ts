// The words of the user's switches in the chief thread's header (app/ChiefSwitches.tsx): which thread
// shows them, and what each says of its state.

/** A switch as the header draws it: on is its state, null for a bell bb could not read (then disabled). */
export interface SwitchItem {
  label: string;
  detail: string;
  on: boolean | null;
}

export function automaticItemOf(threadId: string, chief: { threadId: string | null; automatic: boolean } | null): SwitchItem | null {
  if (chief === null || threadId !== chief.threadId) return null;
  return chief.automatic
    ? { label: "Automatic: on", detail: "The chief takes every decision a revert undoes", on: true }
    : { label: "Automatic: off", detail: "Every decision waits for you", on: false };
}

export function bellItemOf(threadId: string, chiefId: string | null, bell: { on: boolean | null; readFailed: string | null }): SwitchItem | null {
  if (chiefId === null || threadId !== chiefId) return null;
  if (bell.on === null) return bell.readFailed ? { label: "Notifications: not read", detail: bell.readFailed, on: null } : null;
  return bell.on
    ? { label: "Notifications: on", detail: "A press turns phone, desktop and web off", on: true }
    : { label: "Notifications: off", detail: "A press turns phone, desktop and web on", on: false };
}

export function toolCallsItemOf(threadId: string, chiefId: string | null, shown: boolean): SwitchItem | null {
  if (chiefId === null || threadId !== chiefId) return null;
  return shown
    ? { label: "Tool calls: shown", detail: "A press folds them in every chat", on: true }
    : { label: "Tool calls: folded", detail: "A press keeps them shown in every chat", on: false };
}
