// The tokens domain: what each thread's work used, counted from Claude Code's transcripts on this machine when a task
// closes, or when a page or the chief asks for a thread that changed since its count. Nothing counts in between. bb's own
// count of a thread is not used: it leaves out the subagents, and starts again with the session's process.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { warnAwake, type HostClient, type RpcInput } from "../../model/index.js";
import { openDatabase } from "../../kernel/index.js";
import type { Tasks } from "../tasks/index.js";
import { createTokenStore } from "./store.js";

export interface TokensDeps {
  host: HostClient;
  localHostId(): Promise<string>;
  readTask: Tasks["readTask"];
}

/** bb's largest page of events. */
const PAGE = 100;
const IDENTITY = "thread/identity";
const identitySchema = z.object({ seq: z.number(), data: z.object({ providerThreadId: z.string() }) });

export function createTokens(bb: BbPluginApi, deps: TokensDeps) {
  const store = createTokenStore(openDatabase(bb));

  /** Every session a thread ran: a reset of its context starts a new one. */
  async function sessionsOf(threadId: string): Promise<string[]> {
    const sessions = new Set<string>();
    for (let beforeSeq: number | undefined; ; ) {
      const events = z.array(identitySchema).parse(await bb.sdk.threads.events.list({ threadId, limit: PAGE, order: "desc", types: [IDENTITY], ...(beforeSeq === undefined ? {} : { beforeSeq }) }));
      for (const event of events) sessions.add(event.data.providerThreadId);
      if (events.length < PAGE) return [...sessions];
      beforeSeq = events.at(-1)!.seq;
    }
  }

  /** A thread's tokens, counted again when it changed since its count. Null when they are not known. */
  async function useOf(threadId: string): Promise<number | null> {
    const kept = store.get(threadId);
    try {
      if (kept && kept.countedAt >= (await bb.sdk.threads.get({ threadId })).updatedAt) return kept.tokens;
      // Taken before the read, so a reply that comes during it makes the next ask count again.
      const countedAt = Date.now();
      const sessions = await sessionsOf(threadId);
      const { tokens } = sessions.length === 0 ? { tokens: null } : await deps.host.call("tokensOf", { sessions }, { hostId: await deps.localHostId() });
      // Claude Code deletes old transcripts: the count made while they stood is then the last one.
      if (tokens === null) return kept?.tokens ?? null;
      store.set(threadId, tokens, countedAt);
      return tokens;
    } catch (cause) {
      warnAwake(bb.log, `the tokens of ${threadId} are not counted`, cause);
      return kept?.tokens ?? null;
    }
  }

  /** What each of these threads used, one after the other, as a count reads whole transcripts. */
  async function usesOf(threadIds: readonly string[]): Promise<Record<string, number | null>> {
    const uses: Record<string, number | null> = {};
    for (const threadId of threadIds) uses[threadId] = await useOf(threadId);
    return uses;
  }

  bb.events.on("thread.archived", ({ thread }) => {
    void (async () => {
      if (await deps.readTask(thread.id)) await useOf(thread.id);
    })().catch((cause) => warnAwake(bb.log, `the tokens of ${thread.id} are not counted`, cause));
  });

  const handlers = { token_uses: ({ threadIds }: RpcInput<"token_uses">) => usesOf(threadIds) };
  return { usesOf, handlers };
}
