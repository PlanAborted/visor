// The step list: a task's workflow, and the steps of the stage in hand (read/workflow.ts gives its rows).
//
// Every row is a thing and its state. The state is the row's mark, one of eight, and, when the mark is not enough,
// one line under its title: a lead in the state's colour ("Drafted, for you to approve.") and what it is about. A row
// that waits on the user carries one press, which opens the tab where they read it and decide. A row opens its tab on a press, and a stage row shows it with a chevron; a fold row opens in place, as the
// steps it holds. The steps of a stage follow it
// one step in, on a rail of their own, with the same row height and the same gap as the stages, so the two levels read
// as one list. The one thing the list holds besides its rows is a drafted message, with its Send press, under its own
// row: it is sent where the task waits. When a tab holds the rest, a row's line is cut at two lines, and at three on a row that waits on the
// user: the list never grows with what a thing says.
import { useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { Chip } from "./Box";
import { Button } from "./Button";
import { ExternalLink } from "./Choice";
import { control, fill, ink, radius, surface, tone, type } from "./tokens";
import type { RowState, StepRow } from "../../read/workflow";

/** A press on a row opens its tab, to read; a press on its one button takes the row's act, or opens the tab when it has none. */
interface Presses {
  open: (row: StepRow) => void;
  press: (row: StepRow) => void;
}

/** The folds the user opened in the list, and the press that opens one. */
interface Folds {
  opened: ReadonlySet<string>;
  open: (key: string) => void;
  /** Whether a row's press marks an item of its own in its view. */
  itemOf: (key: string) => boolean;
  /** The drafted message and its Send press, drawn under the row that sends it. */
  sending: ReactNode;
}

const LABEL: Record<RowState, string> = {
  todo: "To come",
  working: "At work",
  you: "Waits on you",
  other: "Waits on someone else",
  done: "Done",
  stopped: "Stopped",
  skipped: "Skipped",
  held: "Set aside",
};

/** A row's mark, 16 px: every state has its own shape, so no state is told by its colour alone. A step's mark in its tab is the same. */
export function RowMark({ state, live = false }: { state: RowState; live?: boolean }) {
  const label = LABEL[state];
  if (state === "done") return <Icon name="CircleCheck" aria-label={label} className={cn("size-4", tone.ok)} />;
  if (state === "other") return <Icon name="Clock" aria-label={label} className={cn("size-4", ink[3])} />;
  if (state === "stopped") return <Icon name="CircleX" aria-label={label} className={cn("size-4", tone.bad)} />;
  if (state === "skipped") return <Icon name="Minus" aria-label={label} className={cn("size-4", ink[4])} />;
  if (state === "held") return <Icon name="Pause" aria-label={label} className={cn("size-4", ink[2])} />;
  if (state === "working" && live) return <Icon name="Spinner" aria-label={label} className={cn("size-4 animate-spin", tone.claude)} />;
  if (state === "you") {
    // The user's mark is the yellow dot every surface uses for "Your move", here at a rail's size.
    return (
      <svg viewBox="0 0 16 16" role="img" aria-label={label} className={cn("size-4", tone.you)}>
        <circle cx="8" cy="8" r="7.25" fill="currentColor" opacity="0.25" />
        <circle cx="8" cy="8" r="4.25" fill="currentColor" />
      </svg>
    );
  }
  if (state === "working") {
    return (
      <svg viewBox="0 0 16 16" role="img" aria-label={label} className={cn("size-4", tone.claude)}>
        <circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="8" cy="8" r="3" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 16 16" role="img" aria-label={label} className={cn("size-4", ink[4])}>
      <circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2.6 2.3" />
    </svg>
  );
}

/** The ink of a row's title: a done row and the row in hand read in full ink, its mark says which; one to come or skipped is dimmer. */
function titleInk(state: RowState, stage: boolean): string {
  if (state === "skipped") return stage ? ink[2] : ink[3];
  if (state === "todo") return stage ? ink[3] : ink[2];
  return ink[1];
}

function Row({ row, stage, first, last, on, selected, folds, items }: { row: StepRow; stage: boolean; first: boolean; last: boolean; on?: Presses; selected: string | null; folds: Folds; items: boolean }) {
  const chosen = row.key === selected;
  const inHand = row.state !== "done" && row.state !== "skipped" && row.state !== "todo";
  const leadTone = row.state === "you" ? tone.you : row.state === "stopped" ? tone.bad : ink[2];
  // One line of the title is 18 px at a desk and 20 px under a finger: what sits beside it takes that height.
  const beside = "flex h-[18px] shrink-0 items-center max-md:h-5";
  const title = row.link && row.linkTitle ? <ExternalLink url={row.link.url} dense>{row.link.label}</ExternalLink> : row.title;
  const head = (
    <>
      <span className="flex items-start gap-2">
        <span className={cn("min-w-0 flex-1 [overflow-wrap:anywhere]", stage ? type.section : type.body, titleInk(row.state, stage), !stage && inHand && "font-medium")}>{title}</span>
        {row.repo ? <span className={beside}><Chip>{row.repo}</Chip></span> : null}
        {row.trailing ? <span className={cn(beside, type.label, "tabular-nums", ink[3])}>{row.trailing}</span> : null}
        {row.opens && stage ? (
          <span className={beside}>
            <Icon name="ChevronRight" aria-hidden="true" className={cn("size-3.5", ink[4])} />
          </span>
        ) : null}
      </span>
      {row.lead || row.about ? (
        <span className={cn("mt-0.5", row.code ? cn("block truncate", type.code, ink[3]) : cn(!row.opens ? "block" : row.state === "you" ? "line-clamp-3" : "line-clamp-2", stage ? type.body : type.label, "[overflow-wrap:anywhere]", row.state === "done" && !stage ? ink[3] : ink[2]))}>
          {row.lead ? <span className={leadTone}>{row.lead}</span> : null}
          {row.lead && row.about ? " " : null}
          {row.about}
        </span>
      ) : null}
    </>
  );
  // A row is 26 px tall at a desk and 44 px under a finger, whatever its level: 4 or 12 px above and below its text.
  const pad = "py-1 max-md:py-3";
  // A row whose title is a link opens nothing itself: a button may not hold a link.
  const opens = row.opens && !(row.link && row.linkTitle);
  return (
    <li data-item={items ? row.key : undefined} className="flex gap-2 max-md:gap-3">
      {/* The stages share one track: a stub from the stage before, the mark, and a line on to the stage after. A step has its mark alone: no line runs down beside its text. */}
      <span className="flex w-4 shrink-0 flex-col items-center">
        <span aria-hidden="true" className={cn("h-[5px] shrink-0 max-md:h-[14px]", stage && "w-px", stage && !first && fill.none)} />
        <RowMark state={row.state} live={row.live ?? false} />
        {stage ? <span aria-hidden="true" className={cn("w-px flex-1", last ? "" : fill.none)} /> : null}
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        {row.folded ? (
          <button type="button" data-fold={row.key} onClick={() => folds.open(row.key)} className={cn("-mx-1.5 block cursor-pointer px-1.5 text-left", pad, radius.box, surface.hover, control.focus)}>
            {head}
          </button>
        ) : opens ? (
          <button type="button" data-row={folds.itemOf(row.key) ? row.key : undefined} data-opens={row.opens} data-state={row.state} aria-current={chosen || undefined} onClick={() => on?.open(row)} className={cn("-mx-1.5 block cursor-pointer px-1.5 text-left", pad, radius.box, chosen ? surface.chosen : surface.hover, control.focus)}>
            {head}
          </button>
        ) : (
          <div className={pad}>{head}</div>
        )}
        {row.cta || (row.link && !row.linkTitle) ? (
          <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 pb-2 max-md:pb-3", stage ? type.body : type.label)}>
            {row.cta ? (
              <Button kind="secondary" data-press={row.acts ?? row.pressOpens ?? row.opens} onClick={() => on?.press(row)}>
                {row.cta}
              </Button>
            ) : null}
            {row.link && !row.linkTitle ? <ExternalLink url={row.link.url}>{row.link.label}</ExternalLink> : null}
          </div>
        ) : null}
        {row.sends && folds.sending ? <div data-sends={row.key} className="pb-2 max-md:pb-3">{folds.sending}</div> : null}
        {row.rows?.length ? <Rows rows={row.rows} stage={false} on={on} selected={selected} folds={folds} items={items} /> : null}
      </div>
    </li>
  );
}

function Rows({ rows, stage, on, selected, folds, items }: { rows: readonly StepRow[]; stage: boolean; on?: Presses; selected: string | null; folds: Folds; items: boolean }) {
  // An opened fold, or one that holds the selected row, shows its rows in its place.
  const shown = rows.flatMap((row) => (row.folded && (folds.opened.has(row.key) || row.folded.some((each) => each.key === selected)) ? row.folded : [row]));
  return (
    <ol>
      {shown.map((row, index) => (
        <Row key={row.key} row={row} stage={stage} first={index === 0} last={index === shown.length - 1} on={on} selected={selected} folds={folds} items={items} />
      ))}
    </ol>
  );
}

/**
 * The list: its stages, each followed by its steps, the row the user selected marked. items: the list is drawn in a
 * stage's view, and each row is the item of the task list's row of its key. sending: the drafted message and its Send
 * press, which the list draws under the row of the message.
 */
export function StepList({ rows, on, selected = null, items = false, itemOf = () => false, sending = null }: { rows: readonly StepRow[]; on?: Presses; selected?: string | null; items?: boolean; itemOf?: (key: string) => boolean; sending?: ReactNode }) {
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const folds: Folds = { opened, open: (key) => setOpened((keys) => new Set([...keys, key])), itemOf, sending };
  return <Rows rows={rows} stage on={on} selected={selected} folds={folds} items={items} />;
}
