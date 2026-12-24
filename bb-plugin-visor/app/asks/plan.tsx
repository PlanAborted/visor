// A plan that waits for the user, on the sheet. What a revert does not undo is named on top, by its step. No choice is
// picked beforehand, and Approve waits until each is made. One press approves: a step that changes a real system asks
// again on a card of its own before it runs.
import { useState, type ReactNode } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../../server";
import { userPhaseSince } from "../../read/overview";
import { count, type Plan, type PlanArtifact, type Task } from "../../model";
import { drawsAny } from "../../read/mermaid";
import { buildSteps } from "../../read/move";
import { asksAgain, choicesLeft, isStepDone, oneWaySteps, planFollows, planLabel, planQuestion, planUndo, systemProof } from "../../read/presses";
import { planStepKey } from "../../read/workflow";
import { CitedPath, Source, usePathRoots, type PathRoots } from "../CitedPath";
import { RepoChip, spansRepos } from "../glyphs";
import { earlierRevisions, failingDoubts, heldDoubts, planStateLines } from "../sections";
import { ShowBack } from "../ShowAction";
import { Diagrams } from "../Structure";
import { Button, ClaimRow, Claims, Disclosure, ink, NoteField, Sheet, SheetBar, SheetChoice, SheetPart, sheetInk, sheetType, space, tone, type, useAct } from "../ui";
import { useQuietLine, Warned } from "./parts";
import type { AskSheet } from "./sheet";

/** The mark of a row that states a fact and claims no check. */
const PLAIN = <Icon name="Minus" aria-hidden="true" className={cn("size-3.5", sheetInk[2])} />;
const WARNING = <Icon name="AlertTriangle" aria-hidden="true" className={cn("size-3.5 shrink-0", tone.warn)} />;

/** A part looked up only when it is wanted, as a line that opens. */
function Fold({ label, children }: { label: string; children: ReactNode }) {
  return <Disclosure label={<span className={cn(sheetType.aside, sheetInk[2])}>{label}</span>}>{children}</Disclosure>;
}

/** A plan's steps in order, each beside its check. A step that a revert does not undo says so there. */
function Steps({ plan, task, roots, repos }: { plan: Plan; task: Task; roots: PathRoots; repos: boolean }) {
  const held = buildSteps(task);
  return (
    <SheetPart label={count(plan.steps.length, "step")}>
      <Claims>
        {plan.steps.map((step, index) => (
          <ClaimRow
            key={index}
            mark={<span className={cn("w-full text-center tabular-nums", sheetType.aside, sheetInk[2])}>{index + 1}</span>}
            item={planStepKey(held, step.title, index)}
            claim={
              <div>
                {step.title}
                {step.owner === "you" ? <span className={cn("font-semibold", space.ml[2], type.label)}>You</span> : null}
                {step.afterLanding ? <span className={cn(space.ml[2], type.label, sheetInk[2])}>After it lands</span> : null}
                {repos && step.repo ? <> <RepoChip name={step.repo} /></> : null}
                {step.files.length > 0 ? (
                  <Fold label={count(step.files.length, "file")}>
                    <ul>
                      {step.files.map((file, at) => (
                        <li key={at}><CitedPath cited={file} roots={roots} font={type.code} ink={ink[2]} /></li>
                      ))}
                    </ul>
                  </Fold>
                ) : null}
              </div>
            }
            proof={
              step.oneWay || step.check ? (
                <>
                  {step.oneWay ? (
                    <p className={sheetInk[1]}>
                      <span className={cn("inline-flex align-[-2px]", space.mr[2])}>{WARNING}</span>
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

/** Who and what the plan reaches: the systems it changes, whether a revert undoes it, and a drawing of where. */
function Touches({ plan, task }: { plan: Plan; task: Task }) {
  const heavy = task.tier?.level === "heavy" ? task.tier.why : null;
  return (
    <SheetPart label="What it touches">
      <Claims>
        <ClaimRow mark={PLAIN} claim={plan.risk.reach} />
        {plan.realSystems.map((real, index) => (
          <ClaimRow
            key={index}
            mark={real.step === null ? WARNING : PLAIN}
            claim={`${real.system}: ${real.change}`}
            proof={systemProof(plan, real, task.steps)}
          />
        ))}
        {plan.risk.reversible ? <ClaimRow mark={PLAIN} claim="It can be undone" proof={plan.risk.undo} /> : null}
        {heavy ? <ClaimRow mark={PLAIN} claim="It gets the full checks" proof={`The task is heavy: ${heavy}.`} /> : null}
      </Claims>
      {plan.structure.length > 0 ? <Diagrams body={plan} only="where" open /> : null}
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
  const earlier = earlierRevisions(artifact).reverse();
  return (
    <div className="flex flex-col">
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
      {drawsAny({ ...plan, structure: [] }) ? <Diagrams body={plan} only="rest" /> : null}
      {held.length > 0 ? (
        <Fold label={`What a second agent doubted, and holds: ${held.length} of ${plan.doubts.length}`}>
          <Claims>
            {held.map((doubt, index) => (
              <ClaimRow key={index} claim={doubt.claim} proof={doubt.reason} />
            ))}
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
    </div>
  );
}

/** What nobody checked, and what was checked and does not hold: read before any choice. */
function Unchecked({ artifact }: { artifact: PlanArtifact }) {
  const { unverified } = artifact.body.risk;
  const failing = failingDoubts(artifact);
  if (unverified.length + failing.length === 0) return null;
  return (
    <div className={space.pt[3]}>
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
    </div>
  );
}

function PlanSheet({ threadId, task, artifact }: { threadId: string; task: Task; artifact: PlanArtifact }) {
  const rpc = useRpc<typeof rpcContract>();
  const roots = usePathRoots(threadId);
  const plan = artifact.body;
  const [picks, setPicks] = useState<(number | null)[]>(() => plan.decisions.map(() => null));
  const [writing, setWriting] = useState(false);
  const [note, setNote] = useState("");
  const press = useAct();
  const left = choicesLeft(picks);
  const typed = note.trim();
  const undo = planUndo(plan);
  // A repo's name says something only when the plan spans more than one.
  const repos = spansRepos([...plan.steps.map((step) => step.repo), ...plan.approach.map((change) => change.repo)]);
  const quiet = useQuietLine("Plan to approve", userPhaseSince(task), artifact.version > 1 ? `Version ${artifact.version}` : null, undo ? <Warned>{undo}</Warned> : "Can be undone");
  const oneWay = oneWaySteps(plan);
  const decide = (decision: "approve" | "send-back", words: string | null, showId?: string) =>
    rpc.call("plan_decide", { threadId, version: artifact.version, decision, choices: picks.map((pick) => pick ?? 0), note: words, ...(showId ? { showId } : {}) });
  return (
    <Sheet
      quiet={quiet}
      question={planQuestion(plan)}
      why={
        <div className={cn("flex flex-col", space.gap[1])}>
          <p>{task.intent ?? plan.intent}</p>
          {undo ? (
            <p>
              {oneWay.map((number) => <span key={number} className={sheetInk[1]}>Step {number}: {plan.steps[number - 1]?.title}. </span>)}
              {plan.risk.undo}
            </p>
          ) : null}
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
            choice={picks[index] ?? null}
            locked={press.pending}
            onChoose={(option) => setPicks((now) => now.map((pick, at) => (at === index ? option : pick)))}
          />
          {decision.plain ? (
            <Fold label="The question in Claude's exact words">
              <p className={cn("whitespace-pre-wrap [overflow-wrap:anywhere]", sheetType.body, sheetInk[1])}>{decision.question}</p>
            </Fold>
          ) : null}
        </SheetPart>
      )) : null}
      proof={
        <>
          <Steps plan={plan} task={task} roots={roots} repos={repos} />
          <Touches plan={plan} task={task} />
          <LeftOut plan={plan} roots={roots} />
          <Background artifact={artifact} task={task} roots={roots} repos={repos} />
        </>
      }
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
