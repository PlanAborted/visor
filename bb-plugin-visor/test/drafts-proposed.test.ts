// A report names each draft message to a colleague it holds, and the plugin refuses one the task did not propose with
// visor_propose_message, where the user edits and sends it. bb is the SDK's fake host.
import { test } from "node:test";
import assert from "node:assert/strict";
import { unproposedDraft } from "../read/proposed.js";
import { commit } from "./support/repo.js";
import { refusal } from "./support/host.js";
import { TASK, taskOnMain } from "./support/task-on-main.js";

const PROPOSED = "Salut Renee, BAKE-12 est mergé.\nTu peux tester en staging.";
const proposing = (text: string) => ({ outgoing: { body: { text } } }) as never;

test("a draft is taken when it is the message the task proposed, spacing aside, and refused otherwise", () => {
  assert.equal(unproposedDraft(proposing(PROPOSED), []), null);
  assert.equal(unproposedDraft(proposing(PROPOSED), ["Salut Marie,  SHOP-12 est mergé. Tu peux tester en staging. "]), null);
  assert.match(unproposedDraft(proposing(PROPOSED), ["Salut Marie, SHOP-12 est en prod."]) ?? "", /^A draft message this report holds is not the message the task proposed: run draft-copy/);
  assert.match(unproposedDraft({ outgoing: null }, [PROPOSED, "Hi Seb."]) ?? "", /^2 draft messages this report holds are not/);
});

test("a Built report that names a draft the task never proposed is refused before its check, and one with none goes on", async (t) => {
  const { worktree, harness, reported, report, taskNow } = await taskOnMain(t);
  commit(worktree, "PRICES.md", "a price\n");
  assert.match(await refusal(harness, "visor_report_built", reported({ drafts: [PROPOSED] }), { threadId: TASK }), /not the message the task proposed: run draft-copy for it, propose it with visor_propose_message/);
  assert.equal((await taskNow()).checking, null, "the refused report started no check");
  await assert.rejects(harness.callAgentTool("visor_report_built", { ...reported(), drafts: undefined }, { threadId: TASK }), /drafts/);
  assert.equal(await report(), 1);
});
