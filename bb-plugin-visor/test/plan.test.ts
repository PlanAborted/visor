// A plan that stays true to the work (plan.ts): once approved, the session
// changes it in place with one line of why, and the steps keep what they did.
// Only a heavy plan, a decision the user did not take, or a settings or policy
// file it newly changes, waits on them, and the chief cannot approve that last
// one. A changed intent stops the building until the user agrees it again.
import { test, type TestContext } from "node:test";
import { seedTask } from "./support/seeds.js";
import assert from "node:assert/strict";
import { builtSchema, c4Schema, erSchema, evidenceSchema, outlineSchema, planArtifactSchema, planSchema, stepSchema, storedTaskSchema, taskSchema, type InPerson, type Plan, type Task } from "../model/index.js";
import { panesOf } from "../read/move.js";
import { reviewAgents } from "../read/tier.js";
import { carriedChoices, planWaits, takenBefore } from "../read/asks.js";
import { doneWhenRefusal, inPersonRefusal, mergeSteps, planShapeRefusal, planViewsRefusal, proofOnUserRefusal, provenRefusal } from "../read/plan.js";
import { provenLines } from "../read/interview.js";
import plugin from "../server.js";
import { BRIEF, DRAWN, GROUNDING, call as answered, workHost } from "./support/host.js";

const planned = (title: string, check = "It works.", afterLanding = false) => ({ title, owner: "claude" as const, inPerson: null as InPerson | null, repo: null, check, serves: [] as number[], afterLanding, oneWay: false, ends: null, files: [] as string[] });
const BODY = {
  intent: "The shop exports its time entries.",
  context: [{ text: "No export exists.", source: "README.md:1" }],
  approach: [{ text: "Add an export command." }],
  steps: [planned("Build the export"), planned("Document the export")],
  risk: { reversible: true, undo: "A revert undoes it.", reach: "The shop repo only." },
  stakes: { approachOpen: false, wideReach: false },  changesData: false, renames: [], realSystems: [],
  ...DRAWN,
};
/** The plan with a step that a revert does not undo. */
const ONE_WAY = { ...BODY, risk: { ...BODY.risk, reversible: false }, steps: [{ ...planned("Build the export"), oneWay: true }, planned("Document the export")] };
const LINK = { plain: "How long can a customer use a shared link?", question: "How long does a link stay valid?", options: [{ label: "Until replaced", effect: "One link." }, { label: "Thirty days", effect: "A new link each month." }] };

test("a plan takes as many steps as the work needs, past twelve", () => {
  const steps = Array.from({ length: 13 }, (_, index) => planned(`Build part ${index + 1}`));
  assert.equal(planSchema.safeParse({ ...BODY, steps }).success, true);
});

test("a revised plan's steps carry the state and proof of the steps of the same title", () => {
  const held = [
    stepSchema.parse({ title: "Build the export", owner: "claude", state: "done", proof: "The test passed." }),
    stepSchema.parse({ title: "Document the export", owner: "claude" }),
  ];
  const { steps, left } = mergeSteps(held, [planned("Build the export", "Both tests pass."), planned("Add an import"), planned("Document the export")]);
  assert.deepEqual(
    steps.map((step) => [step.title, step.state, step.proof, step.check]),
    [
      ["Build the export", "done", "The test passed.", "Both tests pass."],
      ["Add an import", "todo", null, "It works."],
      ["Document the export", "todo", null, "It works."],
    ],
  );
  assert.deepEqual(left, []);
  assert.deepEqual(mergeSteps(held, [planned("Add an import")]).left.map((step) => step.title), ["Build the export", "Document the export"]);
});

test("a revision that changes the options of a decision the user took asks it again", () => {
  const current = planArtifactSchema.parse({ kind: "plan", version: 1, status: "approved", body: { ...BODY, decisions: [LINK] }, choices: [1] });
  const swapped = planSchema.parse({ ...BODY, decisions: [{ ...LINK, options: [LINK.options[1], LINK.options[0]] }] });
  // The user's choice follows its label, not its place.
  assert.equal(planWaits(current, swapped, "medium"), null);
  assert.deepEqual(carriedChoices(current, swapped), [0]);
  const gone = planSchema.parse({ ...BODY, decisions: [{ ...LINK, options: [LINK.options[0], { label: "Seven days", effect: "A new link each week." }] }] });
  assert.match(planWaits(current, gone, "medium") ?? "", /did not take/);
});

test("two planned steps of one title never share one held step's proof", () => {
  const held = [stepSchema.parse({ title: "Build it", owner: "claude", state: "done", proof: "Seen." })];
  const { steps } = mergeSteps(held, [planned("Build it"), planned("Build it")]);
  assert.deepEqual(steps.map((step) => step.state), ["done", "todo"]);
});

test("a step the plan moves after the landing drops its wait, keeps its proof once done, and comes last", () => {
  const held = [
    stepSchema.parse({ title: "Build it", owner: "claude", state: "done", proof: "Seen." }),
    stepSchema.parse({ title: "Try it on bb", owner: "claude", state: "waiting", note: "Waits on this branch landing.", onUser: false, since: 1 }),
  ];
  const { steps } = mergeSteps(held, [planned("Build it", "It works.", true), planned("Try it on bb", "It works.", true)]);
  assert.deepEqual(
    steps.map((step) => [step.title, step.state, step.proof, step.note, step.since, step.afterLanding]),
    [
      ["Build it", "done", "Seen.", null, null, true],
      ["Try it on bb", "todo", null, null, null, true],
    ],
  );
  // A step already after the landing keeps its state across a revision.
  const again = mergeSteps(steps.map((step, index) => (index === 1 ? { ...step, state: "doing" as const } : step)), [planned("Build it"), planned("Try it on bb", "It works.", true)]);
  assert.deepEqual(again.steps.map((step) => [step.state, step.afterLanding]), [["done", false], ["doing", true]]);
  const shape = (steps: ReturnType<typeof planned>[]) => planShapeRefusal({ changesData: false, er: null, steps }, []);
  assert.match(shape([planned("Try it on bb", "It works.", true), planned("Build it")]) ?? "", /Step 2 runs before the landing/);
  assert.equal(shape([planned("Build it"), planned("Try it on bb", "It works.", true)]), null);
});

test("a plan that puts proof on the user is refused, and a user step that needs them in person passes", () => {
  const yours = (title: string, check = "Done.", inPerson: InPerson = "judgement") => ({ ...planned(title, check), owner: "you" as const, inPerson });
  const refused = (step: Plan["steps"][number]) => proofOnUserRefusal([planned("Build it"), step]);
  for (const step of [
    yours("Test on both devices"),
    yours("Go through the flow on your phone"),
    yours("Open the Evaluate tab and look at the screens"),
    yours("Sign off on the page"),
    yours("Ask a colleague to review the page", "Done.", "outside-person"),
    yours("Review the page on your phone"),
    yours("Open the app and make sure the export works"),
    yours("Pay the invoice", "It proves the page works.", "payment"),
    { ...yours("Choose the copy", "Done."), afterLanding: true, check: "You try it on the running bb." },
    planned("Prove the page for one real send", "One message sent on your presses."),
    planned("Ship it", "It ships on your word."),
  ]) assert.match(refused(step) ?? "", /Step 2, ".+", puts proof on the user/, step.title);
  for (const step of [
    yours("Pay the invoice", "Done.", "payment"),
    yours("Sign the form", "Done.", "signature"),
    yours("Have a locksmith check the yard door", "The door locks from inside.", "outside-person"),
    planned("Deploy to dev", "The deploy runs after you press Go."),
    planned("Test the export", "The suite passes."),
  ]) assert.equal(refused(step), null, step.title);
});

test("a user step that is a command or names no in-person reason is refused, and one that needs them in person passes", () => {
  const yours = (title: string, inPerson: InPerson | null = null) => ({ ...planned(title, "Done."), owner: "you" as const, inPerson });
  const refused = (step: Plan["steps"][number]) => inPersonRefusal([planned("Build it"), step]);
  // A write on a real system, a send and a merge are commands, so they are the session's.
  for (const step of [
    yours("Merge the pull request", "judgement"),
    yours("Import last year's recipes", "hands"),
    yours("Press Go on the migration", "judgement"),
    yours("Restart the label printer's service"),
    yours("Open the three pull requests", "judgement"),
    yours("Set the API keys on staging", "judgement"),
    yours("Load the shelf numbers on prod", "judgement"),
    yours("Send the reply in your name", "judgement"),
    yours("Request a larger photo quota for the cake page", "sign-in"),
    yours("Deploy the queue counter"),
    yours("Apply the calendar settings", "sign-in"),
  ]) assert.match(refused(step) ?? "", /Step 2, ".+", is a command, so it is yours.*visor_go/, step.title);
  for (const step of [yours("Pick the loaf for the window"), yours("Choose the copy")]) {
    assert.match(refused(step) ?? "", /Step 2, ".+", is the user's and gives no inPerson/, step.title);
  }
  assert.match(refused({ ...planned("Build it"), inPerson: "hands" }) ?? "", /is yours and gives inPerson/);
  for (const step of [
    yours("Have a locksmith check the yard door", "outside-person"),
    yours("Sign the flour contract", "signature"),
    yours("Hang the queue screen above the counter", "hands"),
    yours("Sign in again on the till", "sign-in"),
    yours("Pay the invoice", "payment"),
    planned("Deploy the queue counter", "Each write ran on a Go card."),
  ]) assert.equal(refused(step), null, step.title);
});

test("a revision waits on the user only for a heavy task or a decision they did not take, and carries the choices they took", () => {
  const current = planArtifactSchema.parse({ kind: "plan", version: 1, status: "approved", body: { ...BODY, decisions: [LINK] }, choices: [1] });
  const next = planSchema.parse({ ...BODY, decisions: [LINK] });
  assert.equal(planWaits(current, next, "medium"), null);
  assert.match(planWaits(current, next, "heavy") ?? "", /heavy/);
  const asking = planSchema.parse({ ...BODY, decisions: [LINK, { ...LINK, question: "Who may open a link?" }] });
  assert.match(planWaits(current, asking, "medium") ?? "", /did not take: Who may open a link\?/);
  assert.deepEqual(carriedChoices(current, asking), [1, 0]);
});

test("a revised plan starts from what the user took, through the versions that waited since, and from nothing where they took nothing", () => {
  const OPEN = { ...LINK, question: "Who may open a link?" };
  const approved = planArtifactSchema.parse({ kind: "plan", version: 1, status: "approved", body: { ...BODY, decisions: [LINK] }, choices: [1] });
  const second = planSchema.parse({ ...BODY, decisions: [OPEN, LINK] });
  assert.deepEqual(takenBefore(approved, second), [null, 1]);
  // The second version waits: its own choices are Claude's, and only what the user took before it goes on.
  const waiting = planArtifactSchema.parse({ kind: "plan", version: 2, status: "waiting", body: second, choices: carriedChoices(approved, second), taken: takenBefore(approved, second) });
  assert.deepEqual(takenBefore(waiting, planSchema.parse({ ...BODY, decisions: [LINK, OPEN] })), [1, null]);
  assert.deepEqual(takenBefore(null, second), [null, null]);
});

test("a plan that newly changes a settings profile or the policy file waits on the user", () => {
  const touching = (...files: string[]) => planSchema.parse({ ...BODY, steps: [{ ...planned("Build the export"), files }] });
  for (const file of ["settings/local.json", "settings/default.json", ".config/bb-layer/profile.json", "layer/policy.json", "home/.claude/bb-policy.json"]) {
    assert.match(planWaits(null, touching("src/a.ts", file), "medium") ?? "", new RegExp(`it changes ${file.replaceAll(".", "\\.")}, which sets how a project lands`), file);
  }
  for (const file of ["src/settings/local.json.ts", "docs/settings/README.md", "profile.json"]) assert.equal(planWaits(null, touching(file), "medium"), null, file);
  // A revision of a plan in force that already changed the file does not wait again; one that adds it does.
  const approved = planArtifactSchema.parse({ kind: "plan", version: 1, status: "approved", body: touching("settings/local.json") });
  assert.equal(planWaits(approved, touching("settings/local.json", "src/a.ts"), "medium"), null);
  assert.match(planWaits(approved, touching("settings/local.json", "layer/policy.json"), "medium") ?? "", /layer\/policy\.json/);
  const proposed = planArtifactSchema.parse({ kind: "plan", version: 1, status: "waiting", body: touching("settings/local.json") });
  assert.match(planWaits(proposed, touching("settings/local.json"), "medium") ?? "", /settings\/local\.json/);
});

// ── In the real plugin ───────────────────────────────────────────────────

const TASK = "thr_task";
/** Send back the waiting plan, as the user does on the Build sheet: set by host(). */
let sendBack: (version: number) => Promise<void> = async () => undefined;

async function host(t: TestContext) {
  const sent: string[] = [];
  /** The stored plan's status at each message to the session, as the session would read it then. */
  const planAtSend: (string | undefined)[] = [];
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId }),
        update: async () => ({}),
        list: async () => [],
        send: async ({ input }: { input: { text: string }[] }) => {
          sent.push(input[0]?.text ?? "");
          planAtSend.push((await bb.storage.kv.get<Task>(`task:${TASK}`))?.plan?.status);
          return {};
        },
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [] },
    } as never,
  });
  await plugin(bb);
  const kv = bb.storage.kv;
  const call = async (tool: string, given: Record<string, unknown>) => {
    const result = await harness.callAgentTool(tool, given, { threadId: TASK });
    return typeof result === "string"
      ? { refused: false, text: result }
      : { refused: (result as { isError?: boolean }).isError === true, text: (result as { content: { text?: string }[] }).content.map((part) => part.text ?? "").join("") };
  };
  /** A set-up call: a refusal fails the test. */
  const setUp = async (tool: string, given: Record<string, unknown>) => void (await answered(harness, tool, given, { threadId: TASK }));
  const task = async () => (await harness.callRpc("task_get", { threadId: TASK } as never)) as Task;
  /** Approve the plan, with the first option of each decision when the test gives no choices. */
  const approve = async (choices?: number[]) => {
    const { plan } = await task();
    await harness.callRpc("plan_decide", { threadId: TASK, version: plan?.version ?? 0, decision: "approve", choices: choices ?? plan?.body.decisions.map(() => 0), note: null } as never);
  };
  sendBack = async (version: number) => {
    await harness.callRpc("plan_decide", { threadId: TASK, version, decision: "send-back", choices: [], note: "Not now." } as never);
  };
  return { call, setUp, task, approve, sent, kv, planAtSend };
}

test("a plan with no decision of the user's proceeds at once, changes in place with why, and the steps keep their proof", async (t) => {
  const { call, task, setUp } = await host(t);
  await setUp("visor_begin", { title: "The task" });
  await setUp("visor_ground", GROUNDING);
  await setUp("visor_brief", BRIEF);
  await setUp("visor_intent", { ask: "Add an export of the time entries", asStated: true });
  assert.match((await call("visor_propose_plan", BODY)).text, /Plan v1 \(light\) proceeds/);
  // The Build sheet says the plugin let it proceed, not that the user approved it.
  assert.deepEqual([(await task()).plan?.status, (await task()).plan?.by], ["approved", "plugin"]);
  await setUp("visor_step", { number: 1, state: "doing" });
  await setUp("visor_step", { number: 1, state: "done", proof: "The export test passed." });

  const plain = await call("visor_propose_plan", { ...BODY, steps: [...BODY.steps, planned("Add an import")] });
  assert.ok(plain.refused, plain.text);
  assert.match(plain.text, /a change to it is a revision/);
  const revised = await call("visor_propose_plan", { ...BODY, steps: [...BODY.steps, planned("Add an import")], revision: "The user asked for an import of the same file." });
  assert.match(revised.text, /Plan v2 applies now/);
  const now = await task();
  assert.deepEqual([now.plan?.version, now.plan?.status, now.plan?.by, now.plan?.revisions.map((each) => each.why)], [2, "approved", "plugin", ["The user asked for an import of the same file."]]);
  assert.deepEqual(now.steps.map((step) => [step.title, step.state, step.proof]), [
    ["Build the export", "done", "The export test passed."],
    ["Document the export", "todo", null],
    ["Add an import", "todo", null],
  ]);
  // A step that started stays in the plan.
  const dropping = await call("visor_propose_plan", { ...BODY, steps: [planned("Add an import")], revision: "Only the import is left." });
  assert.ok(dropping.refused, dropping.text);
  assert.match(dropping.text, /"Build the export" is done/);
});

test("a revision that adds a step names the report it withdrew, to write again", async (t) => {
  const { call, task, setUp, kv } = await host(t);
  await setUp("visor_begin", { title: "The task" });
  await setUp("visor_ground", GROUNDING);
  await setUp("visor_brief", BRIEF);
  await setUp("visor_intent", { ask: "Add an export of the time entries", asStated: true });
  await setUp("visor_propose_plan", BODY);
  const before = await task();
  const reported = { ...before, steps: before.steps.map((step) => ({ ...step, state: "done", proof: "Seen." })), built: { ...seedTask("built").built!, status: "waiting" } };
  await kv.set(`task:${TASK}`, reported);
  const revised = await call("visor_propose_plan", { ...BODY, steps: [...BODY.steps, planned("Add an import")], revision: "An import of the same file." });
  assert.match(revised.text, /Plan v2 applies now.*Built report v\d+, to report again with visor_report_built/s);
  assert.equal((await task()).built?.status, "withdrawn");
});

test("a change task's plan in force asks for the brief once, by the tool's answer or by the approval", async (t) => {
  const light = await host(t);
  await light.setUp("visor_begin", { title: "The task" });
  await light.setUp("visor_ground", GROUNDING);
  await light.setUp("visor_brief", BRIEF);
  await light.setUp("visor_intent", { ask: "Add an export of the time entries", asStated: true });
  const proceeds = await light.call("visor_propose_plan", BODY);
  assert.match(proceeds.text, /Plan v1 \(light\) proceeds.*visor_carry_over.*end your turn/s);
  assert.doesNotMatch(proceeds.text, /Start the first step/);
  assert.equal(await light.kv.get(`reset:${TASK}`), "asked");
  // A revision asks nothing: the build had its reset.
  await light.kv.set(`reset:${TASK}`, "");
  const revised = await light.call("visor_propose_plan", { ...BODY, steps: [...BODY.steps, planned("Add an import")], revision: "An import of the same file." });
  assert.match(revised.text, /Plan v2 applies now/);
  assert.equal(await light.kv.get(`reset:${TASK}`), "");

  const heavy = await host(t);
  await heavy.setUp("visor_begin", { title: "The task" });
  await heavy.setUp("visor_ground", GROUNDING);
  await heavy.setUp("visor_brief", BRIEF);
  await heavy.setUp("visor_intent", { ask: "Move the prices to a new table", asStated: true });
  const body = { ...ONE_WAY, doubts: [{ claim: "The table holds every price.", holds: true, reason: "The import reads all rows." }] };
  await heavy.setUp("visor_propose_plan", body);
  assert.equal(await heavy.kv.get(`reset:${TASK}`), undefined);
  await heavy.approve();
  assert.equal(await heavy.kv.get(`reset:${TASK}`), "asked");
  const approval = heavy.sent.find((text) => text.includes("Plan v1 is approved.")) ?? "";
  assert.match(approval, /visor_carry_over/);
  assert.doesNotMatch(approval, /Start with the first step that is not done/);
  // An approved revision asks nothing either.
  await heavy.kv.set(`reset:${TASK}`, "");
  await heavy.setUp("visor_propose_plan", { ...body, steps: [...body.steps, planned("Add an import")], revision: "An import of the same file." });
  await heavy.approve();
  assert.equal(await heavy.kv.get(`reset:${TASK}`), "");
  assert.match(heavy.sent.find((text) => text.includes("Plan v2 is approved.")) ?? "", /Start with the first step that is not done/);
});

test("a named plan in the user's own projects sizes quick: no reset, one review agent", async (t) => {
  const { call, kv, setUp } = await host(t);
  await setUp("visor_begin", { title: "Plain sidebar keys" });
  await setUp("visor_ground", GROUNDING);
  await setUp("visor_brief", BRIEF);
  await setUp("visor_intent", { ask: "Make the ticket key in the thread list plain text", asStated: true });
  const quick = { ...BODY, context: [], approach: [], steps: [planned("Make the key plain text")], stakes: { ...BODY.stakes, named: true } };
  const proceeds = await call("visor_propose_plan", quick);
  assert.match(proceeds.text, /Plan v1 \(quick\) proceeds.*Start the first step/s);
  assert.equal(await kv.get(`reset:${TASK}`), undefined);
  const held = taskSchema.parse(await kv.get(`task:${TASK}`));
  assert.equal(held.tier?.level, "quick");
  assert.deepEqual(panesOf(held), ["intent", "plan"]);
  assert.deepEqual(reviewAgents(held.tier?.level ?? "light", { visible: true, work: held.work }), ["verification-skeptic"]);
});

test("a named plan that holds a decision of the user's is not quick", async (t) => {
  const { call, kv, setUp } = await host(t);
  await setUp("visor_begin", { title: "Share a link" });
  await setUp("visor_ground", GROUNDING);
  await setUp("visor_brief", BRIEF);
  await setUp("visor_intent", { ask: "Share a link to the export", asStated: true });
  await call("visor_propose_plan", { ...BODY, stakes: { ...BODY.stakes, named: true }, decisions: [LINK] });
  assert.equal(taskSchema.parse(await kv.get(`task:${TASK}`)).tier?.level, "light");
});

test("an answer task's plan asks for no brief", async (t) => {
  const { call, kv, setUp } = await host(t);
  await setUp("visor_begin", { title: "Export contents", kind: "answer" });
  await setUp("visor_ground", GROUNDING);
  await setUp("visor_brief", BRIEF);
  await setUp("visor_intent", { ask: "What does the export hold?", asStated: true });
  assert.match((await call("visor_propose_plan", BODY)).text, /Start the first step/);
  assert.equal(await kv.get(`reset:${TASK}`), undefined);
});

test("the plan tool refuses a deploy step handed to the user, and takes it as the session's", async (t) => {
  const { call, setUp } = await host(t);
  await setUp("visor_begin", { title: "The task" });
  await setUp("visor_ground", GROUNDING);
  await setUp("visor_brief", BRIEF);
  await setUp("visor_intent", { ask: "Add an export of the time entries", asStated: true });
  const deploy = { ...planned("Deploy the queue counter"), owner: "you", inPerson: "judgement" };
  const handed = await call("visor_propose_plan", { ...BODY, steps: [...BODY.steps, deploy] });
  assert.ok(handed.refused, handed.text);
  assert.match(handed.text, /is a command, so it is yours.*visor_go/);
  assert.equal((await call("visor_propose_plan", { ...BODY, steps: [...BODY.steps, { ...deploy, owner: "claude", inPerson: null }] })).refused, false);
});

test("a revision with a decision the user did not take waits for them, and their approval keeps what the steps did", async (t) => {
  const { call, task, approve, setUp } = await host(t);
  await setUp("visor_begin", { title: "The task" });
  await setUp("visor_ground", GROUNDING);
  await setUp("visor_brief", BRIEF);
  await setUp("visor_intent", { ask: "Share the price list by link", asStated: true });
  await setUp("visor_propose_plan", BODY);
  await setUp("visor_step", { number: 1, state: "doing" });
  await setUp("visor_step", { number: 1, state: "done", proof: "The page builds." });
  // A decision of the user's says itself in plain words, as every question does.
  const { plain: _plain, ...technical } = LINK;
  await assert.rejects(call("visor_propose_plan", { ...BODY, decisions: [technical], revision: "A link needs a lifetime." }), /decisions\.0\.plain/);
  const asking = await call("visor_propose_plan", { ...BODY, decisions: [LINK], revision: "A link needs a lifetime." });
  assert.match(asking.text, /waiting for the decision of the user, or of the chief under Automatic/);
  assert.equal((await task()).plan?.status, "waiting");
  await approve();
  const after = await task();
  assert.deepEqual([after.plan?.status, after.plan?.by, after.steps[0]?.state, after.steps[0]?.proof], ["approved", "user", "done", "The page builds."]);
  // A revision that then applies at once is no longer the one the user approved.
  await setUp("visor_propose_plan", { ...BODY, decisions: [LINK], steps: [...BODY.steps, planned("Add an import")], revision: "An import of the same file." });
  assert.deepEqual([(await task()).plan?.status, (await task()).plan?.by], ["approved", "plugin"]);
});

test("a revision sent back and proposed again never drops a step that started, and keeps the revisions", async (t) => {
  const { call, task, setUp } = await host(t);
  await setUp("visor_begin", { title: "The task" });
  await setUp("visor_ground", GROUNDING);
  await setUp("visor_brief", BRIEF);
  await setUp("visor_intent", { ask: "Share the price list by link", asStated: true });
  await setUp("visor_propose_plan", BODY);
  await setUp("visor_step", { number: 1, state: "doing" });
  await setUp("visor_step", { number: 1, state: "done", proof: "The page builds." });
  await setUp("visor_propose_plan", { ...BODY, decisions: [LINK], revision: "A link needs a lifetime." });
  const { plan } = await task();
  await sendBack(plan?.version ?? 0);
  const dropping = await call("visor_propose_plan", { ...BODY, steps: [planned("Add the link")] });
  assert.ok(dropping.refused, dropping.text);
  assert.match(dropping.text, /"Build the export" is done/);
  const again = await call("visor_propose_plan", { ...BODY, decisions: [LINK] });
  assert.match(again.text, /waiting for the decision of the user, or of the chief under Automatic/);
  assert.deepEqual((await task()).plan?.revisions.map((each) => each.why), ["A link needs a lifetime."]);
});

test("a heavy plan waits for the approval of the user, or of the chief under Automatic", async (t) => {
  const { call, task, setUp } = await host(t);
  await setUp("visor_begin", { title: "The task" });
  await setUp("visor_ground", GROUNDING);
  await setUp("visor_brief", BRIEF);
  await setUp("visor_intent", { ask: "Move the prices to a new table", asStated: true });
  const heavy = { ...ONE_WAY, doubts: [{ claim: "The table holds every price.", holds: true, reason: "The import reads all rows." }] };
  assert.match((await call("visor_propose_plan", heavy)).text, /waiting for the decision of the user, or of the chief under Automatic/);
  assert.equal((await task()).plan?.status, "waiting");
});

test("a plan that a revert does not undo names the step to blame, and no other plan does", async (t) => {
  const { call, task, setUp } = await host(t);
  await setUp("visor_begin", { title: "The task" });
  await setUp("visor_ground", GROUNDING);
  await setUp("visor_brief", BRIEF);
  await setUp("visor_intent", { ask: "Move the prices to a new table", asStated: true });
  const doubts = [{ claim: "The table holds every price.", holds: true, reason: "The import reads all rows." }];
  const unnamed = await call("visor_propose_plan", { ...ONE_WAY, steps: BODY.steps, doubts });
  assert.ok(unnamed.refused, unnamed.text);
  assert.match(unnamed.text, /no step says so: set oneWay true/);
  const claimed = await call("visor_propose_plan", { ...BODY, steps: ONE_WAY.steps });
  assert.ok(claimed.refused, claimed.text);
  assert.match(claimed.text, /Step 1 is marked oneWay/);
  await setUp("visor_propose_plan", { ...ONE_WAY, doubts, purpose: "move the prices" });
  const { plan } = await task();
  assert.deepEqual([plan?.body.purpose, plan?.body.steps.map((step) => step.oneWay)], ["move the prices", [true, false]]);
});

test("a plan with a choice nobody made is not approved, and still waits", async (t) => {
  const { call, task, setUp, approve } = await host(t);
  await setUp("visor_begin", { title: "The task" });
  await setUp("visor_ground", GROUNDING);
  await setUp("visor_brief", BRIEF);
  await setUp("visor_intent", { ask: "Share the export by a link", asStated: true });
  await call("visor_propose_plan", { ...BODY, decisions: [LINK] });
  await assert.rejects(approve([]), /How long does a link stay valid\?/);
  assert.equal((await task()).plan?.status, "waiting");
  await approve([1]);
  assert.deepEqual([(await task()).plan?.status, (await task()).plan?.choices], ["approved", [1]]);
});

test("a plan stored before a step could be one-way still reads", () => {
  const { stakes: _stakes, ...stored } = BODY;
  const read = planSchema.parse({ ...stored, risk: { ...BODY.risk, reversible: false } });
  assert.deepEqual([read.purpose, read.steps.some((step) => step.oneWay)], [null, false]);
});

test("a plan decision is written before the session hears of it, approved or sent back", async (t) => {
  const heavy = { ...ONE_WAY, doubts: [{ claim: "The table holds every price.", holds: true, reason: "The import reads all rows." }] };
  for (const decide of ["approve", "send-back"] as const) {
    const { call, task, setUp, approve, planAtSend } = await host(t);
    await setUp("visor_begin", { title: "The task" });
    await setUp("visor_ground", GROUNDING);
    await setUp("visor_brief", BRIEF);
    await setUp("visor_intent", { ask: "Move the prices to a new table", asStated: true });
    await call("visor_propose_plan", heavy);
    planAtSend.length = 0;
    if (decide === "approve") await approve();
    else await sendBack((await task()).plan?.version ?? 0);
    assert.deepEqual(planAtSend, [decide === "approve" ? "approved" : "sent-back"], decide);
  }
});

test("repeated steps ask for a design while they are ahead, and never once they started", async (t) => {
  const { call, setUp } = await host(t);
  await setUp("visor_begin", { title: "The task" });
  await setUp("visor_ground", GROUNDING);
  await setUp("visor_brief", BRIEF);
  await setUp("visor_intent", { ask: "Fix the ovens", asStated: true });
  const fixes = (count: number) => ({ ...BODY, steps: ["door", "fan", "lamp", "timer"].slice(0, count).map((name) => planned(`Fix the ${name}`)) });
  assert.match((await call("visor_propose_plan", fixes(4))).text, /repeats "fix" in 4 steps or more/);
  await setUp("visor_propose_plan", fixes(3));
  await setUp("visor_step", { number: 1, state: "doing" });
  assert.match((await call("visor_propose_plan", { ...fixes(4), revision: "The timer fails too." })).text, /Plan v2 applies now/);
});

test("steps sized again keep what the steps of the same title did, and never drop one that started", async (t) => {
  const { call, task, setUp } = await host(t);
  await setUp("visor_begin", { title: "The task" });
  await setUp("visor_ground", GROUNDING);
  await setUp("visor_brief", BRIEF);
  await setUp("visor_intent", { ask: "Fix the typo", asStated: true });
  const light = { intent: "The typo is gone.", steps: [planned("Fix the typo")], changesData: false, renames: [], realSystems: [], risk: { reversible: true, undo: "A revert undoes it.", reach: "One page." }, stakes: { approachOpen: false, wideReach: false }, ...DRAWN };
  await setUp("visor_propose_plan", light);
  await setUp("visor_step", { number: 1, state: "doing" });
  await setUp("visor_step", { number: 1, state: "done", proof: "grep finds none." });
  const dropping = await call("visor_propose_plan", { ...light, steps: [planned("Fix the other typo")], revision: "The steps are sized again." });
  assert.ok(dropping.refused, dropping.text);
  assert.match(dropping.text, /"Fix the typo" is done/);
  assert.equal((await call("visor_propose_plan", { ...light, revision: "The steps are sized again." })).refused, false);
  assert.deepEqual((await task()).steps.map((step) => [step.state, step.proof]), [["done", "grep finds none."]]);
});

test("a changed intent stops the building until the user agrees it again", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const { call, setUp } = await host(t);
  await setUp("visor_begin", { title: "Add the export" });
  await setUp("visor_ground", GROUNDING);
  await setUp("visor_brief", BRIEF);
  await setUp("visor_intent", { ask: "Add an export", asStated: true });
  await setUp("visor_propose_plan", { intent: "The shop exports its entries.", steps: [planned("Build the export")], changesData: false, renames: [], realSystems: [], risk: { reversible: true, undo: "A revert undoes it.", reach: "One page." }, stakes: { approachOpen: false, wideReach: false }, ...DRAWN });
  // A steer asks for more than the ask: the session maps it, and the building waits on the user.
  t.mock.timers.tick(1000);
  await setUp("visor_intent", { ask: "Add an export and an import", branches: [{ id: "import", title: "The import", plain: "Does the import take the export's file?", question: "Does the import read the same file?", why: "It decides the format.", changes: [{ answer: "Yes", effect: "Staff move entries with one file." }, { answer: "No", effect: "Staff keep two files." }], take: "Yes, the same CSV.", rests: ["today"] }] });
  const step = await call("visor_step", { number: 1, state: "doing" });
  assert.ok(step.refused, step.text);
  assert.match(step.text, /The intent changed and is not agreed again/);
});

const DONE = ["A file downloads from the month view.", "The accountant opens it in a spreadsheet."];
const serving = (title: string, serves: number[]) => ({ ...planned(title), serves });

test("a plan that changes stored data carries an ER diagram of the change", () => {
  const steps = [serving("Add the table", [])];
  assert.match(planShapeRefusal({ changesData: true, er: null, steps }, []) ?? "", /give er/);
  const er = erSchema.parse({ entities: [{ name: "share_links", change: "added", fields: [{ name: "token", type: "text", key: "pk", change: "added" }] }] });
  assert.equal(planShapeRefusal({ changesData: true, er, steps }, []), null);
  // An ER diagram that marks nothing the work changes, or relates a table it lacks, is refused by its shape.
  assert.equal(erSchema.safeParse({ entities: [{ name: "prices", change: "untouched" }] }).success, false);
  assert.equal(erSchema.safeParse({ entities: [{ name: "links", change: "added" }], relations: [{ from: "prices", to: "links", many: "many", label: "shared by" }] }).success, false);
  assert.equal(planShapeRefusal({ changesData: false, er: null, steps }, []), null);
});

test("an outline names only its own units, and marks what the work changes", () => {
  const units = [
    { id: "share", name: "ShareService", kind: "service", domain: "lists", change: "added", members: [{ name: "share(listId): Link", change: "added" }] },
    { id: "repo", name: "LinkRepository", kind: "repository", change: "untouched" },
  ];
  const outline = outlineSchema.parse({ units, calls: [{ from: "share", to: "repo", label: "saves the link", change: "added" }], events: [{ name: "ListShared", from: "share", change: "added" }] });
  assert.equal(outline.units[1]?.domain, null);
  assert.deepEqual(outline.events[0]?.to, []);
  // A call or an event that names a unit the outline lacks, two units with one id, or an outline that changes nothing.
  assert.equal(outlineSchema.safeParse({ units, calls: [{ from: "share", to: "mailer", label: "mails it" }] }).success, false);
  assert.equal(outlineSchema.safeParse({ units, events: [{ name: "ListShared", from: "share", to: ["mailer"], change: "added" }] }).success, false);
  assert.equal(outlineSchema.safeParse({ units: [...units, { id: "repo", name: "Other", kind: "repository", change: "added" }] }).success, false);
  assert.equal(outlineSchema.safeParse({ units: [{ id: "repo", name: "LinkRepository", kind: "repository", change: "untouched" }] }).success, false);
  // Two events whose names differ only in punctuation would draw as one box.
  const twin = (name: string) => ({ name, from: "share", change: "added" });
  assert.equal(outlineSchema.safeParse({ units, events: [twin("list.shared"), twin("list_shared")] }).success, false);
});

test("once the intent is agreed, every step serves a done-when line, and every line is served", () => {
  const shape = (steps: ReturnType<typeof serving>[]) => planShapeRefusal({ changesData: false, er: null, steps }, DONE);
  assert.match(shape([serving("Build it", [1]), serving("Write the docs", [])]) ?? "", /Step 2 names no done-when line/);
  assert.match(shape([serving("Build it", [1, 3])]) ?? "", /serves line 3, and the intent has 2/);
  assert.match(shape([serving("Build it", [1])]) ?? "", /No step serves done-when line 2/);
  assert.equal(shape([serving("Build it", [1]), serving("Try it", [1, 2])]), null);
});

test("a Built report answers every done-when line once, and names only its own pictures", () => {
  const report = (doneWhen: unknown[], media: unknown[] = []) =>
    builtSchema.parse({ outcome: "It exports.", changes: [{ text: "An export." }], tryIt: ["Export a month."], visible: false, doneWhen, media });
  const met = (line: number, file: string | null = null) => ({ line, met: true, proof: "The export ran.", evidence: [file ? { kind: "seen", file } : RUN] });
  assert.match(doneWhenRefusal(report([met(1)]), DONE) ?? "", /line 2 once/);
  assert.match(doneWhenRefusal(report([met(1), met(1), met(2)]), DONE) ?? "", /line 1 once/);
  assert.match(doneWhenRefusal(report([met(1), met(2), met(3)]), DONE) ?? "", /answers line 3/);
  assert.match(provenRefusal(report([met(1, "proof/a.png"), met(2)])) ?? "", /not in media/);
  const whole = report([met(1, "proof/a.png"), { line: 2, met: false, proof: "No spreadsheet was tried." }], [{ file: "proof/a.png", caption: "The download." }]);
  assert.equal(doneWhenRefusal(whole, DONE) ?? provenRefusal(whole), null);
  // A task with no agreed done-when lines asks for none here: the intent stands as its one line (provenLines).
  assert.equal(doneWhenRefusal(report([]), []), null);
});

const RUN = { kind: "run", command: "curl -s localhost:3000/stores", output: "[{\"id\":1,\"name\":\"Corner\"}]" };
const TEST = { kind: "test", command: "bundle exec rspec spec/stores_spec.rb", output: "12 examples, 0 failures" };

test("a met done-when line rests on the real thing run, seen, or why it cannot run locally; a test alone proves nothing", () => {
  const report = (evidence: unknown[], met = true, media: unknown[] = []) =>
    builtSchema.parse({ outcome: "It lists stores.", changes: [{ text: "A store list." }], visible: false, doneWhen: [{ line: 1, met, proof: "The list came back.", evidence }], media });
  // The specs passed, and nothing ran the real path: refused, and the refusal names what counts.
  assert.match(provenRefusal(report([TEST])) ?? "", /line 1 is met on a test alone.*command with its output.*picture in media.*cannot run locally/);
  assert.match(provenRefusal(report([])) ?? "", /line 1 is met on no evidence/);
  // Each live kind stands alone, or beside a test.
  assert.equal(provenRefusal(report([RUN])), null);
  assert.equal(provenRefusal(report([TEST, RUN])), null);
  assert.equal(provenRefusal(report([{ kind: "seen", file: "proof/list.png" }], true, [{ file: "proof/list.png", caption: "The list." }])), null);
  assert.equal(provenRefusal(report([{ kind: "cannot", why: "The partner's sandbox is reachable only from staging." }])), null);
  // A check that needs only the user at the Mac is proposed as a Go, never reported as cannot.
  assert.match(provenRefusal(report([{ kind: "cannot", why: "It needs varlock, which asks for Touch ID." }])) ?? "", /line 1 gives "cannot".*visor_go/);
  assert.match(provenRefusal(report([{ kind: "cannot", why: "The script runs under sudo." }])) ?? "", /visor_go/);
  assert.equal(provenRefusal(report([{ kind: "cannot", why: "The partner sandbox needs a password only the partner holds." }])), null);
  // A line not met says why in its proof, and needs no evidence.
  assert.equal(provenRefusal(report([], false)), null);
  // A run says what it printed, and a reason is one line.
  assert.equal(evidenceSchema.safeParse({ kind: "run", command: "npm start", output: "" }).success, false);
  assert.equal(evidenceSchema.safeParse({ kind: "cannot", why: "" }).success, false);
});

test("an as-stated task's report proves its intent as its one line", () => {
  assert.deepEqual(provenLines({ interview: null, intent: "The shop exports its time entries." }), ["The shop exports its time entries."]);
  assert.deepEqual(provenLines({ interview: null, intent: null }), []);
  assert.deepEqual(provenLines(null), []);
});

test("a stored report whose done-when line named its picture as file reads back with that picture as seen evidence", () => {
  const body = { outcome: "It exports.", changes: [{ text: "An export." }], visible: true, media: [{ file: "proof/a.png", caption: "The download." }] };
  const stored = storedTaskSchema.parse({
    built: { kind: "built", version: 1, status: "waiting", body: { ...body, doneWhen: [{ line: 1, met: true, proof: "Seen.", file: "proof/a.png" }, { line: 2, met: false, proof: "Not tried.", file: null }] } },
  });
  assert.deepEqual(stored.built?.body.doneWhen.map((answer) => answer.evidence), [[{ kind: "seen", file: "proof/a.png" }], []]);
});

test("a C4 diagram's links name its own elements, and it marks what the work changes", () => {
  const element = (id: string, change = "untouched") => ({ id, name: id, kind: "container", does: "Serves pages.", change });
  const diagram = (elements: unknown[], links: unknown[] = []) => c4Schema.safeParse({ level: "container", scope: "price list", elements, links });
  assert.equal(diagram([element("web", "added"), element("api")], [{ from: "web", to: "api", label: "reads prices" }]).success, true);
  assert.equal(diagram([element("web", "added"), element("api")], [{ from: "web", to: "db", label: "reads" }]).success, false);
  assert.equal(diagram([element("web"), element("api")]).success, false);
  assert.equal(diagram([element("web", "added"), element("web")]).success, false);
});

test("a light plan draws its C4 view, a medium or heavy one every view its report will, and a quick one none", () => {
  const element = (id: string, change = "untouched") => ({ id, name: id, kind: "component", does: "Exports.", change });
  const c4 = c4Schema.parse({ level: "component", scope: "export", elements: [element("cli", "added"), element("store")], links: [{ from: "cli", to: "store", label: "reads" }] });
  const none = { structure: [], outline: null, flow: null };
  assert.equal(planViewsRefusal(none, "quick"), null);
  assert.match(planViewsRefusal(none, "light") ?? "", /draws no C4 view/);
  // A light plan needs its C4 view alone; a medium one also the outline of a changed component.
  assert.equal(planViewsRefusal({ ...none, structure: [c4] }, "light"), null);
  assert.match(planViewsRefusal({ ...none, structure: [c4] }, "medium") ?? "", /marks the component cli changed: give outline/);
  assert.match(planViewsRefusal({ ...none, structure: [c4] }, "heavy") ?? "", /give outline/);
  const outline = outlineSchema.parse({ units: [{ id: "cli", name: "ExportCommand", kind: "command", change: "added" }] });
  assert.equal(planViewsRefusal({ ...none, structure: [c4], outline }, "medium"), null);
});

test("a plan above light gives its context and approach, a light one need not", async (t) => {
  const { call, setUp } = await host(t);
  await setUp("visor_begin", { title: "The task" });
  await setUp("visor_ground", GROUNDING);
  await setUp("visor_brief", BRIEF);
  await setUp("visor_intent", { ask: "Export the entries", asStated: true });
  const bare = { ...BODY, context: [], approach: [] };
  const medium = await call("visor_propose_plan", { ...bare, steps: [{ ...planned("Build the export"), repo: "shop" }, { ...planned("Read it in the app"), repo: "app" }] });
  assert.ok(medium.refused, medium.text);
  assert.match(medium.text, /Give its context and its approach/);
  const undrawn = await call("visor_propose_plan", { ...bare, structure: [] });
  assert.ok(undrawn.refused, undrawn.text);
  assert.match(undrawn.text, /draws no C4 view/);
  assert.equal((await call("visor_propose_plan", bare)).refused, false);
});

test("a plan the store would not read back is refused, and nothing is written", async (t) => {
  const { call, task, setUp } = await host(t);
  await setUp("visor_begin", { title: "The task" });
  await setUp("visor_ground", GROUNDING);
  await setUp("visor_brief", BRIEF);
  await setUp("visor_intent", { ask: "Add an export of the time entries", asStated: true });
  // A table name with a dot gives the derived state diagram a field the schema cannot read as table.field.
  const er = { entities: [{ name: "public.entries", change: "changed", fields: [{ name: "state", type: "text", change: "changed", values: ["open", "closed"] }] }] };
  await assert.rejects(call("visor_propose_plan", { ...BODY, changesData: true, er }), /Nothing was written: .*plan\.body\.states\.0\.field/);
  assert.equal((await task()).plan, null);
});

test("a plan names each real-system change with the step that proposes it for the user's Go, or why none does", async (t) => {
  const { call, task, setUp } = await host(t);
  await setUp("visor_begin", { title: "The task" });
  await setUp("visor_ground", GROUNDING);
  await setUp("visor_brief", BRIEF);
  await setUp("visor_intent", { ask: "Add an export of the time entries", asStated: true });
  const budget = { system: "BakeBooks", change: "The flour budget is 40." };
  const transfer = { system: "FlourBank", change: "Automatic orders start in May." };
  const neither = await call("visor_propose_plan", { ...BODY, realSystems: [budget] });
  assert.ok(neither.refused, neither.text);
  assert.match(neither.text, /realSystems "BakeBooks: The flour budget is 40\." names no step and no why/);
  const past = await call("visor_propose_plan", { ...BODY, realSystems: [{ ...transfer, step: 3 }] });
  assert.ok(past.refused, past.text);
  assert.match(past.text, /names step 3, and the plan has 2 steps/);
  assert.equal((await task()).plan, null);
  // A plan proposed with no word on real systems is refused: the field is the session's to fill, even empty.
  const { realSystems: _left, ...silent } = { ...BODY, realSystems: [] };
  await assert.rejects(call("visor_propose_plan", silent), /realSystems/);
  const named = await call("visor_propose_plan", { ...BODY, realSystems: [{ ...budget, step: 2 }, { ...transfer, why: "The user sets it up in the supplier's app." }] });
  assert.match(named.text, /Plan v1 \(light\) proceeds/);
  assert.deepEqual((await task()).plan?.body.realSystems.map((real) => [real.system, real.step, real.why]), [["BakeBooks", 2, null], ["FlourBank", null, "The user sets it up in the supplier's app."]]);
});
