// A plan that waits for the user, on the sheet. What a revert does not undo is named on top, by its step. No choice is
// picked beforehand, and Approve waits until each is made. One press approves: a step that changes a real system asks
// again on a card of its own before it runs.
import { useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../../server";
import { userPhaseSince } from "../../read/overview";
import { count, type Plan, type PlanArtifact, type Task } from "../../model";
import { drawnOf, drawsAny } from "../../read/mermaid";
import { buildSteps } from "../../read/move";
import { asksAgain, choicesLeft, isStepDone, planFollows, planLabel, planQuestion, planUndo, systemProof } from "../../read/presses";
import { planStepKey } from "../../read/workflow";
import { CitedPath, Source, usePathRoots, type PathRoots } from "../CitedPath";
import { RepoChip, spansRepos } from "../glyphs";
import { earlierRevisions, failingDoubts, heldDoubts, planStateLines } from "../sections";
import { ShowBack } from "../ShowAction";
import { Diagrams } from "../Structure";
import { Button, ClaimRow, Claims, ink, Mark, NoteField, RowNumber, Sheet, SheetBar, SheetChoice, SheetFold as Fold, PartsLine, SheetPart, sheetInk, space, type, useAct } from "../ui";
import { Undone, useQuietLine, Warned } from "./parts";
import type { AskSheet } from "./sheet";

/** The mark of a row that states a fact and claims no check. */
const PLAIN = <Mark name="none" />;
const LOCK = <Mark name="lock" />;

/** A plan's steps in order, each beside its check. A step that a revert does not undo says so there. */
function Steps({ plan, task }: { plan: Plan; task: Task }) {
  const held = buildSteps(task);
  return (
    <SheetPart label={count(plan.steps.length, "step")}>
      <Claims>
        {plan.steps.map((step, index) => (
          <ClaimRow
            key={index}
            mark={step.oneWay ? LOCK : <RowNumber>{index + 1}</RowNumber>}
            item={planStepKey(held, step.title, index)}
            claim={
              <div>
                {step.title}
                {step.owner === "you" ? <span className={cn("font-semibold", space.ml[2], type.label)}>You</span> : null}
                {step.afterLanding ? <span className={cn(space.ml[2], type.label, sheetInk[2])}>After it lands</span> : null}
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
                  {step.check ? <p>{step.check}</p> : null}
                </>
              ) : null
            }
          />
        ))}
      </Claims>
    </SheetPart>
  );
}

/** Whether the row of a step that a revert does not undo says what the plan changes on a real system there (Steps). */
const saidByStep = (plan: Plan, step: number | null): boolean => step !== null && plan.steps[step - 1]?.oneWay === true;

/** What the plan reaches: a drawing of where, the systems it changes, and whether a revert undoes it. */
function Touches({ plan, task }: { plan: Plan; task: Task }) {
  const parts = plan.structure.at(-1)?.elements ?? [];
  const systems = plan.realSystems.filter((real) => !saidByStep(plan, real.step));
  if (parts.length > 0 && systems.length === 0 && !plan.risk.reversible) return <SheetPart label="What it touches"><PartsLine parts={parts} /></SheetPart>;
  return (
    <SheetPart label="What it touches">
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
    </SheetPart>
  );
}

/** What a reader could expect and will not get, and each file that keeps a name the plan changes. */
function LeftOut({ plan, roots }: { plan: Plan; roots: PathRoots }) {
  const kept = plan.renames.flatMap((rename) => rename.left.map((file) => ({ ...file, name: rename.name })));
  if (plan.notDoing.length + kept.length === 0) return null;
  return (
    <SheetPart label="Not in this plan">
      <Claims>
        {plan.notDoing.map((item, index) => (
          <ClaimRow key={index} mark={PLAIN} claim={item} />
        ))}
        {kept.map((file, index) => (
          <ClaimRow
            key={`kept-${index}`}
            mark={PLAIN}
            claim={<><CitedPath cited={file.path} roots={roots} font={type.code} ink={ink[1]} dense /> keeps the name “{file.name}”</>}
            proof={file.why}
          />
        ))}
      </Claims>
    </SheetPart>
  );
}

/** What the plan rests on and how it came to be: read by the user who wants to know more. */
function Background({ artifact, task, roots, repos }: { artifact: PlanArtifact; task: Task; roots: PathRoots; repos: boolean }) {
  const plan = artifact.body;
  const held = heldDoubts(artifact);
  const heavy = task.tier?.level === "heavy" ? task.tier.why : null;
  const earlier = earlierRevisions(artifact).reverse();
  return (
    <>
      {plan.context.length > 0 ? (
        <Fold label="What the plan rests on">
          <Claims>
            {plan.context.map((fact, index) => (
              <ClaimRow key={index} mark={PLAIN} claim={fact.text} proof={fact.source ? <Source source={fact.source} tickets={task.tickets} roots={roots} /> : null} />
            ))}
          </Claims>
        </Fold>
      ) : null}
      {plan.approach.length > 0 ? (
        <Fold label="How it goes about it">
          <Claims>
            {plan.approach.map((change, index) => (
              <ClaimRow key={index} mark={PLAIN} claim={change.text} proof={repos && change.repo ? <RepoChip name={change.repo} /> : null} />
            ))}
          </Claims>
        </Fold>
      ) : null}
      {drawsAny(plan) ? <Fold label={`Drawn: ${drawnOf(plan)}`}><Diagrams body={plan} /></Fold> : null}
      {held.length > 0 ? (
        <Fold label={`What a second agent doubted, and holds: ${held.length} of ${plan.doubts.length}`}>
          <Claims>
            {held.map((doubt, index) => (
              <ClaimRow key={index} claim={doubt.claim} proof={doubt.reason} />
            ))}
          </Claims>
        </Fold>
      ) : null}
      {plan.structure.length > 0 || heavy ? (
        <Fold label={heavy ? "Whom it reaches, and why it gets the full checks" : "Whom it reaches"}>
          <Claims>
            <ClaimRow mark={PLAIN} claim={plan.risk.reach} />
            {heavy ? <ClaimRow mark={PLAIN} claim="It gets the full checks" proof={`The task is heavy: ${heavy}.`} /> : null}
          </Claims>
        </Fold>
      ) : null}
      {earlier.length > 0 ? (
        <Fold label={count(earlier.length, "earlier change")}>
          <Claims>
            {earlier.map((revision) => (
              <ClaimRow key={revision.version} mark={PLAIN} claim={revision.why} proof={`Version ${revision.version}`} />
            ))}
          </Claims>
        </Fold>
      ) : null}
      {plan.steps.some((step) => step.files.length > 0) ? (
        <Fold label="The files each step changes">
          {plan.steps.map((step, index) =>
            step.files.length > 0 ? (
              <div key={index}>
                <p className="font-semibold">{index + 1}. {step.title}{repos && step.repo ? `, in ${step.repo}` : ""}</p>
                <ul>
                  {step.files.map((file, at) => (
                    <li key={at}><CitedPath cited={file} roots={roots} font={type.code} ink={ink[2]} /></li>
                  ))}
                </ul>
              </div>
            ) : null,
          )}
        </Fold>
      ) : null}
      {plan.decisions.map((decision, index) =>
        decision.plain ? (
          <Fold key={index} label={`In Claude's exact words: ${decision.plain}`}>
            <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{decision.question}</p>
          </Fold>
        ) : null,
      )}
    </>
  );
}

/** What nobody checked, and what was checked and does not hold: read before any choice. */
function Unchecked({ artifact }: { artifact: PlanArtifact }) {
  const { unverified } = artifact.body.risk;
  const failing = failingDoubts(artifact);
  if (unverified.length + failing.length === 0) return null;
  return (
      <SheetPart label={failing.length === 0 ? "Not checked" : unverified.length === 0 ? "Does not hold" : "Not checked, or does not hold"}>
        <Claims>
          {failing.map((doubt, index) => (
            <ClaimRow key={`failing-${index}`} state="unmet" claim={doubt.claim} proof={doubt.reason} />
          ))}
          {unverified.map((gap, index) => (
            <ClaimRow key={index} state="unchecked" claim={gap} />
          ))}
        </Claims>
      </SheetPart>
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
  // A repo's name says something only when the plan spans more than one.
  const repos = spansRepos([...plan.steps.map((step) => step.repo), ...plan.approach.map((change) => change.repo)]);
  const quiet = useQuietLine("Plan to approve", userPhaseSince(task), artifact.version > 1 ? `Version ${artifact.version}` : null, undo ? <Warned>{undo}</Warned> : <Undone>A revert undoes it</Undone>);
  const decide = (decision: "approve" | "send-back", words: string | null, showId?: string) =>
    rpc.call("plan_decide", { threadId, version: artifact.version, decision, choices: picks.map((pick) => pick ?? 0), note: words, ...(showId ? { showId } : {}) });
  return (
    <Sheet
      quiet={quiet}
      question={planQuestion(plan)}
      why={
        <div className={cn("flex flex-col", space.gap[1])}>
          <p>{undo ? plan.risk.undo : (task.intent ?? plan.intent)}</p>
          {planStateLines(artifact).map((line) => <p key={line}>{line}</p>)}
        </div>
      }
      unchecked={<Unchecked artifact={artifact} />}
      choice={plan.decisions.length > 0 ? plan.decisions.map((decision, index) => (
        <SheetPart key={index} label={decision.plain ?? decision.question}>
          <SheetChoice
            label={decision.plain ?? decision.question}
            options={decision.options}
            recommended={0}
            reason={decision.reason}
            choice={picks[index] ?? null}
            locked={press.pending}
            onChoose={(option) => setPicks((now) => now.map((pick, at) => (at === index ? option : pick)))}
          />
        </SheetPart>
      )) : null}
      proof={
        <>
          <Steps plan={plan} task={task} />
          <Touches plan={plan} task={task} />
          <LeftOut plan={plan} roots={roots} />
        </>
      }
      folds={<Background artifact={artifact} task={task} roots={roots} repos={repos} />}
      bar={
        writing ? (
          <SheetBar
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
            lines={[planFollows(plan, task.steps)]}
            error={press.error}
            quiet={<Button kind="quiet" disabled={press.pending} onClick={() => { setWriting(true); press.reset(); }}>Ask for changes</Button>}
          >
            {left > 0 ? (
              // Not faded: it says what the press waits for, so it must read.
              <Button aria-disabled="true">{planLabel(left)}</Button>
            ) : (
              <Button kind="primary" pending={press.pending} disabled={press.pending} onClick={() => press.run(() => decide("approve", null))}>{planLabel(left)}</Button>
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
