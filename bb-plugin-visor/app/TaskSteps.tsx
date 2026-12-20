// The Build tab's steps: each step's row, and every step in one list.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { count, type Step } from "../model";
import { stepProofOf } from "../read/proof";
import { Button, control, Disclosure, Failed, ink, radius, Section, space, surface, tone, type, useAct } from "./ui";
import { TaskDiff } from "./TaskDiff";
import { OwnerGlyph, RepoChip, StepGlyph } from "./glyphs";

export function StepRow({
  step,
  isNext,
  working,
  onToggle,
  showRepo,
  showOwner,
  item,
}: {
  step: Step;
  /** The key the list's row for this step has: a row's press scrolls to it. */
  item: string;
  isNext: boolean;
  working: boolean;
  onToggle: (() => Promise<unknown>) | null;
  /** Whether the row names its repo: only when the task's steps span more than one. */
  showRepo: boolean;
  /** Whether the row names its owner: only when the task's steps are not all one owner's. */
  showOwner: boolean;
}) {
  const toggle = useAct();
  const glyph = <StepGlyph state={step.state} live={working && step.owner === "claude"} />;
  // A done step reads in full ink, its mark says it is done: what it did opens on a press.
  const done = step.state === "done";
  const under = step.state === "waiting" ? step.note : done ? null : step.check ? `Check: ${step.check}` : null;
  return (
    <li data-step data-item={item} className={cn("relative flex last:pb-0", space.gap[3], space.pb[3])}>
      {onToggle ? (
        <Button
          kind="quiet"
          iconOnly
          onClick={() => toggle.run(onToggle)}
          aria-label={step.state === "done" ? "Mark as not done" : "Mark as done"}
          className={cn("relative shrink-0", control.iconPull, radius.dot, surface.raised)}
        >
          {glyph}
        </Button>
      ) : (
        <span className="relative inline-flex h-5 shrink-0 items-center">{glyph}</span>
      )}
      <div className="min-w-0 flex-1">
        {done && step.proof ? (
          <Disclosure label={<span className={ink[1]}>{step.title}</span>}>
            <p className={cn(type.body, ink[2], "[overflow-wrap:anywhere]")}>{stepProofOf(step).did ?? stepProofOf(step).detail}</p>
          </Disclosure>
        ) : (
          <p
            className={cn(
              type.body,
              (done || (step.state === "todo" && !isNext)) && ink[1],
              (step.state === "doing" || isNext) && cn("font-medium", ink[1]),
            )}
          >
            {step.title}
          </p>
        )}
        {under ? <p className={cn(space.mt[1], type.label, ink[2])}>{under}</p> : null}
        <Failed reason={toggle.error} />
      </div>
      <span className={cn("flex h-5 shrink-0 items-center", space.gap[2])}>
        {showRepo && step.repo ? <RepoChip name={step.repo} /> : null}
        {showOwner ? (
          <OwnerGlyph
            owner={step.owner}
            className={
              step.owner === "you" && (step.state === "todo" || step.state === "doing")
                ? tone.you
                : ink[3]
            }
          />
        ) : null}
      </span>
    </li>
  );
}

/**
 * A step pressed on the task page, alone in the view: its title, what it did in a plain line (or what it waits on, or
 * what proves it done), the raw detail behind it on a press, and, when its plan step names files, their diff on a press,
 * each file named once.
 */
export function StepAlone({ threadId, step, item, files, cites }: { threadId: string; step: Step; item: string; files: readonly string[]; cites: boolean }) {
  const done = step.state === "done";
  const proof = stepProofOf(step, cites);
  const said = done ? proof.did : step.state === "waiting" ? step.note : step.check;
  return (
    <article data-item={item} className={cn("flex flex-col", space.gap[6])}>
      <h2 className={cn("flex items-start", space.gap[2], type.goal, ink[1])}>
        <span className="inline-flex h-6 shrink-0 items-center">
          <StepGlyph state={step.state} live={false} />
        </span>
        {step.title}
      </h2>
      <Section label={done ? "What it did" : step.state === "waiting" ? "Waits on" : "Done when"}>
        <div className={cn("flex flex-col", space.gap[2])}>
          {said ? <p className={cn(type.body, ink[1])}>{said}</p> : <p className={cn(type.label, ink[3])}>{done ? "No plain line recorded." : "Nothing recorded."}</p>}
          {done && proof.detail ? (
            <Disclosure label={<span className={ink[2]}>Raw detail</span>}>
              <p className={cn("whitespace-pre-wrap [overflow-wrap:anywhere]", type.label, ink[2])}>{proof.detail}</p>
            </Disclosure>
          ) : null}
        </div>
      </Section>
      {files.length > 0 ? (
        <Disclosure label={<span className={ink[1]}>Show diff of {count(files.length, "file")}</span>}>
          <TaskDiff threadId={threadId} only={files} />
        </Disclosure>
      ) : null}
    </article>
  );
}

/** Every step in one list, done or not. */
export function Steps({ count, row }: { count: number; row: (index: number) => ReactNode }) {
  return (
    <ol>
      {Array.from({ length: count }, (_, index) => row(index))}
    </ol>
  );
}
