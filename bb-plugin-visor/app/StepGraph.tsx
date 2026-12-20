// The steps as a graph: which repo each works in, their order, and which waits on another task. It shows only when
// that says more than the list: a step waits on another task, or the steps span two repos or more (drawsSteps).
import { count, type Step } from "../model";
import { stepsMermaid } from "../read/mermaid";
import { Folded } from "./Structure";
import { Text } from "./ui";

export function StepGraph({ steps }: { steps: readonly Step[] }) {
  const waits = steps.filter((step) => step.waitsOn !== null).length;
  const repos = new Set(steps.flatMap((step) => (step.repo ? [step.repo] : []))).size;
  const summary = [repos > 1 ? count(repos, "repo") : null, waits > 0 ? `${waits} waiting on another task` : null].filter(Boolean).join(" · ");
  return (
    <Folded
      label="Steps and what they wait on"
      summary={summary}
      source={stepsMermaid(steps)}
      legend={
        <Text as="p" role="label" ink={3}>
          box: a repo · arrow: the order · dashed arrow: a wait on another task · cyan: done · dashed: waiting · faded: to do
        </Text>
      }
    />
  );
}
