// What a Built report's sheet says, and in what order: what is not met, then what nobody checked, then what was
// checked, each beside what was seen. The question carries the count of what is not met, so no press accepts a gap unseen.
import { count, noCheckSaid, runsNoCheck, type BuiltArtifact, type Landing, type Ran } from "../model/index.js";
import { claimOf, type Claim } from "./proof.js";

type Answer = BuiltArtifact["body"]["doneWhen"][number];
type Medium = BuiltArtifact["body"]["media"][number];

/** How a line of the report stands, in the order the sheet draws them. */
export const Standing = { unmet: "unmet", unchecked: "unchecked", seen: "seen" } as const;
export type Standing = (typeof Standing)[keyof typeof Standing];
const ORDER = [Standing.unmet, Standing.unchecked, Standing.seen];

/** A requirement the user agreed, with its claim and the pictures it is the first to show. */
export interface RequirementRow {
  kind: "requirement";
  state: Standing;
  text: string;
  answer: Answer;
  claim: Claim;
  /** Each picture shows once: these are the ones no row above drew. */
  pictures: Medium[];
}
/** Something else the user must know before they accept: a part nobody checked or did, or a check that failed or did not run. */
export interface NoteRow {
  kind: "note";
  state: typeof Standing.unmet | typeof Standing.unchecked;
  text: string;
  said: string;
  /** A change to a real system that nobody made, which the counts tell apart from what nobody checked. */
  undone?: true;
}
export type ReportRow = RequirementRow | NoteRow;

/** A requirement is seen only on a run or a picture, with no part of it that could not run on the laptop. */
function standingOf(claim: Claim): Standing {
  if (!claim.met) return Standing.unmet;
  return claim.strongest && claim.cannot.length === 0 ? Standing.seen : Standing.unchecked;
}

/** The project's check as a row, when it failed or ran nothing; one that passed stands under the checks alone. */
function checkRow({ command, exit, repo }: Ran, several: boolean): NoteRow[] {
  const where = several ? ` of ${repo}` : "";
  if (runsNoCheck(command)) return [{ kind: "note", state: Standing.unchecked, text: `The project's check${where}`, said: `${noCheckSaid(command)}.` }];
  if (exit !== 0) return [{ kind: "note", state: Standing.unmet, text: `The project's check${where} passes`, said: "It failed. What it printed stands under the checks." }];
  return [];
}

/** Every line of the report the user weighs, the worst first. `done` holds the agreed requirements' words. */
export function reportRows({ body, ran }: Pick<BuiltArtifact, "body" | "ran">, done: readonly string[]): ReportRow[] {
  const requirements = body.doneWhen.map((answer): RequirementRow => {
    const claim = claimOf(answer, body.media);
    return { kind: "requirement", state: standingOf(claim), text: done[answer.line - 1] ?? `Requirement ${answer.line}`, answer, claim, pictures: [] };
  });
  const rows: ReportRow[] = [
    ...requirements,
    ...ran.flatMap((check) => checkRow(check, ran.length > 1)),
    ...body.checks.filter((check) => !check.passed).map((check): NoteRow => ({ kind: "note", state: Standing.unmet, text: check.command, said: `It failed: ${check.saw}` })),
    ...body.unverified.map((text): NoteRow => ({ kind: "note", state: Standing.unchecked, text, said: "Not checked." })),
    ...body.notDone.map((text): NoteRow => ({ kind: "note", state: Standing.unchecked, text, said: "Not done in this work.", undone: true })),
  ];
  const ordered = ORDER.flatMap((state) => rows.filter((row) => row.state === state));
  const drawn = new Set<string>();
  return ordered.map((row) => {
    if (row.kind === "note") return row;
    const cited = new Set(row.answer.evidence.flatMap((each) => (each.kind === "seen" ? [each.file] : [])));
    const pictures = body.media.filter((item) => cited.has(item.file) && !drawn.has(item.file));
    for (const item of pictures) drawn.add(item.file);
    return { ...row, pictures };
  });
}

/** The pictures no requirement cites: still evidence, shown once after the rows. */
export function uncitedPictures(body: BuiltArtifact["body"]): Medium[] {
  const cited = new Set(body.doneWhen.flatMap((answer) => answer.evidence.flatMap((each) => (each.kind === "seen" ? [each.file] : []))));
  return body.media.filter((item) => !cited.has(item.file));
}

const isRequirement = (row: ReportRow): row is RequirementRow => row.kind === "requirement";

/** The question of the report's sheet, on the work by its name: what is not met stands in it. */
export function reportQuestion(rows: readonly ReportRow[], name: string): string {
  const requirements = rows.filter(isRequirement);
  const unmet = requirements.filter((row) => row.state === Standing.unmet).length;
  if (unmet > 0) return `Accept ${name} with ${unmet} of ${count(requirements.length, "requirement")} not met?`;
  return rows.some((row) => row.state === Standing.unmet) ? `Accept ${name} with a failed check?` : `Accept ${name}?`;
}

/** The counts under the question: "3 requirements: 1 not met, 2 checked. 1 more thing was not checked." */
export function reportCounts(rows: readonly ReportRow[]): string {
  const requirements = rows.filter(isRequirement);
  const of = (state: Standing) => requirements.filter((row) => row.state === state).length;
  const parts = [
    [of(Standing.seen), "checked"],
    [of(Standing.unmet), "not met"],
    [of(Standing.unchecked), "not checked"],
  ] as const;
  const said = parts.flatMap(([many, how]) => (many > 0 ? [`${many} ${how}`] : [])).join(", ");
  const notes = rows.filter((row): row is NoteRow => row.kind === "note");
  const failed = notes.filter((row) => row.state === Standing.unmet).length;
  const undone = notes.filter((row) => row.undone).length;
  const open = notes.length - failed - undone;
  const was = (many: number) => (many === 1 ? "was" : "were");
  return [
    requirements.length > 0 ? `${count(requirements.length, "requirement")}: ${said}.` : "No requirement was agreed, so none was checked.",
    ...(failed > 0 ? [`${count(failed, "check")} failed.`] : []),
    ...(open > 0 ? [`${count(open, "more thing")} ${was(open)} not checked.`] : []),
    ...(undone > 0 ? [`${count(undone, "change")} to a real system ${was(undone)} not made.`] : []),
  ].join(" ");
}

/** What a report found, as the heading of its sheet once nobody is asked: how many of the requirements hold. */
export function reportFound(rows: readonly ReportRow[]): string {
  const requirements = rows.filter(isRequirement);
  const seen = requirements.filter((row) => row.state === Standing.seen).length;
  if (requirements.length === 0) return "What was checked";
  if (seen < requirements.length) return `${seen} of ${count(requirements.length, "requirement")} met`;
  return requirements.length === 1 ? "The requirement is met" : `All ${requirements.length} requirements are met`;
}

/** What comes after Accept, by how the project lands. */
export function acceptFollows(landing: Landing | null, swarms = false): string {
  if (landing === "main") return swarms ? "The whole branch lands on main, in one go" : "It then merges into main by itself";
  if (landing === "pull-request") return "Claude then drafts the pull request";
  return "Nothing merges by itself";
}
