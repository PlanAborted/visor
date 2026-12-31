// One read of the plugin's server that can be ended: bb's own useRpc gives its caller no way to end a request (bb 0.52.1),
// and one that hangs keeps its connection from the next. The SDK's plugins.callRpc takes a signal, but checks each answer
// against a schema, which on a phone would parse every open task again on each read.
import type { z } from "zod";
import type { rpcContract } from "../server";

type Contract = typeof rpcContract;
export type Method = keyof Contract & string;
export type Input<M extends Method> = z.input<Contract[M]["input"]>;
export type Answer<M extends Method> = z.output<Contract[M]["output"]>;

const RPC = "/api/v1/plugins/visor/rpc/";

/** bb's code of a call that reached no server, whatever words the browser has for it. */
const noTransport = (cause: unknown): never => {
  throw Object.assign(new Error(cause instanceof Error ? cause.message : String(cause)), { code: "transport_error" });
};

/** Fails as useRpc does: with bb's message, its status and its code. */
export async function ask<M extends Method>(method: M, input: Input<M>, signal: AbortSignal): Promise<Answer<M>> {
  const response = await fetch(RPC + method, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input), signal }).catch(noTransport);
  const text = await response.text().catch(noTransport);
  const answer = answerOf<Answer<M>>(text);
  if (response.ok && answer?.ok) return answer.result;
  const error = answer?.ok === false ? answer.error : undefined;
  throw Object.assign(new Error(error?.message ?? `bb did not answer ${method} (HTTP ${response.status})`), { status: response.status, ...(error?.code ? { code: error.code } : {}) });
}

/** What bb answers, null for the page of a gateway before it. */
function answerOf<Result>(text: string): { ok: true; result: Result } | { ok: false; error?: { message?: string; code?: string } } | null {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
