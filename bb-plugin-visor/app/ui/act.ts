// What a press runs: an act once, armed first when it asks for two presses, and the reason it failed.
import { useCallback, useEffect, useRef, useState } from "react";
import { reasonOf } from "./reason.js";
import { tapActed, tapSettled } from "./tap.js";
import { Touch, touch } from "./touch.js";

/** How long an armed press waits for its second one: time to read what it does, then it is at rest again. */
const ARMED_MS = 8000;

/**
 * The first of two presses on an act that leaves the laptop. It holds for a few seconds only: a press left armed
 * must never turn a later single press, meant for something else, into the act.
 */
export function useArming<T>(idle: T, holdMs = ARMED_MS): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(idle);
  useEffect(() => {
    if (Object.is(value, idle)) return;
    const timer = setTimeout(() => setValue(idle), holdMs);
    return () => clearTimeout(timer);
  }, [value, idle, holdMs]);
  return [value, setValue];
}

/**
 * How long an act waits for its result to show once it ended. Past it the press is free again: the act took, and the
 * page says on its own that its reads are late. Our choice: no read was measured this slow (2026-12-28).
 */
const RESULT_MS = 3000;

let readResult: () => Promise<unknown> = async () => {};
/** Says how an act learns that the page read what it changed: `read` is called once the act ended, and ends as those reads landed. */
export function endActsWith(read: () => Promise<unknown>): void {
  readResult = read;
}

/** Ends once the result of an act shows, or after RESULT_MS. A read that failed ends it too: what reads says why. */
async function resultShows(): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<void>((late) => (timer = setTimeout(late, RESULT_MS)));
  await Promise.race([readResult().catch(() => {}), limit]);
  clearTimeout(timer);
}

/**
 * How an act runs. key: which of a few presses on one card it is. keep: a press that succeeded stays done, for an act
 * taken once. ownResult: the act shows its result itself, as a message sent to bb does, so it ends with its call.
 */
interface ActOptions {
  key?: string;
  keep?: boolean;
  ownResult?: boolean;
}

/** Whether what held a press is there yet: an act that ends late moves nobody who went elsewhere meanwhile. */
export function useHere(): () => boolean {
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  return useCallback(() => here.current, []);
}

/**
 * Where a press stands: at rest, armed by the first of two presses, running (confirmed: on its second press), done
 * (an act taken once), or failed with its reason. A key names which of a few presses on one card it is.
 */
export type Press =
  | { at: "idle" }
  | { at: "armed"; key: string }
  | { at: "pending"; key: string; confirmed: boolean }
  | { at: "done"; key: string }
  | { at: "failed"; key: string; reason: string };

const IDLE: Press = { at: "idle" };

/**
 * A press that runs an act and says how it went. run takes it at once; confirm arms on the first press and takes it
 * on the second, and an armed press falls back to rest after a few seconds, as useArming does. The second tap of a
 * double one runs nothing, nor takes a press the first one armed (tap.ts). A failure keeps its reason until the next press, and the lint fails on a press that
 * draws none (act-says-failure). An act that succeeded is under way until its result shows (endActsWith).
 */
export function useAct() {
  const [act, setAct] = useState<Press>(IDLE);
  // What holds a press comes and goes under the finger, as the sheet of the next task after End the task.
  useEffect(() => {
    tapSettled();
    return tapSettled;
  }, []);
  useEffect(() => {
    if (act.at !== "armed") return;
    const timer = setTimeout(() => setAct(IDLE), ARMED_MS);
    return () => clearTimeout(timer);
  }, [act]);
  const run = useCallback(
    (task: () => Promise<unknown>, { key = "", keep = false, ownResult = false, confirmed = false }: ActOptions & { confirmed?: boolean }) => {
      tapActed();
      const running: Press = { at: "pending", key, confirmed };
      setAct(running);
      const end = (next: Press) => {
        tapSettled();
        // An answer for a press the pane has since reset (its move changed) leaves the new state alone.
        setAct((now) => (now === running ? next : now));
      };
      task().then(
        async () => {
          touch(Touch.done);
          if (!ownResult) await resultShows();
          end(keep ? { at: "done", key } : IDLE);
        },
        (cause: unknown) => {
          touch(Touch.failed);
          end({ at: "failed", key, reason: reasonOf(cause) });
        },
      );
    },
    [],
  );
  const pending = act.at === "pending";
  return {
    act,
    pending,
    error: act.at === "failed" ? act.reason : null,
    errorOn: (key: string) => (act.at === "failed" && act.key === key ? act.reason : null),
    /** Armed on key, and still while its confirmed run is under way: the line that says what it does stays. */
    armedOn: (key = "") => (act.at === "armed" || (act.at === "pending" && act.confirmed)) && act.key === key,
    pendingOn: (key = "") => act.at === "pending" && act.key === key,
    doneOn: (key = "") => act.at === "done" && act.key === key,
    run: (task: () => Promise<unknown>, options: ActOptions = {}) => {
      if (!pending) run(task, options);
    },
    confirm: (task: () => Promise<unknown>, { key = "", ...options }: ActOptions = {}) => {
      if (pending) return;
      if (act.at === "armed" && act.key === key) run(task, { ...options, key, confirmed: true });
      else {
        // A double tap must not take an act whose line the user had no time to read.
        tapActed();
        setAct({ at: "armed", key });
      }
    },
    reset: () => setAct(IDLE),
  };
}
