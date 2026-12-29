// A task's grounding: who uses its outcome and the sources the session opened for each, recorded before the
// brief. The plugin refuses the brief without it, and refuses a grounding whose sources are not real or that
// leaves a linked ticket unaccounted for. bb is the SDK's fake host; acli is a stand-in in a temporary folder.
import { after, test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import entry from "../host.js";
import plugin from "../server.js";
import { pictureOf, restsOf, unknownIn } from "../read/grounding.js";
import { REASONS, askNaming, BRIEF, call, GROUNDING, OPENED, refusal, workHost } from "./support/host.js";
import { SIZE, writePicture } from "./support/picture.js";
import { until } from "./support/until.js";

const shared = mkdtempSync(join(tmpdir(), "grounding-"));
after(() => rmSync(shared, { recursive: true, force: true }));

// acli as the plugin calls it: `jira workitem view <key> --json --fields ...`, the key at $4.
// SHOP-1305 blocks SHOP-1310 and sits under the epic SHOP-1302; SHOP-9 is not in Jira.
// SHOP-1315 is blocked by SHOP-1313, blocks SHOP-1317, whose description links a Figma frame, and SHOP-1318, and
// sits under the epic SHOP-1303.
// SHOP-1314 blocks SHOP-1316, whose description links two Figma frames, and sits under the epic SHOP-1303;
// its subtask SHOP-1320 sits under it.
const CANDLES = "https://www.figma.com/design/Ab12Cd34Ef56Gh78Ij90Kl/Bakery?node-id=11-210&t=x1";
const NO_CAKE = "https://www.figma.com/design/Ab12Cd34Ef56Gh78Ij90Kl/Bakery?node-id=11-220";
const acli = join(shared, "acli");
writeFileSync(acli, `#!/bin/bash
case "$4" in
  SHOP-1305) echo '{"fields":{"summary":"Allergens per store","status":{"name":"To Do"},"description":null,
    "issuelinks":[{"type":{"inward":"is blocked by","outward":"blocks"},"outwardIssue":{"key":"SHOP-1310","fields":{"summary":"iOS: allergen warning"}}}],
    "parent":{"key":"SHOP-1302","fields":{"summary":"Allergens in the app"}}}}' ;;
  SHOP-1310|SHOP-1302|SHOP-1303) echo '{"fields":{"summary":"S","status":{"name":"To Do"},"description":null}}' ;;
  SHOP-1314) echo '{"fields":{"summary":"Birthday cakes","status":{"name":"To Do"},"description":null,
    "issuelinks":[{"type":{"inward":"is blocked by","outward":"blocks"},"outwardIssue":{"key":"SHOP-1316","fields":{"summary":"iOS: birthday cakes"}}}],
    "parent":{"key":"SHOP-1303","fields":{"summary":"Cakes"}}}}' ;;
  SHOP-1320) echo '{"fields":{"summary":"Birthday cake email","status":{"name":"To Do"},"description":null,
    "parent":{"key":"SHOP-1314","fields":{"summary":"Birthday cakes"}}}}' ;;
  SHOP-1316) echo '{"fields":{"summary":"iOS: birthday cakes","status":{"name":"To Do"},"description":{"type":"doc","content":[
    {"type":"paragraph","content":[{"type":"text","text":"Candles","marks":[{"type":"link","attrs":{"href":"${CANDLES}"}}]},{"type":"text","text":" "},
      {"type":"text","text":"No cake left","marks":[{"type":"link","attrs":{"href":"${NO_CAKE}"}}]}]}]},
    "parent":{"key":"SHOP-1303","fields":{"summary":"Cakes"}}}}' ;;
  SHOP-1315) echo '{"fields":{"summary":"Cakes per store","status":{"name":"To Do"},"description":null,
    "issuelinks":[{"type":{"inward":"is blocked by","outward":"blocks"},"inwardIssue":{"key":"SHOP-1313","fields":{"summary":"Cake sizes"}}},
      {"type":{"inward":"is blocked by","outward":"blocks"},"outwardIssue":{"key":"SHOP-1317","fields":{"summary":"iOS: cakes per store"}}},
      {"type":{"inward":"is blocked by","outward":"blocks"},"outwardIssue":{"key":"SHOP-1318","fields":{"summary":"Android: cakes per store"}}}],
    "parent":{"key":"SHOP-1303","fields":{"summary":"Cakes"}}}}' ;;
  SHOP-1313|SHOP-1318) echo '{"fields":{"summary":"S","status":{"name":"To Do"},"description":null}}' ;;
  SHOP-1317) echo '{"fields":{"summary":"iOS: cakes per store","status":{"name":"To Do"},"description":{"type":"doc","content":[
    {"type":"paragraph","content":[{"type":"text","text":"Candles","marks":[{"type":"link","attrs":{"href":"${CANDLES}"}}]}]}]}}}' ;;
  *) echo "No work item $4" >&2; exit 1 ;;
esac
`);
chmodSync(acli, 0o755);

const TASK = "thr_task";
const on = { threadId: TASK };

type HostCall = { method: string; input: unknown; timeoutMs?: number };
/** The texts the plugin sent to threads, such as its notices. */
type Sent = { threadId: string; text: string }[];

/**
 * The plugin in a work folder whose tracker is the stand-in acli, or command, its host calls answered by the real
 * host entry, or by answer when given.
 */
async function host(t: TestContext, project: Record<string, unknown> = {}, command = acli, answer?: (call: HostCall) => Promise<unknown>, sent: Sent = []) {
  const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;
  const { bb, harness } = workHost(t, {
    settings: { projects: JSON.stringify({ "/work/pro": { tracker: { kind: "jira", site: "example.atlassian.net", command }, ...project } }) },
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_api", environmentId: "env_1", title: threadId }),
        update: async () => ({}),
        list: async () => [],
        timeline: askNaming("/run-task SHOP-1305, then SHOP-9, SHOP-1314, SHOP-1315 or SHOP-1320"),
        send: async ({ threadId, input }: { threadId: string; input: { text: string }[] }) => void sent.push({ threadId, text: input.map((each) => each.text).join("\n") }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [{ id: "proj_api", name: "api", sources: [{ type: "local_path", hostId: "host_1", path: "/work/pro/api" }] }] },
    } as never,
    experimental_callHostRpc: (call) => (answer ? answer(call) : handlers[call.method]!(call.input)),
  });
  await plugin(bb);
  return harness;
}

const ticketSource = (key: string) => ({ id: key.toLowerCase(), kind: "ticket", ref: key, seen: `${key} as the tracker holds it.` });

test("the brief waits for the grounding, and passes once it is recorded", async (t) => {
  const harness = await host(t);
  await call(harness, "visor_begin", { title: "Add the export" }, on);
  assert.match(await refusal(harness, "visor_brief", BRIEF, on), /Record the grounding with visor_ground first/);
  await call(harness, "visor_ground", GROUNDING, on);
  await call(harness, "visor_brief", BRIEF, on);
  const shown = JSON.parse(await call(harness, "visor_show", {}, on)) as { grounding: { end: { after: string } } | null };
  assert.equal(shown.grounding?.end.after, GROUNDING.end.after);
});

test("a source must be on the machine: a file not there, or a page's screenshot not there, refuses", async (t) => {
  const harness = await host(t);
  await call(harness, "visor_begin", { title: "Add the export" }, on);
  const gone = join(shared, "never-written.ts");
  const file = { ...GROUNDING.sources[0]!, ref: gone };
  assert.match(await refusal(harness, "visor_ground", { ...GROUNDING, sources: [file] }, on), new RegExp(`Not found, or empty.*${gone}`));
  const page = { id: "export-code", kind: "page", ref: "https://www.figma.com/design/abc?node-id=1-2", image: join(shared, "never-saved.png"), seen: "The month view." };
  assert.match(await refusal(harness, "visor_ground", { ...GROUNDING, sources: [page] }, on), /never-saved\.png/);
  const shot = join(shared, "month.png");
  writePicture(shot);
  await call(harness, "visor_ground", { ...GROUNDING, sources: [{ ...page, image: shot }] }, on);
  const { pictures } = (await harness.callRpc("task_get", { threadId: TASK } as never)) as { pictures: object };
  assert.deepEqual(pictures, { [shot]: SIZE });
  // A folder the session opened grounds as a file source; as a page's screenshot, it does not.
  const folder = dirname(OPENED);
  await call(harness, "visor_ground", { ...GROUNDING, sources: [{ ...file, ref: folder }] }, on);
  assert.match(await refusal(harness, "visor_ground", { ...GROUNDING, sources: [{ ...page, image: folder }] }, on), new RegExp(`Not found, or empty.*${folder}`));
});

test("a page without a screenshot, and a file by a relative path, are refused", async (t) => {
  const harness = await host(t);
  await call(harness, "visor_begin", { title: "Add the export" }, on);
  const page = { id: "export-code", kind: "page", ref: "https://www.figma.com/design/abc?node-id=1-2", seen: "The month view." };
  await assert.rejects(harness.callAgentTool("visor_ground", { ...GROUNDING, sources: [page] }, on), /A page source gives image/);
  await assert.rejects(harness.callAgentTool("visor_ground", { ...GROUNDING, sources: [{ ...GROUNDING.sources[0]!, ref: "package.json" }] }, on), /absolute path/);
});

test("every ticket linked to the task's own, both ways and its parent, is cited or dismissed", async (t) => {
  const harness = await host(t);
  await call(harness, "visor_begin", { keys: ["SHOP-1305"], title: "Allergens per store" }, on);
  assert.match(await refusal(harness, "visor_ground", GROUNDING, on), /link to SHOP-1310, SHOP-1302: open each/);
  const sources = [...GROUNDING.sources, ticketSource("SHOP-1310")];
  assert.match(await refusal(harness, "visor_ground", { ...GROUNDING, sources }, on), /link to SHOP-1302: open each/);
  await call(harness, "visor_ground", { ...GROUNDING, sources, dismissed: [{ key: "SHOP-1302", why: "The epic holds no screen of its own." }] }, on);
});

test("a consumer or the end person on the task's own ticket alone, or on a source not named, is refused", async (t) => {
  const harness = await host(t);
  await call(harness, "visor_begin", { keys: ["SHOP-1305"], title: "Allergens per store" }, on);
  const sources = [...GROUNDING.sources, ticketSource("SHOP-1305"), ticketSource("SHOP-1310")];
  const dismissed = [{ key: "SHOP-1302", why: "The epic holds no screen of its own." }];
  const ownOnly = { ...GROUNDING, sources, dismissed, consumers: [{ ...GROUNDING.consumers[0]!, sources: ["shop-1305"] }], end: { ...GROUNDING.end, sources: ["shop-1305"] } };
  const refused = await refusal(harness, "visor_ground", ownOnly, on);
  assert.match(refused, /consumer owner rests on the task's own ticket alone/);
  assert.match(refused, /the end person rests on the task's own ticket alone/);
  assert.match(await refusal(harness, "visor_ground", { ...GROUNDING, sources, dismissed, facts: [{ ...GROUNDING.facts[0]!, sources: ["designs"] }] }, on), /fact today cites no source named designs/);
  await call(harness, "visor_ground", { ...GROUNDING, sources, dismissed, consumers: [{ ...GROUNDING.consumers[0]!, sources: ["shop-1305", "shop-1310"] }] }, on);
});

test("a ticket source the tracker cannot read, and a task ticket it cannot read, refuse", async (t) => {
  const harness = await host(t);
  await call(harness, "visor_begin", { title: "Add the export" }, on);
  assert.match(await refusal(harness, "visor_ground", { ...GROUNDING, sources: [...GROUNDING.sources, ticketSource("SHOP-9")] }, on), /cannot read SHOP-9 \(No work item SHOP-9\)/);
  await call(harness, "visor_begin", { keys: ["SHOP-9"], title: "Add the export" }, { threadId: "thr_other" });
  assert.match(await refusal(harness, "visor_ground", GROUNDING, { threadId: "thr_other" }), /cannot read SHOP-9/);
});

const QUESTION = { ...REASONS, plain: "Who writes the name on a cake?", question: "Does the baker or the counter write the name on a cake?", options: [{ label: "The baker", effect: "The name is there at pickup." }, { label: "The counter", effect: "The customer can still change it at pickup." }] };
const USER_BRANCH = { id: "who", title: "Who writes the name", plain: QUESTION.plain, question: QUESTION.question, why: "It decides when the name must be known.", changes: [{ answer: "The baker", effect: "A customer gives the name with the order." }, { answer: "The counter", effect: "A customer gives the name at pickup." }], take: "The baker." };

test("on a grounded task, a question of the user's names the facts it rests on, each one the grounding holds", async (t) => {
  const harness = await host(t);
  await call(harness, "visor_begin", { title: "Add the export" }, on);
  await call(harness, "visor_ground", GROUNDING, on);
  await call(harness, "visor_brief", BRIEF, on);
  assert.match(await refusal(harness, "visor_ask", QUESTION, on), /The question names nothing it rests on/);
  assert.match(await refusal(harness, "visor_ask", { ...QUESTION, rests: ["today", "designs"] }, on), /rests on designs, which the grounding does not hold/);
  assert.match(await refusal(harness, "visor_intent", { ask: "Write names on cakes.", branches: [USER_BRANCH] }, on), /Question who names nothing it rests on/);
  assert.match(await refusal(harness, "visor_intent", { ask: "Write names on cakes.", branches: [{ ...USER_BRANCH, rests: ["nowhere"] }] }, on), /Question who rests on nowhere/);
  // A fact of the session's is no question to the user: it rests on nothing.
  await call(harness, "visor_intent", { ask: "Write names on cakes.", branches: [{ ...USER_BRANCH, id: "today-flow", whose: "session" }, { ...USER_BRANCH, rests: ["today", "owner", "export-code"] }] }, on);
  await call(harness, "visor_ask", { ...QUESTION, rests: ["owner"] }, on);
  const shown = JSON.parse(await call(harness, "visor_show", {}, on)) as { interview: { branches: { id: string; rests: string[] }[] }; openDecisions: { rests: string[] }[] };
  assert.deepEqual(shown.interview.branches.find((each) => each.id === "who")?.rests, ["today", "owner", "export-code"]);
  assert.deepEqual(shown.openDecisions[0]?.rests, ["owner"]);
});

test("an answer of a question names the pictures that show it among the question's rests, and at most one answer is the take", async (t) => {
  const harness = await host(t);
  const mock = (look: string) => {
    const file = join(shared, `mock-${look}.png`);
    writeFileSync(file, "png");
    return { id: `mock-${look}`, kind: "file", ref: file, seen: `Look ${look} staged on the real screen.` };
  };
  await call(harness, "visor_begin", { title: "Add the export" }, on);
  await call(harness, "visor_ground", { ...GROUNDING, sources: [...GROUNDING.sources, mock("a"), mock("b")] }, on);
  await call(harness, "visor_brief", BRIEF, on);
  const [baker, counter] = USER_BRANCH.changes;
  const rows = (first: object, second: object) => ({ ask: "Write names on cakes.", branches: [{ ...USER_BRANCH, rests: ["today", "mock-a", "mock-b"], changes: [{ ...baker, ...first }, { ...counter, ...second }] }] });
  assert.match(await refusal(harness, "visor_intent", rows({ rests: ["owner"] }, {}), on), /An answer of question who rests on owner, which the question does not/);
  assert.match(await refusal(harness, "visor_intent", rows({ rests: ["today"] }, {}), on), /An answer of question who rests on today, which shows no picture/);
  assert.match(await refusal(harness, "visor_intent", rows({ isTake: true }, { isTake: true }), on), /Question who marks more than one answer isTake/);
  await call(harness, "visor_intent", rows({ rests: ["mock-a"], isTake: true }, { rests: ["mock-b"] }), on);
  const shown = JSON.parse(await call(harness, "visor_show", {}, on)) as { interview: { branches: { id: string; changes: { rests: string[]; isTake: boolean }[] }[] } };
  assert.deepEqual(shown.interview.branches[0]?.changes.map((row) => [row.rests, row.isTake]), [[["mock-a"], true], [["mock-b"], false]]);
});

// SHOP-1314 sits under the epic named here, so its grounding has to cite the live frames.
const BAKERY = { figmaEpics: ["SHOP-1303"] };
const CAKE_TICKETS = [ticketSource("SHOP-1316"), { ...ticketSource("SHOP-1303"), seen: "The epic of cakes." }];
const shot = (name: string) => {
  const path = join(shared, `${name}.png`);
  writeFileSync(path, "png");
  return path;
};
const frame = (id: string, ref: string, image: string) => ({ id, kind: "page", ref, image, seen: "The frame as the live file shows it." });

test("under a Figma epic, a grounding that cites no live frame is refused and names the frames the linked tickets link to", async (t) => {
  const harness = await host(t, BAKERY);
  await call(harness, "visor_begin", { keys: ["SHOP-1314"], title: "Birthday cakes" }, on);
  const sources = [...GROUNDING.sources, ...CAKE_TICKETS];
  const refused = await refusal(harness, "visor_ground", { ...GROUNDING, sources }, on);
  assert.match(refused, /sits under a Figma epic/);
  assert.match(refused, /It cites no Figma frame/);
  assert.ok(refused.includes(CANDLES) && refused.includes(NO_CAKE), refused);
  // One frame cited, by its node id as Figma's API writes it: the other is still named.
  const candles = frame("candles", "https://www.figma.com/design/Ab12Cd34Ef56Gh78Ij90Kl/Bakery?node-id=11%3A210", shot("candles"));
  const one = await refusal(harness, "visor_ground", { ...GROUNDING, sources: [...sources, candles] }, on);
  assert.ok(one.includes(NO_CAKE) && !one.includes(CANDLES), one);
  await call(harness, "visor_ground", { ...GROUNDING, sources: [...sources, candles, frame("no-cake", NO_CAKE, shot("no-cake"))] }, on);
});

test("under a Figma epic, a frame's screenshot outside the thread's storage is refused", async (t) => {
  const harness = await host(t, BAKERY);
  await call(harness, "visor_begin", { keys: ["SHOP-1314"], title: "Birthday cakes" }, on);
  const sources = [...GROUNDING.sources, ...CAKE_TICKETS, frame("candles", CANDLES, shot("candles")), frame("no-cake", NO_CAKE, OPENED)];
  assert.match(await refusal(harness, "visor_ground", { ...GROUNDING, sources }, on), new RegExp(`outside the thread's storage.*${OPENED}`));
});

test("a subtask's story under a Figma epic puts the subtask under it too", async (t) => {
  const harness = await host(t, BAKERY);
  await call(harness, "visor_begin", { keys: ["SHOP-1320"], title: "Birthday cake email" }, on);
  const sources = [...GROUNDING.sources, ticketSource("SHOP-1314")];
  assert.match(await refusal(harness, "visor_ground", { ...GROUNDING, sources }, on), /It cites no Figma frame/);
});

test("a ticket under another epic, and a folder that sets no figmaEpics, ground as before", async (t) => {
  const bakery = await host(t, BAKERY);
  await call(bakery, "visor_begin", { keys: ["SHOP-1305"], title: "Allergens per store" }, on);
  const dismissed = [{ key: "SHOP-1302", why: "The epic holds no screen of its own." }];
  await call(bakery, "visor_ground", { ...GROUNDING, sources: [...GROUNDING.sources, ticketSource("SHOP-1310")], dismissed }, on);
  const other = await host(t);
  await call(other, "visor_begin", { keys: ["SHOP-1314"], title: "Birthday cakes" }, on);
  await call(other, "visor_ground", { ...GROUNDING, sources: [...GROUNDING.sources, ...CAKE_TICKETS] }, on);
});

/** bb's deadline for a host call that names none: the plugin SDK's "Defaults to 30 seconds". */
const BB_DEFAULT_DEADLINE_MS = 30_000;
/** A tick of the test's clock: past the plugin's own wait for a read, and twice of it past bb's default deadline. */
const TICK_MS = 16_000;

test("a Figma-epic ticket read slower than bb's default deadline is read in the background, and the grounding records once it ends", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;
  const dir = mkdtempSync(join(tmpdir(), "acli-slow-"));
  const gate = join(dir, "answered");
  // A run that fails before it opens the gate opens it here, so the stand-in ends with the test.
  t.after(() => {
    writeFileSync(gate, "");
    rmSync(dir, { recursive: true, force: true });
  });
  // A slow Jira: SHOP-1316, whose description links the frames, answers only once the test opens the gate.
  const slow = join(dir, "acli");
  writeFileSync(slow, `#!/bin/bash\n[ "$4" = SHOP-1316 ] && while [ ! -e ${gate} ]; do sleep 0.05; done\nexec ${acli} "$@"\n`);
  chmodSync(slow, 0o755);
  // bb ends a host call at its deadline, the call's own or bb's default, on the test's clock.
  const deadline = (call: HostCall) =>
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`host plugin call ${call.method} exceeded its deadline`)), call.timeoutMs ?? BB_DEFAULT_DEADLINE_MS));
  const sent: Sent = [];
  const harness = await host(t, BAKERY, slow, (call) => Promise.race([handlers[call.method]!(call.input), deadline(call)]), sent);
  await call(harness, "visor_begin", { keys: ["SHOP-1314"], title: "Birthday cakes" }, on);
  const sources = [...GROUNDING.sources, ...CAKE_TICKETS, frame("candles", CANDLES, shot("candles")), frame("no-cake", NO_CAKE, shot("no-cake"))];
  let first: string | null = null;
  void refusal(harness, "visor_ground", { ...GROUNDING, sources }, on).then((said) => (first = said), (cause: Error) => (first = cause.message));
  await until(
    () => {
      t.mock.timers.tick(TICK_MS);
      return first;
    },
    (said) => said !== null,
    "visor_ground's answer while SHOP-1316 is read",
  );
  assert.match(first ?? "", /reads [^.]*SHOP-1316[^.]* from the tracker in the background/);
  assert.ok(!existsSync(gate), "the read was still running when visor_ground answered");
  // The read outlives bb's default deadline before Jira answers it.
  t.mock.timers.tick(BB_DEFAULT_DEADLINE_MS);
  writeFileSync(gate, "");
  const [notice] = await until(() => sent, (each) => each.length > 0, "the notice that the reads ended");
  assert.equal(notice?.threadId, TASK);
  assert.match(notice?.text ?? "", /background reads of tickets ended/);
  assert.doesNotMatch(notice?.text ?? "", /not read/);
  assert.match(await call(harness, "visor_ground", { ...GROUNDING, sources }, on), /The grounding is recorded/);
});

test("a ticket with parents and linked tickets, its tracker slower than the plugin's wait on every read, waits for reads only on the first grounding call", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const dir = mkdtempSync(join(tmpdir(), "acli-slow-"));
  const gate = join(dir, "answered");
  t.after(() => {
    writeFileSync(gate, "");
    rmSync(dir, { recursive: true, force: true });
  });
  // A Jira slower still: every read answers only once the test opens the gate,
  // or ends with the test's folder, for a read the test leaves running.
  const slow = join(dir, "acli");
  writeFileSync(slow, `#!/bin/bash\nwhile [ -d ${dir} ] && [ ! -e ${gate} ]; do sleep 0.05; done\nexec ${acli} "$@"\n`);
  chmodSync(slow, 0o755);
  const sent: Sent = [];
  const harness = await host(t, BAKERY, slow, undefined, sent);
  // The task starts while Jira answers; it slows after.
  writeFileSync(gate, "");
  await call(harness, "visor_begin", { keys: ["SHOP-1315"], title: "Cakes per store" }, on);
  rmSync(gate);
  const ground = async (sources: object[]) => {
    let answer: string | null = null;
    void call(harness, "visor_ground", { ...GROUNDING, sources }, on).then((text) => (answer = text), (cause: Error) => (answer = cause.message));
    return (
      (await until(
        () => {
          t.mock.timers.tick(TICK_MS);
          return answer;
        },
        (text) => text !== null,
        "visor_ground's answer",
      )) ?? ""
    );
  };
  const tickets = [...GROUNDING.sources, ...["SHOP-1313", "SHOP-1317", "SHOP-1318", "SHOP-1303"].map(ticketSource)];
  // The first call meets tickets never read, and waits for them.
  assert.match(await ground(tickets), /reads [^.]*SHOP-1313[^.]* from the tracker in the background/);
  writeFileSync(gate, "");
  await until(() => sent, (each) => each.length > 0, "the notice that the reads ended");
  rmSync(gate);
  // Each later call reads its tickets again in the background, where they stay, and answers on the last reads:
  // a refusal for what the grounding lacks, then the grounding recorded.
  assert.match(await ground(tickets.filter((source) => source.ref !== "SHOP-1318")), /link to SHOP-1318: open each/);
  assert.match(await ground(tickets), /It cites no Figma frame/);
  const candles = frame("candles", CANDLES, shot("candles"));
  const gone = { ...GROUNDING.sources[0]!, id: "gone", ref: join(dir, "never-written.ts") };
  assert.match(await ground([...tickets, candles, gone]), /Not found, or empty/);
  assert.match(await ground([...tickets, candles]), /The grounding is recorded/);
});

test("a source shows a picture: a page its screenshot, a file whose path is a picture itself, and nothing else", () => {
  assert.equal(pictureOf({ kind: "page", ref: "https://example.com", image: "/tmp/shot.png" }), "/tmp/shot.png");
  assert.equal(pictureOf({ kind: "file", ref: "/tmp/mocks/B.PNG", image: null }), "/tmp/mocks/B.PNG");
  assert.equal(pictureOf({ kind: "file", ref: "/tmp/mocks/look.jpeg", image: null }), "/tmp/mocks/look.jpeg");
  assert.equal(pictureOf({ kind: "file", ref: "/code/shop/src/cakes.ts", image: null }), null);
  assert.equal(pictureOf({ kind: "ticket", ref: "SHOP-41", image: null }), null);
});

test("what a question rests on reads once each, a source under the fact that cites it", () => {
  const source = (id: string, seen: string) => ({ id, kind: "file" as const, ref: `/code/${id}.ts`, image: null, seen });
  const grounding = {
    sources: [source("shelves", "Five shelves."), source("labels", "Two label sizes.")],
    consumers: [{ id: "baker", who: "The baker", via: "the wall screen", sources: ["shelves"] }],
    facts: [{ id: "rye", text: "Rye bread lies nearest the door.", sources: ["shelves"] }],
    end: { who: "The baker", today: "x", after: "y", sources: ["shelves"] },
    dismissed: [],
    at: 1,
  };
  const read = (rests: string[]) => restsOf(grounding, rests).map((each) => [each.claim, each.sources.map((one) => one.id)]);
  assert.deepEqual(read(["shelves", "rye", "rye"]), [["Rye bread lies nearest the door.", ["shelves"]]]);
  assert.deepEqual(read(["labels", "baker"]), [["Who uses it: The baker, through the wall screen", ["shelves"]], ["Two label sizes.", ["labels"]]]);
  // What a source shows is shown once, by the first line that cites it.
  assert.deepEqual(restsOf(grounding, ["labels", "rye", "baker"]).map((each) => each.sources[0]?.again), [false, true, false])
  assert.deepEqual([unknownIn(grounding, ["rye", "gone", "gone"]), unknownIn(null, ["rye"])], [["gone"], ["rye"]]);
  // Nothing named, nothing the grounding holds, or no grounding: the sheet says that no fact was named.
  assert.deepEqual([read([]), read(["gone"]), restsOf(null, ["rye"])], [[], [], []]);
});
