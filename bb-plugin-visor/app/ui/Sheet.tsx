// The sheet: the one shape every ask takes, and every stage of a task that asks nothing, a calm one. Its slots, always
// in this order: the quiet line, the question, why it is asked, the choice, what nobody checked, the proof, what is
// looked up only when wanted, and the bar, which says what follows the press and holds the presses. The bar stands
// outside what scrolls, so it covers no word. An empty slot draws nothing. On a row, what is claimed stands first and
// what shows it second: beside it where the sheet is wide enough, under it where it is not.
//
// Every size, corner and colour is read from the mockup the user approved (tokens.ts: sheetType, sheetInk, frame, corner).
import { createContext, useCallback, useContext, useRef, type ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { Button, InBar, Labels } from "./Button";
import { COLUMNS, PROOF } from "./columns";
import { OnSheet } from "./Field";
import { Behind, FoldDepth, HoldPlace, type FoldPart } from "./Fold";
import { Mark, type MarkName } from "./Mark";
import { control, corner, edge, frame, line, sheetInk, sheetType, tone } from "./tokens";
import { Touch, touch } from "./touch";

/** Why the ask on the page is the first of those that wait, said at the end of its quiet line; null where it is not. */
export const FirstBecause = createContext<string | null>(null);

/** The task that waits on the ask on the page; null when none does. */
export const Blocks = createContext<string | null>(null);

/** What a page puts around the sheet it draws, all of it in the part that scrolls: a line over it, more parts at its end, and a row after them. */
export interface Around {
  over?: ReactNode;
  behind?: readonly (FoldPart | null)[];
  after?: ReactNode;
}
export const SheetAround = createContext<Around | null>(null);

/**
 * How an ask stands once the user pressed: its sheet stays as it was, quiet, with the answer behind the question, and
 * `bar` (a DidBar) in the place of its presses. Null while it waits.
 */
export interface Decided {
  /** When it was decided, in place of the quiet line. */
  line: string;
  /** What the user answered, behind the question. */
  answer: string | null;
  /** The user's own words, in place of why it was asked. */
  words: { label: string; text: string } | null;
  bar: ReactNode;
}
export const DecidedSheet = createContext<Decided | null>(null);

/** What a decided sheet still says, in the quiet ink: the user reads the answer, and where it goes. */
const WENT = "[&_*:not(svg,svg_*)]:!text-inherit [&_svg]:opacity-70";

export interface SheetSlots {
  /** The kind, how long it has waited, whether it can be undone: short parts on one line. */
  quiet: readonly ReactNode[];
  question: string;
  why?: ReactNode;
  choice?: ReactNode;
  /** What nobody checked, as large and as bright as what was. */
  unchecked?: ReactNode;
  proof?: ReactNode;
  /** What the user does not decide on, read only when it is wanted: one row for each part, at the end. */
  behind?: readonly (FoldPart | null)[];
  /** It asks nothing: its edge is plain. */
  calm?: boolean;
  /** What follows the press and the presses: a SheetBar, or a SheetFoot on a calm sheet. */
  bar: ReactNode;
}

export function Sheet({ quiet, question, why = null, choice = null, unchecked = null, proof = null, behind = [], calm = false, bar }: SheetSlots) {
  const first = useContext(FirstBecause);
  const blocks = useContext(Blocks);
  const did = useContext(DecidedSheet);
  const around = useContext(SheetAround);
  const behindIt = [...behind, ...(around?.behind ?? [])];
  const plain = calm || did !== null;
  const parts = did ? [<><Mark name="past" small />{did.line}</>] : quiet;
  const under = did?.words ? <>{did.words.label}: <b className={cn("font-semibold whitespace-pre-wrap", sheetInk[1])}>{did.words.text}</b></> : why;
  return (
    <section
      data-sheet={did ? "did" : calm ? "calm" : "asks"}
      aria-label={question}
      className={cn("@container flex h-full min-h-0 min-w-0 flex-col overflow-hidden border max-md:border-0", corner.sheet, frame.sheet, frame.letters, plain ? edge.plain : edge.asks)}
    >
      <SheetAround.Provider value={null}>
      <OnSheet.Provider value={true}>
      {/* A sheet that stands in a fold is a card of its own: its rows are drawn as on the page. */}
      <FoldDepth.Provider value={0}>
      <ScrollBody>
        <header>
          {around?.over}
          <div className={cn("mb-3.5 flex justify-between gap-4 max-md:mb-2", sheetType.quiet, sheetInk[2])}>
            <p className="flex flex-wrap items-center gap-y-0.5 [&_button]:-my-1 max-md:[&_button]:-my-[13px]">
              {parts.map((part, index) => (
                <span key={index} className="inline-flex items-center max-md:has-[[data-loud]]:basis-full">
                  {index > 0 ? <span aria-hidden="true" className={cn("px-[7px] max-md:has-[+[data-part]_[data-loud]]:hidden", sheetInk[3])}>·</span> : null}
                  <span data-part className="inline-flex items-center gap-[5px]">{part}</span>
                </span>
              ))}
            </p>
            {first && !plain ? <p className="shrink-0 max-md:hidden">{first}</p> : null}
          </div>
          <h3 className={cn("max-w-[620px] text-balance [overflow-wrap:anywhere]", sheetType.question, did?.answer ? sheetInk[2] : sheetInk[1])}>
            {did?.answer ? <>{/[.?!]$/.test(question) ? question : `${question}.`} <span className={sheetInk[1]}>{did.answer}</span></> : question}
          </h3>
          {under ? <div className={cn("mt-2 max-w-[600px] text-pretty [overflow-wrap:anywhere] max-md:mt-1.5", sheetType.why, sheetInk[2])}>{under}</div> : null}
          {blocks && !plain ? <p className={cn("mt-2", sheetType.small, sheetInk[2])}>Blocks <b className={cn("font-semibold", sheetInk[1])}>{blocks}</b></p> : null}
        </header>
        {/* One tree before the press and after it, so nothing the user opened shuts. What was pressed is pressed: the choice stays to read. */}
        <div inert={did !== null} className={cn("contents [&>*]:shrink-0", did && sheetInk[2], did && WENT)}>{choice}</div>
        <div className={cn("contents [&>*]:shrink-0", did && sheetInk[2], did && WENT)}>{unchecked}{proof}</div>
        {behindIt.some((part) => part !== null) || around?.after ? <div><Behind parts={behindIt} />{around?.after}</div> : null}
      </ScrollBody>
      {/* Kept behind the decided sheet's own bar: a press taken back finds the words that were typed. */}
      <div className={did ? "hidden" : "contents"}>{bar}</div>
      {did?.bar}
      </FoldDepth.Provider>
      </OnSheet.Provider>
      </SheetAround.Provider>
    </section>
  );
}

/**
 * One part of a sheet under its own heading. `seen` heads the second column ("What was seen"), and the heading then
 * stands over the claims; `side` is one quiet line under the heading. `table`: the two only name the columns, both quiet.
 */
export function SheetPart({ label, seen = null, side = null, table = false, children }: { label: string; seen?: string | null; side?: ReactNode; table?: boolean; children: ReactNode }) {
  const folded = useContext(FoldDepth) > 0;
  // In a fold, a heading stands under the fold's own title, so it is a step smaller.
  const head = cn(folded ? cn(sheetType.aside, "font-semibold") : sheetType.part, sheetInk[1]);
  return (
    <section className={cn("flex flex-col", folded && "pt-2 first:pt-0")}>
      {seen ? (
        <div className={cn(COLUMNS, "items-end pb-1.5", folded && "md:-ml-7", table ? "max-md:hidden" : "max-md:block")}>
          <h4 data-quiet-heading={table ? "" : undefined} className={cn("col-start-2", table ? cn(sheetType.small, sheetInk[2]) : head)}>{label}</h4>
          <p className={cn("hidden pl-5 @xl:block", sheetType.small, sheetInk[2])}>{seen}</p>
        </div>
      ) : (
        <h4 className={cn("mb-1.5", head)}>{label}</h4>
      )}
      {side ? <p className={cn("-mt-0.5 mb-2", sheetType.small, sheetInk[2])}>{side}</p> : null}
      {children}
    </section>
  );
}

/** How a claim stands: seen to be so, known before, not checked by anyone, seen not to be so, or said with nothing to check. */
const CLAIM = { seen: "ok", known: "past", unchecked: "gap", unmet: "bad", said: "none" } as const satisfies Record<string, MarkName>;

/**
 * The box a sheet scrolls in. Where a fold shuts at its end, what is left is shorter than what stands in view, and the
 * browser would pull the page down under the finger: `end`, a mark of one pixel, keeps the box as long as it was, and
 * goes up with the user's own scroll until the content ends under it again.
 */
function ScrollBody({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLSpanElement>(null);
  const inView = () => (box.current ? Math.min(box.current.scrollTop + box.current.clientHeight, box.current.scrollHeight) - 1 : 0);
  const hold = useCallback(() => {
    if (end.current) end.current.style.top = `${inView()}px`;
  }, []);
  const follow = () => {
    if (end.current && inView() < end.current.offsetTop) hold();
  };
  return (
    <HoldPlace.Provider value={hold}>
      <div ref={box} onScroll={follow} data-sheet-body className="relative flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto px-8 pt-7 pb-8 [scrollbar-width:thin] max-md:gap-6 max-md:px-4 max-md:pt-4 max-md:pb-7 [&>*]:shrink-0">
        {children}
        <span ref={end} aria-hidden="true" className="pointer-events-none absolute top-0 left-0 size-px" />
      </div>
    </HoldPlace.Provider>
  );
}

/** A list of claims, each beside its proof: a line between two on a sheet, and in a fold a space alone, its marks in the chevron's column. */
export function Claims({ children }: { children: ReactNode }) {
  const folded = useContext(FoldDepth) > 0;
  return <ul className={folded ? "-ml-7 flex flex-col gap-3" : cn("flex flex-col divide-y divide-border", line.top)}>{children}</ul>;
}

/** One claim and what shows it. `mark` stands in place of its state's own: a step's number, a lock. */
export function ClaimRow({ state = "seen", mark: own = null, item, claim, proof = null }: {
  state?: keyof typeof CLAIM;
  mark?: ReactNode;
  /** The key of the task list's row this row is the item of. */
  item?: string;
  claim: ReactNode;
  proof?: ReactNode;
}) {
  const loud = state === "unchecked" || state === "unmet";
  const folded = useContext(FoldDepth) > 0;
  return (
    <li data-item={item} className={cn(COLUMNS, !folded && "py-2.5 max-md:py-3")}>
      <span className="pt-0.5">{own ?? <Mark name={CLAIM[state]} />}</span>
      {/* With nothing beside it, a claim takes the whole row. */}
      <div className={cn("min-w-0 [overflow-wrap:anywhere]", !proof && "@xl:col-span-2", folded ? sheetType.aside : sheetType.body, sheetInk[1])}>{claim}</div>
      {proof ? <div className={cn(PROOF, sheetType.aside, loud ? sheetInk[1] : sheetInk[2])}>{proof}</div> : null}
    </li>
  );
}

/** The most boxes that stand side by side: with a fifth, a name no longer fits its box on one line. */
const ACROSS = 4;
/** How a part's box says what the work does to it. */
const PART_SAID = { added: "new", changed: "changed", removed: "removed", untouched: "not touched" } as const;

/** The parts the work reaches, in the order a request flows, an arrow between two: side by side while they are few and the sheet is wide, else one under the other. */
export function PartsLine({ parts }: { parts: readonly { id: string; name: string; does: string; change: keyof typeof PART_SAID }[] }) {
  const across = parts.length <= ACROSS;
  const folded = useContext(FoldDepth) > 0;
  return (
    <ol className={cn("mb-2 flex flex-col", across && "@xl:flex-row @xl:items-stretch")}>
      {parts.map((part, index) => (
        <li key={part.id} className={cn("flex min-w-0 flex-col", across && "@xl:flex-1 @xl:flex-row")}>
          {index > 0 ? (
            <span className={cn("grid h-5 w-full place-items-center", across && "@xl:h-auto @xl:w-7 @xl:shrink-0", sheetInk[3])}>
              <Icon name="ArrowRight" aria-hidden="true" className={cn("size-3.5 rotate-90", across && "@xl:rotate-0")} />
            </span>
          ) : null}
          <span className={cn("min-w-0 flex-1 border px-2.5 py-2 [overflow-wrap:anywhere]", corner.row, part.change === "added" ? edge.added : frame.edge, part.change === "removed" && "border-dashed", folded ? sheetType.aside : sheetType.fold, part.change === "removed" ? sheetInk[2] : sheetInk[1])}>
            {part.name}
            <small className={cn("block", sheetType.small, sheetInk[2])}>
              {`${PART_SAID[part.change]}${part.change === "untouched" ? "" : `: ${part.does}`}`}
            </small>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** A row's number, in the place of its mark. */
export function RowNumber({ children }: { children: ReactNode }) {
  return <span className={cn("block text-right tabular-nums", sheetType.small, sheetInk[2])}>{children}</span>;
}

/** The options of an ask, one effect each. None is picked until the user picks it: the recommended one carries the word, and why. */
export function SheetChoice({ label, options, recommended = null, reason = null, choice, locked = false, onChoose }: {
  label: string;
  options: readonly { label: string; effect?: string }[];
  recommended?: number | null;
  /** Why the recommended option is, after the word. */
  reason?: string | null;
  choice: number | null;
  locked?: boolean;
  onChoose: (index: number) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-col gap-0.5">
      {options.map((option, index) => {
        const chosen = index === choice;
        return (
          <button
            key={index}
            type="button"
            role="radio"
            aria-checked={chosen}
            disabled={locked}
            onClick={() => {
              touch(Touch.picked);
              onChoose(index);
            }}
            className={cn(
              COLUMNS,
              "relative -mx-3 min-h-[60px] w-[calc(100%+24px)] px-3 py-2.5 text-left max-md:grid-cols-[20px_minmax(0,1fr)] max-md:py-3",
              // The hairline over an option stops at its text, and gives way around the chosen one.
              "before:absolute before:inset-x-3 before:-top-px before:h-px before:bg-border",
              (chosen || (choice !== null && index === choice + 1)) && "before:bg-transparent",
              corner.row,
              control.focus,
              chosen && frame.chosen,
              locked ? "cursor-default" : cn("cursor-pointer", !chosen && frame.hover),
            )}
          >
            <RadioDot chosen={chosen} />
            <span className={cn("flex min-w-0 flex-col [overflow-wrap:anywhere]", index !== recommended && "@xl:max-w-none")}>
              <span className={cn("font-semibold", sheetType.body, sheetInk[1])}>{option.label}</span>
              {option.effect ? <span className={cn("max-md:mt-0.5", sheetType.aside, sheetInk[2])}>{option.effect}</span> : null}
            </span>
            {index === recommended ? (
              <span className={cn(PROOF, "@xl:pt-0.5", sheetType.small, "max-md:leading-5", sheetInk[2])}>
                <span className={cn("font-semibold", sheetInk[1])}>Recommended</span>
                {reason ? `: ${reason}` : null}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

function RadioDot({ chosen }: { chosen: boolean }) {
  return <span className={cn("mt-0.5 block size-4 rounded-full border-current max-md:mt-px max-md:size-5", chosen ? cn("border-[5px] max-md:border-[6px]", sheetInk[1]) : cn("border-[1.5px]", sheetInk[2]))} />;
}

/** One of several views of the same thing, by its name: the mockups of an answer. */
export function WayPress({ chosen, children, onClick }: { chosen: boolean; children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={chosen}
      onClick={onClick}
      className={cn("min-h-7 cursor-pointer border px-2.5 py-1 text-left hover:text-foreground max-md:min-h-11", corner.row, control.focus, sheetType.fold, chosen ? cn("border-[oklch(from_var(--foreground)_0.43_min(c,0.05)_h)] dark:border-[oklch(from_var(--foreground)_0.685_min(c,0.052)_h)]", sheetInk[1]) : cn(frame.edge, sheetInk[2]))}
    >
      {children}
    </button>
  );
}

/** The quiet press under the options that opens the user's own words. */
export function OwnWordsPress({ children, icon = "Edit", ...props }: { children: ReactNode; icon?: "Edit" | "Check"; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className={cn("mt-2.5 inline-flex min-h-7 cursor-pointer items-center gap-2 self-start hover:text-foreground max-md:mt-1 max-md:min-h-11", control.focus, sheetType.fold, sheetInk[2])} {...props}>
      <Icon name={icon} aria-hidden="true" className="size-3.5" />
      {children}
    </button>
  );
}

/** What follows a ticked act, which its row says under the target; null outside a bar that has one. */
const Follows = createContext<ReactNode>(null);

/**
 * The row that names what a one-way act reaches ("on production"), ticked before the press acts: the first of the two
 * presses, in a place of its own at the bar's start. The press waits until it is ticked.
 */
export function TargetRow({ label, name, detail = null, ticked, locked = false, onTick }: {
  /** The words before the name, such as "Runs on". */
  label: string;
  /** The target itself. */
  name: string;
  /** What the running setup calls the target, what the act does there, or what follows it. */
  detail?: ReactNode;
  ticked: boolean;
  locked?: boolean;
  onTick: (ticked: boolean) => void;
}) {
  const follows = useContext(Follows);
  return (
    <button
      type="button"
      role="checkbox"
      data-target
      aria-checked={ticked}
      disabled={locked}
      onClick={() => {
        touch(Touch.picked);
        onTick(!ticked);
      }}
      className={cn(
        "grid min-h-12 w-full grid-cols-[20px_minmax(0,1fr)] items-center gap-x-3 px-3 py-1.5 text-left max-md:min-h-[60px] max-md:border max-md:py-2",
        "rounded-[10px]",
        frame.edge,
        control.focus,
        locked ? "cursor-default" : cn("cursor-pointer", frame.hover),
      )}
    >
      <span className={cn("grid size-5 place-items-center rounded-[5px] border-[1.5px]", ticked ? "border-foreground bg-foreground text-background" : cn("border-current", sheetInk[2]))}>
        {ticked ? <Icon name="Check" aria-hidden="true" className="size-3.5" /> : null}
      </span>
      <span className="flex min-w-0 flex-col [overflow-wrap:anywhere]">
        <span className={cn(sheetType.body, sheetInk[2])}>
          {label} <span className={cn("font-semibold", sheetInk[1])}>{name}</span>
        </span>
        {detail ? <span className={cn(sheetType.small, sheetInk[1])}>{detail}</span> : null}
        {follows ? <span className={cn(sheetType.small, sheetInk[2])}>{follows}</span> : null}
      </span>
    </button>
  );
}

/** In place of the press of an act whose row is not ticked yet: it takes the keyboard to that row. */
export function TickFirst() {
  const show = (press: HTMLElement) => press.closest("[data-sheet]")?.querySelector<HTMLElement>("[data-target]")?.focus();
  return (
    <Button data-tick-first aria-disabled="true" onClick={(event) => show(event.currentTarget)}>
      Tick it first
    </Button>
  );
}

/** One of two presses of the same weight, over what follows it. The two share their room evenly, so another label moves neither. */
export function PressOver({ label, follows, armed = null, working = false }: {
  label: string;
  follows: string;
  /** What a second press commits to, laid out from the start so that arming moves nothing. */
  armed?: { shown: boolean; text: string } | null;
  working?: boolean;
}) {
  const words = [label, "Confirm", "Working…"];
  return (
    <span className="flex min-w-0 flex-col items-start text-left">
      <span className="max-md:leading-[21px]"><Labels start top items={words} shown={working ? words.length - 1 : armed?.shown ? 1 : 0} /></span>
      <span className={cn("mt-0.5 font-normal max-md:mt-[3px]", sheetType.small, sheetInk[2])}>{armed ? <Labels start top items={[follows, armed.text]} shown={armed.shown ? 1 : 0} /> : follows}</span>
    </span>
  );
}

/** A command, or what one printed, whole: nobody runs or judges a part they did not see. */
export function SheetCode({ children }: { children: ReactNode }) {
  return <pre className={cn("border bg-background px-3 py-2.5 font-mono text-[13px] leading-5 whitespace-pre-wrap [overflow-wrap:anywhere] max-md:text-[14px]", corner.row, edge.plain, sheetInk[1])}>{children}</pre>;
}

/** The room around a sheet's bar, clear of the iPhone's home line. */
const BAR_PAD = "shrink-0 px-8 py-3.5 pr-5 max-md:px-4 max-md:pt-2.5 max-md:pb-[max(12px,env(safe-area-inset-bottom))]";

/**
 * The foot of a sheet, always in view: what follows the press, then one quiet press and the one that acts. `lines`
 * holds every sentence the bar can say between two presses, laid in one cell, so a change moves nothing; a failure
 * takes their place. `target` is the TargetRow of an act that names where it runs, in the place of the words. `field`
 * is where the user types, over them. `both`: two presses of one weight (PressOver) share the bar, with no words beside.
 */
export function SheetBar({ target = null, field = null, lines = [], shown = 0, error = null, quiet = null, both = false, children }: {
  target?: ReactNode;
  field?: ReactNode;
  lines?: readonly ReactNode[];
  shown?: number;
  error?: string | null;
  quiet?: ReactNode;
  both?: boolean;
  children: ReactNode;
}) {
  const failed = error ? <p role="alert" className={cn("min-w-0 basis-full [overflow-wrap:anywhere]", sheetType.aside, tone.bad)}>{error}</p> : null;
  return (
    <InBar.Provider value={true}>
      <footer data-sheet-bar className={cn("flex min-h-[76px] flex-wrap items-center gap-x-5 gap-y-2 max-md:min-h-0 max-md:gap-x-3", !field && !both && !failed && "md:@xl:flex-nowrap", line.top, BAR_PAD)}>
        {field ? <div className="min-w-0 basis-full">{field}</div> : null}
        {failed}
        {both ? (
          <div className="grid w-full grid-cols-2 gap-3 max-md:gap-2.5 [&>button]:min-h-[60px] [&>button]:items-start [&>button]:justify-start [&>button]:px-4 [&>button]:py-[9px] max-md:[&>button]:px-3 max-md:[&>button]:py-2.5">{children}</div>
        ) : (
          <>
            {target ? (
              <div className="-ml-3 min-w-0 grow basis-full max-md:ml-0 md:@xl:basis-0">
                <Follows.Provider value={failed ? null : lines[shown]}>{target}</Follows.Provider>
              </div>
            ) : (
              <div className={cn("min-w-0 grow basis-full text-pretty md:@xl:basis-0", (failed || lines.length === 0) && "max-md:hidden", sheetType.aside, sheetInk[2])}>
                {failed ? null : <Labels start items={lines} shown={shown} />}
              </div>
            )}
            <div className="ml-auto flex min-w-0 items-center gap-5 max-md:w-full max-md:gap-3">
              {quiet}
              {children}
            </div>
          </>
        )}
      </footer>
    </InBar.Provider>
  );
}

/**
 * The foot of a decided sheet: what was done and what follows, then when Claude took it up, the press that takes it back,
 * and the way to the next thing that waits. `heard` keeps its line from the start, so what comes later moves nothing.
 */
export function DidBar({ mark, said, heard = null, error = null, back = null, next }: {
  mark: MarkName;
  said: ReactNode;
  heard?: ReactNode;
  error?: string | null;
  back?: ReactNode;
  next: ReactNode;
}) {
  return (
    <InBar.Provider value={true}>
      <footer data-sheet-bar="did" className={cn("flex min-h-[76px] flex-wrap items-center gap-x-5 gap-y-2 max-md:min-h-0 max-md:gap-x-3 md:@xl:flex-nowrap", line.top, BAR_PAD)}>
        <div role="status" className="min-w-0 grow basis-full md:@xl:basis-0">
          <p className={cn("flex items-start gap-2.5 font-semibold text-pretty", sheetType.body, sheetInk[1])}>
            <span className="pt-0.5"><Mark name={mark} className="transition-transform duration-[180ms] starting:scale-75 motion-reduce:transition-none" /></span>
            {said}
          </p>
          <p className={cn("mt-0.5 min-h-4 max-md:min-h-[19px]", sheetType.small, error ? tone.bad : sheetInk[2])} role={error ? "alert" : undefined}>{error ?? heard}</p>
        </div>
        <div className="ml-auto flex min-w-0 items-center gap-5 max-md:w-full max-md:gap-3">
          {back}
          {next}
        </div>
      </footer>
    </InBar.Provider>
  );
}

/** The way on from a decided sheet, by the name of what waits next; `name` null once nothing does. */
export function NextPress({ name, onClick }: { name: string | null; onClick: () => void }) {
  return (
    <Button data-next onClick={onClick} className={cn("max-md:justify-start md:max-w-[320px]", name === null && "max-md:justify-center")}>
      {name === null ? "That was the last one" : (
        <>
          <span className={cn("font-normal", sheetInk[2])}>Next</span>
          <span className="min-w-0 truncate">{name}</span>
          <Icon name="ArrowRight" aria-hidden="true" className={cn("size-4 shrink-0 max-md:ml-auto", sheetInk[2])} />
        </>
      )}
    </Button>
  );
}

/** The foot of a calm sheet: one quiet line, and at most one link beside it. On a phone, `tell`, a line to type to Claude in, takes the place of the words. */
export function SheetFoot({ children, link = null, tell = null }: { children: ReactNode; link?: ReactNode; tell?: ReactNode }) {
  return (
    <footer className={cn("flex shrink-0 flex-wrap items-center gap-3.5 px-8 py-3.5 max-md:px-4 max-md:pt-3 max-md:pb-[max(12px,env(safe-area-inset-bottom))]", tell && "max-md:gap-1 max-md:pt-2.5", line.top, sheetType.aside, "max-md:leading-[19px]", link ? sheetInk[1] : sheetInk[2], link && "[&_a]:text-inherit")}>
      <span className={cn(tell && "max-md:hidden")}>{children}</span>
      {link}
      {tell ? <div className="w-full md:hidden">{tell}</div> : null}
    </footer>
  );
}
