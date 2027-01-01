// stub-agent.mjs - an ACP agent that runs no model: every prompt gets the one reply REST, and the first one of a sample none.
//
// The gallery's bb registers it as provider acp-stub (bbcli.py), so its seeded threads and its chief reach rest
// without a model turn. It speaks ACP's JSON-RPC over stdio, one message per line, and answers a method it does
// not know with a JSON-RPC error, so a bb that needs more than this fails loudly instead of waiting.
//
// On the second visor's sample day (day.py) a message that holds the line of a scene in scenes.json plays the scene instead: lines
// said, commands that only seem to run, a card that asks, a turn that ends on an error, or one that begins by itself. It still runs nothing.
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import { setTimeout as after } from "node:timers/promises";
import { readFileSync } from "node:fs";

/** The scenes a session can play, each with the line of the message that starts it. */
const SCENES = Object.values(JSON.parse(readFileSync(new URL("./scenes.json", import.meta.url), "utf8")));
const MODEL = { modelId: "stub", name: "Stub" };

const send = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);

const say = (sessionId, text) => send({ method: "session/update", params: { sessionId, update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text } } } });

/** The turn that plays now, and how to end it: bb's Stop sends session/cancel. */
let playing = new AbortController();
/** What waits for bb's answer to a request of ours, by the request's id. */
const asked = new Map();

const think = (sessionId, text) => send({ method: "session/update", params: { sessionId, update: { sessionUpdate: "agent_thought_chunk", content: { type: "text", text } } } });

/** One act of a scene: a thought, a line, a command shown for its seconds, a card, or a pause. */
async function act(sessionId, { thinks, say: line, command, seconds, asks }, signal) {
  if (thinks) think(sessionId, thinks);
  if (line) say(sessionId, `${line}\n\n`);
  const toolCallId = `call-${randomUUID()}`;
  const call = (update) => send({ method: "session/update", params: { sessionId, update: { toolCallId, ...update } } });
  if (command) call({ sessionUpdate: "tool_call", title: command, kind: "execute", status: "in_progress", rawInput: { command } });
  if (asks) {
    const id = randomUUID();
    const answered = new Promise((resolve) => asked.set(id, resolve));
    send({ id, method: "session/request_permission", params: { sessionId, toolCall: { toolCallId, title: asks, kind: "execute", status: "pending", rawInput: { command: asks } }, options: [{ optionId: "yes", name: "Allow", kind: "allow_once" }, { optionId: "no", name: "Do not", kind: "reject_once" }] } });
    await Promise.race([answered, new Promise((resolve) => signal.addEventListener("abort", resolve, { once: true }))]);
  }
  if (seconds) await after(seconds * 1000, undefined, { signal });
  if (command) call({ sessionUpdate: "tool_call_update", status: "completed", rawOutput: { exitCode: 0 } });
}

async function play(sessionId, { acts, loops = false, error = null }) {
  playing = new AbortController();
  const { signal } = playing;
  try {
    do for (const each of acts) await act(sessionId, each, signal);
    while (loops);
  } catch (cause) {
    if (cause.name === "AbortError") return { stopReason: "cancelled" };
    throw cause;
  }
  if (error) throw new Error(error);
  return { stopReason: signal.aborted ? "cancelled" : "end_turn" };
}

/** What a session says of a message that no scene answers: a page can show it as the last thing Claude did. */
const REST = "The work is done.";

/** The error of the scene this thread played, null while it played none that ends on one. */
let broken = null;

// Each thread has an agent process of its own, and bb refuses a session id that another thread holds.
const answers = {
  initialize: () => ({ protocolVersion: 1, agentCapabilities: { loadSession: false }, authMethods: [] }),
  "session/new": () => ({ sessionId: `stub-${randomUUID()}`, models: { availableModels: [MODEL], currentModelId: MODEL.modelId } }),
  "session/set_model": () => ({}),
  "session/set_mode": () => ({}),
  "session/prompt": ({ sessionId, prompt }) => {
    const text = (prompt ?? []).map((part) => part.text ?? "").join("\n");
    const scene = SCENES.find(({ line }) => text.includes(line));
    if (scene?.error) broken = scene.error;
    // As Claude does once its command in the background ends: the turn is over, and the next one begins with no message.
    if (scene?.wakes) return play(sessionId, scene).finally(() => setTimeout(() => play(sessionId, { acts: scene.wakes })));
    if (scene) return play(sessionId, scene);
    // A session that stopped on an error stops again on what is sent after, so its sample keeps its place in the day.
    if (broken) throw new Error(broken);
    // The first prompt of a sample only makes its thread: no line of it stands in the task's own work. bb puts its own instructions before it.
    if (!text.trimEnd().endsWith("Reply ready.")) say(sessionId, REST);
    return { stopReason: "end_turn" };
  },
};

createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return;
  const { id, method, params } = JSON.parse(line);
  if (method === "session/cancel") return playing.abort();
  // A reply to a card of ours lets its scene go on; any other notification or reply has nothing to answer.
  if (method === undefined) return asked.get(id)?.();
  if (id === undefined) return;
  const answer = answers[method];
  if (answer) Promise.resolve().then(() => answer(params ?? {})).then((result) => send({ id, result }), (cause) => send({ id, error: { code: -32000, message: cause.message } }));
  else send({ id, error: { code: -32601, message: `stub agent: no method ${method}` } });
});
