// How long ago, and how long a span lasted, in words the panes and the task's list share: 4 min, 3 h, 2 d.

const SECOND_MS = 1000;
const MINUTE_MS = 60_000;
const HOUR_MINUTES = 60;
const DAY_HOURS = 24;
/** Under two days a span is counted in hours. */
const HOURS_SHOWN = 48;

/** How often a view reads the time again: each second while it counts a running row's seconds, else each minute. */
export function clockStep(running: boolean): number {
  return running ? SECOND_MS : MINUTE_MS;
}

/** How long before `now` a moment was, in the largest whole unit: 4 min, 3 h, 2 d. */
export function agoAt(at: number, now: number): string {
  const minutes = Math.max(0, Math.round((now - at) / MINUTE_MS));
  if (minutes < HOUR_MINUTES) return `${minutes} min`;
  const hours = Math.round(minutes / HOUR_MINUTES);
  return hours < HOURS_SHOWN ? `${hours} h` : `${Math.round(hours / DAY_HOURS)} d`;
}

/** How long a span lasted: seconds under a minute, as a stage of a landing can take, else as agoAt counts. */
export function lastedFor(ms: number): string {
  return ms < MINUTE_MS ? `${Math.max(0, Math.round(ms / SECOND_MS))} s` : agoAt(0, ms);
}
