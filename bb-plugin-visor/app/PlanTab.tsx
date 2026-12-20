// The Build tab: the user's choices and Approve, numbered, then
// the plan itself, open in every state: how it goes about it, its steps, what it
// leaves out, its risk and its diagrams. What the plan rests on, every doubt
// and its revisions fold under For reference (PLAN_SECTIONS).
import { useState, type ReactNode } from "react";
import { useRpc, type ExperimentalThreadTabProps } from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import { count, type PlanArtifact, type Step, type Ticket, type Tier } from "../model";
import { planConfirm } from "../read/asks";
import { buildSteps } from "../read/move";
import { planStepKey } from "../read/workflow";
import { useTask, useTaskClosed } from "./data";
import { ClosedLine, PaneFrame, Danger, DecideBar, EmptyPane } from "./frame";
import { Chip, Choice, Disclosure, ink, Line, Lines, space, Text, tone, type } from "./ui";
import { RepoChip, spansRepos } from "./glyphs";
import { Pane } from "./Pane";
import { briefOf } from "./Brief";
import { earlierRevisions, failingDoubts, heldDoubts, PLAN_SECTIONS, planStateLines, sectionsOf, type PlanSection } from "./sections";
import { Diagrams } from "./Structure";
import { CitedPath, Source, usePathRoots, type PathRoots } from "./CitedPath";
import { useStageParts, type StageParts } from "./StageParts";

/** One step's title, owner and file count; its check and files open on a press. A step with neither is its title alone. */
function PlanStep({ number, step, repo, roots }: { number: number; step: PlanArtifact["body"]["steps"][number]; repo: ReactNode; roots: PathRoots }) {
  const title = (
    <span className={cn("flex min-w-0 items-start", space.gap[3])}>
      <span className={cn("w-4 shrink-0 text-right", type.mono, ink[3])}>{number}</span>
      <span className="min-w-0">
      {step.title}
      {step.owner === "you" ? <span className={cn(space.ml[2], type.label, tone.you)}>You</span> : null}
      {step.afterLanding ? <span className={cn(space.ml[2], type.label, ink[2])}>After it lands</span> : null}
      {step.files.length > 0 ? <span className={space.ml[2]}><Chip>{count(step.files.length, "file")}</Chip></span> : null}
      </span>
    </span>
  );
  if (!step.check && step.files.length === 0) {
    return (
      <div className={cn("flex min-w-0 flex-1 items-start", space.gap[2])}>
        {/* A blank the width of a fold's caret, so every step's number stands in one column. */}
        <span aria-hidden="true" className="w-3.5 shrink-0" />
        <span className="min-w-0 flex-1">{title}</span>
        {repo}
      </div>
    );
  }
  return (
    <div className="min-w-0 flex-1">
      <Disclosure label={title} trailing={repo}>
        <div className={cn("flex flex-col", space.gap[1], space.pl[6])}>
          {step.check ? <Text as="p" role="label" ink={2}>Check: {step.check}</Text> : null}
          {step.files.length > 0 ? (
            <Lines>
              {step.files.map((file, index) => (
                <Line key={index}>
                  <CitedPath cited={file} roots={roots} font={type.code} ink={ink[2]} />
                </Line>
              ))}
            </Lines>
          ) : null}
        </div>
      </Disclosure>
    </div>
  );
}

/** How each section of a plan is drawn. Which of them are open is PLAN_SECTIONS. */
function drawPlan(artifact: PlanArtifact, roots: PathRoots, tickets: readonly Ticket[], steps: readonly Step[]): Record<PlanSection, () => ReactNode> {
  const plan = artifact.body;
  // A repo chip says something only when the plan spans more than one repo.
  const repos = spansRepos([...plan.steps.map((step) => step.repo), ...plan.approach.map((change) => change.repo)]);
  /** One claim the plan rests on, marked by whether it holds, with the reason. */
  const doubtLine = (doubt: (typeof plan.doubts)[number], index: number) => (
    <Line
      key={index}
      mark={<Icon name={doubt.holds ? "Check" : "CircleQuestion"} aria-hidden="true" className={cn("size-3.5", doubt.holds ? ink[3] : tone.warn)} />}
    >
      {doubt.claim}
      <span className={cn("block", type.label, ink[2])}>{doubt.reason}</span>
    </Line>
  );
  return {
    revisions: () => (
      <Lines>
        {earlierRevisions(artifact).reverse().map((revision) => (
          <Line key={revision.version} trailing={<span className={cn(type.label, type.mono, ink[3])}>v{revision.version}</span>}>
            {revision.why}
          </Line>
        ))}
      </Lines>
    ),
    diagrams: () => <Diagrams body={plan} open />,
    steps: () => (
      <ol className={cn("flex flex-col", space.gap[1])}>
        {plan.steps.map((step, index) => (
          <li key={index} data-item={planStepKey(steps, step.title, index)} className={cn("flex", type.body, ink[1])}>
            <PlanStep number={index + 1} step={step} repo={repos && step.repo ? <RepoChip name={step.repo} /> : null} roots={roots} />
          </li>
        ))}
      </ol>
    ),
    doubts: () => <Lines>{[...failingDoubts(artifact), ...heldDoubts(artifact)].map(doubtLine)}</Lines>,
    notDoing: () => (
      <Lines>
        {plan.notDoing.map((item, index) => (
          <Line key={index} mark={<Icon name="Minus" aria-hidden="true" className={cn("size-3.5", ink[3])} />} ink={2}>
            {item}
          </Line>
        ))}
        {plan.renames.flatMap((rename) =>
          rename.left.map((kept, index) => (
            <Line key={`${rename.name}:${index}`} mark={<Icon name="Minus" aria-hidden="true" className={cn("size-3.5", ink[3])} />} ink={2}>
              <CitedPath cited={kept.path} roots={roots} font={type.code} ink={ink[1]} dense /> keeps “{rename.name}”: {kept.why}
            </Line>
          )),
        )}
      </Lines>
    ),
    risk: () => (
      <Lines>
        <Danger reversible={plan.risk.reversible} undo={plan.risk.undo} reach={plan.risk.reach} />
        {plan.realSystems.map((real, index) => (
          <Line
            key={`real:${index}`}
            mark={real.step === null ? <Icon name="AlertTriangle" aria-hidden="true" className={cn("size-3.5", tone.warn)} /> : <Icon name="CircleCheck" aria-hidden="true" className={cn("size-3.5", ink[3])} />}
          >
            <span className={ink[2]}>{real.system}: </span>
            {real.change} {real.step === null ? `Not made: ${real.why}` : `Step ${real.step} asks your Go.`}
          </Line>
        ))}
        {failingDoubts(artifact).length > 0 ? (
          <Line mark={<Icon name="CircleQuestion" aria-hidden="true" className={cn("size-3.5", tone.warn)} />}>
            <span className={ink[2]}>Does not hold: </span>
            {count(failingDoubts(artifact).length, "claim")} the plan rests on, in Doubts under For reference.
          </Line>
        ) : null}
        {plan.risk.unverified.map((gap, index) => (
          <Line key={index} mark={<Icon name="CircleQuestion" aria-hidden="true" className={cn("size-3.5", tone.warn)} />}>
            <span className={ink[2]}>Not checked: </span>
            {gap}
          </Line>
        ))}
      </Lines>
    ),
    approach: () => (
      <Lines>
        {plan.approach.map((change, index) => (
          <Line key={index} trailing={repos && change.repo ? <RepoChip name={change.repo} /> : null}>
            {change.text}
          </Line>
        ))}
      </Lines>
    ),
    context: () => (
      <Lines>
        {plan.context.map((fact, index) => (
          <Line key={index}>
            {fact.text}
            {/* Where the fact was read, under it at full width: a chip beside it squeezed the fact and cut the source. */}
            {fact.source ? <span className="block"><Source source={fact.source} tickets={tickets} roots={roots} /></span> : null}
          </Line>
        ))}
      </Lines>
    ),
  };
}

/** The plan's state in open lines under the band: a send-back and its note, a note added to an approval, and why this version changed. */
function PlanState({ artifact }: { artifact: PlanArtifact }) {
  const lines = planStateLines(artifact);
  if (lines.length === 0) return null;
  return (
    <div className={cn("flex flex-col", space.gap[1])}>
      {lines.map((line) => (
        <Text key={line} as="p" role="label" ink={2}>{line}</Text>
      ))}
    </div>
  );
}

function PlanPane({
  brief,
  threadId,
  artifact,
  steps,
  tickets,
  tier,
  stage,
}: {
  brief: ReactNode;
  threadId: string;
  artifact: PlanArtifact;
  /** The task's build steps: a planned step that keeps one shares its row's key. */
  steps: readonly Step[];
  /** The task's tickets: a fact read in one names it by its key. */
  tickets: readonly Ticket[];
  /** The task's tier: a heavy plan says why it waits on the user. */
  tier: Tier | null;
  /** What the pane takes while its plan is the task's home pane (homeOf): a question or Go, the move's act. */
  stage: StageParts;
}) {
  const rpc = useRpc<typeof rpcContract>();
  const roots = usePathRoots(threadId);
  // A closed task's session takes no decision: the plan stays to read, and one line says why nothing is asked.
  const closed = useTaskClosed(threadId);
  const refused = closed && artifact.status === "waiting";
  const waiting = artifact.status === "waiting" && !closed;
  const [choices, setChoices] = useState<number[]>(artifact.choices);
  // Reset only when the artifact itself moves on: a refetch hands over a new
  // array each time, and must not undo a choice the user is making.
  const choicesKey = artifact.choices.join(",");
  const resetKey = `${artifact.version}:${artifact.status}:${choicesKey}`;
  const [seen, setSeen] = useState(resetKey);
  if (seen !== resetKey) {
    setSeen(resetKey);
    setChoices(choicesKey === "" ? [] : choicesKey.split(",").map(Number));
  }
  return (
    <PaneFrame className={cn("flex flex-col", space.gap[5])}>
      <Pane
        lines
        brief={brief}
        status={
          refused ? (
            <>
              <ClosedLine />
              <PlanState artifact={artifact} />
            </>
          ) : (
            <PlanState artifact={artifact} />
          )
        }
        band={
          waiting || stage.attention
            ? { tone: "attention" }
            : artifact.status === "approved"
              ? artifact.by === "plugin"
                ? { label: "Proceeds on your agreed intent", tone: "success" }
                : artifact.by === "chief"
                  ? { label: "The chief approved it for you", tone: "success" }
                  : { label: "You approved it", tone: "success" }
              : { tone: "muted" }
        }
        // A withdrawn plan's decisions ask nothing: the session writes them again in the new plan when they still apply.
        asks={[...stage.asks, ...(artifact.status === "withdrawn" ? [] : artifact.body.decisions).map((decision, index) => ({
          key: `decision-${index}`,
          question: decision.question,
          plain: decision.plain,
          children: (
            <Choice
              label={decision.question}
              options={decision.options}
              recommended={0}
              choice={choices[index] ?? 0}
              locked={!waiting}
              onChoose={(option) => setChoices((current) => current.map((each, at) => (at === index ? option : each)))}
            />
          ),
        }))]}
        final={
          waiting
            ? {
                question: tier?.level === "heavy" ? `Approve this plan? It is heavy: ${tier.why}.` : "Approve this plan?",
                action: (
                  <DecideBar
                    key={artifact.version}
                    approveLabel="Approve"
                    confirm={planConfirm(artifact.body, tier?.level ?? null)}
                    armKey={choices.join(",")}
                    showIn={threadId}
                    onDecide={(decision, note, showId) =>
                      rpc.call("plan_decide", { threadId, version: artifact.version, decision, choices, note, ...(showId ? { showId } : {}) })
                    }
                  />
                ),
              }
            : stage.final
        }
        shown={sectionsOf(PLAN_SECTIONS, artifact)}
        draw={drawPlan(artifact, roots, tickets, steps)}
      />
    </PaneFrame>
  );
}

export function PlanTab({ threadId }: ExperimentalThreadTabProps) {
  const task = useTask(threadId);
  const stage = useStageParts(threadId, task, "plan", task?.plan?.status === "waiting");
  if (task === undefined) return null;
  if (!task?.plan) {
    return (
      <EmptyPane>
        No plan yet. Every task records one here before work starts.
      </EmptyPane>
    );
  }
  return <PlanPane threadId={threadId} artifact={task.plan} steps={buildSteps(task)} tickets={task.tickets} brief={briefOf(task)} tier={task.tier} stage={stage} />;
}

