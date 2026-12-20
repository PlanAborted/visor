// A ticket's comments and attachments, as the host's ticket read takes them: stand-in CLIs, keychain and Jira.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import entry from "../host.js";
import { taskSchema, type TicketAttachment, type TicketComment } from "../model/index.js";
import plugin from "../server.js";
import { askNaming, call, GROUNDING, listedOpen, workHost } from "./support/host.js";
import { tempDir } from "./support/repo.js";
import { until } from "./support/until.js";

type Read = { comments: TicketComment[]; attachments: TicketAttachment[] };
const read = (input: unknown) => (entry.handlers.ticketRead as unknown as (input: unknown) => Promise<Read>)(input);

const SITE = "example.atlassian.net";
const PICTURE = "the screenshot's bytes";
/** Where Trello's API serves card c1's uploaded file u1. */
const TRELLO_FILE = "https://api.trello.com/1/cards/c1/attachments/u1/download/plan.pdf";

/** A stand-in command in `dir` that runs `script`, whatever it is asked. */
function standIn(dir: string, name: string, script: string): string {
  const path = join(dir, name);
  writeFileSync(path, `#!/bin/bash\n${script}\n`);
  chmodSync(path, 0o755);
  return path;
}

/** Set an environment variable for one test, or unset it for undefined, as it was once the test ends. */
function setEnv(t: TestContext, name: string, value: string | undefined) {
  const before = process.env[name];
  const put = (to: string | undefined) => (to === undefined ? delete process.env[name] : (process.env[name] = to));
  put(value);
  t.after(() => void put(before));
}

/**
 * A laptop signed in to Jira through acli and to Trello through trelly: their configs under a home of its own, acli's
 * token in a stand-in keychain, a cache of its own, and Jira's and Trello's file routes answering one file each. Each
 * fetch's address and signature are logged.
 */
function signedIn(t: TestContext) {
  const dir = tempDir(t, "ticketread-");
  const home = join(dir, "home");
  mkdirSync(join(home, ".config", "acli"), { recursive: true });
  writeFileSync(join(home, ".config", "acli", "jira_config.yaml"), `version: 1
current_profile: cloud1:account1
profiles:
    - site: ${SITE}
      cloud_id: cloud1
      account_id: account1
      email: me@example.com
`);
  mkdirSync(join(home, ".config", "trelly"));
  writeFileSync(join(home, ".config", "trelly", "config.json"), JSON.stringify({ version: 1, defaultProfile: "work", profiles: { work: { apiKey: "key1", token: "trello1" } } }));
  const bin = join(dir, "bin");
  mkdirSync(bin);
  standIn(bin, "security", "echo token1");
  for (const [name, value] of Object.entries({ HOME: home, XDG_CACHE_HOME: join(dir, "cache"), PATH: `${bin}:${process.env.PATH}` })) setEnv(t, name, value);
  for (const name of ["TRELLO_API_KEY", "TRELLO_TOKEN", "TRELLO_PROFILE"]) setEnv(t, name, undefined);
  const fetched: { url: string; auth: string }[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    fetched.push({ url, auth: (init.headers as Record<string, string>).Authorization });
    return url === `https://${SITE}/rest/api/3/attachment/content/10001` || url === TRELLO_FILE ? new Response(PICTURE) : new Response("", { status: 404 });
  });
  return { dir, cache: join(dir, "cache"), fetched };
}

/** A paragraph of Jira's Atlassian Document Format holding `text`. */
const adf = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

/** acli that returns a ticket with two comments and one uploaded file, only when the read asks for both fields. */
function acliWith(dir: string, comment: unknown, attachment: unknown): string {
  const fields = { summary: "S", status: { name: "To Do" }, description: null, comment, attachment };
  writeFileSync(join(dir, "ticket.json"), JSON.stringify({ key: "SHOP-1", fields }));
  return standIn(dir, "acli", `[[ "$*" == *,comment,attachment* ]] || { echo "fields not asked: $*" >&2; exit 3; }
cat ${join(dir, "ticket.json")}`);
}

const COMMENTS = {
  total: 2,
  comments: [
    { author: { displayName: "Anou" }, created: "2026-12-01T10:00:00.000-0500", body: adf("Coupons stay out.") },
    { author: { displayName: "Samuel" }, created: "2026-12-02T11:00:00.000-0500", body: adf("Agreed.") },
  ],
};
const ATTACHMENTS = [{ id: "10001", filename: "screen.png", content: `https://${SITE}/rest/api/3/attachment/content/10001` }];

test("a Jira ticket's read holds each comment, oldest first, and each uploaded file with the laptop's copy of it", async (t) => {
  const laptop = signedIn(t);
  const ticket = await read({ key: "SHOP-1", copyFiles: true, tracker: { kind: "jira", site: SITE, command: acliWith(laptop.dir, COMMENTS, ATTACHMENTS) } });
  assert.deepEqual(ticket.comments, [
    { author: "Anou", at: "2026-12-01T10:00:00.000-0500", text: "Coupons stay out.", urls: [] },
    { author: "Samuel", at: "2026-12-02T11:00:00.000-0500", text: "Agreed.", urls: [] },
  ]);
  const file = join(laptop.cache, "work-attachments", "SHOP-1", "10001-screen.png");
  assert.deepEqual(ticket.attachments, [{ name: "screen.png", url: ATTACHMENTS[0]!.content, file, problem: null }]);
  assert.equal(readFileSync(file, "utf8"), PICTURE);
  assert.deepEqual(laptop.fetched, [{ url: ATTACHMENTS[0]!.content, auth: `Basic ${Buffer.from("me@example.com:token1").toString("base64")}` }]);
});

test("a file the laptop already keeps is not fetched again", async (t) => {
  const laptop = signedIn(t);
  const tracker = { kind: "jira", site: SITE, command: acliWith(laptop.dir, COMMENTS, ATTACHMENTS) };
  await read({ key: "SHOP-1", copyFiles: true, tracker });
  await read({ key: "SHOP-1", copyFiles: true, tracker });
  assert.equal(laptop.fetched.length, 1);
});

test("two reads of one ticket at once each keep the file", async (t) => {
  const laptop = signedIn(t);
  const tracker = { kind: "jira", site: SITE, command: acliWith(laptop.dir, COMMENTS, ATTACHMENTS) };
  const reads = await Promise.all([read({ key: "SHOP-1", copyFiles: true, tracker }), read({ key: "SHOP-1", copyFiles: true, tracker })]);
  assert.deepEqual(reads.map((each) => each.attachments[0]?.problem), [null, null]);
  assert.equal(readFileSync(join(laptop.cache, "work-attachments", "SHOP-1", "10001-screen.png"), "utf8"), PICTURE);
});

test("a Jira comment keeps the address of a link shown as a card, and the day of a date", async (t) => {
  const laptop = signedIn(t);
  const body = { type: "doc", content: [{ type: "paragraph", content: [
    { type: "text", text: "See " }, { type: "inlineCard", attrs: { url: "https://www.figma.com/design/F1" } },
    { type: "text", text: " by " }, { type: "date", attrs: { timestamp: "1764633600000" } }] }] };
  const ticket = await read({ key: "SHOP-1", copyFiles: true, tracker: { kind: "jira", site: SITE, command: acliWith(laptop.dir, { total: 1, comments: [{ author: { displayName: "Sam" }, created: "2026-12-01", body }] }, []) } });
  assert.deepEqual(ticket.comments[0], { author: "Sam", at: "2026-12-01", text: "See  by 2025-12-02", urls: ["https://www.figma.com/design/F1"] });
});

test("a read that copies no file lists each upload with no copy, and fetches nothing", async (t) => {
  const laptop = signedIn(t);
  const jira = await read({ key: "SHOP-1", tracker: { kind: "jira", site: SITE, command: acliWith(laptop.dir, COMMENTS, ATTACHMENTS) } });
  const trello = await read({ key: "CS-92", tracker: { kind: "trello", board: "board1", command: trellyWith(laptop.dir) } });
  assert.deepEqual(jira.attachments, [{ name: "screen.png", url: ATTACHMENTS[0]!.content, file: null, problem: null }]);
  assert.deepEqual(trello.attachments.map((each) => [each.name, each.file]), [["plan.pdf", null], ["Figma", null]]);
  assert.deepEqual(laptop.fetched, []);
});

test("a file is fetched from acli's own site by its id, whatever address Jira wrote for it", async (t) => {
  const laptop = signedIn(t);
  const elsewhere = [{ ...ATTACHMENTS[0], content: "https://attacker.example/steal" }];
  const ticket = await read({ key: "SHOP-1", copyFiles: true, tracker: { kind: "jira", site: SITE, command: acliWith(laptop.dir, COMMENTS, elsewhere) } });
  assert.deepEqual(laptop.fetched.map((each) => each.url), [`https://${SITE}/rest/api/3/attachment/content/10001`]);
  assert.equal(ticket.attachments[0]?.url, "https://attacker.example/steal");
});

test("a file Jira refuses has no copy and says why, and the ticket's read goes on", async (t) => {
  const laptop = signedIn(t);
  const missing = [{ id: "404", filename: "gone.pdf", content: `https://${SITE}/rest/api/3/attachment/content/404` }];
  const ticket = await read({ key: "SHOP-1", copyFiles: true, tracker: { kind: "jira", site: SITE, command: acliWith(laptop.dir, COMMENTS, [...missing, ...ATTACHMENTS]) } });
  assert.deepEqual(ticket.attachments.map((each) => [each.name, each.file === null, each.problem]), [["gone.pdf", true, "Not copied: the tracker answered 404"], ["screen.png", false, null]]);
  assert.equal(ticket.comments.length, 2);
  assert.equal(existsSync(join(laptop.cache, "work-attachments", "SHOP-1", "404-gone.pdf")), false);
});

test("a ticket with more comments than acli returned fails, so none goes unseen", async (t) => {
  const laptop = signedIn(t);
  await assert.rejects(read({ key: "SHOP-1", copyFiles: true, tracker: { kind: "jira", site: SITE, command: acliWith(laptop.dir, { ...COMMENTS, total: 3 }, []) } }), /Jira returned 2 of the ticket's 3 comments/);
});

test("a ticket with no file reads no account from the keychain", async (t) => {
  const laptop = signedIn(t);
  writeFileSync(join(laptop.dir, "bin", "security"), "#!/bin/bash\nexit 9\n");
  const ticket = await read({ key: "SHOP-1", copyFiles: true, tracker: { kind: "jira", site: SITE, command: acliWith(laptop.dir, COMMENTS, []) } });
  assert.deepEqual(ticket.attachments, []);
  assert.equal(ticket.comments.length, 2);
});

/** trelly on card 92 of board1 (id c1): one comment, then a newer one, an uploaded file and a link, as Trello lists them, newest comment first. */
function trellyWith(dir: string): string {
  const card = { id: "c1", name: "[CS-92] Build", idList: "list1", shortUrl: "https://trello.com/c/abc", desc: "" };
  const comments = [
    { date: "2026-12-02T10:00:00.000Z", memberCreator: { fullName: "Sam" }, data: { text: "Use the new cart." } },
    { date: "2026-12-01T10:00:00.000Z", memberCreator: { fullName: "Alex" }, data: { text: "Plan attached." } },
  ];
  const attachments = [
    { id: "u1", name: "plan.pdf", url: "https://trello.com/1/cards/c1/attachments/u1/download/plan.pdf", isUpload: true },
    { id: "l1", name: "Figma", url: "https://www.figma.com/design/F1", isUpload: false },
  ];
  const answers = { "/boards/board1/cards/92": card, "/lists/list1": { name: "To Do" }, "/cards/c1/actions": comments, "/cards/c1/attachments": attachments };
  for (const [path, data] of Object.entries(answers)) writeFileSync(join(dir, path.replaceAll("/", "_")), JSON.stringify({ ok: true, data }));
  // trelly as the plugin calls it: `--json --fresh api -X GET --path <path> --query filter=commentCard ...`, the path at $7.
  return standIn(dir, "trelly", `[ "$7" != /cards/c1/actions ] || [[ "$*" == *"--query filter=commentCard"* ]] || { echo '{"ok":false,"error":"not comments"}'; exit 1; }
cat "${dir}/$(echo "$7" | tr / _)" 2>/dev/null || { echo '{"ok":false,"error":"Trello API 404"}'; exit 1; }`);
}

test("a Trello card's read holds each comment, oldest first, each attachment, and the laptop's copy of an upload fetched with trelly's key", async (t) => {
  const laptop = signedIn(t);
  const card = await read({ key: "CS-92", copyFiles: true, tracker: { kind: "trello", board: "board1", command: trellyWith(laptop.dir) } });
  assert.deepEqual(card.comments, [
    { author: "Alex", at: "2026-12-01T10:00:00.000Z", text: "Plan attached.", urls: [] },
    { author: "Sam", at: "2026-12-02T10:00:00.000Z", text: "Use the new cart.", urls: [] },
  ]);
  const file = join(laptop.cache, "work-attachments", "CS-92", "u1-plan.pdf");
  assert.deepEqual(card.attachments, [
    { name: "plan.pdf", url: "https://trello.com/1/cards/c1/attachments/u1/download/plan.pdf", file, problem: null },
    { name: "Figma", url: "https://www.figma.com/design/F1", file: null, problem: null },
  ]);
  assert.equal(readFileSync(file, "utf8"), PICTURE);
  assert.deepEqual(laptop.fetched, [{ url: TRELLO_FILE, auth: 'OAuth oauth_consumer_key="key1", oauth_token="trello1"' }]);
});

test("trelly's key and token in the environment sign the fetch over its config", async (t) => {
  const laptop = signedIn(t);
  setEnv(t, "TRELLO_API_KEY", "key2");
  setEnv(t, "TRELLO_TOKEN", "trello2");
  await read({ key: "CS-92", copyFiles: true, tracker: { kind: "trello", board: "board1", command: trellyWith(laptop.dir) } });
  assert.deepEqual(laptop.fetched.map((each) => each.auth), ['OAuth oauth_consumer_key="key2", oauth_token="trello2"']);
});

test("a Trello card with as many comments as one read returns fails, so none goes unseen", async (t) => {
  const laptop = signedIn(t);
  const command = trellyWith(laptop.dir);
  const full = Array.from({ length: 1000 }, () => ({ date: "2026-12-01T10:00:00.000Z", memberCreator: { fullName: "Sam" }, data: { text: "More." } }));
  writeFileSync(join(laptop.dir, "_cards_c1_actions"), JSON.stringify({ ok: true, data: full }));
  await assert.rejects(read({ key: "CS-92", copyFiles: true, tracker: { kind: "trello", board: "board1", command } }), /Trello returned 1000 comments, as many as one read holds/);
});

// ── The task's ticket: kept on the record, shown by visor_show and visor_chief_tasks ────

const PLUGIN_CHIEF = "thr_chief";
const PLUGIN_TASK = "thr_task";
const COMMENT = { author: "Anou", at: "2026-12-01T10:00:00.000-0500", text: "Coupons stay out.", urls: [] };
/** A tick past the plugin's 15 s wait for a ticket read, after which the read goes on in the background. */
const READ_WAIT_PAST_MS = 16_000;
const ATTACHMENT = { name: "screen.png", url: "https://example.atlassian.net/rest/api/3/attachment/content/10001", file: "/cache/work-attachments/SHOP-1/10001-screen.png", problem: null };

/** The plugin on a Jira project whose ticket SHOP-1 holds one comment and one uploaded file. */
async function pluginOn(t: TestContext) {
  const reads: { key: string; copyFiles: boolean }[] = [];
  const { bb, harness } = workHost(t, {
    settings: { projects: JSON.stringify({ "/work/pro": { tracker: { kind: "jira", site: SITE } } }) },
    experimental_callHostRpc: async ({ method, input }) => {
      if (method === "ticketRead") reads.push(input as { key: string; copyFiles: boolean });
      if (method === "ticketRead") return { summary: "Plan code", status: "To Do", url: null, text: "The ask.", urls: [], links: [], comments: [COMMENT], attachments: [ATTACHMENT] };
      if (method === "repoRoot") return { root: "/work/pro/api", checkout: "/work/pro/api", name: "api", branch: "main" };
      throw new Error(`no stand-in for ${method}`);
    },
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_api", environmentId: "env_1", title: threadId, status: "idle", archivedAt: null, parentThreadId: PLUGIN_CHIEF }),
        update: async () => ({}),
        list: listedOpen,
        timeline: askNaming("/run-task SHOP-1"),
        interactions: { list: async () => [] },
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: "/work/pro/api" }) },
      projects: { list: async () => [{ id: "proj_api", name: "api", sources: [{ type: "local_path", hostId: "host_1", path: "/work/pro/api" }] }] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: PLUGIN_CHIEF });
  await plugin(bb);
  return Object.assign(harness, { reads });
}

test("a task's ticket keeps its comments and attachments: visor_show gives them whole, visor_chief_tasks counts them and gives them whole on full", async (t) => {
  const harness = await pluginOn(t);
  await call(harness, "visor_begin", { keys: ["SHOP-1"], title: "Plan code", kind: "change" }, { threadId: PLUGIN_TASK });
  type Shown = { tickets: { key: string; text: string; comments: unknown[]; attachments: unknown[] }[] };
  const shown = await until(async () => JSON.parse(await call(harness, "visor_show", {}, { threadId: PLUGIN_TASK })) as Shown, (each) => each.tickets[0]?.comments.length === 1, "the ticket's read");
  assert.deepEqual(shown.tickets, [{ key: "SHOP-1", summary: "Plan code", status: "To Do", problem: null, text: "The ask.", comments: [COMMENT], attachments: [ATTACHMENT] }]);
  const row = JSON.parse(await call(harness, "visor_chief_tasks", { task: PLUGIN_TASK }, { threadId: PLUGIN_CHIEF })) as { tickets: { comments: number; attachments: number }[] };
  assert.deepEqual([row.tickets[0]?.comments, row.tickets[0]?.attachments], [1, 1]);
  const full = JSON.parse(await call(harness, "visor_chief_tasks", { task: PLUGIN_TASK, full: true }, { threadId: PLUGIN_CHIEF })) as { tickets: { comments: unknown[]; attachments: unknown[] }[] };
  assert.deepEqual([full.tickets[0]?.comments, full.tickets[0]?.attachments], [[COMMENT], [ATTACHMENT]]);
});

test("only a task's own ticket has its files copied: a ticket the grounding cites is read with its uploads listed and none fetched", async (t) => {
  const harness = await pluginOn(t);
  await call(harness, "visor_begin", { keys: ["SHOP-1"], title: "Plan code", kind: "change" }, { threadId: PLUGIN_TASK });
  const linked = { id: "linked", kind: "ticket", ref: "SHOP-2", image: null, seen: "The ticket it builds on." };
  await harness.callAgentTool("visor_ground", { ...GROUNDING, sources: [...GROUNDING.sources, linked] }, { threadId: PLUGIN_TASK });
  const asked = await until(async () => harness.reads, (each) => each.some((read) => read.key === "SHOP-2"), "the cited ticket's read");
  assert.ok(asked.some((read) => read.key === "SHOP-1") && asked.filter((read) => read.key === "SHOP-1").every((read) => read.copyFiles), "the task's own ticket copies its files");
  assert.ok(asked.filter((read) => read.key === "SHOP-2").every((read) => !read.copyFiles), "a cited ticket copies none");
});

test("a session told to wait on background ticket reads waits on them, with nothing on the user or the chief, until the notice that they ended", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  // Jira as on 2026-12-09, when a cited ticket's read outlasted the plugin's wait: SHOP-2 answers once the test lets it.
  let answer: () => void = () => undefined;
  const answered = new Promise<void>((resolve) => (answer = resolve));
  const READ = { summary: "Plan code", status: "To Do", url: null, text: "The ask.", urls: [], links: [], comments: [], attachments: [] };
  const sent: { threadId: string; text: string }[] = [];
  const { bb, harness } = workHost(t, {
    settings: { projects: JSON.stringify({ "/work/pro": { tracker: { kind: "jira", site: SITE } } }) },
    experimental_callHostRpc: async ({ method, input }) => {
      if (method === "ticketRead") return (input as { key: string }).key === "SHOP-2" ? answered.then(() => READ) : READ;
      if (method === "repoRoot") return { root: "/work/pro/api", checkout: "/work/pro/api", name: "api", branch: "main" };
      throw new Error(`no stand-in for ${method}`);
    },
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_api", environmentId: "env_1", title: threadId, status: "idle", archivedAt: null, parentThreadId: PLUGIN_CHIEF }),
        update: async () => ({}),
        list: listedOpen,
        send: async ({ threadId, input }: { threadId: string; input: { text: string }[] }) => void sent.push({ threadId, text: input.map((each) => each.text).join("\n") }),
        timeline: askNaming("/run-task SHOP-1"),
        interactions: { list: async () => [] },
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: "/work/pro/api" }) },
      projects: { list: async () => [{ id: "proj_api", name: "api", sources: [{ type: "local_path", hostId: "host_1", path: "/work/pro/api" }] }] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: PLUGIN_CHIEF });
  await plugin(bb);
  await call(harness, "visor_begin", { keys: ["SHOP-1"], title: "Plan code", kind: "change" }, { threadId: PLUGIN_TASK });
  let refused = null as string | null;
  const cited = { id: "cited", kind: "ticket", ref: "SHOP-2", image: null, seen: "The ticket it builds on." };
  void harness.callAgentTool("visor_ground", { ...GROUNDING, sources: [...GROUNDING.sources, cited] }, { threadId: PLUGIN_TASK }).then((said) => (refused = JSON.stringify(said)));
  await until(
    () => {
      t.mock.timers.tick(READ_WAIT_PAST_MS);
      return refused;
    },
    (said) => said !== null,
    "visor_ground's answer while SHOP-2 is read",
  );
  assert.match(refused ?? "", /reads SHOP-2 from the tracker in the background/);

  type Picture = { openWaits: { task: string; on: string | null; onName: string }[]; onYou: { first: unknown; ref: string }; tasks: { task: string; move: string; may: string | null }[] };
  const picture = JSON.parse(await call(harness, "visor_chief_tasks", {}, { threadId: PLUGIN_CHIEF })) as Picture;
  const row = picture.tasks.find((each) => each.task === PLUGIN_TASK);
  assert.equal(row?.move, "Waits on ticket reads");
  assert.equal(row?.may, null);
  assert.equal(picture.onYou.first, null);
  assert.deepEqual(picture.openWaits.map(({ task, on, onName }) => ({ task, on, onName })), [{ task: PLUGIN_TASK, on: null, onName: "SHOP-2" }]);
  assert.equal(sent.length, 0, sent.map((each) => each.text).join("\n"));

  answer();
  const [notice] = await until(() => sent, (each) => each.length > 0, "the notice that the reads ended");
  assert.match(notice?.text ?? "", /background reads of tickets ended/);
  const after = JSON.parse(await call(harness, "visor_chief_tasks", {}, { threadId: PLUGIN_CHIEF })) as Picture;
  assert.deepEqual(after.openWaits, []);
  assert.notEqual(after.tasks.find((each) => each.task === PLUGIN_TASK)?.move, "Waits on ticket reads");
});

test("a wait on ticket reads that a reload of the plugin stopped is read again, and its session told once the reads end", async (t) => {
  const sent: { threadId: string; text: string }[] = [];
  const { bb } = workHost(t, {
    settings: { projects: JSON.stringify({ "/work/pro": { tracker: { kind: "jira", site: SITE } } }) },
    experimental_callHostRpc: async ({ method }) => {
      if (method === "ticketRead") return { summary: "Plan code", status: "To Do", url: null, text: "The ask.", urls: [], links: [], comments: [], attachments: [] };
      throw new Error(`no stand-in for ${method}`);
    },
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_api", environmentId: "env_1", title: threadId, status: "idle", archivedAt: null, parentThreadId: PLUGIN_CHIEF }),
        update: async () => ({}),
        list: listedOpen,
        send: async ({ threadId, input }: { threadId: string; input: { text: string }[] }) => void sent.push({ threadId, text: input.map((each) => each.text).join("\n") }),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
        interactions: { list: async () => [] },
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: "/work/pro/api" }) },
      projects: { list: async () => [{ id: "proj_api", name: "api", sources: [{ type: "local_path", hostId: "host_1", path: "/work/pro/api" }] }] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: PLUGIN_CHIEF });
  await bb.storage.kv.set(`task:${PLUGIN_TASK}`, taskSchema.parse({ keys: ["SHOP-1"], reads: { keys: ["SHOP-2"], since: 1 } }));
  await bb.storage.kv.set("index", [PLUGIN_TASK]);
  await plugin(bb);
  const [notice] = await until(() => sent, (each) => each.length > 0, "the notice that the reads ended");
  assert.equal(notice?.threadId, PLUGIN_TASK);
  assert.match(notice?.text ?? "", /background reads of tickets ended/);
  assert.equal(sent.length, 1, sent.map((each) => each.text).join("\n"));
  assert.equal(((await bb.storage.kv.get(`task:${PLUGIN_TASK}`)) as { reads: unknown }).reads, null);
});
