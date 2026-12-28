// A plan that waits for the user, on the sheet. What a revert does not undo is named on top, by its step. No choice is
// picked beforehand, and Approve waits until each is made. One press approves: a step that changes a real system asks
// again on a card of its own before it runs.
import { useState, type ReactNode } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../../server";
import { userPhaseSince } from "../../read/overview";
import { count, type Design, type Plan, type PlanArtifact, type Task } from "../../model";
import { planChange, type PlanChange } from "../../read/changed";
import { doneLines } from "../../read/interview";
import { drawnOf, drawsAny } from "../../read/mermaid";
import { buildSteps, upperFirst } from "../../read/move";
import { asksAgain, choicesLeft, isStepDone, partsToStart, planFollows, planLabel, planQuestion, planUndo, systemProof } from "../../read/presses";
import { plainWords } from "../../read/spoken";
import { planStepKey } from "../../read/workflow";
import { CitedPath, Source, usePathRoots, type PathRoots } from "../CitedPath";
import { spansRepos } from "../glyphs";
import { earlierRevisions, failingDoubts, heldDoubts, planStateLines } from "../sections";
import { ShowBack } from "../ShowAction";
import { Diagrams } from "../Structure";
import { HowItRuns, SplitRows } from "../swarm";
import { Behind, Button, ClaimRow, Claims, ExternalLink, Mark, NoteField, RowNumber, Sheet, SheetBar, SheetChoice, SheetQuestion, SheetQuestions, PartsLine, SheetPart, sheetInk, space, type, useAct, Written, type FoldPart } from "../ui";
import { undone, useHoldsRow, useQuietLine, warned } from "./parts";
import type { AskSheet } from "./sheet";

/** The mark of a row that states a fact and claims no check. */
const PLAIN = <Mark name="none" />;
const LOCK = <Mark name="lock" />;
const SHAPE_LABEL = "The shape of the work";

/** A plan's steps in order, or those at `places` alone, each beside its check. A step that a revert does not undo says so there. */
function StepRows({ plan, task, places = null, gone = [] }: { plan: Plan; task: Task; places?: readonly number[] | null; gone?: readonly string[] }) {
  const held = buildSteps(task);
  return (
      <Claims>
        {plan.steps.map((step, index) => (places && !places.includes(index) ? null : (
          <ClaimRow
            key={index}
            mark={step.oneWay ? LOCK : <RowNumber>{index + 1}</RowNumber>}
            item={planStepKey(held, step.title, index)}
            claim={
              <div>
                {plainWords(step.title)}
                {step.owner === "you" ? <span className={cn(space.ml[2], sheetInk[2])}>You do it</span> : null}
                {step.afterLanding ? <span className={cn(space.ml[2], sheetInk[2])}>After it lands</span> : null}
              </div>
            }
            proof={
              step.oneWay || step.check ? (
                <>
                  {step.oneWay ? plan.realSystems.filter((real) => real.step === index + 1).map((real) => <p key={`${real.system} ${real.change}`} className={sheetInk[1]}>{real.system}: {real.change}</p>) : null}
                  {step.oneWay ? (
                    <p>
                      Cannot be undone.{isStepDone(plan, held, index + 1) ? " It is done." : asksAgain(plan, held, index + 1) ? " It asks you again before it runs." : ""}
                    </p>
                  ) : null}
                  {step.check ? <p>{plainWords(step.check)}</p> : null}
                </>
              ) : null
            }
          />
        )))}
        {gone.map((title) => <ClaimRow key={title} mark={PLAIN} claim={<s>{plainWords(title)}</s>} proof="No longer in the plan." />)}
      </Claims>
  );
}

function Steps({ label, ...rows }: { label?: string } & Parameters<typeof StepRows>[0]) {
  return <SheetPart label={label ?? count(rows.plan.steps.length, "step")}><StepRows {...rows} /></SheetPart>;
}

/**
 * A plan that came back, for what is new in it: the steps that changed since the one the user decided, and those a
 * revert does not undo, which stay in sight. The rest is as they know it, behind one fold.
 */
function ChangedPlan({ plan, task, roots, change }: { plan: Plan; task: Task; roots: PathRoots; change: PlanChange }) {
  const held = buildSteps(task);
  const holdsRow = useHoldsRow();
  const lasting = change.steps.same.filter((index) => plan.steps[index]!.oneWay);
  const known = change.steps.same.filter((index) => !plan.steps[index]!.oneWay);
  const touches = <SheetPart label="What it touches"><Touches plan={plan} task={task} /></SheetPart>;
  const leftOut = leavesOut(plan) ? <SheetPart label="Not in this plan"><LeftOut plan={plan} roots={roots} /></SheetPart> : null;
  const folds = known.length > 0 || change.sameReach;
  return (
    <>
      {change.count > 0 ? <Steps plan={plan} task={task} label="Changed since you read it" places={change.steps.changed} gone={change.gone} /> : null}
      {lasting.length > 0 ? <Steps plan={plan} task={task} label="Still cannot be undone" places={lasting} /> : null}
      {change.sameReach ? null : touches}
      {change.sameLeftOut && folds ? null : leftOut}
      <Behind
        parts={[
          folds
            ? {
                title: "The same as before",
                holds: [known.length > 0 ? count(known.length, "step") : null, change.sameReach ? "what it touches" : null].filter((each) => each !== null).join(", "),
                open: holdsRow(known.map((index) => planStepKey(held, plan.steps[index]!.title, index))),
                body: (
                  <>
                    {known.length > 0 ? <Steps plan={plan} task={task} label={count(known.length, "step")} places={known} /> : null}
                    {change.sameReach ? touches : null}
                    {change.sameLeftOut ? leftOut : null}
                  </>
                ),
              }
            : null,
        ]}
      />
    </>
  );
}

/** Whether the row of a step that a revert does not undo says what the plan changes on a real system there (Steps). */
const saidByStep = (plan: Plan, step: number | null): boolean => step !== null && plan.steps[step - 1]?.oneWay === true;

function Touches({ plan, task }: { plan: Plan; task: Task }) {
  const parts = plan.structure.at(-1)?.elements ?? [];
  const systems = plan.realSystems.filter((real) => !saidByStep(plan, real.step));
  if (parts.length > 0 && systems.length === 0 && !plan.risk.reversible) return <PartsLine parts={parts} />;
  return (
    <>
      {parts.length > 0 ? <PartsLine parts={parts} /> : null}
      <Claims>
        {parts.length > 0 ? null : <ClaimRow mark={PLAIN} claim={plan.risk.reach} />}
        {systems.map((real, index) => (
          <ClaimRow
            key={index}
            state={real.step === null ? "unchecked" : "said"}
            claim={`${real.system}: ${real.change}`}
            proof={systemProof(plan, real, task.steps)}
          />
        ))}
        {plan.risk.reversible ? <ClaimRow mark={PLAIN} claim="It can be undone" proof={plan.risk.undo} /> : null}
      </Claims>
    </>
  );
}

const Shape = ({ design }: { design: Design }) => (
  <Claims>
    <ClaimRow mark={PLAIN} claim={design.shapes[0]!.shape} proof={design.why} />
  </Claims>
);

function Weighed({ design }: { design: Design }) {
  const [chosen, ...others] = design.shapes;
  return (
    <Claims>
      <ClaimRow mark={PLAIN} claim="What the chosen shape costs" proof={chosen!.cost} />
      {others.map((other, index) => <ClaimRow key={index} mark={PLAIN} claim={`Not chosen: ${other.shape}`} proof={other.cost} />)}
      {design.tools.map((tool, index) => <ClaimRow key={`tool-${index}`} mark={PLAIN} claim={<ExternalLink url={tool.doc} dense>{tool.tool}</ExternalLink>} proof={tool.verdict} />)}
      <ClaimRow mark={PLAIN} claim="How it is proven" proof={design.proof} />
    </Claims>
  );
}

const weighedOf = ({ shapes, tools }: Design) => [count(shapes.length - 1, "other shape"), tools.length > 0 ? count(tools.length, "tool") : null].filter((each) => each !== null).join(", ");

const keptNames = (plan: Plan) => plan.renames.flatMap((rename) => rename.left.map((file) => ({ ...file, name: rename.name })));
const leavesOut = (plan: Plan): boolean => plan.notDoing.length + keptNames(plan).length > 0;

/** What a reader could expect and will not get, and each file that keeps a name the plan changes. */
function LeftOut({ plan, roots }: { plan: Plan; roots: PathRoots }) {
  return (
      <Claims>
        {plan.notDoing.map((item, index) => (
          <ClaimRow key={index} mark={PLAIN} claim={item} />
        ))}
        {keptNames(plan).map((file, index) => (
          <ClaimRow
            key={`kept-${index}`}
            mark={PLAIN}
            claim={<><CitedPath cited={file.path} roots={roots} font={type.mono} ink={sheetInk[1]} dense /> keeps the name “{file.name}”</>}
            proof={file.why}
          />
        ))}
      </Claims>
  );
}

/** What the plan rests on and how it came to be, behind the sheet: read by the user who wants to know more. */
function backgroundOf(artifact: PlanArtifact, task: Task, roots: PathRoots): readonly (FoldPart | null)[] {
  const plan = artifact.body;
  const held = heldDoubts(artifact);
  const heavy = task.tier?.level === "heavy" ? task.tier.why : null;
  const earlier = earlierRevisions(artifact).reverse();
  const worded = plan.decisions.map((decision, index) => ({ decision, index })).filter(({ decision }) => decision.plain);
  const filed = new Set(plan.steps.flatMap((step) => step.files)).size;
  // A repo's name says something only when the plan spans more than one.
  const repos = spansRepos([...plan.steps.map((step) => step.repo), ...plan.approach.map((change) => change.repo)]);
  const claims = (rows: ReactNode) => <Claims>{rows}</Claims>;
  return [
    plan.design ? { title: "What it was weighed against", holds: weighedOf(plan.design), body: <Weighed design={plan.design} /> } : null,
    plan.context.length > 0
      ? {
          title: "What the plan rests on",
          holds: count(plan.context.length, "fact"),
          body: claims(plan.context.map((fact, index) => <ClaimRow key={index} mark={PLAIN} claim={fact.text} proof={fact.source ? <Source source={fact.source} tickets={task.tickets} roots={roots} dense plain /> : null} />)),
        }
      : null,
    plan.approach.length > 0
      ? {
          title: "How it goes about it",
          holds: count(plan.approach.length, "change"),
          body: claims(plan.approach.map((change, index) => <ClaimRow key={index} mark={PLAIN} claim={change.text} proof={repos && change.repo ? `In ${change.repo}` : null} />)),
        }
      : null,
    drawsAny(plan) ? { title: "How it will work", holds: drawnOf(plan), body: <Diagrams body={plan} requirements={doneLines(task)} /> } : null,
    held.length > 0
      ? {
          title: "What a second agent doubted, and holds",
          holds: `${held.length} of ${plan.doubts.length}`,
          body: claims(held.map((doubt, index) => <ClaimRow key={index} claim={doubt.claim} proof={doubt.reason} />)),
        }
      : null,
    plan.structure.length > 0 || heavy
      ? {
          title: heavy ? "Whom it reaches, and why it gets the full checks" : "Whom it reaches",
          body: claims(
            <>
              <ClaimRow mark={PLAIN} claim={plan.risk.reach} />
              {heavy ? <ClaimRow mark={PLAIN} claim="It gets the full checks" proof={`The task is heavy: ${heavy}.`} /> : null}
            </>,
          ),
        }
      : null,
    earlier.length > 0
      ? {
          title: "Earlier changes to it",
          holds: count(earlier.length, "change"),
          body: claims(earlier.map((revision) => <ClaimRow key={revision.version} mark={PLAIN} claim={revision.why} proof={`Version ${revision.version}`} />)),
        }
      : null,
    filed > 0
      ? {
          title: "The files it changes",
          holds: count(filed, "file"),
          // A file that several steps change stands once, beside all of them.
          body: claims([...new Set(plan.steps.flatMap((step) => step.files))].map((file) => {
            const steps = plan.steps.flatMap((step, index) => (step.files.includes(file) ? [index + 1] : []));
            return <ClaimRow key={file} mark={PLAIN} claim={<CitedPath cited={file} roots={roots} font={type.mono} ink={sheetInk[1]} dense />} proof={plan.steps.length > 1 ? `Step${steps.length > 1 ? "s" : ""} ${steps.join(", ")}` : null} />;
          })),
        }
      : null,
    worded.length > 0
      ? { title: "Your choices in Claude's exact words", holds: count(worded.length, "choice"), body: claims(worded.map(({ decision, index }) => <ClaimRow key={index} mark={plan.decisions.length > 1 ? <RowNumber>{index + 1}</RowNumber> : PLAIN} claim={<Written>{decision.question}</Written>} />)) }
      : null,
  ];
}

/** What stands behind the Build of a plan that was decided: what the user chose, what it reaches, what nobody checked, and what it rests on. */
export function usePlanParts(threadId: string, task: Task): readonly (FoldPart | null)[] {
  const roots = usePathRoots(threadId);
  const artifact = task.plan;
  if (!artifact) return [];
  const plan = artifact.body;
  const { decisions } = plan;
  // Before its yes, the plan's own steps are the only ones; once agreed, the sheet lists them as the task's.
  const chose = artifact.status === "approved" && decisions.length > 0;
  return [
    task.steps.length === 0 ? { title: "The steps it had", holds: count(plan.steps.length, "step"), body: <StepRows plan={plan} task={task} /> } : null,
    chose
      ? {
          title: artifact.by === "chief" ? "What the chief chose" : artifact.by === "lead" ? "What the lead chose" : "What you chose",
          holds: count(decisions.length, "choice"),
          body: (
            <Claims>
              {decisions.map((decision, index) => {
                const taken = decision.options[artifact.choices[index] ?? 0];
                return <ClaimRow key={index} state="known" claim={decision.plain ?? decision.question} proof={taken ? `${taken.label}${taken.effect ? `: ${taken.effect}` : ""}` : null} />;
              })}
            </Claims>
          ),
        }
      : null,
    plan.design ? { title: SHAPE_LABEL, body: <Shape design={plan.design} /> } : null,
    plan.split.length > 0 ? { title: "The split", holds: count(plan.split.length, "part"), body: <SplitRows split={plan.split} /> } : null,
    { title: "What it touches", body: <Touches plan={plan} task={task} /> },
    leavesOut(plan) ? { title: "Not in this plan", body: <LeftOut plan={plan} roots={roots} /> } : null,
    uncheckedLabel(artifact) ? { title: uncheckedLabel(artifact)!, body: <Unchecked artifact={artifact} /> } : null,
    ...backgroundOf(artifact, task, roots),
  ];
}

function uncheckedLabel(artifact: PlanArtifact): string | null {
  const gaps = artifact.body.risk.unverified.length;
  const failing = failingDoubts(artifact).length;
  if (gaps + failing === 0) return null;
  return failing === 0 ? "Not checked" : gaps === 0 ? "Does not hold" : "Not checked, or does not hold";
}

function Unchecked({ artifact }: { artifact: PlanArtifact }) {
  return (
    <Claims>
      {failingDoubts(artifact).map((doubt, index) => <ClaimRow key={`failing-${index}`} state="unmet" claim={doubt.claim} proof={doubt.reason} />)}
      {artifact.body.risk.unverified.map((gap, index) => <ClaimRow key={index} state="unchecked" claim={gap} />)}
    </Claims>
  );
}

function PlanSheet({ threadId, task, artifact }: { threadId: string; task: Task; artifact: PlanArtifact }) {
  const rpc = useRpc<typeof rpcContract>();
  const roots = usePathRoots(threadId);
  const plan = artifact.body;
  const [picks, setPicks] = useState<(number | null)[]>(() => plan.decisions.map((_, index) => artifact.taken[index] ?? null));
  const [writing, setWriting] = useState(false);
  const [note, setNote] = useState("");
  const press = useAct();
  const left = choicesLeft(picks);
  const typed = note.trim();
  const undo = planUndo(plan);
  const change = planChange(artifact);
  const parts = partsToStart(task);
  const { split } = plan;
  const quiet = useQuietLine("Plan to approve", userPhaseSince(task), artifact.version > 1 ? `Version ${artifact.version}` : null, undo ? warned(undo) : undone("A revert undoes it"));
  const decide = (decision: "approve" | "send-back", words: string | null, showId?: string) =>
    rpc.call("plan_decide", { threadId, version: artifact.version, decision, choices: picks.map((pick) => pick ?? 0), note: words, ...(showId ? { showId } : {}) });
  return (
    <Sheet
      quiet={quiet}
      question={planQuestion(plan, parts)}
      why={
        <div className={cn("flex flex-col", space.gap[1])}>
          {undo ? <p>{plan.risk.undo}</p> : null}
          {parts > 0 ? <p>They are built at the same time, on one branch of their own. Main does not change until you accept the whole.</p> : undo ? null : <p>{task.intent ?? plan.intent}</p>}
          {change ? <p>{change.note ? <>You asked: <b className={cn("font-semibold", sheetInk[1])}>{change.note}</b>. </> : null}{change.count === 0 ? "No step changed since you read it." : `${upperFirst(count(change.count, "step"))} changed since you read it.`}{change.sameDesign ? null : " The shape of the work changed."}</p> : null}
          {planStateLines(artifact).map((line) => <p key={line}>{line}</p>)}
        </div>
      }
      unchecked={uncheckedLabel(artifact) ? <SheetPart label={uncheckedLabel(artifact)!}><Unchecked artifact={artifact} /></SheetPart> : null}
      choice={plan.decisions.length > 0 ? <SheetQuestions>{plan.decisions.map((decision, index) => (
        <SheetQuestion key={index} label={decision.plain ?? decision.question}>
          <SheetChoice
            label={decision.plain ?? decision.question}
            options={decision.options}
            recommended={0}
            reason={decision.reason}
            choice={picks[index] ?? null}
            locked={press.pending}
            onChoose={(option) => setPicks((now) => now.map((pick, at) => (at === index ? option : pick)))}
          />
        </SheetQuestion>
      ))}</SheetQuestions> : null}
      proof={
        <>
        {plan.design ? <SheetPart label={SHAPE_LABEL}><Shape design={plan.design} /></SheetPart> : null}
        {split.length > 0 ? <><SheetPart label={`The ${split.length} parts`}><SplitRows split={split} /></SheetPart><HowItRuns split={split} /></> : null}
        {change ? (
          <ChangedPlan plan={plan} task={task} roots={roots} change={change} />
        ) : (
          <>
            <Steps plan={plan} task={task} label={split.length > 0 ? "What the lead does after them" : undefined} />
            <SheetPart label="What it touches"><Touches plan={plan} task={task} /></SheetPart>
            {leavesOut(plan) ? <SheetPart label="Not in this plan"><LeftOut plan={plan} roots={roots} /></SheetPart> : null}
          </>
        )}
        </>
      }
      behind={backgroundOf(artifact, task, roots)}
      bar={
        writing ? (
          // A key for each bar, as in go.tsx: a second press of a double one reaches nothing on the bar that arrives.
          <SheetBar
            key="changes"
            field={<NoteField autoFocus value={note} disabled={press.pending} onChange={(event) => setNote(event.target.value)} placeholder="What should change?" aria-label="What should change" />}
            lines={["Claude changes the plan and comes back here."]}
            error={press.error}
            quiet={
              <>
                <Button kind="quiet" disabled={press.pending} onClick={() => { setWriting(false); press.reset(); }}>Never mind</Button>
                <ShowBack threadId={threadId} note={typed} clearNote={() => setNote("")} sendBack={(words, showId) => decide("send-back", words, showId)} disabled={press.pending} />
              </>
            }
          >
            <Button kind="primary" pending={press.pending} disabled={press.pending || typed === ""} onClick={() => press.run(() => decide("send-back", typed))}>Send it back</Button>
          </SheetBar>
        ) : (
          <SheetBar
            key="decide"
            lines={[planFollows(plan, task.steps)]}
            error={press.error}
            quiet={<Button kind="quiet" disabled={press.pending} onClick={() => { setWriting(true); press.reset(); }}>Ask for changes</Button>}
          >
            {left > 0 ? (
              // Not faded: it says what the press waits for, so it must read.
              <Button aria-disabled="true">{planLabel(left, parts)}</Button>
            ) : (
              <Button kind="primary" pending={press.pending} disabled={press.pending} onClick={() => press.run(() => decide("approve", null))}>{planLabel(left, parts)}</Button>
            )}
          </SheetBar>
        )
      }
    />
  );
}

/** The plan that waits, mounted anew for each task and version, so no pick carries to the next. */
export const plan: AskSheet = ({ threadId, task }) =>
  task.plan ? <PlanSheet key={`${threadId}.${task.plan.version}`} threadId={threadId} task={task} artifact={task.plan} /> : null;
