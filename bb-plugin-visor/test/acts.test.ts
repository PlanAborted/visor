// An asked act: the user's typed words ask for an act and fix its command, so the plugin runs it with no Go card, then
// reads it back. A quote that is not theirs, a value no source traces, a one-way act and a read that writes are refused,
// and nothing runs. The real-system hook of this checkout classes each command; the host's run is a stand-in.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createActs } from "../domains/acts/index.js";
import { registerAct } from "../domains/chief/tools/act.js";
import { refuse, userSaid } from "../kernel/index.js";
import { shellWords, standsIn, untraced, valuesOf } from "../domains/acts/trace.js";
import { call, refusal } from "./support/tools.js";
import { domainHost } from "./support/domain.js";

// HOME points at a folder of the test's own, so the laptop's own logins decide nothing. Its .zshenv puts its bin/, which
// holds a tool of the setup's, before this run's PATH, as a person's own .zshenv does for the login shell an act runs in.
// The hook is this checkout's.
const home = mkdtempSync(join(tmpdir(), "acts-home-"));
mkdirSync(join(home, "bin"));
writeFileSync(join(home, "bin", "setup-tool"), "#!/bin/sh\n", { mode: 0o755 });
writeFileSync(join(home, ".zshenv"), `export PATH="$HOME/bin:"${JSON.stringify(process.env.PATH ?? "")}\n`);
process.env.HOME = home;
const { actRun, gateClass } = await import("../host/gate.js");
const HOOK = fileURLToPath(new URL("../../claude/guards/hooks/gate-real-systems.sh", import.meta.url));

const TASK = "thr_task";
const KEY = "SHOP-1307";
const FOLDER = "/repo";
const STATUSES = "acli jira workitem search --jql 'project = SHOP' --fields status";
const FINISH = `acli jira workitem transition --key ${KEY} --status Shelved`;
const BACK = `acli jira workitem view ${KEY} --fields status`;
const QUOTE = "the loaves are out, so its status is whatever comes last on our board";
const CHIEF = "thr_chief";
// Two acts asked of the chief in one message: neither waits for a Go.
const BOTH_ACTS = "SHOP-1290 names the right Oven, copy that over. Then the loaves are out, so its status is whatever comes last on our board";
const OVEN = "~/.config/bin/jira-field --key SHOP-1290 --field Oven";
const COPY = `~/.config/bin/jira-field --key ${KEY} --field Oven --set 14`;
const COPY_BACK = `~/.config/bin/jira-field --key ${KEY} --field Oven`;
/** Words that name no act of the two. */
const NO_ACT = "carry on with the rest";

/** The acts domain on a test host: the user typed `typed` in the thread, and the stand-in run prints `prints` for each command. */
async function actsHost(t: TestContext, { typed = [QUOTE], agent = [] as string[], prints = {} as Record<string, { exitCode?: number; stdout?: string }>, chief = false } = {}) {
  const rows = [
    ...typed.map((text, i) => ({ kind: "conversation", role: "user", initiator: "user", text, createdAt: i + 1 })),
    ...agent.map((text, i) => ({ kind: "conversation", role: "assistant", text, createdAt: 100 + i })),
  ];
  const host = domainHost(t, { sdk: { threads: { timeline: async () => ({ rows, timelinePage: { olderCursor: null } }) } } as never });
  const ran: string[] = [];
  const acts = createActs(host.bb, {
    outward: host.kernel.outward,
    readTask: host.store.readTask,
    gateClass: (threadId, command, folder) => gateClass({ threadId, command, folder, hook: HOOK }),
    actRun: async (_threadId, command) => {
      ran.push(command);
      const answer = prints[command] ?? {};
      return { exitCode: answer.exitCode ?? 0, stdout: answer.stdout ?? "", stderr: "" };
    },
  });
  // The chief's visor_chief_act, on a kit that holds what it reads: the user's words in the chief's thread, and the task.
  if (chief) {
    const kit = {
      deps: { bb: host.bb, readTask: host.store.readTask, runAsked: acts.runAsked },
      notChief: (threadId: string) => (threadId === CHIEF ? null : refuse("Only the chief's thread has this tool.")),
      saidByUser: (quote: string) => userSaid(host.bb, CHIEF, quote),
    };
    registerAct(kit as never);
  }
  host.serve({});
  await host.seedTask(TASK, { keys: [KEY] });
  return { ...host, ran };
}

const act = (over: Partial<{ command: string; quote: string; reads: string[]; readBack: string }> = {}) => ({
  command: FINISH,
  folder: FOLDER,
  quote: QUOTE,
  reads: [STATUSES],
  readBack: BACK,
  ...over,
});

test("an act whose values the user's words, the task's key and a read fix runs with no card, then reads back", async (t) => {
  const { harness, ran } = await actsHost(t, { prints: { [STATUSES]: { stdout: "Kneading\nShelved\n" }, [BACK]: { stdout: "status: Shelved\n" } } });
  const said = await call(harness, "visor_act", act(), { threadId: TASK });
  assert.deepEqual(ran, [STATUSES, FINISH, BACK]);
  assert.match(said, /ran with no press/);
  assert.match(said, /status: Shelved/);
  const log = (await harness.runCli(["acts"])).stdout ?? "";
  assert.match(log, /asked act {2}acli jira workitem transition [^\n]* {2}done/);
  assert.match(log, /asked act read-back {2}acli jira workitem view [^\n]*\(exit 0\): status: Shelved {2}done/);
});

test("a value no source traces is refused before anything writes, toward visor_go", async (t) => {
  const { harness, ran } = await actsHost(t);
  const said = await refusal(harness, "visor_act", act({ reads: [] }), { threadId: TASK });
  assert.match(said, /do not fix "Shelved"/);
  assert.match(said, /visor_go/);
  assert.deepEqual(ran, []);
});

test("a quote the user did not type is refused, the agent's own words included", async (t) => {
  const { harness, ran } = await actsHost(t, { typed: [NO_ACT], agent: [QUOTE] });
  assert.match(await refusal(harness, "visor_act", act(), { threadId: TASK }), /not in what the user typed/);
  assert.deepEqual(ran, []);
});

test("a one-way act keeps its press whatever the words say, and a command the hook passes is the session's own", async (t) => {
  const { harness, ran } = await actsHost(t, { typed: ["merge pr 7 and show me pr 7"] });
  const merge = await refusal(harness, "visor_act", act({ command: "gh pr merge 7", quote: "merge pr 7", reads: [], readBack: "gh pr view 7" }), { threadId: TASK });
  assert.match(merge, /one-way act .*visor_go/);
  const view = await refusal(harness, "visor_act", act({ command: "gh pr view 7", quote: "show me pr 7", reads: [], readBack: "gh pr view 7" }), { threadId: TASK });
  assert.match(view, /run it yourself/);
  assert.deepEqual(ran, []);
});

test("a read that writes, and a command of more than one part, are refused", async (t) => {
  const { harness, ran } = await actsHost(t);
  const read = await refusal(harness, "visor_act", act({ reads: ["gh issue edit 3 --add-label x"] }), { threadId: TASK });
  assert.match(read, /is no read/);
  const chained = await refusal(harness, "visor_act", act({ command: `${FINISH} && git push` }), { threadId: TASK });
  assert.match(chained, /one plain command/);
  assert.deepEqual(ran, []);
});

test("an act that fails is not read back, and the session is told not to run it again", async (t) => {
  const { harness, ran } = await actsHost(t, { prints: { [STATUSES]: { stdout: "Kneading, Shelved" }, [FINISH]: { exitCode: 2, stdout: "no such status" } } });
  const said = await refusal(harness, "visor_act", act(), { threadId: TASK });
  assert.match(said, /failed with exit 2[^]*no such status[^]*Do not run it again/);
  assert.deepEqual(ran, [STATUSES, FINISH]);
  assert.match((await harness.runCli(["acts"])).stdout ?? "", /asked act {2}acli[^\n]* {2}failed: exit 2/);
});

test("the trace reads values, never command words or option names, and a value stands in a text only as a whole", () => {
  const split = shellWords(`GH_TOKEN=$(gh auth token --user someone) gh pr comment 12 --body "it's done" --repo=o/r`);
  assert.ok("words" in split);
  assert.deepEqual(valuesOf(split.words), ["12", "it's done", "o/r"]);
  assert.ok("refused" in shellWords("gh pr comment 12 --body $TEXT"));
  assert.ok(standsIn("12", "comment on pr 12 please"));
  assert.ok(!standsIn("12", "comment on pr 120"));
  assert.deepEqual(untraced(["12", "o/r", "Done"], { quote: "move it to done", refs: ["o/r"], reads: ["number: 12"] }), []);
  assert.deepEqual(untraced(["13"], { quote: "pr 12", refs: [], reads: [] }), ["13"]);
});

test("the host runs an act in zsh in its folder and gives its exit code and what it printed", async () => {
  const folder = mkdtempSync(join(tmpdir(), "acts-run-"));
  assert.deepEqual(await actRun({ command: "pwd -P; echo oops >&2; exit 3", folder }), { exitCode: 3, stdout: `${realpathSync(folder)}\n`, stderr: "oops\n" });
  assert.equal((await actRun({ command: "echo done", folder })).exitCode, 0);
});

test("the host runs the setup's own commands by name, on the bare PATH a bb host starts with", async (t) => {
  const path = process.env.PATH;
  t.after(() => { process.env.PATH = path; });
  process.env.PATH = "/usr/bin:/bin";
  const ran = await actRun({ command: "whence -p setup-tool", folder: tmpdir() });
  assert.deepEqual(ran, { exitCode: 0, stdout: `${home}/bin/setup-tool\n`, stderr: "" });
});

test("words that ask for both run the field copy and the status change through visor_chief_act, with no session and no card", async (t) => {
  const prints = {
    [STATUSES]: { stdout: "Kneading\nShelved\n" },
    [OVEN]: { stdout: "SHOP-1290 Oven: 14\n" },
    [BACK]: { stdout: "status: Shelved\n" },
    [COPY_BACK]: { stdout: `${KEY} Oven: 14\n` },
  };
  const { harness, ran } = await actsHost(t, { typed: [BOTH_ACTS], prints, chief: true });
  const on = { threadId: CHIEF };
  const copied = await call(harness, "visor_chief_act", { task: TASK, command: COPY, folder: FOLDER, quote: BOTH_ACTS, reads: [OVEN], readBack: COPY_BACK }, on);
  assert.match(copied, /SHOP-1307 Oven: 14/);
  assert.match(await call(harness, "visor_chief_act", { task: TASK, ...act({ quote: BOTH_ACTS }) }, on), /status: Shelved/);
  assert.deepEqual(ran, [OVEN, COPY, COPY_BACK, STATUSES, FINISH, BACK]);
  // Only the chief has it, and only on the user's words to the chief.
  assert.match(await refusal(harness, "visor_chief_act", { task: TASK, ...act({ quote: BOTH_ACTS }) }, { threadId: TASK }), /Only the chief's thread/);
});

test("words that only say to carry on name no write, so visor_chief_act runs none, whatever its values trace to", async (t) => {
  const prints = { [STATUSES]: { stdout: "Kneading, Shelved" }, [OVEN]: { stdout: "Oven: 14" } };
  const { harness, ran } = await actsHost(t, { typed: [NO_ACT], prints, chief: true });
  const on = { threadId: CHIEF };
  for (const input of [act({ quote: NO_ACT }), { command: COPY, folder: FOLDER, quote: NO_ACT, reads: [OVEN], readBack: COPY_BACK }]) {
    assert.match(await refusal(harness, "visor_chief_act", { task: TASK, ...input }, on), /do not name this act/);
  }
  assert.deepEqual(ran, []);
});
