// What the tokens of a thread come to as a share of the limits. Anthropic publishes no weight for the limits, so a
// reply is weighed by its list price, which followed the five-hour limit best of four ways tried on 2026-12-25
// (docs/research/tokens-per-task.md), and what one point of a limit is worth is learned from the limits as they were read.
import { WEEK_MS } from "./timeline.js";
import type { LimitReading, LimitWindow, TokenReply, TokenUse } from "../model/index.js";

const MS_PER_MINUTE = 60_000;
const HOUR_MINUTES = 60;
const FIVE_HOURS = 5;
const HOUR_MS = HOUR_MINUTES * MS_PER_MINUTE;
export const FIVE_HOUR_MS = FIVE_HOURS * HOUR_MS;
/** How far back the readings teach what a point is worth: Anthropic can change a limit, and a week holds every kind of day. */
export const LEARN_MS = WEEK_MS;
/**
 * The fewest points a limit must have moved. Limits read in whole points, so few of them teach little: on 2026-12-25 a
 * point's worth learned over 20 points stood 12% off the day's at worst, over 10 points 22%, and over 5 points 37%.
 */
const POINTS_NEEDED = 20;

/** What a token costs at list price, in dollars per million, and what a cached read costs of it. The other kinds cost the same multiple of input on every model. */
interface Price {
  input: number;
  cachedRead: number;
}
/** platform.claude.com/docs/en/about-claude/pricing, read 2026-12-25. Haiku 5.5 stands at its price for a prompt up to 100,000 tokens. */
const PRICES: Record<string, Price> = {
  "claude-fable-5-2": { input: 8, cachedRead: 0.025 },
  "claude-fable-5-1": { input: 10, cachedRead: 0.025 },
  "claude-opus-5-6": { input: 4, cachedRead: 0.05 },
  "claude-opus-5-5": { input: 4, cachedRead: 0.05 },
  "claude-sonnet-5-6": { input: 2, cachedRead: 0.05 },
  "claude-sonnet-5-5": { input: 2, cachedRead: 0.05 },
  "claude-haiku-5-5": { input: 0.1, cachedRead: 0.1 },
};
const TIMES_INPUT = { write5m: 1.25, write1h: 2, output: 5 } as const;
const MILLION = 1_000_000;

export type Counted = Pick<TokenReply, "model" | "input" | "write5m" | "write1h" | "cachedRead" | "output">;

export const tokensOf = (counted: Counted): number => counted.input + counted.write5m + counted.write1h + counted.cachedRead + counted.output;

/** What tokens cost at list price, or null for a model with no price here. A model's name can end on its date. */
export function worthOf({ model, input, write5m, write1h, cachedRead, output }: Counted): number | null {
  const price = Object.entries(PRICES).find(([name]) => model === name || model.startsWith(`${name}-`))?.[1];
  if (!price) return null;
  return (price.input * (input + TIMES_INPUT.write5m * write5m + TIMES_INPUT.write1h * write1h + price.cachedRead * cachedRead + TIMES_INPUT.output * output)) / MILLION;
}

/** The worth of all of them, or null when one of them has none: a part of a use is never given as the whole. */
export function worthOfAll(counted: readonly Counted[]): number | null {
  let sum = 0;
  for (const each of counted) {
    const worth = worthOf(each);
    if (worth === null) return null;
    sum += worth;
  }
  return sum;
}

/** How many points the windows of a length moved from one reading to the next, or null when a part of the move was not seen. */
export function movedBetween(before: LimitReading, after: LimitReading, lengthMs: number): number | null {
  const ofLength = (reading: LimitReading) => new Map(reading.windows.filter((window) => window.lengthMs === lengthMs).map((window): [number, LimitWindow] => [window.resetsAt, window]));
  const [old, now] = [ofLength(before), ofLength(after)];
  // A window that is gone, or that lost an account or gained one, moved an unknown way.
  if ([...old].some(([resetsAt, { accounts }]) => now.get(resetsAt)?.accounts !== accounts)) return null;
  let moved = 0;
  for (const [resetsAt, window] of now) {
    const known = old.get(resetsAt);
    if (!known && resetsAt - lengthMs < before.at) return null;
    moved += window.usedPercent - (known?.usedPercent ?? 0);
  }
  return moved;
}

/**
 * What one point of a limit is worth at list price: everything this machine used while the limits moved, over the
 * points they moved, all accounts together. `usedBetween` gives the worth used from one time up to another, or null when
 * a model with no price ran in it: that move teaches nothing. Null while
 * the limits moved too little to say.
 */
export function pointWorth(readings: readonly LimitReading[], lengthMs: number, usedBetween: (from: number, to: number) => number | null): number | null {
  let points = 0;
  let worth = 0;
  for (const [index, after] of readings.entries()) {
    const before = readings[index - 1];
    const moved = before ? movedBetween(before, after, lengthMs) : null;
    const used = before && moved !== null ? usedBetween(before.at, after.at) : null;
    if (moved === null || used === null) continue;
    points += moved;
    worth += used;
  }
  return points >= POINTS_NEEDED && worth > 0 ? worth / points : null;
}

/** What one point of each limit is worth, as learned; null while it is not known. */
export interface PointWorths {
  fiveHour: number | null;
  week: number | null;
}

/** A thread's use, or null when none of its replies was found: that is not known, never nothing. */
export function useOf(all: readonly Counted[], lately: readonly Counted[], worths: PointWorths): TokenUse | null {
  if (all.length === 0) return null;
  const share = (counted: readonly Counted[], point: number | null) => {
    const worth = worthOfAll(counted);
    return worth === null || point === null ? null : worth / point;
  };
  return {
    tokens: all.reduce((sum, each) => sum + tokensOf(each), 0),
    fiveHour: share(all, worths.fiveHour),
    week: share(all, worths.week),
    lately: share(lately, worths.fiveHour),
  };
}

/** The known uses as one: a share is known only when each of them has one. Null when none of them has a use that is known. */
export function sumOf(uses: readonly (TokenUse | null)[]): TokenUse | null {
  const known = uses.filter((use) => use !== null);
  if (known.length === 0) return null;
  const sum = (of: (use: TokenUse) => number | null) => known.reduce<number | null>((total, use) => (total === null || of(use) === null ? null : total + of(use)!), 0);
  return { tokens: sum((use) => use.tokens)!, fiveHour: sum((use) => use.fiveHour), week: sum((use) => use.week), lately: sum((use) => use.lately) };
}

const THOUSAND = 1000;
/** How many tokens, in the words of a sentence: "18 million tokens". */
export function tokensSaid(tokens: number): string {
  if (tokens < THOUSAND) return `${tokens} tokens`;
  const thousands = Math.round(tokens / THOUSAND);
  return thousands < THOUSAND ? `${thousands} thousand tokens` : `${Math.round(tokens / MILLION).toLocaleString("en-US")} million tokens`;
}

const shareSaid = (percent: number) => (percent < 1 ? "under 1%" : `about ${Math.round(percent)}%`);

/** What a task used, as its page says it once it is done: each session's use, a swarm's taken together. One that is not known is said, never left out in silence. */
export function useLine(uses: readonly (TokenUse | null)[]): string {
  const use = sumOf(uses);
  if (!use) return "The tokens it used could not be read.";
  const known = uses.filter((each) => each !== null).length;
  const who = uses.length === 1 ? "" : known === uses.length ? `All ${known} sessions: ` : `${known} of its ${uses.length} sessions, as the rest could not be read: `;
  const shares = [use.fiveHour === null ? null : `${shareSaid(use.fiveHour)} of a 5 hour limit`, use.week === null ? null : `${shareSaid(use.week)} of a weekly one`].filter((share) => share !== null);
  return shares.length > 0 ? `${who}${tokensSaid(use.tokens)}, ${shares.join(" and ")}.` : `${who}${tokensSaid(use.tokens)}. Their share of the limits is not known yet.`;
}

/**
 * The share of a five-hour limit, in percent, that marks a session once it used that much in half an hour. In the 7 days
 * up to 2026-12-25 only one session did, at 21%, and heavy work that went well reached 12%. The same command run again
 * and again showed nothing.
 */
const FAR_OUT_PERCENT = 15;
/** Why a session at work stands out, in plain words, or null when it does not or its use is not known. */
export const farOutSaid = (use: TokenUse | null | undefined): string | null =>
  use && use.lately !== null && use.lately >= FAR_OUT_PERCENT ? `Used ${shareSaid(use.lately)} of a 5 hour limit in half an hour` : null;

/** Behind the line's press: where the numbers come from, and how far off they can be. */
export const USE_EXPLAINED =
  "The tokens come from Claude Code's own files on this Mac, helpers included. Anthropic does not say how tokens count against its limits, so the share is an estimate: it weighs them by their price, and learns from how the limits moved this week. On the day it was tested it was about 9% off on average, and for a small use up to 37%. It reads too high when Claude is also used on another computer. The share is of one account's limit.";

/** A use as the chief reads it, short: its shares in words, how many sessions are not in it, and why one stands out. */
export function useBrief(uses: readonly (TokenUse | null)[]): object | string {
  const use = sumOf(uses);
  if (!use) return "not known";
  const share = (percent: number | null) => (percent === null ? null : shareSaid(percent));
  const notRead = uses.filter((each) => each === null).length;
  return { tokens: tokensSaid(use.tokens), of5HourLimit: share(use.fiveHour), ofWeeklyLimit: share(use.week), ...(notRead > 0 ? { sessionsNotRead: notRead } : {}), off: uses.map(farOutSaid).find((said) => said !== null) ?? null };
}
