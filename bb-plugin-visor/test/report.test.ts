// A report's sheet: its heading and its picture, then what is not met, what nobody checked and what was checked, and the gap in the question.
import { test } from "node:test";
import assert from "node:assert/strict";

import { builtArtifactSchema } from "../model/index.js";
import { acceptLabel } from "../read/presses.js";
import { acceptFollows, leadPicture, reportCounts, reportQuestion, reportRows, reportTitle, uncitedPictures } from "../read/report.js";

const DONE = ["A taken slot is refused.", "The form offers the next slot.", "The calendar draws both days.", "It works on the live shop."];
const RUN = { kind: "run", command: "curl localhost:3000", output: "409" };
const SEEN = { kind: "seen", file: "clash.png" };
const CANNOT = { kind: "cannot", why: "It needs the live shop." };
const line = (number: number, met: boolean, evidence: unknown[] = [RUN]) => ({ line: number, met, proof: `Proof ${number}.`, evidence });
const reportOf = (body: Record<string, unknown>, ran: unknown[] = []) =>
  builtArtifactSchema.parse({ kind: "built", version: 1, status: "waiting", ran, body: { outcome: "Bookings no longer clash.", visible: false, ...body } });
const ran = (command: string, exit: number) => ({ repo: "kit", command, commit: "4be91c2", exit, output: "", at: 1 });
const said = (rows: ReturnType<typeof reportRows>) => rows.map((row) => `${row.state}: ${row.text}`);

test("a report's rows come not met, then not checked, then checked, whatever order the report gave them", () => {
  const rows = reportRows(reportOf({ doneWhen: [line(1, true), line(4, true, [CANNOT]), line(2, true, [{ kind: "test", command: "npm test", output: "ok" }]), line(3, false)], unverified: ["The notice in Safari."], notDone: ["Turn the flag on."] }), DONE);
  assert.deepEqual(said(rows), [
    `unmet: ${DONE[2]}`,
    `unchecked: ${DONE[3]}`,
    // A test alone shows nobody the work.
    `unchecked: ${DONE[1]}`,
    "unchecked: The notice in Safari.",
    "unchecked: Turn the flag on.",
    `seen: ${DONE[0]}`,
  ]);
  assert.equal(reportQuestion(rows, "the clash fix"), "Accept the clash fix with 1 of 4 requirements not met?");
  assert.equal(reportCounts(rows), "4 requirements: 1 checked, 1 not met, 2 not checked. 1 more thing was not checked. 1 change to a real system was not made.");
});

test("a check that failed stands with what is not met, one crunch mode skipped with what is not checked, and one that passed or that no project names nowhere", () => {
  const doneWhen = [line(1, true)];
  const failed = reportRows(reportOf({ doneWhen, checks: [{ command: "npm run lint", passed: false, saw: "2 errors." }] }, [ran("npm run check", 1)]), DONE);
  assert.deepEqual(said(failed), ["unmet: The project's check passes", "unmet: npm run lint", `seen: ${DONE[0]}`]);
  assert.equal(reportQuestion(failed, "the clash fix"), "Accept the clash fix with a failed check?");
  assert.equal(reportCounts(failed), "1 requirement: 1 checked. 2 checks failed.");
  assert.deepEqual(said(reportRows(reportOf({ doneWhen }, [ran("crunch", 0)]), DONE)), ["unchecked: The project's check", `seen: ${DONE[0]}`]);
  const none = reportRows(reportOf({ doneWhen }, [ran("none", 0)]), DONE);
  assert.deepEqual([said(none), reportCounts(none)], [[`seen: ${DONE[0]}`], "1 requirement: 1 checked."]);
  const passed = reportRows(reportOf({ doneWhen }, [ran("npm run check", 0)]), DONE);
  assert.deepEqual(said(passed), [`seen: ${DONE[0]}`]);
  assert.equal(reportQuestion(passed, "the clash fix"), "Accept the clash fix?");
  // Of several repos, the row names the one whose check failed.
  assert.deepEqual(said(reportRows(reportOf({ doneWhen }, [ran("npm run check", 0), { ...ran("make", 2), repo: "shop" }]), DONE)), ["unmet: The project's check of shop passes", `seen: ${DONE[0]}`]);
  assert.equal(reportCounts(reportRows(reportOf({}), [])), "No requirement was agreed, so none was checked.");
});

test("each picture shows once, under the first row drawn that cites it, and one no row cites after them", () => {
  const media = [{ file: "clash.png", caption: "The clash." }, { file: "extra.png", caption: "The form." }];
  const body = { media, doneWhen: [line(1, true, [SEEN]), line(2, true, [SEEN]), line(3, false, [SEEN])] };
  const report = reportOf(body);
  assert.deepEqual(reportRows(report, DONE).map((row) => (row.kind === "requirement" ? row.pictures.map((item) => item.file) : [])), [["clash.png"], [], []]);
  assert.deepEqual(uncitedPictures(report.body).map((item) => item.file), ["extra.png"]);
});

test("a change on a screen shows its picture of a real record with the result, and not again among the others", () => {
  const media = [{ file: "sample.png", caption: "A sample." }, { file: "real.png", caption: "The live page.", real: true }];
  assert.equal(leadPicture(reportOf({ visible: true, media }).body)?.file, "real.png");
  assert.equal(leadPicture(reportOf({ visible: true, media: media.slice(0, 1) }).body)?.file, "sample.png");
  assert.equal(leadPicture(reportOf({ media }).body), null);
  // A picture of a fault stays on the requirement that is not met.
  const fault = [line(1, false, [{ kind: "seen", file: "real.png" }])];
  assert.equal(leadPicture(reportOf({ visible: true, media, doneWhen: fault }).body)?.file, "sample.png");
  assert.equal(leadPicture(reportOf({ visible: true, media: media.slice(1), doneWhen: fault }).body), null);
  assert.deepEqual(uncitedPictures(reportOf({ visible: true, media }).body).map((item) => item.file), ["sample.png"]);
});

test("a report is headed by what was found or built, and by its count where the outcome is a log", () => {
  const doneWhen = [line(1, true), line(2, false)];
  assert.equal(reportTitle(reportOf({ doneWhen }), DONE), "Bookings no longer clash.");
  assert.equal(reportTitle(reportOf({ doneWhen, outcome: "Fixed in 4be91c2. Tests pass." }), DONE), "1 of 2 requirements met");
});

test("the Accept press names the gap it accepts or the merge it starts, and what follows it says how the work goes on", () => {
  assert.deepEqual([acceptLabel("main", 1), acceptLabel("main", 0), acceptLabel("pull-request", 0), acceptLabel(null, 0)], ["Accept with 1 not met", "Accept and merge into main", "Accept", "Accept"]);
  assert.match(acceptFollows("main"), /merges into main/);
  assert.match(acceptFollows("pull-request"), /drafts the pull request/);
  assert.match(acceptFollows(null), /Nothing merges/);
});
