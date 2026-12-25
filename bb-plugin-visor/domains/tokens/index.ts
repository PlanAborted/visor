// The tokens domain: what each thread's work used. It looks each minute at what Claude Code's transcripts gained on
// this machine, keeps each reply once, and finds the thread each session runs for. bb's own count of a thread is not
// used: it leaves out the subagents, and starts again with the session's process. Beside each look it keeps the limits as
// the usage domain reads them, and read/tokens.ts makes each thread's share of a limit from the two.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { warnAwake, type HostClient, type LimitWindow, type RpcInput, type TokenUse, type Usage } from "../../model/index.js";
import { openDatabase } from "../../kernel/index.js";
import { FIVE_HOUR_MS, LEARN_MS, pointWorth, useOf, WEEK_MS, worthOf, type PointWorths } from "../../read/tokens.js";
import { createTokenStore } from "./store.js";

export interface TokensDeps {
  host: HostClient;
  localHostId(): Promise<string>;
  /** Every account's limits (the usage domain). */
  usage(): Promise<Usage>;
}

/** Each minute: a session can use a tenth of a five-hour limit in 5 minutes (2026-12-25), and a look with nothing new only lists the files. */
const LOOK_CRON = "* * * * *";
/** bb's largest page of events, and a page of threads. */
const PAGE = 100;
/** The provider whose work the transcripts hold. */
const CLAUDE = "claude-code";
const MS_PER_MINUTE = 60_000;
const SAME_RESET_MINUTES = 10;
/** Two reads of one window can give resets a second apart (seen 2026-12-14), and windows reset on the ten minutes. */
const SAME_RESET_MS = SAME_RESET_MINUTES * MS_PER_MINUTE;
const LATELY_MINUTES = 30;
/** The time a use counts as lately: a tenth of a five-hour window. */
const LATELY_MS = LATELY_MINUTES * MS_PER_MINUTE;
/** All of a use, in percent. */
const WHOLE = 100;
const IDENTITY = "thread/identity";
const identitySchema = z.object({ data: z.object({ providerThreadId: z.string() }) });

/** The parts of a week's use, in percent. */
export type WeekSplit = Record<"tasks" | "chief" | "otherThreads" | "outsideBb", number>;

export function createTokens(bb: BbPluginApi, deps: TokensDeps) {
  const store = createTokenStore(openDatabase(bb));
  let looking: Promise<void> | null = null;
  let worths = learned();
  /** The windows kept last, as text. */
  let kept = JSON.stringify(store.readings(Date.now() - LEARN_MS).at(-1)?.windows ?? null);

  /** Every thread bb holds, archived or not, that changed since a time. */
  async function threadsSince(since: number): Promise<string[]> {
    const found: string[] = [];
    for (const archived of [false, true]) {
      for (let offset = 0; ; offset += PAGE) {
        const page = await bb.sdk.threads.list({ archived, includeHidden: true, limit: PAGE, offset });
        found.push(...page.filter((thread) => thread.updatedAt >= since).map((thread) => thread.id));
        if (page.length < PAGE) break;
      }
    }
    return found;
  }

  /** Finds the thread of each session that has none and replied since a time. One that runs outside bb keeps none. */
  async function findThreads(since: number): Promise<void> {
    const homeless = store.homeless(since);
    if (homeless.length === 0) return;
    const wanted = new Set(homeless.map((each) => each.session));
    for (const threadId of await threadsSince(Math.min(...homeless.map((each) => each.at)))) {
      const events = await bb.sdk.threads.events.list({ threadId, limit: PAGE, order: "desc", types: [IDENTITY] });
      for (const event of events) {
        const session = identitySchema.parse(event).data.providerThreadId;
        if (wanted.delete(session)) store.setThread(session, threadId);
      }
      if (wanted.size === 0) return;
    }
  }

  async function readOn(): Promise<void> {
    const hostId = await deps.localHostId();
    let first = Infinity;
    for (let more = true; more; ) {
      const read = await deps.host.call("repliesSince", { files: store.files() }, { hostId });
      store.add(read.replies, read.files);
      first = read.replies.reduce((least, reply) => Math.min(least, reply.at), first);
      more = read.more;
    }
    if (first < Infinity) await findThreads(first);
  }

  /** The windows the limits are learned from: open ones that count every model, on the accounts that were read. */
  function windowsOf({ accounts }: Usage, now: number): LimitWindow[] {
    return accounts
      .filter((account) => account.provider === CLAUDE)
      .flatMap((account) => account.windows)
      .flatMap(({ lengthMs, resetsAt, usedPercent, model }) =>
        model === null && resetsAt !== null && resetsAt > now && (lengthMs === FIVE_HOUR_MS || lengthMs === WEEK_MS)
          ? [{ lengthMs, resetsAt: Math.round(resetsAt / SAME_RESET_MS) * SAME_RESET_MS, usedPercent }]
          : [],
      )
      .sort((a, b) => a.resetsAt - b.resetsAt || a.lengthMs - b.lengthMs);
  }

  /** Keeps the limits when one of them moved since they were kept last. */
  async function readLimits(): Promise<void> {
    const now = Date.now();
    const windows = windowsOf(await deps.usage(), now);
    const last = JSON.stringify(windows);
    if (last === kept) return;
    store.addReading({ at: now, windows });
    kept = last;
  }

  function learned(): PointWorths {
    const readings = store.readings(Date.now() - LEARN_MS);
    // A model with no price is left out of the sum, and makes the use of the threads that ran on it unknown.
    const usedBetween = (from: number, to: number) => store.usedBetween(from, to).reduce((sum, counted) => sum + (worthOf(counted) ?? 0), 0);
    return { fiveHour: pointWorth(readings, FIVE_HOUR_MS, usedBetween), week: pointWorth(readings, WEEK_MS, usedBetween) };
  }

  async function lookNow(): Promise<void> {
    await readOn();
    await readLimits().catch((cause) => warnAwake(bb.log, "the limits are not kept beside the tokens", cause));
    worths = learned();
  }

  /** Reads what the transcripts gained and how the limits stand. One look runs at a time: a second caller gets the running one. */
  const look = (): Promise<void> => (looking ??= lookNow().finally(() => (looking = null)));

  bb.background.schedule("tokens", LOOK_CRON, () => look().catch((cause) => warnAwake(bb.log, "the tokens are not read", cause)));

  /** What each of these threads used as of the last look; null for one whose use is not known. */
  function usesOf(threadIds: readonly string[]): Record<string, TokenUse | null> {
    const all = store.usedBy(threadIds, 0);
    const lately = store.usedBy(threadIds, Date.now() - LATELY_MS);
    const of = (rows: typeof all, threadId: string) => rows.filter((row) => row.threadId === threadId);
    return Object.fromEntries(threadIds.map((threadId) => [threadId, useOf(of(all, threadId), of(lately, threadId), worths)]));
  }

  /** Where the use of the last 7 days went, each part in percent of all of it: the chief's turns and the rest belong to no task. */
  function weekSplit(isTask: (threadId: string) => boolean, chiefId: string | null): WeekSplit | null {
    const worth = { tasks: 0, chief: 0, otherThreads: 0, outsideBb: 0 };
    for (const row of store.usedByAll(Date.now() - WEEK_MS)) {
      const part = row.threadId === null ? "outsideBb" : row.threadId === chiefId ? "chief" : isTask(row.threadId) ? "tasks" : "otherThreads";
      worth[part] += worthOf(row) ?? 0;
    }
    const all = Object.values(worth).reduce((sum, each) => sum + each, 0);
    const percent = (part: number) => Math.round((part / all) * WHOLE);
    return all === 0 ? null : { tasks: percent(worth.tasks), chief: percent(worth.chief), otherThreads: percent(worth.otherThreads), outsideBb: percent(worth.outsideBb) };
  }

  const handlers = { token_uses: async ({ threadIds }: RpcInput<"token_uses">) => usesOf(threadIds) };
  return { look, usesOf, weekSplit, handlers };
}
