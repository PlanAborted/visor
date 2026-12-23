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
import { until } from "./support/until.js";

const shared = mkdtempSync(join(tmpdir(), "grounding-"));
after(() => rmSync(shared, { recursive: true, force: true }));

// acli as the plugin calls it: `jira workitem view <key> --json --fields ...`, the key at $4.
// SHOP-2728 blocks SHOP-2767 and sits under the epic SHOP-2616; SHOP-9 is not in Jira.
// SHOP-2909 is blocked by SHOP-2905, blocks SHOP-2914, whose description links a Figma frame, and SHOP-2921, and
// sits under the epic SHOP-2620.
// SHOP-2907 blocks SHOP-2913, whose description links two Figma frames, and sits under the epic SHOP-2620;
// its subtask SHOP-2950 sits under it.
const INVITE = "https://www.figma.com/design/Ab12Cd34Ef56Gh78Ij90Kl/Bakery?node-id=2696-32674&t=x1";
const FULL = "https://www.figma.com/design/Ab12Cd34Ef56Gh78Ij90Kl/Bakery?node-id=2697-33299";
const acli = join(shared, "acli");
writeFileSync(acli, `#!/bin/bash
case "$4" in
  SHOP-2728) echo '{"fields":{"summary":"BE - Plan honoured per store","status":{"name":"To Do"},"description":null,
    "issuelinks":[{"type":{"inward":"is blocked by","outward":"blocks"},"outwardIssue":{"key":"SHOP-2767","fields":{"summary":"MOBILE - Plan not honoured here"}}}],
    "parent":{"key":"SHOP-2616","fields":{"summary":"Bakery revamp : Bake flow"}}}}' ;;
  SHOP-2767|SHOP-2616|SHOP-2620) echo '{"fields":{"summary":"S","status":{"name":"To Do"},"description":null}}' ;;
  SHOP-2907) echo '{"fields":{"summary":"BE - Invite a plan member","status":{"name":"To Do"},"description":null,
    "issuelinks":[{"type":{"inward":"is blocked by","outward":"blocks"},"outwardIssue":{"key":"SHOP-2913","fields":{"summary":"iOS - Invite a plan member"}}}],
    "parent":{"key":"SHOP-2620","fields":{"summary":"Bakery revamp : Plans"}}}}' ;;
  SHOP-2950) echo '{"fields":{"summary":"BE - Invite email","status":{"name":"To Do"},"description":null,
    "parent":{"key":"SHOP-2907","fields":{"summary":"BE - Invite a plan member"}}}}' ;;
  SHOP-2913) echo '{"fields":{"summary":"iOS - Invite a plan member","status":{"name":"To Do"},"description":{"type":"doc","content":[
    {"type":"paragraph","content":[{"type":"text","text":"Invite","marks":[{"type":"link","attrs":{"href":"${INVITE}"}}]},{"type":"text","text":" "},
      {"type":"text","text":"Plan full","marks":[{"type":"link","attrs":{"href":"${FULL}"}}]}]}]},
    "parent":{"key":"SHOP-2620","fields":{"summary":"Bakery revamp : Plans"}}}}' ;;
  SHOP-2909) echo '{"fields":{"summary":"BE - Bake plan per store","status":{"name":"To Do"},"description":null,
    "issuelinks":[{"type":{"inward":"is blocked by","outward":"blocks"},"inwardIssue":{"key":"SHOP-2905","fields":{"summary":"BE - Plans"}}},
      {"type":{"inward":"is blocked by","outward":"blocks"},"outwardIssue":{"key":"SHOP-2914","fields":{"summary":"iOS - Bake plan per store"}}},
      {"type":{"inward":"is blocked by","outward":"blocks"},"outwardIssue":{"key":"SHOP-2921","fields":{"summary":"Android - Bake plan per store"}}}],
    "parent":{"key":"SHOP-2620","fields":{"summary":"Bakery revamp : Plans"}}}}' ;;
  SHOP-2905|SHOP-2921) echo '{"fields":{"summary":"S","status":{"name":"To Do"},"description":null}}' ;;
  SHOP-2914) echo '{"fields":{"summary":"iOS - Bake plan per store","status":{"name":"To Do"},"description":{"type":"doc","content":[
    {"type":"paragraph","content":[{"type":"text","text":"Invite","marks":[{"type":"link","attrs":{"href":"${INVITE}"}}]}]}]}}}' ;;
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
        timeline: askNaming("/run-task SHOP-2728, then SHOP-9, SHOP-2907, SHOP-2909 or SHOP-2950"),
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
  await call(harness, "visor_ground", { ...GROUNDING, sources: [{ ...page, image: OPENED }] }, on);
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
  await call(harness, "visor_begin", { keys: ["SHOP-2728"], title: "Plan per store" }, on);
  assert.match(await refusal(harness, "visor_ground", GROUNDING, on), /link to SHOP-2767, SHOP-2616: open each/);
  const sources = [...GROUNDING.sources, ticketSource("SHOP-2767")];
  assert.match(await refusal(harness, "visor_ground", { ...GROUNDING, sources }, on), /link to SHOP-2616: open each/);
  await call(harness, "visor_ground", { ...GROUNDING, sources, dismissed: [{ key: "SHOP-2616", why: "The epic holds no screen of its own." }] }, on);
});

test("a consumer or the end person on the task's own ticket alone, or on a source not named, is refused", async (t) => {
  const harness = await host(t);
  await call(harness, "visor_begin", { keys: ["SHOP-2728"], title: "Plan per store" }, on);
  const sources = [...GROUNDING.sources, ticketSource("SHOP-2728"), ticketSource("SHOP-2767")];
  const dismissed = [{ key: "SHOP-2616", why: "The epic holds no screen of its own." }];
  const ownOnly = { ...GROUNDING, sources, dismissed, consumers: [{ ...GROUNDING.consumers[0]!, sources: ["shop-2728"] }], end: { ...GROUNDING.end, sources: ["shop-2728"] } };
  const refused = await refusal(harness, "visor_ground", ownOnly, on);
  assert.match(refused, /consumer owner rests on the task's own ticket alone/);
  assert.match(refused, /the end person rests on the task's own ticket alone/);
  assert.match(await refusal(harness, "visor_ground", { ...GROUNDING, sources, dismissed, facts: [{ ...GROUNDING.facts[0]!, sources: ["designs"] }] }, on), /fact today cites no source named designs/);
  await call(harness, "visor_ground", { ...GROUNDING, sources, dismissed, consumers: [{ ...GROUNDING.consumers[0]!, sources: ["shop-2728", "shop-2767"] }] }, on);
});

test("a ticket source the tracker cannot read, and a task ticket it cannot read, refuse", async (t) => {
  const harness = await host(t);
  await call(harness, "visor_begin", { title: "Add the export" }, on);
  assert.match(await refusal(harness, "visor_ground", { ...GROUNDING, sources: [...GROUNDING.sources, ticketSource("SHOP-9")] }, on), /cannot read SHOP-9 \(No work item SHOP-9\)/);
  await call(harness, "visor_begin", { keys: ["SHOP-9"], title: "Add the export" }, { threadId: "thr_other" });
  assert.match(await refusal(harness, "visor_ground", GROUNDING, { threadId: "thr_other" }), /cannot read SHOP-9/);
});

const QUESTION = { ...REASONS, plain: "Which stores show the notice?", question: "Does every store without the bake show the notice?", options: [{ label: "Every store", effect: "The Client sees it at each one." }, { label: "Only open stores", effect: "Closed stores show nothing." }] };
const USER_BRANCH = { id: "which", title: "Which stores", plain: QUESTION.plain, question: QUESTION.question, why: "It decides where the notice shows.", changes: [{ answer: "Every store", effect: "The Client sees the notice everywhere." }, { answer: "Only open stores", effect: "The Client sees the notice where it applies." }], take: "Every store." };

test("on a grounded task, a question of the user's names the facts it rests on, each one the grounding holds", async (t) => {
  const harness = await host(t);
  await call(harness, "visor_begin", { title: "Add the export" }, on);
  await call(harness, "visor_ground", GROUNDING, on);
  await call(harness, "visor_brief", BRIEF, on);
  assert.match(await refusal(harness, "visor_ask", QUESTION, on), /The question names nothing it rests on/);
  assert.match(await refusal(harness, "visor_ask", { ...QUESTION, rests: ["today", "designs"] }, on), /rests on designs, which the grounding does not hold/);
  assert.match(await refusal(harness, "visor_intent", { ask: "Show the notice.", branches: [USER_BRANCH] }, on), /Question which names nothing it rests on/);
  assert.match(await refusal(harness, "visor_intent", { ask: "Show the notice.", branches: [{ ...USER_BRANCH, rests: ["nowhere"] }] }, on), /Question which rests on nowhere/);
  // A fact of the session's is no question to the user: it rests on nothing.
  await call(harness, "visor_intent", { ask: "Show the notice.", branches: [{ ...USER_BRANCH, id: "today-flow", whose: "session" }, { ...USER_BRANCH, rests: ["today", "owner", "export-code"] }] }, on);
  await call(harness, "visor_ask", { ...QUESTION, rests: ["owner"] }, on);
  const shown = JSON.parse(await call(harness, "visor_show", {}, on)) as { interview: { branches: { id: string; rests: string[] }[] }; openDecisions: { rests: string[] }[] };
  assert.deepEqual(shown.interview.branches.find((each) => each.id === "which")?.rests, ["today", "owner", "export-code"]);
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
  const [every, open] = USER_BRANCH.changes;
  const rows = (first: object, second: object) => ({ ask: "Show the notice.", branches: [{ ...USER_BRANCH, rests: ["today", "mock-a", "mock-b"], changes: [{ ...every, ...first }, { ...open, ...second }] }] });
  assert.match(await refusal(harness, "visor_intent", rows({ rests: ["owner"] }, {}), on), /An answer of question which rests on owner, which the question does not/);
  assert.match(await refusal(harness, "visor_intent", rows({ rests: ["today"] }, {}), on), /An answer of question which rests on today, which shows no picture/);
  assert.match(await refusal(harness, "visor_intent", rows({ isTake: true }, { isTake: true }), on), /Question which marks more than one answer isTake/);
  await call(harness, "visor_intent", rows({ rests: ["mock-a"], isTake: true }, { rests: ["mock-b"] }), on);
  const shown = JSON.parse(await call(harness, "visor_show", {}, on)) as { interview: { branches: { id: string; changes: { rests: string[]; isTake: boolean }[] }[] } };
  assert.deepEqual(shown.interview.branches[0]?.changes.map((row) => [row.rests, row.isTake]), [[["mock-a"], true], [["mock-b"], false]]);
});

// SHOP-2907's first grounding cited its tickets and its code, and opened no Figma frame.
const BAKERY = { figmaEpics: ["SHOP-2620"] };
const PLAN_TICKETS = [ticketSource("SHOP-2913"), { ...ticketSource("SHOP-2620"), seen: "The epic of plans." }];
const shot = (name: string) => {
  const path = join(shared, `${name}.png`);
  writeFileSync(path, "png");
  return path;
};
const frame = (id: string, ref: string, image: string) => ({ id, kind: "page", ref, image, seen: "The frame as the live file shows it." });

test("under a Figma epic, a grounding that cites no live frame is refused and names the frames the linked tickets link to", async (t) => {
  const harness = await host(t, BAKERY);
  await call(harness, "visor_begin", { keys: ["SHOP-2907"], title: "Invite a plan member" }, on);
  const sources = [...GROUNDING.sources, ...PLAN_TICKETS];
  const refused = await refusal(harness, "visor_ground", { ...GROUNDING, sources }, on);
  assert.match(refused, /sits under a Figma epic/);
  assert.match(refused, /It cites no Figma frame/);
  assert.ok(refused.includes(INVITE) && refused.includes(FULL), refused);
  // One frame cited, by its node id as Figma's API writes it: the other is still named.
  const invite = frame("invite", "https://www.figma.com/design/Ab12Cd34Ef56Gh78Ij90Kl/Bakery?node-id=2696%3A32674", shot("invite"));
  const one = await refusal(harness, "visor_ground", { ...GROUNDING, sources: [...sources, invite] }, on);
  assert.ok(one.includes(FULL) && !one.includes(INVITE), one);
  await call(harness, "visor_ground", { ...GROUNDING, sources: [...sources, invite, frame("full", FULL, shot("full"))] }, on);
});

test("under a Figma epic, a frame's screenshot outside the thread's storage is refused", async (t) => {
  const harness = await host(t, BAKERY);
  await call(harness, "visor_begin", { keys: ["SHOP-2907"], title: "Invite a plan member" }, on);
  const sources = [...GROUNDING.sources, ...PLAN_TICKETS, frame("invite", INVITE, shot("invite")), frame("full", FULL, OPENED)];
  assert.match(await refusal(harness, "visor_ground", { ...GROUNDING, sources }, on), new RegExp(`outside the thread's storage.*${OPENED}`));
});

test("a subtask's story under a Figma epic puts the subtask under it too", async (t) => {
  const harness = await host(t, BAKERY);
  await call(harness, "visor_begin", { keys: ["SHOP-2950"], title: "Invite email" }, on);
  const sources = [...GROUNDING.sources, ticketSource("SHOP-2907")];
  assert.match(await refusal(harness, "visor_ground", { ...GROUNDING, sources }, on), /It cites no Figma frame/);
});

test("a ticket under another epic, and a folder that sets no figmaEpics, ground as before", async (t) => {
  const bakery = await host(t, BAKERY);
  await call(bakery, "visor_begin", { keys: ["SHOP-2728"], title: "Plan per store" }, on);
  const dismissed = [{ key: "SHOP-2616", why: "The epic holds no screen of its own." }];
  await call(bakery, "visor_ground", { ...GROUNDING, sources: [...GROUNDING.sources, ticketSource("SHOP-2767")], dismissed }, on);
  const other = await host(t);
  await call(other, "visor_begin", { keys: ["SHOP-2907"], title: "Invite a plan member" }, on);
  await call(other, "visor_ground", { ...GROUNDING, sources: [...GROUNDING.sources, ...PLAN_TICKETS] }, on);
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
  // acli as Jira answered on 2026-12-09: SHOP-2913, whose description links the frames, answers only once the test opens the gate.
  const slow = join(dir, "acli");
  writeFileSync(slow, `#!/bin/bash\n[ "$4" = SHOP-2913 ] && while [ ! -e ${gate} ]; do sleep 0.05; done\nexec ${acli} "$@"\n`);
  chmodSync(slow, 0o755);
  // bb ends a host call at its deadline, the call's own or bb's default, on the test's clock.
  const deadline = (call: HostCall) =>
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`host plugin call ${call.method} exceeded its deadline`)), call.timeoutMs ?? BB_DEFAULT_DEADLINE_MS));
  const sent: Sent = [];
  const harness = await host(t, BAKERY, slow, (call) => Promise.race([handlers[call.method]!(call.input), deadline(call)]), sent);
  await call(harness, "visor_begin", { keys: ["SHOP-2907"], title: "Invite a plan member" }, on);
  const sources = [...GROUNDING.sources, ...PLAN_TICKETS, frame("invite", INVITE, shot("invite")), frame("full", FULL, shot("full"))];
  let first: string | null = null;
  void refusal(harness, "visor_ground", { ...GROUNDING, sources }, on).then((said) => (first = said), (cause: Error) => (first = cause.message));
  await until(
    () => {
      t.mock.timers.tick(TICK_MS);
      return first;
    },
    (said) => said !== null,
    "visor_ground's answer while SHOP-2913 is read",
  );
  assert.match(first ?? "", /reads [^.]*SHOP-2913[^.]* from the tracker in the background/);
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
  // Jira as on 2026-12-09, when SHOP-2909's task never grounded: every read answers only once the test opens the gate,
  // or ends with the test's folder, for a read the test leaves running.
  const slow = join(dir, "acli");
  writeFileSync(slow, `#!/bin/bash\nwhile [ -d ${dir} ] && [ ! -e ${gate} ]; do sleep 0.05; done\nexec ${acli} "$@"\n`);
  chmodSync(slow, 0o755);
  const sent: Sent = [];
  const harness = await host(t, BAKERY, slow, undefined, sent);
  // The task starts while Jira answers; it slows after.
  writeFileSync(gate, "");
  await call(harness, "visor_begin", { keys: ["SHOP-2909"], title: "Bake plan per store" }, on);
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
  const tickets = [...GROUNDING.sources, ...["SHOP-2905", "SHOP-2914", "SHOP-2921", "SHOP-2620"].map(ticketSource)];
  // The first call meets tickets never read, and waits for them.
  assert.match(await ground(tickets), /reads [^.]*SHOP-2905[^.]* from the tracker in the background/);
  writeFileSync(gate, "");
  await until(() => sent, (each) => each.length > 0, "the notice that the reads ended");
  rmSync(gate);
  // Each later call reads its tickets again in the background, where they stay, and answers on the last reads:
  // a refusal for what the grounding lacks, then the grounding recorded.
  assert.match(await ground(tickets.filter((source) => source.ref !== "SHOP-2921")), /link to SHOP-2921: open each/);
  assert.match(await ground(tickets), /It cites no Figma frame/);
  const invite = frame("invite", INVITE, shot("invite"));
  const gone = { ...GROUNDING.sources[0]!, id: "gone", ref: join(dir, "never-written.ts") };
  assert.match(await ground([...tickets, invite, gone]), /Not found, or empty/);
  assert.match(await ground([...tickets, invite]), /The grounding is recorded/);
});

test("a source shows a picture: a page its screenshot, a file whose path is a picture itself, and nothing else", () => {
  assert.equal(pictureOf({ kind: "page", ref: "https://example.com", image: "/tmp/shot.png" }), "/tmp/shot.png");
  assert.equal(pictureOf({ kind: "file", ref: "/tmp/mocks/B.PNG", image: null }), "/tmp/mocks/B.PNG");
  assert.equal(pictureOf({ kind: "file", ref: "/tmp/mocks/look.jpeg", image: null }), "/tmp/mocks/look.jpeg");
  assert.equal(pictureOf({ kind: "file", ref: "/code/shop/src/plans.ts", image: null }), null);
  assert.equal(pictureOf({ kind: "ticket", ref: "SHOP-41", image: null }), null);
});

test("what a question rests on reads once each, a source under the fact that cites it", () => {
  const source = (id: string, seen: string) => ({ id, kind: "file" as const, ref: `/code/${id}.ts`, image: null, seen });
  const grounding = {
    sources: [source("tiers", "Four tiers."), source("emails", "Three templates.")],
    consumers: [{ id: "customer", who: "The customer", via: "the app", sources: ["tiers"] }],
    facts: [{ id: "top", text: "Platinum is the top tier.", sources: ["tiers"] }],
    end: { who: "The customer", today: "x", after: "y", sources: ["tiers"] },
    dismissed: [],
    at: 1,
  };
  const read = (rests: string[]) => restsOf(grounding, rests).map((each) => [each.claim, each.sources.map((one) => one.id)]);
  assert.deepEqual(read(["tiers", "top", "top"]), [["Platinum is the top tier.", ["tiers"]]]);
  assert.deepEqual(read(["emails", "customer"]), [["Who uses it: The customer, through the app", ["tiers"]], ["Three templates.", ["emails"]]]);
  // What a source shows is shown once, by the first line that cites it.
  assert.deepEqual(restsOf(grounding, ["emails", "top", "customer"]).map((each) => each.sources[0]?.again), [false, true, false])
  assert.deepEqual([unknownIn(grounding, ["top", "gone", "gone"]), unknownIn(null, ["top"])], [["gone"], ["top"]]);
  // Nothing named, nothing the grounding holds, or no grounding: the sheet says that no fact was named.
  assert.deepEqual([read([]), read(["gone"]), restsOf(null, ["top"])], [[], [], []]);
});
