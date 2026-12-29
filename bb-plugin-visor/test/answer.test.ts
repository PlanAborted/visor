// An answer task changes no repo: research, a question, a draft or a
// discussion. The chief starts one on a fresh worktree in a git project, in
// the folder itself otherwise, where it refuses a change task. Its kind changes only to change, on the user's word (visor_switch). bb is the SDK's fake host.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";

import { asksOf } from "../read/asks.js";
import { taskSchema, type Task } from "../model/index.js";
import { chiefMay, chiefMayNot } from "../read/chief.js";
import { answerShown, itemOf, moveOf, panesOf } from "../read/move.js";
import plugin from "../server.js";
import { BRIEF, DRAWN, GROUNDING, call, workHost } from "./support/host.js";
import { SIZE } from "./support/picture.js";

const CHIEF = "thr_chief";
const NOTES = "/code/notes";
const ASK = "Draft my yearly self-evaluation";
const DRAFTS = "# Self-evaluation\n\nThe year's work.";

/** What git answers in a folder outside any repo. */
const NOT_GIT = "Command failed: git -C /code/notes rev-parse --show-toplevel\nfatal: not a git repository (or any of the parent directories): .git";
/** What git answers for a folder that does not exist. */
const NO_FOLDER = "Command failed: git -C /code/notes rev-parse --show-toplevel\nfatal: cannot change to '/code/notes': No such file or directory";

/** A repo inside the notes folder, with a bb project of its own. */
const SITE = "/code/notes/site";

/** What git answers in the notes folder: a repo, a folder with no git, a folder that does not exist, or no answer. */
type NotesGit = "plain" | "repo" | "missing" | "unread";

async function host(t: TestContext, projects = "{}", startGit: NotesGit = "plain") {
  let git = startGit;
  const spawned: { projectId: string; environment: unknown; title?: string }[] = [];
  const sent: { threadId: string; text: string }[] = [];
  const closed: string[] = [];
  const stored = new Set(["drafts.md", "gone.md", "mock/index.html", "now.png"]);
  /** What the user typed in each thread, after the ask. */
  const typed: string[] = [];
  /** What the user typed to the chief, and when. */
  const toChief: { text: string; at: number }[] = [{ text: ASK, at: 1 }];
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_notes", parentThreadId: CHIEF, status: "idle", archivedAt: null }),
        timeline: async ({ threadId }: { threadId: string }) => ({
          // The ask came first; what the user typed since is stamped now, after every step started.
          rows: (threadId === CHIEF ? toChief : [{ text: ASK, at: 1 }, ...typed.map((text) => ({ text, at: Date.now() }))]).map(({ text, at }) => ({ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text, createdAt: at })),
          timelinePage: { olderCursor: null },
        }),
        list: async () => [],
        update: async () => ({}),
        spawn: async (args: { projectId: string; environment: unknown; title?: string }) => (spawned.push(args), { id: `thr_new${spawned.length}` }),
        send: async ({ threadId, input }: { threadId: string; input: { text: string }[] }) => void sent.push({ threadId, text: input[0]?.text ?? "" }),
        archive: async ({ threadId }: { threadId: string }) => (closed.push(threadId), { archivedThreadIds: [threadId] }),
        stop: async () => ({}),
        storageLocation: async () => ({ hostId: "host_1", storageRootPath: "/storage" }),
      },
      projects: {
        list: async () => [
          { id: "proj_notes", name: "notes", sources: [{ type: "local_path", hostId: "host_1", path: NOTES, isDefault: true }] },
          { id: "proj_site", name: "site", sources: [{ type: "local_path", hostId: "host_1", path: SITE, isDefault: true }] },
        ],
      },
    } as never,
    settings: { projects },
    experimental_callHostRpc: ({ method, input }) => {
      if (method === "readFiles") {
        return { files: (input as { paths: string[] }).paths.map((path) => ({ path, text: path === "/storage/drafts.md" ? DRAFTS : null })) };
      }
      if (method === "missingFiles") return { missing: (input as { files: string[] }).files.filter((file) => !stored.has(file)) };
      if (method === "pictureSizes") return { sizes: Object.fromEntries((input as { files: string[] }).files.map((file) => [file, SIZE])), unread: [] };
      if (method === "repoRoot") {
        if ((input as { path: string }).path === SITE) return { root: SITE, checkout: SITE, name: "site", branch: "main" };
        if (git === "plain") throw new Error(NOT_GIT);
        if (git === "missing") throw new Error(NO_FOLDER);
        if (git === "unread") throw new Error("The host is not connected");
        return { root: NOTES, checkout: NOTES, name: "notes", branch: "feat/an-old-branch" };
      }
      throw new Error(`no host method ${method} in this test`);
    },
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await plugin(bb);
  const show = async (threadId: string) => JSON.parse(String(await harness.callAgentTool("visor_show", {}, { threadId }))) as { kind: string };
  const gitIs = (now: NotesGit) => void (git = now);
  return { harness, spawned, show, sent, closed, typed, toChief, gitIs };
}

test("the chief starts no task in a frozen repo, and names its live folder", async (t) => {
  const { harness, spawned } = await host(t, JSON.stringify({ [NOTES]: { frozen: "/live/notes" } }));
  const started = await harness.callAgentTool("visor_chief_start", { goal: { fit: "none" }, project: "notes", title: "Start a task", summary: "The work you asked for is done.", ask: ASK, kind: "change", quote: ASK }, { threadId: CHIEF });
  assert.match(JSON.stringify(started), /\/code\/notes is frozen: its work moved to \/live\/notes/);
  assert.deepEqual(spawned, [], "no thread starts");
});

test("the chief starts an answer task in a folder with no git in that folder, and the task is an answer task from its first moment", async (t) => {
  const { harness, spawned, show } = await host(t);
  const started = await harness.callAgentTool("visor_chief_start", { goal: { fit: "none" }, project: "notes", title: "Start a task", summary: "The work you asked for is done.", ask: ASK, kind: "answer", quote: ASK }, { threadId: CHIEF });
  assert.match(String(started), /Started an answer task on thread thr_new1/);
  assert.deepEqual(spawned[0]?.environment, { type: "host", hostId: "host_1", workspace: { type: "unmanaged", path: NOTES } });
  assert.equal((await show("thr_new1")).kind, "answer");
});

test("the chief starts a brainstorm on the user's words alone, and the task draws possibilities before its first round", async (t) => {
  const { harness, spawned, show } = await host(t);
  const start = (given: Record<string, unknown>) =>
    harness.callAgentTool("visor_chief_start", { goal: { fit: "none" }, project: "notes", title: "Start a task", summary: "You see what is possible.", ask: ASK, kind: "answer", quote: ASK, brainstorm: true, ...given }, { threadId: CHIEF });
  assert.match(JSON.stringify(await start({ kind: "mechanic" })), /brainstorm starts a change or an answer task/);
  assert.match(JSON.stringify(await start({ kind: "change", quick: true })), /start it with quick false/);
  assert.match(JSON.stringify(await start({ quote: null })), /only on the user's words or their press/);
  assert.deepEqual(spawned, []);
  await start({});
  assert.match(JSON.stringify(spawned[0]), /The ask starts a brainstorm: show round one with visor_brainstorm/);
  assert.match((await show("thr_new1") as { brainstorm?: string }).brainstorm ?? "", /show round one/);
});

for (const kind of ["answer", "mechanic"]) {
  test(`the chief starts ${kind === "answer" ? "an" : "a"} ${kind} task in a git project on a worktree of the default branch, never on the checkout's branch`, async (t) => {
    const { harness, spawned } = await host(t, "{}", "repo");
    await call(harness, "visor_chief_start", { goal: { fit: "none" }, project: "notes", title: "Start a task", summary: "The work you asked for is done.", ask: ASK, kind, quote: ASK }, { threadId: CHIEF });
    // bb shows a thread the pull request of its environment's branch: a fresh worktree has none, and holds origin's default branch.
    assert.deepEqual(spawned[0]?.environment, { type: "host", hostId: "host_1", workspace: { type: "managed-worktree", baseBranch: { kind: "default" } } });
  });
}

test("the chief starts no answer task when it cannot read whether the folder is a git repo", async (t) => {
  const { harness, spawned } = await host(t, "{}", "unread");
  await assert.rejects(
    harness.callAgentTool("visor_chief_start", { goal: { fit: "none" }, project: "notes", title: "Start a task", summary: "The work you asked for is done.", ask: ASK, kind: "answer", quote: ASK }, { threadId: CHIEF }),
    /The host is not connected/,
  );
  assert.deepEqual(spawned, [], "no thread starts in the checkout");
});

test("a change task in a git project starts on the project's default, a worktree of its own checkout", async (t) => {
  const { harness, spawned, show } = await host(t, "{}", "repo");
  const started = await harness.callAgentTool("visor_chief_start", { goal: { fit: "none" }, project: "notes", title: "Start a task", summary: "The work you asked for is done.", ask: ASK, kind: "change", quote: ASK }, { threadId: CHIEF });
  assert.match(String(started), /Started a change task/);
  // bb cuts it from the checkout, so local commits not yet on origin, or a repo with no origin, still build.
  assert.deepEqual(spawned[0]?.environment, { type: "project-default" });
  // bb wakes the chief only when its child fails, is interrupted or blocks on a card.
  assert.equal((spawned[0] as { parentNotifications?: string }).parentNotifications, "stuck");
  assert.equal((await show("thr_new1")).kind, "change");
});

test("a change task in a folder with no git is refused, naming the projects of the repos inside it", async (t) => {
  const { harness, spawned } = await host(t);
  const started = await harness.callAgentTool("visor_chief_start", { goal: { fit: "none" }, project: "notes", title: "Start a task", summary: "The work you asked for is done.", ask: ASK, kind: "change", quote: ASK }, { threadId: CHIEF });
  assert.match(JSON.stringify(started), /The bb project notes is at \/code\/notes, which is not a git repo: a change task there can write no file\. Start it in the bb project of the repo it changes: site\./);
  assert.deepEqual(spawned, [], "no thread starts");
});

for (const kind of ["change", "answer", "mechanic"]) {
  test(`${kind === "answer" ? "an" : "a"} ${kind} task in a project whose folder does not exist is refused`, async (t) => {
    const { harness, spawned } = await host(t, "{}", "missing");
    const started = await harness.callAgentTool("visor_chief_start", { goal: { fit: "none" }, project: "notes", title: "Start a task", summary: "The work you asked for is done.", ask: ASK, kind, quote: ASK }, { threadId: CHIEF });
    assert.match(JSON.stringify(started), /The bb project notes is at \/code\/notes, which does not exist: no task can start there/);
    assert.deepEqual(spawned, [], "no thread starts");
  });
}

test("a start that names no kind is refused, so a chief whose tool list predates the kind cannot misfile an answer task", async (t) => {
  const { harness, spawned } = await host(t);
  await assert.rejects(
    harness.callAgentTool("visor_chief_start", { goal: { fit: "none" }, project: "notes", title: "Start a task", summary: "The work you asked for is done.", ask: "QA SHOP-1319 on staging", quote: ASK }, { threadId: CHIEF }),
    /kind: Name the task.s kind, judged from the ask: mechanic when the ask names every act/,
  );
  assert.deepEqual(spawned, [], "no thread starts");
});

test("visor_begin keeps the kind the chief gave, and refuses another, pointing an answer task to visor_switch", async (t) => {
  const { harness, show } = await host(t);
  await call(harness, "visor_chief_start", { goal: { fit: "none" }, project: "notes", title: "Start a task", summary: "The work you asked for is done.", ask: ASK, kind: "answer", quote: ASK }, { threadId: CHIEF });
  const kept = await harness.callAgentTool("visor_begin", { title: "Self-evaluation draft" }, { threadId: "thr_new1" });
  assert.match(String(kept), /Named, as an answer task/);
  assert.equal((await show("thr_new1")).kind, "answer");
  const changed = (await harness.callAgentTool("visor_begin", { title: "Self-evaluation draft", kind: "change" }, { threadId: "thr_new1" })) as { isError?: boolean; content?: { text: string }[] };
  assert.equal(changed.isError, true);
  assert.match(changed.content?.[0]?.text ?? "", /This is an answer task, and visor_begin keeps its kind\. To build a change it found, name it as the answer's change line/);
  assert.equal((await show("thr_new1")).kind, "answer");
});

test("a session started by /run-task names its own kind; with none, it is a change task", async (t) => {
  const { harness, show } = await host(t);
  await call(harness, "visor_begin", { title: "Answer a question", kind: "answer" }, { threadId: "thr_own" });
  assert.equal((await show("thr_own")).kind, "answer");
  await call(harness, "visor_begin", { title: "Fix a bug" }, { threadId: "thr_other" });
  assert.equal((await show("thr_other")).kind, "change");
});

// ── An answer task carries none of a change task's ceremony ──────────────

type Refusal = { isError?: boolean; content?: { text: string }[] };
const refusal = (result: unknown) => ((result as Refusal).isError ? ((result as Refusal).content?.[0]?.text ?? "") : null);

/** An answer task with its intent taken as stated, sized with steps that read two repos. */
async function sizedAnswer(t: TestContext) {
  const { harness, show, sent, closed, typed, toChief, spawned, gitIs } = await host(t);
  const thread = "thr_answer";
  await call(harness, "visor_begin", { title: "Compare app logins", kind: "answer" }, { threadId: thread });
  await call(harness, "visor_ground", GROUNDING, { threadId: thread });
  await call(harness, "visor_brief", BRIEF, { threadId: thread });
  await call(harness, "visor_intent", { ask: "How do the two apps log in?", asStated: true }, { threadId: thread });
  const sized = await harness.callAgentTool(
    "visor_propose_plan",
    {
      intent: "The user knows how each app logs in.",
      steps: [
        { title: "Read the iOS login", owner: "claude", repo: "shop-ios", check: "The login flow is noted." },
        { title: "Read the Android login", owner: "claude", repo: "shop-android", check: "The login flow is noted." },
      ],
      changesData: false, renames: [], realSystems: [],
      ...DRAWN, risk: { reversible: true, undo: "A revert undoes it.", reach: "One page." },
      stakes: { approachOpen: false, wideReach: false },
    },
    { threadId: thread },
  );
  return { harness, show, thread, sized, sent, closed, typed, toChief, spawned, gitIs };
}

test("an answer task that reads two repos stays light: it changes none", async (t) => {
  const { sized } = await sizedAnswer(t);
  assert.match(String(sized), /Plan v1 \(light\) proceeds/);
  assert.match(String(sized), /the Research stage shows it/, "a plan of an answer task is in Research, the row its page shows");
});

test("an answer task links no repo and reports nothing as built", async (t) => {
  const { harness, thread } = await sizedAnswer(t);
  assert.match(refusal(await harness.callAgentTool("visor_link_repo", { project: "notes" }, { threadId: thread })) ?? "", /An answer task changes no repo/);
  const built = await harness.callAgentTool(
    "visor_report_built",
    { drafts: [], outcome: "Nothing.", changes: [{ text: "Nothing." }], visible: false },
    { threadId: thread },
  );
  assert.match(refusal(built) ?? "", /answer task: it builds nothing/);
});

test("an answer task's last step sends it to its answer, and its move asks for the answer", async (t) => {
  const { harness, show, thread } = await sizedAnswer(t);
  for (const number of [1, 2]) await call(harness, "visor_step", { number, state: "doing" }, { threadId: thread });
  await call(harness, "visor_step", { number: 1, state: "done", proof: "Read LoginViewModel.swift: it signs in by email code." }, { threadId: thread });
  const last = await harness.callAgentTool("visor_step", { number: 2, state: "done", proof: "Read LoginActivity.kt: it signs in by password." }, { threadId: thread });
  assert.match(String(last), /Report the answer with visor_report_answer/);
  // visor_show gives the plan as the pane reads it: the move rests on the steps alone.
  const task = taskSchema.parse({ ...(await show(thread)), plan: null });
  const next = moveOf(task, { working: false, pending: false });
  assert.deepEqual([next.text, next.action?.label], ["Ask for the answer", "Show me the answer"]);
});

// ── The answer: the user agrees, which closes the task, or replies ───────

const ANSWER = {
  drafts: [],
  answer: "Both apps sign in by email code; Android also keeps a password.",
  findings: [{ text: "iOS signs in by email code only.", source: "LoginViewModel.swift:42" }],
  document: "drafts.md",
  read: ["The login code of both apps."],
};

async function answered(t: TestContext) {
  const sized = await sizedAnswer(t);
  const { harness, thread } = sized;
  for (const number of [1, 2]) {
    await call(harness, "visor_step", { number, state: "doing" }, { threadId: thread });
    await call(harness, "visor_step", { number, state: "done", proof: "Read the login code." }, { threadId: thread });
  }
  const reported = await harness.callAgentTool("visor_report_answer", ANSWER, { threadId: thread });
  const task = async () => (await harness.callRpc("task_get", { threadId: thread } as never)) as Task;
  return { ...sized, reported, task };
}

test("an answer waits on the user on the Answer sheet, as one ask of the closed list", async (t) => {
  const { reported, task } = await answered(t);
  assert.match(String(reported), /The answer, v1 is in the Answer stage/);
  const now = await task();
  assert.deepEqual(asksOf(now).map((ask) => [ask.entry.kind, ask.text, ask.entry.pane]), [["agree", "End the task on its answer, or reply", "answer"]]);
  const next = moveOf(now, { working: false, pending: false });
  assert.deepEqual([next.group, next.tab, itemOf(now, next)?.key], ["needs-you", "answer", "answer:1"]);
});

test("the answer is refused on a change task, before the last step, and with a document not in storage", async (t) => {
  const { harness, thread } = await sizedAnswer(t);
  assert.match(refusal(await harness.callAgentTool("visor_report_answer", ANSWER, { threadId: thread })) ?? "", /Step 1 is not done/);
  for (const number of [1, 2]) await call(harness, "visor_step", { number, state: "done", proof: "Read the login code." }, { threadId: thread });
  const missing = await harness.callAgentTool("visor_report_answer", { ...ANSWER, document: "nowhere.md" }, { threadId: thread });
  assert.match(refusal(missing) ?? "", /Not found, or empty, in \/storage: nowhere.md/);
  // A draft to a colleague the task never proposed with visor_propose_message is refused.
  assert.match(refusal(await harness.callAgentTool("visor_report_answer", { ...ANSWER, drafts: ["Hi Sam, the login keeps a password."] }, { threadId: thread })) ?? "", /not a message the task proposed/);
  // A mockup or a picture not in storage is refused the same way, each named.
  const pictures = { ...ANSWER, mockups: [{ file: "mockups/index.html", caption: "The board." }], media: [{ file: "shots/now.png", caption: "Today.", before: "shots/then.png" }] };
  assert.match(refusal(await harness.callAgentTool("visor_report_answer", pictures, { threadId: thread })) ?? "", /Not found, or empty, in \/storage: mockups\/index\.html, shots\/now\.png, shots\/then\.png/);
  await assert.rejects(harness.callAgentTool("visor_report_answer", { ...ANSWER, findings: [], document: null }, { threadId: thread }), /findings, the document, or both/);
  await call(harness, "visor_report_answer", { ...ANSWER, media: [{ file: "now.png", caption: "Today." }] }, { threadId: thread });
  const { pictures: kept } = (await harness.callRpc("task_get", { threadId: thread } as never)) as Task;
  assert.deepEqual(kept, { "now.png": SIZE });
  await call(harness, "visor_begin", { title: "Fix the login" }, { threadId: "thr_change" });
  assert.match(refusal(await harness.callAgentTool("visor_report_answer", ANSWER, { threadId: "thr_change" })) ?? "", /This is a change task/);
});

test("Agree closes the task and tells the session nothing", async (t) => {
  const { harness, thread, task, sent, closed } = await answered(t);
  const before = sent.length;
  await harness.callRpc("answer_decide", { threadId: thread, version: 1, decision: "approve", note: null } as never);
  assert.deepEqual(closed, [thread]);
  assert.equal(sent.length, before);
  const now = await task();
  assert.equal(now.answer?.status, "approved");
  assert.equal(moveOf(now, { working: false, pending: false }).text, "You agreed with the answer");
});

test("Build it makes an answer that names a change a change task, whose session takes the press as its ask and plans it at once", async (t) => {
  const { harness, thread, task, sent, closed } = await answered(t);
  // An answer that names no change offers nothing to build.
  await assert.rejects(harness.callRpc("answer_build", { threadId: thread, version: 1 } as never), /names no change to build/);
  await harness.callRpc("answer_decide", { threadId: thread, version: 1, decision: "send-back", note: "Name the change." } as never);
  await call(harness, "visor_report_answer", { ...ANSWER, change: SWITCH.change }, { threadId: thread });
  await call(harness, "visor_switch", SWITCH, { threadId: thread });
  assert.ok(asksOf(await task()).some((ask) => ask.text === "Build the answer, end the task, or reply"));
  await harness.callRpc("answer_build", { threadId: thread, version: 2 } as never);
  assert.deepEqual(closed, []);
  const now = await task();
  assert.deepEqual([now.kind, now.answer, now.replaced?.answer.version, now.replaced?.answer.body.change], ["change", null, 2, SWITCH.change]);
  assert.deepEqual(now.decisions.filter((each) => each.toChange !== null).map((each) => [each.status, each.answeredBy, each.choice]), [["answered", "user", 0]]);
  const records = await harness.callRpc("records_all", null);
  assert.match(JSON.stringify(records), /"choice":"Build it"/);
  assert.match(sent.at(-1)?.text ?? "", /I pressed Build it on the answer \(v2\)\.[\s\S]*This is a change task now: Make Android sign in[\s\S]*the user's ask[\s\S]*asStated[\s\S]*visor_propose_plan at once/);
  // A second press finds no answer waiting.
  await assert.rejects(harness.callRpc("answer_build", { threadId: thread, version: 2 } as never), /answer/i);
});

test("a reply and a Build this press at the same moment: one wins, and the press never switches on an answer sent back", async (t) => {
  const { harness, thread, task } = await answered(t);
  await harness.callRpc("answer_decide", { threadId: thread, version: 1, decision: "send-back", note: "Name the change." } as never);
  await call(harness, "visor_report_answer", { ...ANSWER, change: SWITCH.change }, { threadId: thread });
  const both = await Promise.allSettled([
    harness.callRpc("answer_decide", { threadId: thread, version: 2, decision: "send-back", note: "Not yet." } as never),
    harness.callRpc("answer_build", { threadId: thread, version: 2 } as never),
  ]);
  assert.deepEqual(both.filter((each) => each.status === "fulfilled").length, 1, "one press wins");
  const now = await task();
  assert.equal(now.kind === "change", both[1].status === "fulfilled");
});

test("Build this on an agreed answer starts one change task that carries the answer", async (t) => {
  const { harness, thread, task, closed, spawned, show, gitIs } = await answered(t);
  gitIs("repo");
  await harness.callRpc("answer_decide", { threadId: thread, version: 1, decision: "send-back", note: "Name the change." } as never);
  await call(harness, "visor_report_answer", { ...ANSWER, change: SWITCH.change, mockups: [{ file: "mock/index.html", caption: "The login screen." }], media: [{ file: "now.png", caption: "Today." }] }, { threadId: thread });
  await harness.callRpc("answer_decide", { threadId: thread, version: 2, decision: "approve", note: null } as never);
  assert.deepEqual(closed, [thread]);
  const before = spawned.length;
  await harness.callRpc("answer_build", { threadId: thread, version: 2 } as never);
  const started = spawned.slice(before) as { projectId: string; environment: unknown; prompt: string; parentThreadId: string; title?: string }[];
  assert.deepEqual(started.map((each) => [each.projectId, each.environment, each.parentThreadId]), [["proj_notes", { type: "project-default" }, CHIEF]]);
  // The answer's title names the change task until its session names it (this fake titles a thread by its id).
  assert.equal(started[0]!.title, thread);
  assert.match(started[0]!.prompt, new RegExp(`^/run-task ${SWITCH.change}[\\s\\S]*${thread}[\\s\\S]*${ANSWER.answer}[\\s\\S]*/storage/drafts\\.md`));
  assert.match(started[0]!.prompt, /Its findings:\n- iOS signs in by email code only\. \(LoginViewModel\.swift:42\)/);
  assert.match(started[0]!.prompt, /Its mockups:\n- \/storage\/mock\/index\.html: The login screen\.\nIts pictures:\n- \/storage\/now\.png/);
  const now = await task();
  const child = `thr_new${spawned.length}`;
  assert.deepEqual([now.kind, now.answer?.status, now.answer?.buildThread], ["answer", "approved", child]);
  assert.equal((await show(child)).kind, "change");
  assert.match(JSON.stringify(await harness.callRpc("records_all", null)), new RegExp(`"choice":"Build this"[^}]*Started the change task ${child}`));
  await assert.rejects(harness.callRpc("answer_build", { threadId: thread, version: 2 } as never), /already started/);
  assert.equal(spawned.length, before + 1, "a second press starts no second task");
});

/** An answer task whose answer names a change, agreed. */
async function agreedChange(t: TestContext) {
  const answeredTask = await answered(t);
  const { harness, thread } = answeredTask;
  await harness.callRpc("answer_decide", { threadId: thread, version: 1, decision: "send-back", note: "Name the change." } as never);
  await call(harness, "visor_report_answer", { ...ANSWER, change: SWITCH.change }, { threadId: thread });
  await harness.callRpc("answer_decide", { threadId: thread, version: 2, decision: "approve", note: null } as never);
  return answeredTask;
}

test("two presses at once on an agreed answer start one change task", async (t) => {
  const { harness, thread, spawned, gitIs } = await agreedChange(t);
  gitIs("repo");
  const before = spawned.length;
  const both = await Promise.allSettled([1, 2].map(() => harness.callRpc("answer_build", { threadId: thread, version: 2 } as never)));
  assert.deepEqual(both.map((each) => each.status).sort(), ["fulfilled", "rejected"]);
  assert.equal(spawned.length, before + 1);
});

test("Build this on an agreed answer in a folder with no git starts no task, and names the projects of the repos inside it", async (t) => {
  const { harness, thread, spawned, task } = await agreedChange(t);
  const before = spawned.length;
  await assert.rejects(harness.callRpc("answer_build", { threadId: thread, version: 2 } as never), /\/code\/notes, which is not a git repo: a change task there can write no file\. Start it in the bb project of the repo it changes: site\./);
  assert.equal(spawned.length, before, "no thread starts");
  assert.equal((await task()).answer?.buildThread ?? null, null);
});

test("Build this on an agreed answer in a frozen folder starts no task, and names the live folder", async (t) => {
  const { harness, thread, spawned } = await agreedChange(t);
  const before = spawned.length;
  await harness.setSettings({ projects: JSON.stringify({ [NOTES]: { frozen: "/live/notes" } }) });
  await assert.rejects(harness.callRpc("answer_build", { threadId: thread, version: 2 } as never), /frozen: its work moved to \/live\/notes/);
  assert.equal(spawned.length, before);
});

test("a reply sends the answer back with the user's words, and the session is asked for it again", async (t) => {
  const { harness, thread, task, sent, closed } = await answered(t);
  const none = harness.callRpc("answer_decide", { threadId: thread, version: 1, decision: "send-back", note: null } as never);
  await assert.rejects(none, /A reply says what to change/);
  await harness.callRpc("answer_decide", { threadId: thread, version: 1, decision: "send-back", note: "Say which app keeps the password." } as never);
  assert.deepEqual(closed, []);
  assert.match(sent.at(-1)?.text ?? "", /My reply to the answer \(v1\): Say which app keeps the password\.[\s\S]*visor_report_answer/);
  const now = await task();
  assert.equal(now.answer?.status, "sent-back");
  const next = moveOf(now, { working: false, pending: false });
  assert.deepEqual([next.text, next.group], ["Ask for the answer again", "needs-you"]);
  assert.match(next.action?.message ?? "", /The user replied to the answer/);
  // The revised answer waits on the user again, as v2.
  assert.match(String(await harness.callAgentTool("visor_report_answer", ANSWER, { threadId: thread })), /v2 is in the Answer stage/);
});

// ── What the Answer sheet reads from the thread's storage ─────────────────

test("the Answer sheet reads the answer's document from the thread's storage folder", async (t) => {
  const { harness, thread } = await answered(t);
  assert.deepEqual(await harness.callRpc("answer_document", { threadId: thread } as never), { root: "/storage", file: "drafts.md", text: DRAFTS });
});

test("an answer with no document, or one gone from storage since the report, is said and never shown empty", async (t) => {
  const { harness, thread } = await answered(t);
  await harness.callRpc("answer_decide", { threadId: thread, version: 1, decision: "send-back", note: "Keep it to the findings." } as never);
  await call(harness, "visor_report_answer", { ...ANSWER, document: null }, { threadId: thread });
  await assert.rejects(harness.callRpc("answer_document", { threadId: thread } as never), /The answer names no document/);
  await harness.callRpc("answer_decide", { threadId: thread, version: 2, decision: "send-back", note: "Give the draft again." } as never);
  await call(harness, "visor_report_answer", { ...ANSWER, document: "gone.md" }, { threadId: thread });
  await assert.rejects(harness.callRpc("answer_document", { threadId: thread } as never), /gone.md is not in the thread's storage folder/);
});

test("the panes find a thread's proof files under its storage folder", async (t) => {
  const { harness, thread } = await sizedAnswer(t);
  assert.deepEqual(await harness.callRpc("storage_root", { threadId: thread } as never), { root: "/storage" });
});

// ── An answer task becomes a change task on the user's word ─────────────

const SWITCH = { change: "Make Android sign in by email code only, in shop-android." };
const ASKED = "make it a change task and drop the Android password";

test("the user's typed words make an answer task a change task, whose answer stays readable and which edits nothing until its plan", async (t) => {
  const { harness, thread, task, typed } = await answered(t);
  assert.match(refusal(await harness.callAgentTool("visor_switch", { ...SWITCH, quote: ASKED }, { threadId: thread })) ?? "", /not in what the user typed in this thread/);
  // The ask that started the research never asks for the change.
  assert.match(refusal(await harness.callAgentTool("visor_switch", { ...SWITCH, quote: ASK }, { threadId: thread })) ?? "", /never asks for a change/);
  assert.equal((await task()).kind, "answer");
  typed.push(ASKED);
  const switched = await harness.callAgentTool("visor_switch", { ...SWITCH, quote: ASKED }, { threadId: thread });
  assert.match(String(switched), /This is a change task now: Make Android sign in[\s\S]*visor_intent/);
  const now = await task();
  assert.deepEqual([now.kind, now.answer, now.replaced?.answer.version, now.replaced?.answer.status, now.interview, now.tier, now.plan, now.steps], ["change", null, 1, "waiting", null, null, null, []]);
  assert.deepEqual(asksOf(now).map((ask) => ask.entry.kind), [], "no Agree waits on the replaced answer");
  assert.ok(panesOf(now).includes("answer"), "the Answer stage still shows");
  assert.deepEqual(await harness.callRpc("answer_document", { threadId: thread } as never), { root: "/storage", file: "drafts.md", text: DRAFTS });
  assert.match((await harness.runCli(["edits", thread])).stdout ?? "", /^no\nThis change task edits no repo until its intent is found/);
  // The change finds its own intent and plan, at a tier of its own.
  await call(harness, "visor_intent", { ask: ASKED, asStated: true }, { threadId: thread });
  const sized = await harness.callAgentTool(
    "visor_propose_plan",
    {
      intent: "Android signs in by email code only.",
      steps: [{ title: "Drop the password login", owner: "claude", repo: "shop-android", check: "The login test passes." }],
      changesData: false, renames: [], realSystems: [],
      ...DRAWN, risk: { reversible: true, undo: "A revert undoes it.", reach: "One screen." },
      stakes: { approachOpen: false, wideReach: false },
    },
    { threadId: thread },
  );
  assert.match(String(sized), /Plan v1 \(light\) proceeds/);
  assert.equal((await harness.runCli(["edits", thread])).stdout, "yes");
  // The Answer sheet reads the research against its own done-when lines, never the change's, and decides nothing.
  const shown = answerShown(await task());
  assert.deepEqual([shown?.replaced, shown?.artifact.version], [true, 1]);
});

test("the words the chief passed on once the research began make the switch, and never the chief's own or what the user told it before", async (t) => {
  const { harness, thread, task, toChief } = await answered(t);
  const switchOn = async (quote: string) => refusal(await harness.callAgentTool("visor_switch", { ...SWITCH, quote }, { threadId: thread }));
  const EARLY = "one day the Android password must go";
  const UNTOLD = "drop the iOS password as well";
  const STEER = "Build it on the Android app first";
  toChief.push({ text: EARLY, at: 1 }, { text: `Tell the login task: ${ASKED}`, at: Date.now() + 1000 }, { text: UNTOLD, at: Date.now() + 1000 });
  assert.match((await switchOn(ASKED)) ?? "", /passed on through the chief/, "the chief did not pass it on yet");
  const goal = { fit: "none" };
  for (const told of [{ quote: ASKED, steer: STEER, goal }, { quote: EARLY }]) {
    const before = (await task()).messages.length;
    assert.equal(refusal(await harness.callAgentTool("visor_chief_tell", { task: thread, ...told }, { threadId: CHIEF })), null);
    while ((await task()).messages.length === before) await new Promise((resolve) => setImmediate(resolve));
  }
  for (const quote of [EARLY, UNTOLD, STEER]) assert.match((await switchOn(quote)) ?? "", /passed on through the chief/, quote);
  assert.equal((await task()).kind, "answer");
  assert.equal(await switchOn(ASKED), null);
  assert.equal((await task()).kind, "change");
  const recorded = (await harness.callRpc("records_all", null as never)) as { source: string | null }[];
  assert.equal(recorded[0]?.source, `Said to the chief: "${ASKED}"`);
});

test("a switch typed while a switch card waits closes the card, and a mechanic task never switches", async (t) => {
  const { harness, thread, task, typed } = await answered(t);
  await call(harness, "visor_switch", SWITCH, { threadId: thread });
  typed.push(ASKED);
  await call(harness, "visor_switch", { ...SWITCH, quote: ASKED }, { threadId: thread });
  const now = await task();
  assert.equal(now.kind, "change");
  assert.deepEqual(now.decisions.filter((each) => each.toChange !== null).map((each) => [each.status, each.answeredBy, each.choice]), [["answered", "user", 0]]);
  await call(harness, "visor_begin", { title: "Move a ticket", kind: "mechanic" }, { threadId: "thr_mechanic" });
  assert.match(refusal(await harness.callAgentTool("visor_switch", { ...SWITCH, quote: ASKED }, { threadId: "thr_mechanic" })) ?? "", /this is a mechanic task/);
});

test("a press on a switch card after the user agreed with the answer switches nothing, and the session hears why", async (t) => {
  const { harness, thread, task, sent } = await answered(t);
  await call(harness, "visor_switch", SWITCH, { threadId: thread });
  const card = (await task()).decisions.find((each) => each.status === "waiting");
  await harness.callRpc("answer_decide", { threadId: thread, version: 1, decision: "approve", note: null } as never);
  await harness.callRpc("decision_answer", { threadId: thread, id: card!.id, choice: 0, note: null } as never);
  assert.deepEqual([(await task()).kind, (await task()).answer?.status], ["answer", "approved"]);
  assert.match(sent.at(-1)?.text ?? "", /No switch: The user agreed with the answer/);
});

test("a typed switch and a press at the same moment switch once, and the research answer stays kept", async (t) => {
  const { harness, thread, task, typed, sent } = await answered(t);
  await call(harness, "visor_switch", SWITCH, { threadId: thread });
  const card = (await task()).decisions.find((each) => each.status === "waiting");
  typed.push(ASKED);
  const [typedSwitch] = await Promise.all([
    harness.callAgentTool("visor_switch", { ...SWITCH, quote: ASKED }, { threadId: thread }),
    harness.callRpc("decision_answer", { threadId: thread, id: card!.id, choice: 0, note: null } as never),
  ]);
  const now = await task();
  assert.deepEqual([now.kind, now.replaced?.answer.version], ["change", 1]);
  const refusedOnce = [refusal(typedSwitch) ?? "", ...sent.map((each) => each.text)].filter((text) => /a change task already/.test(text));
  assert.equal(refusedOnce.length, 1, "the second switch is refused");
});

test("visor_switch refuses a change task and an answer the user agreed with", async (t) => {
  const { harness, thread, typed } = await answered(t);
  typed.push(ASKED);
  await call(harness, "visor_begin", { title: "Fix the login" }, { threadId: "thr_change" });
  assert.match(refusal(await harness.callAgentTool("visor_switch", { ...SWITCH, quote: ASKED }, { threadId: "thr_change" })) ?? "", /Only an answer task becomes a change task: this is a change task already/);
  await harness.callRpc("answer_decide", { threadId: thread, version: 1, decision: "approve", note: null } as never);
  assert.match(refusal(await harness.callAgentTool("visor_switch", { ...SWITCH, quote: ASKED }, { threadId: thread })) ?? "", /The user agreed with the answer, which closed this task/);
});

test("a switch the session proposes waits on a card only the user presses: the first option switches, the second keeps the answer", async (t) => {
  const { harness, thread, task, sent } = await answered(t);
  assert.match(String(await harness.callAgentTool("visor_switch", SWITCH, { threadId: thread })), /on a card on the task's page/);
  assert.match(refusal(await harness.callAgentTool("visor_switch", SWITCH, { threadId: thread })) ?? "", /A switch card of yours already waits/);
  const card = (await task()).decisions.find((each) => each.status === "waiting");
  assert.equal(card?.toChange, SWITCH.change);
  // Under Automatic the chief brings it to the user, never answers it.
  assert.equal(chiefMay(await task(), moveOf(await task(), { working: false, pending: false }), true), "bring");
  assert.match(chiefMayNot(card!, true) ?? "", /widens the task's scope/);
  await harness.callRpc("decision_answer", { threadId: thread, id: card!.id, choice: 0, note: null } as never);
  const now = await task();
  assert.deepEqual([now.kind, now.answer, now.replaced?.answer.version], ["change", null, 1]);
  assert.match(sent.at(-1)?.text ?? "", /This is a change task now: Make Android sign in/);
  await call(harness, "visor_intent", { ask: "Drop the Android password.", asStated: true }, { threadId: thread });
  const sized = await harness.callAgentTool(
    "visor_propose_plan",
    {
      intent: "Android signs in by email code only.",
      steps: [{ title: "Drop the password login", owner: "claude", repo: "shop-android", check: "The login test passes." }],
      changesData: false, renames: [], realSystems: [],
      ...DRAWN, risk: { reversible: true, undo: "A revert undoes it.", reach: "One screen." },
      stakes: { approachOpen: false, wideReach: false },
    },
    { threadId: thread },
  );
  assert.match(String(sized), /Plan v1 \(light\) proceeds/);
});

test("the second option of a switch card keeps the answer task, its answer still waiting on the user", async (t) => {
  const { harness, thread, task, sent } = await answered(t);
  await call(harness, "visor_switch", SWITCH, { threadId: thread });
  const card = (await task()).decisions.find((each) => each.status === "waiting");
  assert.match(refusal(await harness.callAgentTool("visor_question", { id: card!.id, answer: { quote: "keep it", choice: 1, note: null } }, { threadId: thread })) ?? "", /A switch card is answered by the user's press/);
  await harness.callRpc("decision_answer", { threadId: thread, id: card!.id, choice: 1, note: null } as never);
  const now = await task();
  assert.deepEqual([now.kind, now.answer?.status, now.replaced], ["answer", "waiting", null]);
  assert.match(sent.at(-1)?.text ?? "", /The user keeps it an answer task/);
});
