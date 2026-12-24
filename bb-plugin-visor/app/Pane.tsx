// The frame a drafted review is read and decided in, on the Reviews page: what the pull request does, then the user's
// send with the evidence that decides it, and last one "For reference" fold. What goes where is data (REVIEW_SECTIONS in
// sections.ts). A task draws on sheets (app/asks, record.tsx), and this goes with the step that takes the Reviews page
// from the mockup.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Card, Fold, Hung, ink, Section, space, tone, type } from "./ui";
import type { Shown } from "./sections";

export function Pane<Id extends string>({ does, submitted = null, final = null, shown, draw }: {
  /** What the pull request does, in a line. */
  does: ReactNode;
  /** How the review went out, once it did. */
  submitted?: ReactNode;
  /** The send, with the question it answers; null once it went out. */
  final?: { question: string; action: ReactNode } | null;
  /** The sections shown now, from their table. */
  shown: Shown<Id>;
  /** How each section is drawn. */
  draw: Record<Id, () => ReactNode>;
}) {
  const sections = (of: Shown<Id>["open"]) => of.map((section) => (
    <Section key={section.id} label={section.bare ? null : section.label}>{draw[section.id]()}</Section>
  ));
  const evidence = shown.open.length > 0 ? <div className={cn("flex flex-col", space.gap[4])}>{sections(shown.open)}</div> : null;
  return (
    <div className={cn("flex flex-col", space.gap[8])}>
      <section className={cn("flex flex-col", space.gap[2])}>
        <h2 className={cn(type.section, ink[1])}>What it does</h2>
        {does}
      </section>
      <section className={cn("flex flex-col", space.gap[6])}>
        {submitted ? <p className={cn(type.label, tone.ok)}>Submitted</p> : null}
        {submitted}
        {final ? (
          <ol>
            <Card as="li" title={<><span className={cn("tabular-nums", space.mr[2], tone.you)}>1</span>{final.question}</>}>
              {evidence}
              {final.action}
            </Card>
          </ol>
        ) : evidence}
      </section>
      {shown.fold.length > 0 ? <Hung><Fold title="For reference">{sections(shown.fold)}</Fold></Hung> : null}
    </div>
  );
}
