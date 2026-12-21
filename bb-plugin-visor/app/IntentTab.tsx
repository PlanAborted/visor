// The Intent tab: what the user means. The question they answer now, or the
// intent written back for their yes, then all it rests on, open: the brief, the
// ticket's criteria, how the work is judged done, their own words and every
// answer so far. While the task stands on its Intent stage, the pane also takes a question or Go, the move's act
// and Close (StageParts.tsx). What is open is a row of sections.ts.
import type { ExperimentalThreadTabProps } from "@get-bb/plugin-sdk/app";
import type { Task } from "../model";
import { userWordsOf, YOUR_WORDS } from "../read/asked";
import { intentPaneShows } from "../read/move";
import { BRIEF_KEY, CRITERIA_KEY, questionKey, UNDERSTANDING_KEY } from "../read/workflow";
import { useTask } from "./data";
import { AskWords, CriteriaList, SettledList, Understanding, useIntent } from "./Intent";
import { Pane } from "./Pane";
import { briefOf } from "./Brief";
import { groundingOf } from "./Grounding";
import { usePathRoots } from "./CitedPath";
import { INTENT_SECTIONS, sectionsOf } from "./sections";
import { useChief } from "./chief";
import { PaneFrame } from "./frame";
import { useStageParts } from "./StageParts";
import { cn } from "@/lib/utils";
import { Disclosure, ink, Section, space, Text, type } from "./ui";
import { useShortView } from "./panel";
import { ChiefLines } from "./ChiefLine";

export function IntentTab({ threadId }: ExperimentalThreadTabProps) {
  const task = useTask(threadId);
  const intent = useIntent(task, threadId);
  const stage = useStageParts(threadId, task, "intent", intent.ask !== null);
  const roots = usePathRoots(threadId);
  // The short form holds what the intent is judged by; any other row (the brief, a question) opens the whole pane.
  const onPage = useShortView((key) => key === UNDERSTANDING_KEY);
  if (!task || !intentPaneShows(task)) return null;
  // On the task page, once nothing waits on the user here, the view sets their words beside what was built.
  if (onPage && !intent.ask && stage.asks.length === 0 && !stage.final && task.interview?.understanding) {
    return (
      <PaneFrame className={cn("flex flex-col", space.gap[8])}>
        <IntentPage threadId={threadId} task={task} />
        <div>
          <Disclosure label={<Text role="label" ink={2}>All the intent rests on</Text>}>
            <Pane
              lines
              band={intent.ask || stage.attention ? { tone: "attention" } : { tone: "muted" }}
              asks={[...stage.asks, ...(intent.ask ? [intent.ask] : [])]}
              final={stage.final}
              status={intent.status}
              shown={sectionsOf(INTENT_SECTIONS, task)}
              draw={{
                brief: () => briefOf(task),
                grounding: () => groundingOf(threadId, task.grounding, task.tickets, roots),
                criteria: () => <CriteriaList criteria={task.interview?.criteria ?? []} tickets={task.tickets} />,
                judged: () => (task.interview ? <Understanding interview={task.interview} /> : null),
                words: () => <AskWords>{userWordsOf(task)}</AskWords>,
                questions: () => (task.interview ? <SettledList threadId={threadId} interview={task.interview} /> : null),
              }}
            />
          </Disclosure>
        </div>
      </PaneFrame>
    );
  }
  return (
    <PaneFrame className={cn("flex flex-col", space.gap[5])}>
      <Pane
        lines
        band={intent.ask || stage.attention ? { tone: "attention" } : { tone: "muted" }}
        asks={[...stage.asks, ...(intent.ask ? [intent.ask] : [])]}
        final={stage.final}
        status={intent.status}
        shown={sectionsOf(INTENT_SECTIONS, task)}
        items={{
          brief: [BRIEF_KEY],
          criteria: [CRITERIA_KEY],
          judged: [UNDERSTANDING_KEY],
          questions: (task.interview?.branches ?? []).map((branch) => questionKey(branch.id)),
        }}
        draw={{
          brief: () => <div data-item={BRIEF_KEY}>{briefOf(task)}</div>,
          grounding: () => groundingOf(threadId, task.grounding, task.tickets, roots),
          criteria: () => <div data-item={CRITERIA_KEY}><CriteriaList criteria={task.interview?.criteria ?? []} tickets={task.tickets} /></div>,
          judged: () => (task.interview ? <div data-item={UNDERSTANDING_KEY}><Understanding interview={task.interview} /></div> : null),
          words: () => <AskWords>{userWordsOf(task)}</AskWords>,
          questions: () => (task.interview ? <SettledList threadId={threadId} interview={task.interview} /> : null),
        }}
      />
    </PaneFrame>
  );
}

/** Your words beside what was built, how it is judged done, and what the chief answered for you. */
function IntentPage({ threadId, task }: { threadId: string; task: Task }) {
  const understanding = task.interview?.understanding;
  const words = userWordsOf(task);
  return (
    <div className={cn("flex flex-col", space.gap[8])}>
      <div className={cn("grid grid-cols-2 max-md:grid-cols-1", space.gap[6])}>
        {words ? (
          <Section label={YOUR_WORDS}>
            <AskWords>{words}</AskWords>
          </Section>
        ) : null}
        <Section label="What was built">
          {task.built ? (
            <Text as="p">{task.built.body.outcome}</Text>
          ) : (
            <p className={cn(type.body, ink[3])}>Not built yet. Agreed: {understanding?.purpose}</p>
          )}
        </Section>
      </div>
      {task.interview ? <div data-item={UNDERSTANDING_KEY}><Understanding interview={task.interview} /></div> : null}
      <ChiefLines threadId={threadId} kinds={["intent"]} />
    </div>
  );
}

/** The Intent tab shows on a task's own thread from its start, on every task that is not mechanic. */
export function useIntentTabVisible({ threadId }: ExperimentalThreadTabProps): boolean {
  const chief = useChief();
  const task = useTask(threadId);
  return chief?.threadId !== threadId && intentPaneShows(task);
}
