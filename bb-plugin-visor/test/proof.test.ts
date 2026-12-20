// The task page reads every record through one mapper: a plain line shows as the claim, an old record's log
// sentence moves to the raw detail with no plain line, and a claim's strongest proof is a picture, else a run.
import { test } from "node:test";
import assert from "node:assert/strict";

import { claimOf, stepProofOf } from "../read/proof.js";

const RUN = { kind: "run" as const, command: "curl -s localhost:3000/prices", output: "coffee 2.00" };
const TEST = { kind: "test" as const, command: "npm test", output: "12 pass" };
const PICTURE = { file: "proof/prices.png", caption: "The price list.", before: null, new: true, real: true };

test("a done-when line keeps a plain proof as its claim, and an old log sentence as raw detail", () => {
  const plain = claimOf({ line: 1, met: true, proof: "The page listed each price.", evidence: [TEST, RUN] }, []);
  assert.deepEqual([plain.shown, plain.raw, plain.strongest?.kind, plain.tests.length], ["The page listed each price.", null, "printed", 1]);
  const old = "test/acts.test.ts 8 pass: a traced assign runs read, act, read-back (c16395d9).";
  const logged = claimOf({ line: 2, met: true, proof: old, evidence: [RUN, { kind: "seen", file: PICTURE.file }] }, [PICTURE]);
  assert.deepEqual([logged.shown, logged.raw, logged.strongest?.kind], [null, old, "picture"]);
  const cannot = claimOf({ line: 3, met: true, proof: "Production holds the real cards.", evidence: [{ kind: "cannot", why: "It needs production." }] }, []);
  assert.deepEqual([cannot.strongest, cannot.cannot], [null, ["It needs production."]]);
});

test("a done step keeps a plain proof as what it did, and an old log proof as raw detail", () => {
  assert.deepEqual(stepProofOf({ owner: "claude", proof: "The list reads cheapest first.", detail: "npm test: 12 pass." }), { did: "The list reads cheapest first.", detail: "npm test: 12 pass." });
  const old = "npm test 12 pass, tsc clean (c16395d9).";
  assert.deepEqual(stepProofOf({ owner: "claude", proof: old, detail: null }), { did: null, detail: old });
  assert.deepEqual(stepProofOf({ owner: "claude", proof: null, detail: null }), { did: null, detail: null });
  // The user's own words, kept whole, are what their step did, in any number of sentences.
  const words = 'Done on your words: "ok it works. Ship it."';
  assert.deepEqual(stepProofOf({ owner: "you", proof: words, detail: null }), { did: words, detail: null });
});
