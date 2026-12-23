// The one frame every pane is drawn in, read top to bottom in the same order:
// the goal (the agreed intent), then what the user decides, numbered, each
// with the facts that decide it, and last one "For reference" fold, which
// holds the notices and the brief before the folded sections. What goes
// where is data (sections.ts): an open section is evidence for the pane's own
// decision, a folded one is reference. Inside the fold, a repo's diff (each repo
// and each file one row), the evidence and a change to an answer open on one more press.
import { useContext, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Card, Disclosure, ink, Section, space, Text, tone, type, Written } from "./ui";
import type { Shown } from "./sections";
import { RowSelector } from "./panel";

/** One thing the user decides on a pane: the question, and what decides it with its controls. */
export interface Ask {
  key: string;
  question: string;
  /** The question in plain words, drawn above it; null when the session gave none. */
  plain?: string | null;
  /** Where the ask stands among its kind, as "1 of 5", drawn on its question's line; null when it has none. */
  position?: string | null;
  children?: ReactNode;
  /** The key of the task list's row it is the item of, which the row's press marks and scrolls to. */
  item?: string;
  /** The ask on the new sheet (app/asks), which draws all of itself: its question and its children are not drawn. */
  sheet?: ReactNode;
}

/** The band's state: something waits on the user, it was decided (one quiet line says how), or nothing is theirs. */
export type Band = { tone: "attention" | "muted" } | { tone: "success"; label: string };

/**
 * One ask: a card, its question over what answers it. In a list it carries its number, yellow while it waits; alone
 * (a card in the chief's On you) it has none, is no list item, and says Waits on you on its first line.
 */
export function Numbered({
  number,
  question,
  plain = null,
  position = null,
  waits,
  item,
  children,
}: {
  number: number | null;
  item?: string;
  question: string;
  plain?: string | null;
  position?: string | null;
  waits: boolean;
  children?: ReactNode;
}) {
  // Yellow marks only what waits on the user; a decided ask keeps its place, in grey.
  return (
    <Card
      as={number === null ? "div" : "li"}
      item={item}
      position={position}
      // In a pane's list its yellow number says it waits, as the task's list does: only a card alone (the chief's On you) says it in words.
      waits={waits && number === null}
      title={
        <>
          {/* An ask with its own position ("2 of 3") counts itself: a second number beside it would disagree. */}
          {number === null || position ? null : <span className={cn("tabular-nums", space.mr[2], waits ? tone.you : ink[3])}>{number}</span>}
          {plain ?? question}
        </>
      }
    >
      {/* The plain line heads the ask; the question as Claude wrote it follows, for the user who wants its exact terms. */}
      {plain ? <Written>{question}</Written> : null}
      {children}
    </Card>
  );
}

export function Pane<Id extends string>({
  goal = null,
  goalLabel = "Goal",
  notice = null,
  brief = null,
  lead = null,
  band,
  asks = [],
  final = null,
  status = null,
  shown,
  draw,
  items,
  lines = false,
}: {
  /** The pane's first line: what a colleague's pull request does, on a review. A task's tab has none: its list says the goal. */
  goal?: ReactNode;
  /** What the goal line is: the agreed intent on a task's panes, what a colleague's pull request does on a review. */
  goalLabel?: string;
  /** A line that tells how the pane came to be: a send-back note, a landing, a ticket. First under For reference; null when there is none. */
  notice?: ReactNode;
  /** What the task is about (Brief.tsx), under For reference; null on a pane with none. */
  brief?: ReactNode;
  /** What the evidence answers, drawn before it: the answer sentence on the Answer tab. */
  lead?: ReactNode;
  band: Band;
  /** The user's own choices, before the pane's decision. */
  asks?: Ask[];
  /** The pane's own decision (Approve, Accept, Open): its open sections are drawn under it as evidence. */
  final?: { question: string; action: ReactNode } | null;
  /** Where things stand, in open lines under the band: whose move it is, how far the steps are, or how the pane's artifact came to be. */
  status?: ReactNode;
  /** The sections this pane shows now, from its table. */
  shown: Shown<Id>;
  /** How each section is drawn. */
  draw: Record<Id, () => ReactNode>;
  /** The keys of the task list's rows whose items each section draws: a section folded to a line opens while one of them is selected. */
  items?: Partial<Record<Id, readonly string[]>>;
  /** A task's tab: each section but the decision's first is one line, as the task's list holds the rest of the story. */
  lines?: boolean;
}) {
  // A task's tab keeps the decision's first piece of evidence open and shows each other section as one line that
  // opens on a press; with no decision of its own, every section is such a line. Its own matter stays whole.
  const asLine = (index: number, whole: boolean) => lines && !whole && (final === null || index > 0);
  const selected = useContext(RowSelector)?.selected ?? null;
  const holdsSelected = (id: Id) => selected !== null && (items?.[id]?.includes(selected) ?? false);
  // A fold that holds the selected row's item opens, so the view can show it: it mounts again, open, under a key of its own.
  const foldKey = (id: string, open: boolean) => (open ? `${id}-selected` : id);
  const sections = shown.open.map((section, index) =>
    asLine(index, section.whole === true) ? (
      <Disclosure key={foldKey(section.id, holdsSelected(section.id))} defaultOpen={holdsSelected(section.id)} label={<Text role="label" ink={1}>{section.label}</Text>}>
        {draw[section.id]()}
      </Disclosure>
    ) : (
      <Section key={section.id} label={section.bare ? null : section.label}>
        {draw[section.id]()}
      </Section>
    ),
  );
  const evidence = lead ? [<div key="lead">{lead}</div>, ...sections] : sections;
  const referenceHolds = shown.fold.some((section) => holdsSelected(section.id));
  const reference = notice !== null || brief !== null || shown.fold.length > 0;
  const count = asks.length + (final ? 1 : 0);
  // A sheet carries no number, so the cards around it count without it.
  const cards = asks.filter((ask) => !ask.sheet);
  const waits = band.tone === "attention";
  return (
    <div className={cn("flex flex-col", space.gap[8])}>
      {/* The goal is the pane's title: it needs no label. Another first line (what a pull request does) says what it is. */}
      {goal ? (
        <section className={cn("flex flex-col", space.gap[2])}>
          {goalLabel !== "Goal" ? <h2 className={cn(type.section, ink[1])}>{goalLabel}</h2> : null}
          {goal}
        </section>
      ) : null}
      {count > 0 || evidence.length > 0 || status || band.tone === "success" ? (
        <section className={cn("flex flex-col", space.gap[6])}>
          {/* What waits on the user is marked by its yellow number, not by one more heading. A decided pane says so in one quiet line. */}
          {band.tone === "success" ? <p className={cn(type.label, tone.ok)}>{band.label}</p> : null}
          {status}
          {count > 0 ? (
            <ol className={cn("flex flex-col", space.gap[6])}>
              {asks.map((ask) =>
                ask.sheet ? (
                  <li key={ask.key} data-item={ask.item}>{ask.sheet}</li>
                ) : (
                  <Numbered key={ask.key} number={cards.indexOf(ask) + 1} question={ask.question} plain={ask.plain} position={ask.position} waits={waits} item={ask.item}>
                    {ask.children}
                  </Numbered>
                ),
              )}
              {final ? (
                <Numbered number={cards.length + 1} question={final.question} waits={waits}>
                  {evidence.length > 0 ? <div className={cn("flex flex-col", space.gap[4])}>{evidence}</div> : null}
                  {final.action}
                </Numbered>
              ) : null}
            </ol>
          ) : null}
          {!final && evidence.length > 0 ? <div className={cn("flex flex-col", space.gap[4])}>{evidence}</div> : null}
        </section>
      ) : null}
      {reference ? (
        <Disclosure key={foldKey("reference", referenceHolds)} defaultOpen={referenceHolds} label={<Text role="label" ink={2}>For reference</Text>}>
          <div className={cn("flex flex-col", space.gap[6], space.pt[2])}>
            {notice}
            {brief}
            {shown.fold.map((section) => (
              <Section key={section.id} label={section.bare ? null : section.label}>
                {draw[section.id]()}
              </Section>
            ))}
          </div>
        </Disclosure>
      ) : null}
    </div>
  );
}
