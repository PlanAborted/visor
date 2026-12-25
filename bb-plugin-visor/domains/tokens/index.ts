// The tokens domain: what each thread's work used. It looks each minute at what Claude Code's transcripts gained on
// this machine, keeps each reply once, and finds the thread each session runs for. bb's own count of a thread is not
// used: it leaves out the subagents, and starts again with the session's process.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { warnAwake, type HostClient } from "../../model/index.js";
import { openDatabase } from "../../kernel/index.js";
import { createTokenStore } from "./store.js";

export interface TokensDeps {
  host: HostClient;
  localHostId(): Promise<string>;
}

/** Each minute: a session can use a tenth of a five-hour limit in 5 minutes (2026-12-25), and a look with nothing new only lists the files. */
const LOOK_CRON = "* * * * *";
/** bb's largest page of events, and a page of threads. */
const PAGE = 100;
const IDENTITY = "thread/identity";
const identitySchema = z.object({ data: z.object({ providerThreadId: z.string() }) });

export function createTokens(bb: BbPluginApi, deps: TokensDeps) {
  const store = createTokenStore(openDatabase(bb));
  let looking: Promise<void> | null = null;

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

  /** Reads what the transcripts gained. One look runs at a time: a second caller gets the running one. */
  const look = (): Promise<void> => (looking ??= readOn().finally(() => (looking = null)));

  bb.background.schedule("tokens", LOOK_CRON, () => look().catch((cause) => warnAwake(bb.log, "the tokens are not read", cause)));

  return { look, repliesOf: store.repliesOf };
}
