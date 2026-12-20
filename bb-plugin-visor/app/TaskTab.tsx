// The Build tab once the steps run: the one act to take or the question that
// waits, then the steps, always open. The rest is under For
// reference. What the user means, and all it rests on, is the Intent tab's. What is open is a row of sections.ts. The move, the steps, the diff and Messages each have their own file.
import { useContext } from "react";
import { useRpc, type ExperimentalThreadTabProps } from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import { CheckingState, noCheckSaid, runsNoCheck, shortCommit, type Checking, type Decision, type Task } from "../model";
import { hasLanded, progressOf, taskPaneShows } from "../read/move";
import { ticketProblems, ticketUrlOf } from "../read/tickets";
import { stepKey } from "../read/workflow";
import { useTask, useTaskClosed, useThreadState } from "./data";
import { ink, Line, Lines, space, TicketKey, tone, type } from "./ui";
import { ownersMix } from "./fold";
import { spansRepos } from "./glyphs";
import { Pane } from "./Pane";
import { sectionsOf, TASK_SECTIONS } from "./sections";
import { TaskSources } from "./Sources";
import { ago, PaneFrame } from "./frame";
import { StepGraph } from "./StepGraph";
import { TaskDiff } from "./TaskDiff";
import { StepAlone, Steps, StepRow } from "./TaskSteps";
import { RowSelector } from "./panel";
import { useStageParts } from "./StageParts";
import { CheckRun } from "./BuiltSections";

/** The task's tickets as the tracker last showed them: where each stands, and what went wrong with it. */
function Tickets({ task }: { task: Task }) {
  if (task.tickets.length === 0) return null;
  return (
    <ul className={cn("flex flex-col", space.gap[1])}>
      {task.tickets.map((ticket) => (
        <li key={ticket.key} className={cn("flex flex-wrap items-center", space.gapX[2], type.label)}>
          <TicketKey ticketKey={ticket.key} url={ticketUrlOf(task.tickets, ticket.key)} />
          {ticket.status ? <span className={ink[2]}>{ticket.status}</span> : null}
        </li>
      ))}
      {ticketProblems(task.tickets, task.cardText).map(({ text, keys }) => (
        <li key={text} className={cn("flex items-start", space.gap[2], type.label, tone.warn)}>
          <Icon name="AlertTriangle" aria-hidden="true" className="size-3.5 shrink-0" />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {keys.map((key, index) => (
              <span key={key}>
                {index > 0 ? ", " : null}
                <TicketKey ticketKey={key} url={ticketUrlOf(task.tickets, key)} />
              </span>
            ))}
            {keys.length > 0 ? ": " : null}
            {text}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function TaskTab({ threadId }: ExperimentalThreadTabProps) {
  const rpc = useRpc<typeof rpcContract>();
  const task = useTask(threadId);
  const { working } = useThreadState(threadId);
  // A closed task's session takes no step marked: the steps stay to read, with no toggle.
  const closed = useTaskClosed(threadId);
  const stage = useStageParts(threadId, task, "task");
  // Only the task page selects a row: a pressed step opens there.
  const selected = useContext(RowSelector)?.selected ?? null;
  if (!task || !taskPaneShows(task)) return null;
  const pressed = task.steps.findIndex((_, index) => stepKey(index) === selected);
  const pressedStep = task.steps[pressed];
  // Every pressed step opens alone; a started step shows the files its plan step names, with their diff.
  const files = pressedStep && pressedStep.state !== "todo" ? (task.plan?.body.steps.find((planned) => planned.title === pressedStep.title)?.files ?? []) : [];
  if (pressedStep) {
    return (
      <PaneFrame>
        <StepAlone threadId={threadId} step={pressedStep} item={stepKey(pressed)} files={files} cites={task.kind === "answer"} />
      </PaneFrame>
    );
  }
  const { next } = progressOf(task.steps, hasLanded(task));
  const showRepo = spansRepos(task.steps.map((each) => each.repo));
  const showOwner = ownersMix(task.steps);
  const row = (index: number) => {
    const step = task.steps[index];
    if (!step) return null;
    return (
      <StepRow
        key={index}
        item={stepKey(index)}
        step={step}
        isNext={next?.number === index + 1}
        working={working}
        showRepo={showRepo}
        showOwner={showOwner}
        onToggle={
          step.owner === "you" && !closed
            ? () => rpc.call("step_set", { threadId, index, state: step.state === "done" ? "todo" : "done" })
            : null
        }
      />
    );
  };
  return (
    <PaneFrame className={cn("flex flex-col", space.gap[5])}>
      <Pane
        lines
        notice={task.tickets.length > 0 ? <Tickets task={task} /> : null}
        band={stage.attention ? { tone: "attention" } : { tone: "muted" }}
        asks={stage.asks}
        final={stage.final}
        shown={sectionsOf(TASK_SECTIONS, task)}
        draw={{
          steps: () => <Steps count={task.steps.length} row={row} />,
          graph: () => <StepGraph steps={task.steps} />,
          diff: () => <TaskDiff threadId={threadId} />,
          check: () => (task.checking ? <CheckList checking={task.checking} /> : null),
          withdrawn: () => <WithdrawnList decisions={task.decisions} />,
          sources: () => <TaskSources threadId={threadId} />,
        }}
      />
    </PaneFrame>
  );
}

/**
 * The last report's check: while it runs, what runs on which commit and since when; once it ended, each repo's run as
 * the Evaluate tab draws it. A report refused before any check ran shows why.
 */
function CheckList({ checking }: { checking: Checking }) {
  const several = checking.commits.length > 1;
  if (checking.ran.length > 0) {
    return <ul className={cn("flex flex-col", space.gap[2])}>{checking.ran.map((each) => <CheckRun key={each.repo} check={each} repo={several ? each.repo : null} />)}</ul>;
  }
  if (checking.state !== CheckingState.running) {
    return <p className={cn("whitespace-pre-wrap [overflow-wrap:anywhere]", type.body, tone.bad)}>{checking.outcome}</p>;
  }
  return (
    <Lines>
      {checking.commits.map((each) => (
        <Line key={each.repo} mark={<Icon name="Clock" aria-hidden="true" className={cn("size-3.5", ink[3])} />}>
          {runsNoCheck(each.command) ? noCheckSaid(each.command) : `Check runs, started ${ago(checking.at)} ago`}
          {each.commit ? <span className={cn(type.mono, ink[2])}> at {shortCommit(each.commit)}</span> : null}
          {several ? <span className={cn(space.ml[2], type.label, ink[3])}>{each.repo}</span> : null}
        </Line>
      ))}
    </Lines>
  );
}

/** The questions the session withdrew, each with why it no longer applies. */
function WithdrawnList({ decisions }: { decisions: readonly Decision[] }) {
  return (
    <ul className={cn("flex flex-col", space.gap[2])}>
      {decisions.map((decision) =>
        decision.status === "withdrawn" ? (
          <li key={decision.id} className={cn("flex flex-col", space.gap[1])}>
            <span className={cn("line-through", type.label, ink[2])}>{decision.question}</span>
            <span className={cn(type.body, ink[1])}>Withdrawn by Claude: {decision.why}</span>
          </li>
        ) : null,
      )}
    </ul>
  );
}
