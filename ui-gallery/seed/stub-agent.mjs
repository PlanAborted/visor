// stub-agent.mjs - an ACP agent that runs no model: every prompt gets the one reply "ready".
//
// The gallery's bb registers it as provider acp-stub (bbcli.py), so its seeded threads and its chief reach rest
// without a model turn. It speaks ACP's JSON-RPC over stdio, one message per line, and answers a method it does
// not know with a JSON-RPC error, so a bb that needs more than this fails loudly instead of waiting.
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";

const MODEL = { modelId: "stub", name: "Stub" };

const send = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);

// Each thread has an agent process of its own, and bb refuses a session id that another thread holds.
const answers = {
  initialize: () => ({ protocolVersion: 1, agentCapabilities: { loadSession: false }, authMethods: [] }),
  "session/new": () => ({ sessionId: `stub-${randomUUID()}`, models: { availableModels: [MODEL], currentModelId: MODEL.modelId } }),
  "session/set_model": () => ({}),
  "session/set_mode": () => ({}),
  "session/prompt": ({ sessionId }) => {
    send({ method: "session/update", params: { sessionId, update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "ready" } } } });
    return { stopReason: "end_turn" };
  },
};

createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return;
  const { id, method, params } = JSON.parse(line);
  if (id === undefined || method === undefined) return; // a notification (session/cancel) or a reply: nothing to answer
  const answer = answers[method];
  if (answer) send({ id, result: answer(params ?? {}) });
  else send({ id, error: { code: -32601, message: `stub agent: no method ${method}` } });
});
