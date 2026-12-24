// The days Defer sets a thread aside until, each the local midnight that starts the day it returns.

const MONDAY = 1;

/** Local midnight that starts the day `days` after the one `from` falls in. */
function midnightAfter(from: Date, days: number): number {
  return new Date(from.getFullYear(), from.getMonth(), from.getDate() + days).getTime();
}

/** The choices of Defer, each the moment its thread returns. Next week is the coming Monday, a full week on a Monday. */
export const CHOICES = {
  tomorrow: { label: "Tomorrow", until: (now: Date) => midnightAfter(now, 1) },
  "next-week": { label: "Next week", until: (now: Date) => midnightAfter(now, ((MONDAY - now.getDay() + 7) % 7) || 7) },
} as const;
export type ChoiceId = keyof typeof CHOICES;

const HOUR_MS = 60 * 60 * 1000;
/** The hour of the day that starts the evening. */
const EVENING = 18;

/** When the page's For later brings a task back. An evening already begun is tomorrow's. */
export const LATER: readonly { label: string; until: (now: Date) => number }[] = [
  { label: "In an hour", until: (now) => now.getTime() + HOUR_MS },
  { label: "This evening", until: (now) => midnightAfter(now, now.getHours() < EVENING ? 0 : 1) + EVENING * HOUR_MS },
  { label: "Monday", until: CHOICES["next-week"].until },
];

/** Local midnight that starts the day an `<input type="date">` value (YYYY-MM-DD) names. */
export function midnightOf(day: string): number {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  return new Date(year, month - 1, date).getTime();
}

/** Tomorrow as an `<input type="date">` value: the first day a thread can be deferred to. */
export function tomorrowDay(now: Date): string {
  const tomorrow = new Date(midnightAfter(now, 1));
  return [tomorrow.getFullYear(), tomorrow.getMonth() + 1, tomorrow.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
}

