// The tokens domain: what each thread's work used. It looks each minute at what Claude Code's transcripts gained on
// this machine, keeps each reply once, and finds the thread each session runs for. bb's own count of a thread is not
// used: it leaves out the subagents, and starts again with the session's process. Beside each look it keeps the limits as
// the usage domain reads them, and read/tokens.ts makes each thread's share of a limit from the two.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { warnAwake, type HostClient, type LimitWindow, type RpcInput, type TokenUse, type Usage } from "../../model/index.js";
import { openDatabase } from "../../kernel/index.js";
import { FIVE_HOUR_MS, LEARN_MS, pointWorth, useOf, worthOfAll, type PointWorths } from "../../read/tokens.js";
import { WEEK_MS } from "../../read/timeline.js";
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
/** bb's states of a thread whose turn runs or starts. */
const AT_WORK = new Set(["active", "starting"]);
const identitySchema = z.object({ seq: z.number(), data: z.object({ providerThreadId: z.string() }) });

/** The parts of a week's use, in percent. */
export type WeekSplit = Record<"tasks" | "chief" | "otherThreads" | "outsideBb", number>;

export function createTokens(bb: BbPluginApi, deps: TokensDeps) {
  const store = createTokenStore(openDatabase(bb));
  let looking: Promise<void> | null = null;
  let worths = learned();
  /** The windows kept last, as text. */
  let kept = JSON.stringify(store.readings(Date.now() - LEARN_MS).at(-1)?.windows ?? null);

  /** Every thread that can run a session which replied since a time: one at work, whose `updatedAt` stands still through a turn, and one that changed since. */
  async function threadsSince(since: number): Promise<string[]> {
    const found: string[] = [];
    for (const archived of [false, true]) {
      for (let offset = 0; ; offset += PAGE) {
        const page = await bb.sdk.threads.list({ archived, includeHidden: true, limit: PAGE, offset });
        found.push(...page.filter((thread) => AT_WORK.has(thread.status) || thread.updatedAt >= since).map((thread) => thread.id));
        if (page.length < PAGE) break;
      }
    }
    return found;
  }

  /** The sessions a thread ran, the latest first, a page of its events at a time. */
  async function* sessionsOf(threadId: string): AsyncGenerator<string> {
    for (let beforeSeq: number | undefined; ; ) {
      const events = z.array(identitySchema).parse(await bb.sdk.threads.events.list({ threadId, limit: PAGE, order: "desc", types: [IDENTITY], ...(beforeSeq === undefined ? {} : { beforeSeq }) }));
      for (const event of events) yield event.data.providerThreadId;
      if (events.length < PAGE) return;
      beforeSeq = events.at(-1)!.seq;
    }
  }

  /** Finds the thread of each session that has none. A search that fails is made again at the next look, and one that finds none once the session replies again. */
  async function findThreads(): Promise<void> {
    const homeless = new Map(store.homeless().map((each) => [each.session, each]));
    if (homeless.size === 0) return;
    for (const threadId of await threadsSince(Math.min(...[...homeless.values()].map((each) => each.first)))) {
      for await (const session of sessionsOf(threadId)) {
        const found = homeless.get(session);
        if (found) store.setThread(session, threadId, found.last);
        homeless.delete(session);
        if (homeless.size === 0) return;
      }
    }
    for (const { session, last } of homeless.values()) store.setThread(session, null, last);
  }

  async function readOn(): Promise<void> {
    const hostId = await deps.localHostId();
    for (let more = true; more; ) {
      const read = await deps.host.call("repliesSince", { files: store.files() }, { hostId });
      store.add(read.replies, read.files);
      more = read.more;
    }
    await findThreads();
  }

  /**
   * The windows the limits are learned from: open ones that count every model, on the accounts that were read. Those of
   * two accounts that reset together are one with the points of both, as only the points all accounts moved count.
   */
  function windowsOf({ accounts }: Usage, now: number): LimitWindow[] {
    const windows = new Map<string, LimitWindow>();
    for (const { lengthMs, resetsAt, usedPercent, model } of accounts.filter((account) => account.provider === CLAUDE).flatMap((account) => account.windows)) {
      if (model !== null || resetsAt === null || resetsAt <= now || (lengthMs !== FIVE_HOUR_MS && lengthMs !== WEEK_MS)) continue;
      const reset = Math.round(resetsAt / SAME_RESET_MS) * SAME_RESET_MS;
      const key = `${lengthMs} ${reset}`;
      const same = windows.get(key);
      windows.set(key, { lengthMs, resetsAt: reset, accounts: (same?.accounts ?? 0) + 1, usedPercent: usedPercent + (same?.usedPercent ?? 0) });
    }
    return [...windows.values()].sort((a, b) => a.resetsAt - b.resetsAt || a.lengthMs - b.lengthMs);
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
    const usedBetween = (from: number, to: number) => worthOfAll(store.usedBetween(from, to));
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

  /** Where the use of the last 7 days went, each part in percent of all of it: the chief's turns and the rest belong to no task. Null when some of it ran on a model with no price. */
  function weekSplit(isTask: (threadId: string) => boolean, chiefId: string | null): WeekSplit | null {
    const rows = store.usedByAll(Date.now() - WEEK_MS);
    const partOf = (threadId: string | null): keyof WeekSplit => (threadId === null ? "outsideBb" : threadId === chiefId ? "chief" : isTask(threadId) ? "tasks" : "otherThreads");
    const all = worthOfAll(rows);
    if (!all) return null;
    const percent = (part: keyof WeekSplit) => Math.round((worthOfAll(rows.filter((row) => partOf(row.threadId) === part))! / all) * WHOLE);
    return { tasks: percent("tasks"), chief: percent("chief"), otherThreads: percent("otherThreads"), outsideBb: percent("outsideBb") };
  }

  const handlers = { token_uses: async ({ threadIds }: RpcInput<"token_uses">) => usesOf(threadIds) };
  return { look, usesOf, weekSplit, handlers };
}
