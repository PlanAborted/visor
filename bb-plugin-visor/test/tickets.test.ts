// A task's tickets, read through the tracker its own project names: stand-in CLIs in a temporary folder.
import { after, test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import entry from "../host.js";
import { inProgressList, inProgressStatus } from "../host/tickets.js";
import type { FakePluginHarness } from "@get-bb/plugin-sdk/testing";
import { PARENT, taskSchema, type Ticket } from "../model/index.js";
import { ticketUrlOf, titleKeysOf } from "../read/tickets.js";
import plugin from "../server.js";
import { GO, BRIEF, DRAWN, GROUNDING, askNaming, call, listedOpen, refusal, workHost } from "./support/host.js";
import { until } from "./support/until.js";
import { RETRY_MS } from "../kernel/index.js";
import { tempDir } from "./support/repo.js";

/** The folder of the stand-ins every test shares, removed once the file's tests end. */
const shared = mkdtempSync(join(tmpdir(), "tickets-"));
after(() => rmSync(shared, { recursive: true, force: true }));

/** The chief's thread: a notice the plugin sends it goes there. */
const CHIEF = "thr_chief";
/** A message bb took for a thread, as a test reads it. */
type Sent = { threadId: string; text: string };
const sendTo = (sent: Sent[]) => async ({ threadId, input }: { threadId: string; input: { text: string }[] }) => void sent.push({ threadId, text: input.map((each) => each.text).join("\n") });

/** The ask of every task here: it names each key a test begins its task with. */
const ASK = "/run-task SHOP-1, SHOP-2, SHOP-1319, BAKE-18 and BAKE-7";

/** A stand-in command in `dir` that runs `script`, whatever it is asked. */
function standIn(dir: string, name: string, script: string): string {
  const path = join(dir, name);
  writeFileSync(path, `#!/bin/bash\n${script}\n`);
  chmodSync(path, 0o755);
  return path;
}
// trelly as the plugin calls it: `--json --fresh api -X GET --path <path>`, the path at $7.
const trelly = standIn(shared, "trelly", `case "$7" in
  /boards/board1/cards/18) echo '{"ok":true,"data":{"id":"c92","name":"[BAKE-18] Build","idList":"list2","shortUrl":"https://trello.com/c/abc92","desc":"Build the shop."}}' ;;
  /cards/c92/actions|/cards/c92/attachments) echo '{"ok":true,"data":[]}' ;;
  /lists/list2) echo '{"ok":true,"data":{"name":"In Progress"}}' ;;
  *) echo '{"ok":false,"error":"Trello API 404","details":{"message":"not found"}}'; exit 1 ;;
esac`);
// A description as Jira writes it: a panel heading, a paragraph with a linked word and a link shown as a card, and a list whose item breaks a line.
const acli = standIn(shared, "acli", `echo '{"fields":{"summary":"A work item","status":{"name":"In Review"},"description":{"type":"doc","content":[
  {"type":"panel","content":[{"type":"paragraph","content":[{"type":"text","text":"Acceptance criteria"}]}]},
  {"type":"paragraph","content":[{"type":"text","text":"As the app, I get "},{"type":"text","text":"name and price.","marks":[{"type":"link","attrs":{"href":"https://www.figma.com/design/F1/App?node-id=1-2"}}]},{"type":"inlineCard","attrs":{"url":"https://example.com/spec"}}]},
  {"type":"bulletList","content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"One"},{"type":"hardBreak"},{"type":"text","text":"two"}]}]},
    {"type":"listItem","content":[{"type":"paragraph","content":[{"type":"mention","attrs":{"text":"@Sam"}},{"type":"text","text":" reviews"}]}]}]}]}}}'`);
const read = (input: unknown) =>
  (entry.handlers.ticketRead as unknown as (input: unknown) => Promise<{ summary: string; status: string; url: string | null; text: string; urls: string[]; links: { key: string; summary: string; relation: string }[] }>)(input);

test("a Trello key's number is the card's number on its board, and its summary is the card's name past its key", async () => {
  const card = await read({ key: "BAKE-18", tracker: { kind: "trello", board: "board1", command: trelly } });
  assert.deepEqual(card, { summary: "Build", status: "In Progress", url: "https://trello.com/c/abc92", text: "Build the shop.", urls: [], links: [], comments: [], attachments: [] });
});

test("a card Trello refuses fails with Trello's own words", async () => {
  await assert.rejects(read({ key: "BAKE-7", tracker: { kind: "trello", board: "board1", command: trelly } }), /Trello API 404: \{"message":"not found"\}/);
});

test("a Jira ticket opens on its tracker's site, its description one line per paragraph or list item, with the addresses it links to", async () => {
  const ticket = await read({ key: "SHOP-1", tracker: { kind: "jira", site: "example.atlassian.net", command: acli } });
  assert.deepEqual(ticket, {
    summary: "A work item",
    status: "In Review",
    url: "https://example.atlassian.net/browse/SHOP-1",
    text: "Acceptance criteria\nAs the app, I get name and price.\nOne\ntwo\n@Sam reviews",
    urls: ["https://www.figma.com/design/F1/App?node-id=1-2", "https://example.com/spec"],
    links: [],
    comments: [],
    attachments: [],
  });
});

// SHOP-1310 as acli returns it, cut to the fields read: blocked by two tickets, merged with a third, under its epic.
const acliLinked = standIn(shared, "acli-linked", `[[ "$*" == *summary,status,description,issuelinks,parent* ]] || { echo "fields not asked: $*" >&2; exit 3; }
echo '{"key":"SHOP-1310","fields":{"summary":"iOS: allergen warning","status":{"name":"To Do"},"description":null,
  "issuelinks":[
    {"id":"10001","type":{"name":"Blocks","inward":"is blocked by","outward":"blocks"},"inwardIssue":{"key":"SHOP-1305","fields":{"summary":"Allergens per store"}}},
    {"id":"10002","type":{"name":"Blocks","inward":"is blocked by","outward":"blocks"},"inwardIssue":{"key":"SHOP-1304","fields":{"summary":"Allergen icons"}}},
    {"id":"10003","type":{"name":"Merged","inward":"merged from","outward":"merged into"},"outwardIssue":{"key":"SHOP-1311","fields":{"summary":"Android: allergen warning"}}}],
  "parent":{"key":"SHOP-1302","fields":{"summary":"Allergens in the app","issuetype":{"name":"Epic"}}}}}'`);

test("a Jira ticket's links read both ways, each named from its own side, and its parent with them", async () => {
  const ticket = await read({ key: "SHOP-1310", tracker: { kind: "jira", site: "example.atlassian.net", command: acliLinked } });
  assert.deepEqual(ticket.links, [
    { key: "SHOP-1305", summary: "Allergens per store", relation: "is blocked by" },
    { key: "SHOP-1304", summary: "Allergen icons", relation: "is blocked by" },
    { key: "SHOP-1311", summary: "Android: allergen warning", relation: "merged into" },
    { key: "SHOP-1302", summary: "Allergens in the app", relation: PARENT },
  ]);
});

/** The plugin with one project per folder, its host calls answered by the real host entry and listed in hostCalls. */
async function pluginWith(t: TestContext, projects: Record<string, unknown>, folders: Record<string, string>, tasks: Record<string, Record<string, unknown>> = {}, settings: Record<string, string> = {}) {
  const call = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;
  const hostCalls: string[] = [];
  const { bb, harness } = workHost(t, {
    settings: { projects: JSON.stringify(projects), ...settings },
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: `proj_${threadId}`, environmentId: "env_1", title: threadId }),
        update: async () => ({}),
        list: listedOpen,
        timeline: askNaming(ASK),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: {
        list: async () =>
          Object.entries(folders).map(([threadId, path]) => ({ id: `proj_${threadId}`, name: threadId, sources: [{ type: "local_path", hostId: "host_1", path }] })),
      },
    } as never,
    experimental_callHostRpc: ({ method, input }) => {
      hostCalls.push(method);
      return call[method]!(input);
    },
  });
  for (const [threadId, task] of Object.entries(tasks)) await bb.storage.kv.set(`task:${threadId}`, taskSchema.parse({ title: threadId, ...task }));
  await bb.storage.kv.set("index", Object.keys(tasks));
  await plugin(bb);
  return Object.assign(harness, { hostCalls });
}
const ticketsOf = async (harness: FakePluginHarness, threadId: string, keys: string[]) => {
  await call(harness, "visor_begin", { keys, title: "check" }, { threadId });
  return (JSON.parse((await harness.runCli(["refresh", threadId])).stdout) as { tickets: { problem: string | null; url: string | null }[] }).tickets;
};

test("a key in a project that names no tracker reads nothing and says why", async (t) => {
  const harness = await pluginWith(t, { "/work/pro": { tracker: { kind: "jira", command: acli } } }, { elsewhere: "/work/perso/shop" });
  const [ticket] = await ticketsOf(harness, "elsewhere", ["BAKE-18"]);
  assert.match(ticket?.problem ?? "", /names no tracker/);
});

test("a Jira key keeps its link when acli fails", async (t) => {
  const harness = await pluginWith(t, { "/work/pro": { tracker: { kind: "jira", site: "example.atlassian.net", command: "/nonexistent/acli" } } }, { down: "/work/pro/api" });
  const [ticket] = await ticketsOf(harness, "down", ["SHOP-1"]);
  assert.equal(ticket?.url, "https://example.atlassian.net/browse/SHOP-1");
  assert.match(ticket?.problem ?? "", /Not read/);
});

test("only a Jira project's tickets move at open and at merge", async (t) => {
  const harness = await pluginWith(
    t,
    { "/work/pro": { tracker: { kind: "jira", command: acli } }, "/work/perso": { tracker: { kind: "trello", board: "board1", command: trelly } } },
    { jira: "/work/pro/api", trello: "/work/perso/cs" },
  );
  assert.deepEqual(await harness.callRpc("config", { threadId: "jira" }), { openedStatus: "In Review", mergedStatus: "MERGED" });
  assert.deepEqual(await harness.callRpc("config", { threadId: "trello" }), { openedStatus: "", mergedStatus: "" });
});

/** acli whose description is the ADF in a file: a test rewrites the file to change the ticket in Jira. */
function acliReading(t: TestContext) {
  const dir = tempDir(t, "acli-");
  const file = join(dir, "description.json");
  const command = standIn(dir, "acli", `printf '{"fields":{"summary":"S","status":{"name":"To Do"},"description":%s}}' "$(cat ${file})"`);
  const describe = (...lines: string[]) =>
    writeFileSync(file, JSON.stringify(lines.length === 0 ? null : { type: "doc", content: lines.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })) }));
  return { command, describe };
}
const CRITERION = { line: "The app gets name and price.", key: "SHOP-1", quote: "As the app, I get name and price.", terms: ["name", "price"] };
const begun = async (harness: FakePluginHarness, threadId: string) => {
  await call(harness, "visor_begin", { keys: ["SHOP-1"], title: "check", kind: "change" }, { threadId });
  await call(harness, "visor_ground", GROUNDING, { threadId });
  await call(harness, "visor_brief", BRIEF, { threadId });
};

test("visor_intent holds each criterion to the ticket as it stands when the quotes are written", async (t) => {
  const jira = acliReading(t);
  jira.describe("As the app, I get the name.");
  const harness = await pluginWith(t, { "/work/pro": { tracker: { kind: "jira", command: jira.command } } }, { read: "/work/pro/api" });
  await begun(harness, "read");
  // The ticket changed in Jira after the task began: the quote meets the new text.
  jira.describe("As the app, I get name and price.");
  const ask = "As the app, I get name and price.";
  assert.match(await refusal(harness, "visor_intent", { ask, asStated: true }, { threadId: "read" }), /Give criteria with the ask/);
  assert.match(await refusal(harness, "visor_intent", { ask, asStated: true, criteria: [{ ...CRITERION, quote: "I get name, description and price" }] }, { threadId: "read" }), /not in SHOP-1 as read/);
  await call(harness, "visor_intent", { ask, asStated: true, criteria: [CRITERION] }, { threadId: "read" });
});

test("a ticket with an empty description holds nothing to quote; a task whose ticket cannot be read, or that names no tracker, grounds nothing", async (t) => {
  const jira = acliReading(t);
  jira.describe();
  const harness = await pluginWith(
    t,
    { "/work/pro": { tracker: { kind: "jira", command: jira.command } }, "/work/down": { tracker: { kind: "jira", command: "/nonexistent/acli" } } },
    { empty: "/work/pro/api", none: "/work/perso/shop", down: "/work/down/api" },
  );
  await begun(harness, "empty");
  const ask = "As the app, I get name and price.";
  await call(harness, "visor_intent", { ask, asStated: true }, { threadId: "empty" });
  // A ticket the plugin cannot read hides what links to it: such a task grounds nothing, so it reaches no question.
  for (const threadId of ["none", "down"]) {
    await call(harness, "visor_begin", { keys: ["SHOP-1"], title: "check", kind: "change" }, { threadId });
    assert.match(await refusal(harness, "visor_ground", GROUNDING, { threadId }), /cannot read SHOP-1 \((This project names no tracker|.*acli)/);
  }
});

// ── takeTicket: a ticket taken when a change task starts on it ────────────

// A board's transitions as Jira lists them: MERGED comes first in the In Progress category.
const SHOP = [
  ["MERGED", "indeterminate"], ["QA - FAILED", "indeterminate"], ["To Do", "new"], ["In Progress", "indeterminate"],
  ["Done", "done"], ["Blocked", "indeterminate"], ["In Review", "indeterminate"], ["Ready for QA", "indeterminate"],
].map(([name, key]) => ({ to: { name: name!, statusCategory: { key: key! } } }));

test("in progress is the status named so, else the first in Jira's In Progress category, else none", () => {
  assert.equal(inProgressStatus(SHOP), "In Progress");
  assert.equal(inProgressStatus(SHOP.filter((each) => each.to.name !== "In Progress")), "MERGED");
  assert.equal(inProgressStatus([{ to: { name: "En cours", statusCategory: { key: "indeterminate" } } }]), "En cours");
  assert.equal(inProgressStatus(SHOP.filter((each) => each.to.statusCategory.key !== "indeterminate")), null);
});

test("a Trello card's in-progress list is the first named for work in progress", () => {
  assert.equal(inProgressList([{ id: "a", name: "Backlog" }, { id: "b", name: "Doing" }, { id: "c", name: "In progress" }])?.id, "b");
  assert.equal(inProgressList([{ id: "a", name: "Backlog" }, { id: "d", name: "Done" }]), null);
});

/** trelly with one card on a board of three lists; what it writes goes to a state file, so a read after a write sees it. */
function trellyBoard(t: TestContext, members: string, list = "todo") {
  const dir = tempDir(t, "trello-");
  const state = join(dir, "card");
  writeFileSync(state, `${members}|${list}`);
  const command = standIn(dir, "trelly", `IFS='|' read -r members list < ${state}
case "$5 $7" in
  "GET /members/me") echo '{"ok":true,"data":{"id":"me"}}' ;;
  "GET /boards/board1/cards/18"|"GET /cards/c92") echo "{\\"ok\\":true,\\"data\\":{\\"id\\":\\"c92\\",\\"idList\\":\\"$list\\",\\"idMembers\\":[$members]}}" ;;
  "GET /cards/c92/members") echo '{"ok":true,"data":[{"fullName":"Sam Other"}]}' ;;
  "GET /boards/board1/lists") echo '{"ok":true,"data":[{"id":"todo","name":"To Do"},{"id":"doing","name":"Doing"},{"id":"done","name":"Done"},{"id":"later","name":"Later"}]}' ;;
  "POST /cards/c92/idMembers") echo "\${members:+$members,}\\"\${9#value=}\\"|$list" > ${state}; echo '{"ok":true,"data":[]}' ;;
  "PUT /cards/c92") echo "$members|\${9#idList=}" > ${state}; echo '{"ok":true,"data":{}}' ;;
  "POST /cards/c92/actions/comments") echo "$9" > ${join(dir, "comment")}; echo '{"ok":true,"data":{"id":"a1"}}' ;;
  "GET /actions/a1") echo "{\\"ok\\":true,\\"data\\":{\\"id\\":\\"a1\\",\\"data\\":$(cat ${join(dir, "comment")})}}" ;;
  *) echo '{"ok":false,"error":"Trello API 404"}'; exit 1 ;;
esac`);
  return command;
}
const take = (input: unknown) => (entry.handlers.ticketTake as unknown as (input: unknown) => Promise<{ taken: boolean; note: string }>)(input);

test("a Trello card nobody holds becomes yours and moves to the in-progress list, read back", async (t) => {
  const taken = await take({ key: "BAKE-18", tracker: { kind: "trello", board: "board1", command: trellyBoard(t, "") } });
  assert.deepEqual(taken, { taken: true, note: "Yours, moved to Doing." });
});

const toDone = (input: unknown) => (entry.handlers.ticketDone as unknown as (input: unknown) => Promise<{ moved: boolean; note: string }>)(input);
/** The list the card of a trellyBoard stand-in is in, as its state file holds it. */
const listOf = (command: string) => readFileSync(join(command, "..", "card"), "utf8").trim().split("|")[1];

test("a Trello card moves forward to the tracker's done list, found in any case, and reads back", async (t) => {
  const command = trellyBoard(t, '"me"', "doing");
  assert.deepEqual(await toDone({ key: "BAKE-18", tracker: { kind: "trello", board: "board1", done: "done", command } }), { moved: true, note: "Moved to Done." });
  assert.equal(listOf(command), "done");
});

test("a Trello card already past the done list stays where it is", async (t) => {
  const command = trellyBoard(t, '"me"', "later");
  assert.deepEqual(await toDone({ key: "BAKE-18", tracker: { kind: "trello", board: "board1", done: "Done", command } }), { moved: false, note: "Already at or past Done." });
  assert.equal(listOf(command), "later");
});

test("a card does not move to done when the tracker names no done list, or one the board lacks, and says why", async (t) => {
  const command = trellyBoard(t, '"me"', "doing");
  await assert.rejects(toDone({ key: "BAKE-18", tracker: { kind: "trello", board: "board1", command } }), /names no done list/);
  await assert.rejects(toDone({ key: "BAKE-18", tracker: { kind: "trello", board: "board1", done: "Shipped", command } }), /No list on the board is named Shipped: To Do, Doing, Done, Later/);
  assert.equal(listOf(command), "doing");
});

test("a comment on a Trello card posts its text to the card and reads it back", async (t) => {
  const command = trellyBoard(t, '"me"', "done");
  const comment = (entry.handlers.ticketComment as unknown as (input: unknown) => Promise<{ posted: boolean }>)({ key: "BAKE-18", body: "Done in Build the shop (thr_a).", tracker: { kind: "trello", board: "board1", command } });
  assert.deepEqual(await comment, { posted: true });
  assert.deepEqual(JSON.parse(readFileSync(join(command, "..", "comment"), "utf8")), { text: "Done in Build the shop (thr_a)." });
});

test("a Trello card someone else holds is left as it is, and says who", async (t) => {
  const taken = await take({ key: "BAKE-18", tracker: { kind: "trello", board: "board1", command: trellyBoard(t, '"other"') } });
  assert.deepEqual(taken, { taken: false, note: "Not taken: Sam Other holds the card." });
});

/** The plugin on a Jira project, takeTicket on or off, whose host answers ticketTake as given, and counts the takes. */
async function takingPlugin(t: TestContext, takeTicket: boolean | undefined, answer: () => Promise<unknown>, command = acli) {
  const takes: string[] = [];
  const sent: Sent[] = [];
  const call = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;
  const { bb, harness } = workHost(t, {
    settings: { projects: JSON.stringify({ "/work/pro": { tracker: { kind: "jira", site: "example.atlassian.net", command }, takeTicket } }) },
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_jira", environmentId: "env_1", title: threadId }),
        update: async () => ({}),
        list: async () => [],
        send: sendTo(sent),
        timeline: askNaming(ASK),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [{ id: "proj_jira", name: "api", sources: [{ type: "local_path", hostId: "host_1", path: "/work/pro/api" }] }] },
    } as never,
    experimental_callHostRpc: ({ method, input }) => {
      if (method !== "ticketTake") return call[method]!(input);
      takes.push((input as { key: string }).key);
      return answer();
    },
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await plugin(bb);
  return { harness, takes, sent };
}
/** The tickets of a task as its record holds them now. */
const recordedTickets = async (harness: FakePluginHarness, threadId: string) =>
  (JSON.parse((await harness.runCli(["show", threadId])).stdout) as { tickets: (Ticket & { notTaken: string | null })[] }).tickets;

test("with takeTicket off or not set, a change task's start writes nothing to its ticket", async (t) => {
  for (const takeTicket of [false, undefined]) {
    const { harness, takes } = await takingPlugin(t, takeTicket, async () => ({ taken: true, note: "Yours." }));
    await ticketsOf(harness, "jira", ["SHOP-1"]);
    assert.deepEqual(takes, [], String(takeTicket));
  }
});

test("with takeTicket on, a change task's start answers before its takes end, then takes each ticket", async (t) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  const { harness, takes } = await takingPlugin(t, true, async () => {
    await held;
    return { taken: true, note: "Yours, moved to In Progress." };
  });
  const said = await call(harness, "visor_begin", { keys: ["SHOP-1", "SHOP-2"], title: "check", kind: "change" }, { threadId: "jira" });
  assert.match(said, /^The plugin takes SHOP-1, SHOP-2 in the background\. A notice tells you if the tracker never does it\.\n/);
  assert.deepEqual((await recordedTickets(harness, "jira")).map((each) => each.key), ["SHOP-1", "SHOP-2"], "the tickets are read before the answer");
  assert.ok(takes.length <= 1, "no take ended before the answer");
  release();
  await until(() => takes, (each) => each.length === 2, "both takes");
  assert.deepEqual(takes, ["SHOP-1", "SHOP-2"]);
});

test("with takeTicket on, a colleague's ticket is not taken, and says who holds it past every later read", async (t) => {
  const { harness, takes } = await takingPlugin(t, true, async () => ({ taken: false, note: "Not taken: assigned to Sam Other." }));
  await call(harness, "visor_begin", { keys: ["SHOP-1"], title: "check", kind: "change" }, { threadId: "jira" });
  await until(() => recordedTickets(harness, "jira"), ([each]) => each?.notTaken !== null, "the take's note");
  const [ticket] = (JSON.parse((await harness.runCli(["refresh", "jira"])).stdout) as { tickets: Ticket[] }).tickets;
  assert.deepEqual(takes, ["SHOP-1"]);
  assert.equal((ticket as { notTaken?: string }).notTaken, "Not taken: assigned to Sam Other.");
  assert.equal(ticket?.problem, null);
});

test("with takeTicket on, an answer task leaves its tickets as they are: a QA task on a colleague's ticket takes none", async (t) => {
  const { harness, takes } = await takingPlugin(t, true, async () => ({ taken: true, note: "Yours." }));
  await call(harness, "visor_begin", { keys: ["SHOP-1319"], title: "QA the coupon flow", kind: "answer" }, { threadId: "jira" });
  const [ticket] = (JSON.parse((await harness.runCli(["refresh", "jira"])).stdout) as { tickets: { key: string }[] }).tickets;
  assert.equal(ticket?.key, "SHOP-1319", "the ticket is still read");
  assert.deepEqual(takes, []);
});

test("a take that fails is tried again, then shows on the ticket in the tracker's words and reaches the session and the chief", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { harness, takes, sent } = await takingPlugin(t, true, async () => {
    throw new Error("Jira shows To Do, not In Progress, after the write");
  });
  await call(harness, "visor_begin", { keys: ["SHOP-1"], title: "check", kind: "change" }, { threadId: "jira" });
  const notices = await until(
    () => {
      t.mock.timers.tick(Math.max(...RETRY_MS));
      return sent;
    },
    (each) => each.length === 2,
    "the notices to the session and the chief",
  );
  assert.equal(takes.length, RETRY_MS.length + 1);
  assert.deepEqual(notices.map((each) => each.threadId).sort(), [CHIEF, "jira"].sort());
  for (const notice of notices) assert.match(notice.text, /SHOP-1 not taken: the tracker failed 4 times, last with Jira shows To Do, not In Progress/);
  const [ticket] = await recordedTickets(harness, "jira");
  assert.match(ticket?.notTaken ?? "", /^Not taken: Jira shows To Do, not In Progress/);
});

test("a ticket the tracker fails to read at the start is read again in the background, and one it never reads reaches the session and the chief", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const dir = tempDir(t, "acli-flaky-");
  const tries = join(dir, "tries");
  writeFileSync(tries, "");
  // acli fails its first read, then reads as the shared stand-in does.
  const flaky = standIn(dir, "acli", `[ -s ${tries} ] || { echo x > ${tries}; echo 'Jira is busy' >&2; exit 1; }\nexec ${acli} "$@"`);
  const once = await takingPlugin(t, false, async () => ({ taken: true, note: "Yours." }), flaky);
  const said = await call(once.harness, "visor_begin", { keys: ["SHOP-1"], title: "check", kind: "change" }, { threadId: "jira" });
  assert.match(said, /^The plugin could not read SHOP-1, and reads it again in the background\./);
  await until(
    () => {
      t.mock.timers.tick(Math.max(...RETRY_MS));
      return recordedTickets(once.harness, "jira");
    },
    ([each]) => each?.problem === null,
    "the second read",
  );
  assert.deepEqual(once.sent, []);
  const never = await takingPlugin(t, false, async () => ({ taken: true, note: "Yours." }), "/nonexistent/acli");
  await call(never.harness, "visor_begin", { keys: ["SHOP-1"], title: "check", kind: "change" }, { threadId: "jira" });
  const notices = await until(
    () => {
      t.mock.timers.tick(Math.max(...RETRY_MS));
      return never.sent;
    },
    (each) => each.length === 2,
    "the notices to the session and the chief",
  );
  for (const notice of notices) assert.match(notice.text, /SHOP-1 not read: the tracker failed 4 times/);
});

test("a take that fails once is taken on the next try, keeps no note of the failed try, and nobody is told", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let failures = 1;
  const { harness, takes, sent } = await takingPlugin(t, true, async () => {
    // SHOP-2's note lands in the same write as SHOP-1's, so seeing it means the takes' write ended.
    if (takes.at(-1) === "SHOP-2") return { taken: false, note: "Not taken: assigned to Sam Other." };
    if (failures-- > 0) throw new Error("fetch failed");
    return { taken: true, note: "Yours." };
  });
  await call(harness, "visor_begin", { keys: ["SHOP-1", "SHOP-2"], title: "check", kind: "change" }, { threadId: "jira" });
  const [first] = await until(
    () => {
      t.mock.timers.tick(Math.max(...RETRY_MS));
      return recordedTickets(harness, "jira");
    },
    ([, second]) => second?.notTaken !== null,
    "the takes' write",
  );
  assert.deepEqual(takes, ["SHOP-1", "SHOP-1", "SHOP-2"]);
  assert.equal(first?.notTaken, null);
  assert.deepEqual(sent, []);
});

// ── createTicket: a keyless change task's card, created at visor_begin ────

/**
 * trelly on a board whose lists are To Do, In Progress and Later, with no card until one is created: the card's
 * name, list and description go to a state file, so a read after a write sees them. The new card is number 7.
 */
function trellyCreating(t: TestContext) {
  const dir = tempDir(t, "trello-create-");
  const state = join(dir, "card");
  // The description, kept apart as a JSON string, as it can hold any character.
  const desc = join(dir, "desc");
  writeFileSync(state, "|");
  writeFileSync(desc, '""');
  const json = (script: string) => `node -e 'process.stdout.write(JSON.stringify(${script}))'`;
  const command = standIn(dir, "trelly", `IFS='|' read -r name list < ${state}
card() { printf '{"ok":true,"data":{"id":"c7","idShort":7,"name":"%s","idList":"%s","idMembers":[],"shortUrl":"https://trello.com/c/abc7","desc":%s}}' "$name" "$list" "$(cat ${desc})"; }
case "$5 $7" in
  "GET /boards/board1/lists") echo '{"ok":true,"data":[{"id":"todo","name":"To Do"},{"id":"doing","name":"In Progress"},{"id":"later","name":"Later"}]}' ;;
  "POST /cards") [[ "$9" == idList=* && "\${11}" == name=* ]] || { echo '{"ok":false,"error":"bad create"}'; exit 1; }
    echo "\${11#name=}|\${9#idList=}" > ${state}; DESC="\${13#desc=}" ${json("process.env.DESC")} > ${desc}; card ;;
  "PUT /cards/c7") if [ "$8" = --body ]; then BODY="$9" ${json("JSON.parse(process.env.BODY).desc")} > ${desc}; else echo "\${9#name=}|$list" > ${state}; fi; echo '{"ok":true,"data":{}}' ;;
  "GET /cards/c7"|"GET /boards/board1/cards/7") [ -n "$list" ] || { echo '{"ok":false,"error":"Trello API 404"}'; exit 1; }; card ;;
  "GET /cards/c7/actions"|"GET /cards/c7/attachments") echo '{"ok":true,"data":[]}' ;;
  "GET /lists/todo") echo '{"ok":true,"data":{"name":"To Do"}}' ;;
  "GET /lists/later") echo '{"ok":true,"data":{"name":"Later"}}' ;;
  *) echo '{"ok":false,"error":"Trello API 404"}'; exit 1 ;;
esac`);
  return { command, desc: (text: string) => writeFileSync(desc, JSON.stringify(text)) };
}
const create = (input: unknown) => (entry.handlers.ticketCreate as unknown as (input: unknown) => Promise<{ key: string; url: string | null }>)(input);

test("a card is created in the board's first list, then named with its key, read back", async (t) => {
  const { command } = trellyCreating(t);
  const card = await create({ title: "Build the shop", tracker: { kind: "trello", board: "board1", prefix: "BAKE", command } });
  assert.deepEqual(card, { key: "BAKE-7", url: "https://trello.com/c/abc7" });
  assert.equal((await read({ key: "BAKE-7", tracker: { kind: "trello", board: "board1", command } })).summary, "Build the shop");
});

test("a card is created in the list named, with its description, and a list the board lacks is refused", async (t) => {
  const { command } = trellyCreating(t);
  const tracker = { kind: "trello", board: "board1", prefix: "BAKE", command };
  const card = await create({ title: "Build the cart", tracker, list: "later", desc: "The cart holds items." });
  assert.equal(card.key, "BAKE-7");
  const read7 = await read({ key: "BAKE-7", tracker });
  assert.deepEqual([read7.summary, read7.status, read7.text], ["Build the cart", "Later", "The cart holds items."]);
  await assert.rejects(create({ title: "Build the cart", tracker, list: "Someday" }), /No list on the board is named Someday: To Do, In Progress, Later/);
});

/**
 * trelly on card 7 of board1, its checklists kept in a JSON state file, so a read after a write sees it. Each
 * write is logged as "METHOD path". lie makes Trello drop every item added, as a write it did not apply.
 */
function trellyChecklists(t: TestContext, checklists: unknown[] = [], lie = false) {
  const dir = tempDir(t, "trello-checklists-");
  const state = join(dir, "state.json");
  const log = join(dir, "writes");
  writeFileSync(state, JSON.stringify({ next: 1, checklists }));
  writeFileSync(log, "");
  const fake = join(dir, "fake.mjs");
  writeFileSync(fake, `import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
const args = process.argv.slice(2);
const method = args[args.indexOf("-X") + 1];
const path = args[args.indexOf("--path") + 1];
const query = Object.fromEntries(args.flatMap((arg, at) => (args[at - 1] === "--query" ? [arg.split("=")] : [])).map(([k, ...v]) => [k, v.join("=")]));
const body = args.includes("--body") ? JSON.parse(args[args.indexOf("--body") + 1]) : {};
const db = JSON.parse(readFileSync(${JSON.stringify(state)}, "utf8"));
const id = () => "x" + db.next++;
const answer = (data) => { writeFileSync(${JSON.stringify(state)}, JSON.stringify(db)); console.log(JSON.stringify({ ok: true, data })); process.exit(0); };
if (method !== "GET") appendFileSync(${JSON.stringify(log)}, method + " " + path + "\\n");
const list = (lid) => db.checklists.find((each) => each.id === lid);
let m;
if (method === "GET" && path === "/boards/board1/cards/7") answer({ id: "c7" });
if (method === "GET" && path === "/cards/c7/checklists") answer(db.checklists);
if (method === "POST" && path === "/checklists" && query.idCard === "c7") { const made = { id: id(), name: body.name, checkItems: [] }; db.checklists.push(made); answer(made); }
if (method === "GET" && (m = /^\\/checklists\\/(\\w+)$/.exec(path)) && list(m[1])) answer(list(m[1]));
if (method === "POST" && (m = /^\\/checklists\\/(\\w+)\\/checkItems$/.exec(path)) && list(m[1])) {
  const items = list(m[1]).checkItems;
  const item = { id: id(), name: body.name, state: query.checked === "true" ? "complete" : "incomplete", pos: Math.max(0, ...items.map((each) => each.pos)) + 100 };
  if (!${lie}) items.push(item);
  answer(item);
}
if (method === "PUT" && (m = /^\\/cards\\/c7\\/checkItem\\/(\\w+)$/.exec(path))) {
  const item = db.checklists.flatMap((each) => each.checkItems).find((each) => each.id === m[1]);
  Object.assign(item, { name: body.name, state: query.state });
  answer(item);
}
if (method === "DELETE" && (m = /^\\/checklists\\/(\\w+)\\/checkItems\\/(\\w+)$/.exec(path)) && list(m[1])) {
  list(m[1]).checkItems = list(m[1]).checkItems.filter((each) => each.id !== m[2]);
  answer({});
}
console.log(JSON.stringify({ ok: false, error: "Trello API 404" }));
process.exit(1);
`);
  const command = standIn(dir, "trelly", `exec node ${fake} "$@"`);
  const read = () => JSON.parse(readFileSync(state, "utf8")).checklists as { id: string; name: string; checkItems: { name: string; state: string }[] }[];
  const writes = () => readFileSync(log, "utf8").split("\n").filter(Boolean);
  return { command, read, writes };
}
const checklist = (input: unknown) =>
  (entry.handlers.ticketChecklist as unknown as (input: unknown) => Promise<{ checklist: string; items: { name: string; done: boolean }[]; problem: string | null }>)(input);
const onCard7 = (command: string, recorded: string | null, items: { name: string; done: boolean }[]) =>
  checklist({ key: "BAKE-7", tracker: { kind: "trello", board: "board1", command }, checklist: recorded, items });

test("a card's Steps checklist is created with one item per step, ticked as done, read back", async (t) => {
  const trello = trellyChecklists(t);
  const items = [{ name: "Build the cart", done: true }, { name: "Prove it", done: false }];
  const written = await onCard7(trello.command, null, items);
  assert.deepEqual(written, { checklist: "x1", items, problem: null });
  assert.deepEqual(trello.read().map((each) => [each.name, each.checkItems.map((item) => `${item.name}:${item.state}`)]), [["Steps", ["Build the cart:complete", "Prove it:incomplete"]]]);
});

test("a recorded Steps checklist is renamed, ticked, grown and cut to the steps, and an unchanged item is not written", async (t) => {
  const trello = trellyChecklists(t, [
    { id: "hand", name: "Steps", checkItems: [{ id: "h1", name: "Written by hand", state: "incomplete", pos: 1 }] },
    { id: "s1", name: "Steps", checkItems: [
      { id: "i3", name: "Old third", state: "incomplete", pos: 300 },
      { id: "i1", name: "Build", state: "incomplete", pos: 100 },
      { id: "i2", name: "Test", state: "incomplete", pos: 200 },
    ] },
  ]);
  const ticked = [{ name: "Build", done: true }, { name: "Test it well", done: false }];
  assert.deepEqual(await onCard7(trello.command, "s1", ticked), { checklist: "s1", items: ticked, problem: null });
  assert.deepEqual(trello.writes(), ["PUT /cards/c7/checkItem/i1", "PUT /cards/c7/checkItem/i2", "DELETE /checklists/s1/checkItems/i3"]);
  const grown = [...ticked, { name: "Ship", done: false }];
  assert.deepEqual((await onCard7(trello.command, "s1", grown)).items, grown);
  assert.deepEqual(trello.writes().slice(3), ["POST /checklists/s1/checkItems"]);
  assert.deepEqual(trello.read()[0].checkItems.map((item) => item.name), ["Written by hand"]);
});

test("a recorded checklist the card no longer holds gets a new Steps, never one found by name", async (t) => {
  const trello = trellyChecklists(t, [{ id: "hand", name: "Steps", checkItems: [] }]);
  const written = await onCard7(trello.command, "gone", [{ name: "Build", done: false }]);
  assert.equal(written.checklist, "x1");
  assert.deepEqual(trello.read().map((each) => [each.id, each.checkItems.length]), [["hand", 0], ["x1", 1]]);
});

test("a checklist write Trello does not show answers the new checklist's id with the problem, so the next write fills that one", async (t) => {
  const trello = trellyChecklists(t, [], true);
  const failed = await onCard7(trello.command, null, [{ name: "Build", done: false }]);
  assert.deepEqual(failed, { checklist: "x1", items: [], problem: 'Trello does not show the Steps checklist as written: it holds []' });
  await onCard7(trello.command, failed.checklist, [{ name: "Build", done: false }]);
  assert.deepEqual(trello.read().map((each) => each.id), ["x1"]);
});

/** The plugin on a Trello project with createTicket as given; the thread's title is kept as bb would keep it. */
async function creatingPlugin(t: TestContext, project: Record<string, unknown>, retitle: (title: string) => void = () => undefined) {
  const titles = new Map<string, string>();
  const sent: Sent[] = [];
  // Each host call with the host it went to.
  const hosts: { method: string; hostId: string | undefined }[] = [];
  const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;
  const { bb, harness } = workHost(t, {
    settings: { projects: JSON.stringify({ "/work/perso": project }) },
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_cs", environmentId: "env_1", title: titles.get(threadId) ?? threadId }),
        update: async ({ threadId, title }: { threadId: string; title: string }) => {
          retitle(title);
          titles.set(threadId, title);
        },
        list: async () => [],
        send: sendTo(sent),
        timeline: askNaming(ASK),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [{ id: "proj_cs", name: "cs", sources: [{ type: "local_path", hostId: "host_1", path: "/work/perso/cs" }] }] },
    } as never,
    experimental_callHostRpc: ({ method, input, hostId }) => {
      hosts.push({ method, hostId });
      return handlers[method]!(input);
    },
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await plugin(bb);
  /** visor_begin on a keyless change task, then the wait for the card its start creates in the background, named with its key. */
  const beginCarded = async (input: Record<string, unknown>, threadId: string) => {
    const said = await call(harness, "visor_begin", input, { threadId });
    await until(() => titles.get(threadId) ?? "", (title) => /^BAKE-\d+ /.test(title), "the card's create");
    return said;
  };
  return { bb, harness, titles, hosts, sent, beginCarded };
}
const showTask = async (harness: Awaited<ReturnType<typeof creatingPlugin>>["harness"], threadId: string) =>
  JSON.parse((await harness.runCli(["show", threadId])).stdout) as { keys: string[]; tickets: { key: string; summary: string; status: string }[] };

test("bb visor card creates nothing for a task that already works against a card", async (t) => {
  const tracker = { kind: "trello", board: "board1", prefix: "BAKE", command: trellyCreating(t).command };
  const { harness } = await creatingPlugin(t, { tracker, createTicket: true });
  await call(harness, "visor_begin", { title: "Build the shop", kind: "change" }, { threadId: "cs" });
  const again = await harness.runCli(["card", "cs"]);
  assert.equal(again.exitCode, 1);
  assert.match(again.stderr ?? "", /already works against BAKE-7/);
});

test("a swarm's part gets no card of its own: its lead's card holds the work", async (t) => {
  const tracker = { kind: "trello", board: "board1", prefix: "BAKE", command: trellyCreating(t).command };
  const { bb, harness, beginCarded } = await creatingPlugin(t, { tracker, createTicket: true });
  await bb.storage.kv.set("task:part", taskSchema.parse({ part: { lead: "cs", branch: "swarm/cs", name: "store", builds: null, repo: null, owns: ["src"], gives: [], needs: [] } }));
  assert.doesNotMatch(await call(harness, "visor_begin", { title: "Build the store", kind: "change" }, { threadId: "part" }), /creates this task's card/);
  // The lead's own card, asked after the part began, is the only create.
  assert.match(await beginCarded({ title: "Build the shop", kind: "change" }, "cs"), /creates this task's card/);
  assert.deepEqual((await showTask(harness, "part")).keys, []);
  assert.equal(((await harness.runCli(["acts"])).stdout ?? "").split("\n").filter((line) => /  ticketCreate  part/.test(line)).length, 0);
});

test("bb visor card creates nothing where createTicket is not set, or for an answer task", async (t) => {
  const tracker = { kind: "trello", board: "board1", prefix: "BAKE", command: trellyCreating(t).command };
  const off = await creatingPlugin(t, { tracker });
  await call(off.harness, "visor_begin", { title: "Build the shop", kind: "change" }, { threadId: "cs" });
  assert.match((await off.harness.runCli(["card", "cs"])).stderr ?? "", /does not set createTicket/);
  const on = await creatingPlugin(t, { tracker, createTicket: true });
  await call(on.harness, "visor_begin", { title: "QA the shop", kind: "answer" }, { threadId: "qa" });
  assert.match((await on.harness.runCli(["card", "qa"])).stderr ?? "", /Only a change task/);
  assert.deepEqual((await showTask(on.harness, "qa")).keys, []);
});

test("bb visor card --new creates a further card for any task, keeps the task's keys and title, and logs the create", async (t) => {
  const tracker = { kind: "trello", board: "board1", prefix: "BAKE", command: trellyCreating(t).command };
  const { harness, titles } = await creatingPlugin(t, { tracker, createTicket: true });
  await call(harness, "visor_begin", { keys: ["BAKE-18"], title: "Spec the shop", kind: "change" }, { threadId: "spec" });
  const made = await harness.runCli(["card", "spec", "--new", "Build the cart", "--list", "Later", "--desc", "The cart holds items."]);
  assert.equal(made.exitCode, 0, made.stderr);
  assert.equal(made.stdout, "BAKE-7 https://trello.com/c/abc7");
  assert.deepEqual((await showTask(harness, "spec")).keys, ["BAKE-18"]);
  assert.notEqual(titles.get("spec"), "BAKE-7 Build the cart");
  const acts = ((await harness.runCli(["acts"])).stdout ?? "").split("\n").filter((line) => line.includes("  ticketCreate  "));
  assert.deepEqual(acts.map((line) => line.split("  ").slice(2).join("  ")), ["spec: Build the cart  started", "spec: Build the cart  done"]);
  const unknown = await harness.runCli(["card", "spec", "--new", "Build the cart", "--list", "Someday"]);
  assert.equal(unknown.exitCode, 1);
  assert.match(unknown.stderr ?? "", /No list on the board is named Someday/);
});

test("bb visor card --new creates nothing where createTicket is not set, and a flag without --new prints the usage", async (t) => {
  const tracker = { kind: "trello", board: "board1", prefix: "BAKE", command: trellyCreating(t).command };
  const off = await creatingPlugin(t, { tracker });
  await call(off.harness, "visor_begin", { title: "Spec the shop", kind: "answer" }, { threadId: "spec" });
  assert.match((await off.harness.runCli(["card", "spec", "--new", "Build the cart"])).stderr ?? "", /does not set createTicket/);
  const on = await creatingPlugin(t, { tracker, createTicket: true });
  await call(on.harness, "visor_begin", { title: "Spec the shop", kind: "answer" }, { threadId: "spec" });
  const bare = await on.harness.runCli(["card", "spec", "--list", "Later"]);
  assert.equal(bare.exitCode, 1);
  assert.match(bare.stderr ?? bare.stdout ?? "", /--new <title>/);
});

test("createTicket without a Trello prefix makes the projects setting invalid", async (t) => {
  const { harness } = await creatingPlugin(t, { tracker: { kind: "trello", board: "board1" }, createTicket: true });
  await assert.rejects(harness.callAgentTool("visor_begin", { title: "Build the shop", kind: "change" }, { threadId: "cs" }), /createTicket needs a Trello tracker with a prefix/);
});

const cardGoes = async (harness: Awaited<ReturnType<typeof creatingPlugin>>["harness"], threadId: string) =>
  (JSON.parse((await harness.runCli(["show", threadId])).stdout) as { decisions: { command: string | null; status: string }[] }).decisions.filter((each) =>
    each.command?.endsWith(`\nbb visor card ${threadId}`),
  );

test("a change task that starts on no card gets its card in the background at visor_begin, with no go card, and works against it", async (t) => {
  const tracker = { kind: "trello", board: "board1", prefix: "BAKE", command: trellyCreating(t).command };
  const { harness, titles, hosts, sent, beginCarded } = await creatingPlugin(t, { tracker, createTicket: true });
  const said = await beginCarded({ title: "Build the shop", kind: "change" }, "cs");
  assert.match(said, /^The plugin creates this task's card in the background and names the thread for it: visor_show shows its key once made\. A notice tells you if the tracker never does it\.\n/);
  const task = await showTask(harness, "cs");
  assert.deepEqual(task.keys, ["BAKE-7"]);
  assert.equal(task.tickets[0]?.summary, "Build the shop");
  assert.equal(titles.get("cs"), "BAKE-7 Build the shop");
  assert.deepEqual(await cardGoes(harness, "cs"), []);
  // A second visor_begin, as after a reset, names no key: it keeps the card's key and creates nothing.
  await call(harness, "visor_begin", { title: "Build the shop", kind: null }, { threadId: "cs" });
  assert.deepEqual((await showTask(harness, "cs")).keys, ["BAKE-7"]);
  assert.equal(titles.get("cs"), "BAKE-7 Build the shop");
  // bb visor card runs after any create still on its way, and refuses one for a task on a card.
  assert.match((await harness.runCli(["card", "cs"])).stderr ?? "", /already works against BAKE-7/);
  assert.equal(hosts.filter((each) => each.method === "ticketCreate").length, 1);
  assert.deepEqual(sent, [], "a card made tells nobody");
});

test("a card made before bb fails to name the thread is said as made, and is still taken", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const tracker = { kind: "trello", board: "board1", prefix: "BAKE", command: trellyCreating(t).command };
  const { harness, sent, hosts } = await creatingPlugin(t, { tracker, createTicket: true, takeTicket: true }, (title) => {
    if (title.startsWith("BAKE-7 ")) throw new Error("Server session is not open");
  });
  await call(harness, "visor_begin", { title: "Build the shop", kind: "change" }, { threadId: "cs" });
  // This board's stand-in answers no take, so the take's tries run out too.
  const notices = await until(
    () => {
      t.mock.timers.tick(Math.max(...RETRY_MS));
      return sent;
    },
    (each) => each.length === 2,
    "the notices to the session and the chief",
  );
  for (const notice of notices) assert.match(notice.text, /The plugin created BAKE-7, then failed: .*Server session is not open/);
  assert.deepEqual((await showTask(harness, "cs")).keys, ["BAKE-7"]);
  assert.ok(hosts.some((each) => each.method === "ticketTake"), "the card is taken");
});

test("visor_begin answers while Trello still creates the card, and a second visor_begin then creates no second card", async (t) => {
  const dir = tempDir(t, "trello-slow-");
  const release = join(dir, "release");
  const creating = trellyCreating(t).command;
  // The create waits until the test lets it go, as a slow Trello does.
  const command = standIn(dir, "trelly", `[ "$5 $7" = "POST /cards" ] && while [ ! -e ${release} ]; do sleep 0.05; done\nexec ${creating} "$@"`);
  const { harness, titles, hosts } = await creatingPlugin(t, { tracker: { kind: "trello", board: "board1", prefix: "BAKE", command }, createTicket: true });
  const said = await call(harness, "visor_begin", { title: "Build the shop", kind: "change" }, { threadId: "cs" });
  assert.match(said, /in the background/);
  assert.deepEqual((await showTask(harness, "cs")).keys, [], "the card is not made yet");
  await call(harness, "visor_begin", { title: "Build the shop", kind: null }, { threadId: "cs" });
  writeFileSync(release, "");
  await until(() => titles.get("cs") ?? "", (title) => title.startsWith("BAKE-7 "), "the card's create");
  assert.equal(hosts.filter((each) => each.method === "ticketCreate").length, 1);
  assert.deepEqual((await showTask(harness, "cs")).keys, ["BAKE-7"]);
});

test("bb visor own-card prints a change task's card short link where createTicket is set, and nothing elsewhere", async (t) => {
  const tracker = { kind: "trello", board: "board1", prefix: "BAKE", command: trellyCreating(t).command };
  const on = await creatingPlugin(t, { tracker, createTicket: true });
  await on.beginCarded({ title: "Build the shop", kind: "change" }, "cs");
  assert.deepEqual(await on.harness.runCli(["own-card", "cs"]), { exitCode: 0, stdout: "abc7", stderr: "" });
  // The same card, taken by its key where createTicket is not set, is not the session's own.
  const off = await creatingPlugin(t, { tracker });
  await call(off.harness, "visor_begin", { keys: ["BAKE-7"], title: "Build the shop", kind: "change" }, { threadId: "cs" });
  assert.equal((await showTask(off.harness, "cs")).tickets[0]?.key, "BAKE-7");
  assert.deepEqual(await off.harness.runCli(["own-card", "cs"]), { exitCode: 0, stdout: "", stderr: "" });
  // An answer task about the card, where createTicket is set, does not own it.
  await call(on.harness, "visor_begin", { keys: ["BAKE-7"], title: "QA the shop", kind: "answer" }, { threadId: "qa" });
  assert.equal((await showTask(on.harness, "qa")).tickets[0]?.key, "BAKE-7");
  assert.deepEqual(await on.harness.runCli(["own-card", "qa"]), { exitCode: 0, stdout: "", stderr: "" });
});

test("a card Trello refuses at visor_begin reaches the session and the chief, and bb visor card later withdraws the card's waiting go card", async (t) => {
  const dir = tempDir(t, "trello-down-");
  const down = join(dir, "down");
  writeFileSync(down, "");
  const creating = trellyCreating(t).command;
  const command = standIn(dir, "trelly", `[ -e ${down} ] && { echo '{"ok":false,"error":"Trello is down"}'; exit 1; }\nexec ${creating} "$@"`);
  const { harness, sent, hosts } = await creatingPlugin(t, { tracker: { kind: "trello", board: "board1", prefix: "BAKE", command }, createTicket: true });
  await call(harness, "visor_begin", { title: "Build the shop", kind: "change" }, { threadId: "cs" });
  const notices = await until(() => sent, (each) => each.length === 2, "the notices to the session and the chief");
  assert.deepEqual(notices.map((each) => each.threadId).sort(), [CHIEF, "cs"].sort());
  for (const notice of notices) assert.match(notice.text, /No card created: .*Trello is down/);
  // A create that failed is never tried again: one that timed out may have made the card.
  assert.equal(hosts.filter((each) => each.method === "ticketCreate").length, 1);
  assert.deepEqual((await showTask(harness, "cs")).keys, []);
  await call(harness, "visor_ground", GROUNDING, { threadId: "cs" });
  await call(harness, "visor_brief", BRIEF, { threadId: "cs" });
  await call(harness, "visor_go", { ...GO, command: "bb visor card cs", folder: process.cwd(), why: "Create this task's Trello card." }, { threadId: "cs" });
  assert.equal((await cardGoes(harness, "cs"))[0]?.status, "waiting");
  rmSync(down);
  const done = await harness.runCli(["card", "cs"]);
  assert.equal(done.exitCode, 0, done.stderr);
  assert.equal(done.stdout, "BAKE-7 https://trello.com/c/abc7");
  assert.deepEqual((await showTask(harness, "cs")).keys, ["BAKE-7"]);
  // A card created after the brief gets its description at once.
  assert.equal((await read({ key: "BAKE-7", tracker: { kind: "trello", board: "board1", command } })).text, [BRIEF.build, BRIEF.problem].join("\n\n"));
  assert.equal((await cardGoes(harness, "cs"))[0]?.status, "withdrawn");
});

test("a task on a card, an answer or mechanic task, and a project without createTicket create no card", async (t) => {
  const tracker = { kind: "trello", board: "board1", prefix: "BAKE", command: trellyBoard(t, "") };
  const on = await creatingPlugin(t, { tracker, createTicket: true });
  const begins = [
    ["keyed", { keys: ["BAKE-18"], title: "Build", kind: "change" }],
    ["answer", { title: "QA the shop", kind: "answer" }],
    ["mechanic", { title: "Move a card", kind: "mechanic" }],
  ] as const;
  for (const [threadId, input] of begins) {
    const said = await call(on.harness, "visor_begin", input, { threadId });
    assert.doesNotMatch(said, /go card/, threadId);
    assert.deepEqual(await cardGoes(on.harness, threadId), [], threadId);
  }
  const off = await creatingPlugin(t, { tracker });
  await call(off.harness, "visor_begin", { title: "Build the shop", kind: "change" }, { threadId: "cs" });
  assert.deepEqual(await cardGoes(off.harness, "cs"), []);
});

// ── The move at merge: only from a status known to come before the target ────

/** acli whose ticket is in the status a file holds, and which logs each transition asked of it. */
function acliIn(t: TestContext, status: string) {
  const dir = tempDir(t, "acli-status-");
  const file = join(dir, "status");
  const log = join(dir, "moves");
  writeFileSync(file, status);
  writeFileSync(log, "");
  const command = standIn(dir, "acli", `[ "$3" = transition ] && { echo "$*" >> ${log}; exit 0; }
printf '{"fields":{"summary":"S","status":{"name":"%s"},"description":null}}' "$(cat ${file})"`);
  return { command, moves: () => readFileSync(log, "utf8") };
}
const MERGED_TASK = { keys: ["SHOP-1"], opened: [{ repo: "api", url: "https://github.com/o/api/pull/1", state: "merged" }] };

test("a merged task's ticket in a status past MERGED, or one the plugin does not know, stays where it is through many reads", async (t) => {
  for (const status of ["Ready for Deployment", "Ready for QA", "Done", "QA - FAILED", "Blocked"]) {
    const jira = acliIn(t, status);
    const harness = await pluginWith(t, { "/work/pro": { tracker: { kind: "jira", command: jira.command } } }, { jira: "/work/pro/api" }, { jira: MERGED_TASK });
    for (let read = 0; read < 3; read += 1) {
      await harness.callRpc("pulls_refresh", { threadId: "jira" });
      await harness.runSchedule("pulls");
    }
    assert.equal(jira.moves(), "", status);
    await harness.dispose();
  }
});

test("a merged task's ticket in a status known to come before MERGED moves to it", async (t) => {
  const jira = acliIn(t, "In Review");
  const harness = await pluginWith(t, { "/work/pro": { tracker: { kind: "jira", command: jira.command } } }, { jira: "/work/pro/api" }, { jira: MERGED_TASK });
  await harness.callRpc("pulls_refresh", { threadId: "jira" });
  assert.match(jira.moves(), /--key SHOP-1 --status MERGED/);
});

test("a target status the plugin does not know moves no ticket and says why on it", async (t) => {
  const jira = acliIn(t, "In Review");
  const statuses = { ticketStatuses: JSON.stringify({ opened: "In Review", merged: "Shipped" }) };
  const harness = await pluginWith(t, { "/work/pro": { tracker: { kind: "jira", command: jira.command } } }, { jira: "/work/pro/api" }, { jira: MERGED_TASK }, statuses);
  const task = (await harness.callRpc("pulls_refresh", { threadId: "jira" })) as { tickets: { problem: string | null }[] };
  assert.equal(jira.moves(), "");
  assert.match(task.tickets[0]?.problem ?? "", /does not know where Shipped/);
});

test("after the merge and its one move, the plugin reads the task's pull requests and tickets no more", async (t) => {
  const jira = acliIn(t, "In Review");
  const harness = await pluginWith(t, { "/work/pro": { tracker: { kind: "jira", command: jira.command } } }, { jira: "/work/pro/api" }, { jira: MERGED_TASK });
  const first = (await harness.callRpc("pulls_refresh", { threadId: "jira" })) as { mergeHandled: boolean };
  assert.equal(first.mergeHandled, true);
  assert.match(jira.moves(), /--status MERGED/);
  // The user moves the ticket on by hand; no later read reaches GitHub or Jira.
  const calls = harness.hostCalls.length;
  for (let read = 0; read < 3; read += 1) {
    await harness.callRpc("pulls_refresh", { threadId: "jira" });
    await harness.runSchedule("pulls");
    await harness.runCli(["refresh", "jira"]);
  }
  assert.deepEqual(harness.hostCalls.slice(calls), []);
  assert.equal(jira.moves().split("\n").filter(Boolean).length, 1);
});

test("the pulls schedule runs the merge's one move, then leaves the task unread", async (t) => {
  const jira = acliIn(t, "In Review");
  const harness = await pluginWith(t, { "/work/pro": { tracker: { kind: "jira", command: jira.command } } }, { jira: "/work/pro/api" }, { jira: MERGED_TASK });
  await harness.runSchedule("pulls");
  assert.match(jira.moves(), /--status MERGED/);
  const calls = harness.hostCalls.length;
  await harness.runSchedule("pulls");
  await harness.runSchedule("pulls");
  assert.deepEqual(harness.hostCalls.slice(calls), []);
});

test("a merge step that fails says why on each ticket, and is not tried again", async (t) => {
  const jira = acliIn(t, "In Review");
  const statuses = { ticketStatuses: "not JSON" };
  const harness = await pluginWith(t, { "/work/pro": { tracker: { kind: "jira", command: jira.command } } }, { jira: "/work/pro/api" }, { jira: MERGED_TASK }, statuses);
  const task = (await harness.callRpc("pulls_refresh", { threadId: "jira" })) as { tickets: { problem: string | null }[] };
  assert.match(task.tickets[0]?.problem ?? "", /^Not handled at the merge: .*not JSON/);
  const calls = harness.hostCalls.length;
  await harness.callRpc("pulls_refresh", { threadId: "jira" });
  assert.deepEqual(harness.hostCalls.slice(calls), []);
});

test("a brief and an agreed intent reach the task's own card, and a description the plugin did not write stays", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const later = () => t.mock.timers.tick(1000);
  const trello = trellyCreating(t);
  const tracker = { kind: "trello", board: "board1", prefix: "BAKE", command: trello.command };
  const { harness, beginCarded } = await creatingPlugin(t, { tracker, createTicket: true });
  const cardText = async () => (await read({ key: "BAKE-7", tracker })).text;
  await beginCarded({ title: "Add the export", kind: "change" }, "cs");
  // No brief yet: the card holds no description.
  assert.equal(await cardText(), "");
  await call(harness, "visor_ground", GROUNDING, { threadId: "cs" });
  await call(harness, "visor_brief", { ...BRIEF, where: { before: [{ key: "BAKE-5", what: "The month view" }, { key: "BAKE-6", what: "The entries list" }] } }, { threadId: "cs" });
  const fromBrief = [BRIEF.build, BRIEF.problem, "Starts after BAKE-5 and BAKE-6."].join("\n\n");
  assert.equal(await cardText(), fromBrief);
  // The plugin's own description is no ask a criterion quotes: the ask needs none.
  later();
  const format = { id: "format", title: "The format", plain: "Which format do you want?", question: "What format?", why: "It decides the format.", changes: [{ answer: "One file", effect: "The owner gets the format you pick." }, { answer: "Two files", effect: "The owner gets both." }], take: "Yes for one file.", dependsOn: [], rests: ["today"], whose: "user" };
  await call(harness, "visor_intent", { ask: "Add the export", branches: [format] }, { threadId: "cs" });
  later();
  await harness.callRpc("intent_answer", { threadId: "cs", id: "format", words: null } as never);
  later();
  await call(harness, "visor_intent", { understanding: { purpose: "The owner exports a month of time entries as one file.", done: ["A file downloads from the month view.", "Orbit shows each entry in it."] } }, { threadId: "cs" });
  // An understanding the user has not agreed leaves the card as the brief wrote it.
  assert.equal(await cardText(), fromBrief);
  later();
  const statedAt = (JSON.parse((await harness.runCli(["show", "cs"])).stdout) as { interview: { statedAt: number } }).interview.statedAt;
  await harness.callRpc("intent_agree", { threadId: "cs", statedAt } as never);
  assert.equal(
    await cardText(),
    [
      "The owner exports a month of time entries as one file.",
      BRIEF.problem,
      "**Done when** a file downloads from the month view and Orbit shows each entry in it.",
      "Starts after BAKE-5 and BAKE-6.",
    ].join("\n\n"),
  );
  // A new answer on the Intent sheet opens the intent again: the card goes back to what the brief builds, done when the task's intent holds.
  later();
  await harness.callRpc("intent_answer", { threadId: "cs", id: "format", words: "Two files, one per week." } as never);
  assert.equal(await cardText(), [BRIEF.build, BRIEF.problem, "**Done when** the owner exports a month of time entries as one file.", "Starts after BAKE-5 and BAKE-6."].join("\n\n"));
  // Someone writes the description by hand: a later brief leaves it, and the session hears why.
  trello.desc("Written by hand.");
  const said = await call(harness, "visor_brief", { ...BRIEF, build: "An export of the entries, as one file.", revision: "The build is one file." }, { threadId: "cs" });
  assert.match(said, /BAKE-7 holds a description the plugin did not write, so the plugin left it as it is\./);
  assert.equal(await cardText(), "Written by hand.");
  // The session hears it once: a later write leaves the card and says nothing more.
  const again = await call(harness, "visor_brief", { ...BRIEF, build: "An export of the entries, as one CSV file.", revision: "The file is CSV." }, { threadId: "cs" });
  assert.doesNotMatch(again, /did not write/);
  assert.equal(await cardText(), "Written by hand.");
});

test("bb visor describe-card writes the own card's description a failed write left out, and says why it writes none", async (t) => {
  const dir = tempDir(t, "trello-flaky-");
  const down = join(dir, "down");
  const trello = trellyCreating(t);
  // lost: Trello applies the write, and its reply never arrives.
  const lost = join(dir, "lost");
  const command = standIn(dir, "trelly", `[ -e ${down} ] && [ "$5" = PUT ] && { echo '{"ok":false,"error":"Trello is down"}'; exit 1; }
[ -e ${lost} ] && [ "$5" = PUT ] && { ${trello.command} "$@" > /dev/null; echo '{"ok":false,"error":"timed out"}'; exit 1; }
exec ${trello.command} "$@"`);
  const tracker = { kind: "trello", board: "board1", prefix: "BAKE", command };
  const { harness, hosts, beginCarded } = await creatingPlugin(t, { tracker, createTicket: true });
  await beginCarded({ title: "Add the export", kind: "change" }, "cs");
  // No brief yet: nothing to write.
  assert.deepEqual(await harness.runCli(["describe-card", "cs"]), { exitCode: 1, stdout: "", stderr: "No description written: the task has no own card where createTicket is set, or no brief yet." });
  await call(harness, "visor_ground", GROUNDING, { threadId: "cs" });
  writeFileSync(down, "");
  assert.match(await call(harness, "visor_brief", BRIEF, { threadId: "cs" }), /BAKE-7's description not written: .*Trello is down/);
  assert.equal((await read({ key: "BAKE-7", tracker })).text, "");
  rmSync(down);
  const text = [BRIEF.build, BRIEF.problem].join("\n\n");
  assert.deepEqual(await harness.runCli(["describe-card", "cs"]), { exitCode: 0, stdout: `BAKE-7\n\n${text}`, stderr: "" });
  assert.equal((await read({ key: "BAKE-7", tracker })).text, text);
  // A write Trello applied, though its reply was lost, counts as written the next time.
  writeFileSync(lost, "");
  const revised = { ...BRIEF, build: "An export of the entries, as one file.", revision: "The build is one file." };
  assert.match(await call(harness, "visor_brief", revised, { threadId: "cs" }), /BAKE-7's description not written: .*timed out.*Run bb visor describe-card cs to write it again\./);
  rmSync(lost);
  const retext = [revised.build, BRIEF.problem].join("\n\n");
  assert.equal((await read({ key: "BAKE-7", tracker })).text, retext);
  assert.deepEqual(await harness.runCli(["describe-card", "cs"]), { exitCode: 0, stdout: `BAKE-7\n\n${retext}`, stderr: "" });
  // An archived thread's environment holds no folder: the write needs only the host.
  harness.sdk.stub("environments.get", async () => ({ id: "env_1", hostId: "host_1", path: null }));
  harness.sdk.stub("threads.storageLocation", async () => ({ hostId: "host_2", storageRootPath: tmpdir() }));
  trello.desc("");
  assert.deepEqual(await harness.runCli(["describe-card", "cs"]), { exitCode: 0, stdout: `BAKE-7\n\n${retext}`, stderr: "" });
  assert.equal(hosts.filter((each) => each.method === "ticketDescribe").at(-1)?.hostId, "host_2");
  assert.equal((await read({ key: "BAKE-7", tracker })).text, retext);
  trello.desc("Written by hand.");
  const kept = await harness.runCli(["describe-card", "cs"]);
  assert.equal(kept.exitCode, 1);
  assert.match(kept.stderr ?? "", /BAKE-7 holds a description the plugin did not write/);
});

test("the own card's Steps checklist follows the plan in force and each step's change, and bb visor card-steps writes it again", async (t) => {
  const dir = tempDir(t, "trello-steps-");
  const down = join(dir, "down");
  const creating = trellyCreating(t);
  const steps = trellyChecklists(t);
  // One board: a checklist's paths go to the checklist stand-in, the card's to the creating one, and down fails each checklist write.
  const command = standIn(dir, "trelly", `case "$7" in
  /cards/c7/checklists|/checklists*|/cards/c7/checkItem/*) [ -e ${down} ] && [ "$5" != GET ] && { echo '{"ok":false,"error":"Trello is down"}'; exit 1; }; exec ${steps.command} "$@" ;;
  *) exec ${creating.command} "$@" ;;
esac`);
  const tracker = { kind: "trello", board: "board1", prefix: "BAKE", command };
  const { harness, hosts, beginCarded } = await creatingPlugin(t, { tracker, createTicket: true });
  const checklist = () => steps.read().map((each) => [each.name, each.checkItems.map((item) => `${item.state === "complete" ? "x" : " "} ${item.name}`)]);
  const writes = () => hosts.filter((each) => each.method === "ticketChecklist").length;
  const context = { threadId: "cs" };
  await beginCarded({ title: "Add the export", kind: "change" }, "cs");
  // With no steps yet, the command writes no empty checklist.
  assert.deepEqual(await harness.runCli(["card-steps", "cs"]), { exitCode: 1, stdout: "", stderr: "No checklist written: the task has no own card where createTicket is set, or no steps yet." });
  assert.equal(writes(), 0);
  await call(harness, "visor_ground", GROUNDING, context);
  await call(harness, "visor_brief", BRIEF, context);
  await call(harness, "visor_intent", { ask: "Add the export", asStated: true }, context);
  const plan = {
    intent: "The owner exports a month.",
    context: [{ text: "No export exists." }],
    approach: [{ text: "Add an export." }],
    steps: [{ title: "Build the export", owner: "claude" }, { title: "Sign the month for the accountant", owner: "you", inPerson: "signature" }],
    ...DRAWN, risk: { reversible: true, undo: "A revert undoes it.", reach: "The shop only." },
    stakes: { approachOpen: false, wideReach: false },
    changesData: false,
    renames: [], realSystems: [],
  };
  // A plan that waits on the user's choice sets no steps: no checklist yet.
  const choice = { plain: "Should the file be CSV?", question: "CSV?", options: [{ label: "Yes", effect: "One CSV file." }, { label: "No", effect: "One JSON file." }] };
  await call(harness, "visor_propose_plan", { ...plan, decisions: [choice] }, context);
  assert.deepEqual([checklist(), writes()], [[], 0]);
  await harness.callRpc("plan_decide", { threadId: "cs", version: 1, decision: "approve", choices: [0], note: null } as never);
  assert.deepEqual(checklist(), [["Steps", ["  Build the export", "  Sign the month for the accountant"]]]);
  // A step that starts changes no item: nothing is written.
  await call(harness, "visor_step", { number: 1, state: "doing" }, context);
  assert.equal(writes(), 1);
  await call(harness, "visor_step", { number: 1, state: "done", proof: "The export test passed." }, context);
  assert.deepEqual(checklist(), [["Steps", ["x Build the export", "  Sign the month for the accountant"]]]);
  // A revision in force adds its step to the checklist, and the steps keep their state.
  await call(harness, "visor_propose_plan", { ...plan, steps: [...plan.steps, { title: "Ship it", owner: "claude" }], revision: "It ships too." }, context);
  assert.deepEqual(checklist(), [["Steps", ["x Build the export", "  Sign the month for the accountant", "  Ship it"]]]);
  // The user's press ticks their step; a write Trello refuses is said to the session, and the command writes it again.
  writeFileSync(down, "");
  await harness.callRpc("step_set", { threadId: "cs", index: 1, state: "done" });
  assert.deepEqual(checklist(), [["Steps", ["x Build the export", "  Sign the month for the accountant", "  Ship it"]]]);
  const said = await call(harness, "visor_step", { number: 3, state: "doing" }, context);
  assert.match(said, /^Step 3 is doing\.\nBAKE-7's Steps checklist not written: .*Trello is down.*Run bb visor card-steps cs to write it again\.$/);
  rmSync(down);
  assert.deepEqual(await harness.runCli(["card-steps", "cs"]), { exitCode: 0, stdout: "BAKE-7\n\n[x] Build the export\n[x] Sign the month for the accountant\n[ ] Ship it", stderr: "" });
  assert.deepEqual(checklist(), [["Steps", ["x Build the export", "x Sign the month for the accountant", "  Ship it"]]]);
  assert.equal(steps.read().length, 1);
});

test("an ask taken as stated gives the card its Done when from the plan's intent", async (t) => {
  const tracker = { kind: "trello", board: "board1", prefix: "BAKE", command: trellyCreating(t).command };
  const { harness, beginCarded } = await creatingPlugin(t, { tracker, createTicket: true });
  await beginCarded({ title: "Add the export", kind: "change" }, "cs");
  await call(harness, "visor_ground", GROUNDING, { threadId: "cs" });
  await call(harness, "visor_brief", BRIEF, { threadId: "cs" });
  await call(harness, "visor_intent", { ask: "Add the export", asStated: true }, { threadId: "cs" });
  await call(harness, "visor_propose_plan", {
    intent: "The owner downloads the month's entries as one file.",
    steps: [{ title: "Add the export", owner: "claude", check: "The file downloads." }],
    changesData: false, renames: [], realSystems: [],
    ...DRAWN, risk: { reversible: true, undo: "A revert undoes it.", reach: "One page." },
    stakes: { approachOpen: false, wideReach: false },
  }, { threadId: "cs" });
  assert.equal((await read({ key: "BAKE-7", tracker })).text, [BRIEF.build, BRIEF.problem, "**Done when** the owner downloads the month's entries as one file."].join("\n\n"));
});

test("a task's own key opens on its own url or nowhere, and another key on the site a Jira ticket of the task opens on", () => {
  const ticket = (key: string, url: string | null): Ticket =>
    ({ key, summary: "", status: "", text: "", url, problem: null, notTaken: null, readAt: null, links: [], comments: [], attachments: [] });
  const jira = ticket("SHOP-1", "https://shop.atlassian.net/browse/SHOP-1");
  const card = ticket("BAKE-12", "https://trello.com/c/AbCd1234");
  assert.equal(ticketUrlOf([card, ticket("BAKE-13", null)], "BAKE-12"), "https://trello.com/c/AbCd1234");
  assert.equal(ticketUrlOf([card, jira, ticket("SHOP-2", null)], "SHOP-2"), null);
  assert.equal(ticketUrlOf([card, jira], "SHOP-2"), "https://shop.atlassian.net/browse/SHOP-2");
  assert.equal(ticketUrlOf([jira], "SHOP-9"), "https://shop.atlassian.net/browse/SHOP-9");
  assert.equal(ticketUrlOf([card, ticket("BAKE-13", null)], "BAKE-13"), null);
  assert.equal(ticketUrlOf([], "SHOP-1"), null);
});

test("a title's leading task keys split off it, and a key later in the title or not the task's stays in the rest", () => {
  assert.deepEqual(titleKeysOf("SHOP-1 SHOP-2 Fix SHOP-3 cancel", ["SHOP-1", "SHOP-2", "SHOP-3"]), { keys: ["SHOP-1", "SHOP-2"], rest: "Fix SHOP-3 cancel" });
  assert.deepEqual(titleKeysOf("OPS-9 Fix cancel", ["SHOP-1"]), { keys: [], rest: "OPS-9 Fix cancel" });
  assert.deepEqual(titleKeysOf("SHOP-1", ["SHOP-1"]), { keys: ["SHOP-1"], rest: "" });
});
