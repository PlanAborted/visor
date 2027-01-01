// The sheet: the one shape every ask takes, and every stage of a task that asks nothing, a calm one. Its slots, always
// in this order: the quiet line, the question, why it is asked, the choice, what nobody checked, the proof, what is
// looked up only when wanted, and the bar, which says what follows the press and holds the presses. The bar stands
// outside what scrolls, so it covers no word. An empty slot draws nothing. On a row, what is claimed stands first and
// what shows it second: beside it where the sheet is wide enough, under it where it is not.
//
// All words stand on one edge, and every sign on another before it (columns.ts). The spaces and the styles of text are few,
// each with one meaning (tokens.ts: rhythm, sheetType), so a page sets none of its own.
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { DIM_LATE, motion } from "@/components/ui/motion";
import { cn } from "@/lib/utils";
import { AsOf, AsOfLine } from "./AsOf";
import { Button, HoldOff, InBar, Labels } from "./Button";
import { COLUMNS, HANG, PROOF, SIDES, SIGN } from "./columns";
import { OnSheet } from "./Field";
import { Behind, FoldDepth, HoldPlace, type FoldPart } from "./Fold";
import { useLateSign } from "./late";
import { Mark, type MarkName } from "./Mark";
import { OneCause } from "./OneCause";
import { control, corner, edge, frame, line, rhythm, sheetInk, sheetType, tone } from "./tokens";
import { Touch, touch } from "./touch";
import { plainWords } from "../../read/spoken";

/** A text is a session's words, so its marks go. Words that are plain already (read/now.ts), or that must stand as written (a command), come as an element. */
const plainNode = (node: ReactNode): ReactNode => (typeof node === "string" ? plainWords(node) : node);

/** Why the ask on the page is the first of those that wait, said at the end of its quiet line; null where it is not. */
export const FirstBecause = createContext<string | null>(null);

/** The task that waits on the ask on the page; null when none does. */
export const Blocks = createContext<string | null>(null);

/** What a page puts around the sheet it draws, all of it in the part that scrolls: a line over it, more parts at its end, and a row after them. */
export interface Around {
  /** The first part of the quiet line: the task, by its name, on a page that is not its own. */
  lead?: ReactNode;
  over?: ReactNode;
  behind?: readonly (FoldPart | null)[];
  after?: ReactNode;
}
export const SheetAround = createContext<Around | null>(null);

/**
 * How an ask stands once the user pressed: its sheet stays as it was, quiet, with what they decided behind the question,
 * and `bar` (a DidBar) in the place of its presses. Null while it waits.
 */
export interface Decided {
  /** When it was decided, in place of the quiet line. */
  line: ReactNode;
  answer: string | null;
  /** The user's own words, in place of why it was asked. */
  words: { label: string; text: string } | null;
  /** The option the question was answered with, whatever this page had picked; left out where the sheet asks no one question. */
  pick?: number | null | undefined;
  bar: ReactNode;
}
export const DecidedSheet = createContext<Decided | null>(null);
/** The longest word the question can end with once it is decided: it holds that room from the start, so no line comes with the word. Null when it takes none. */
export const WordAhead = createContext<string | null>(null);

/** The word behind the question. `ahead` holds its room, so neither its coming nor its length moves a word of the question. */
function EndWord({ ends, word, ahead }: { ends: boolean; word: string | null; ahead: string | null }) {
  const said = <span className={sheetInk[1]}>{word}</span>;
  return (
    <>
      {ends ? null : <span className={word === null ? "invisible" : undefined}>.</span>}{" "}
      {ahead === null ? said : <span className="inline-grid *:[grid-area:1/1]"><span aria-hidden="true" className="invisible">{ahead}</span>{said}</span>}
    </>
  );
}

/** What a decided sheet still says, in the quiet ink: the user reads the answer, and where it goes. */
const WENT = "[&_*:not(svg,svg_*)]:!text-inherit [&_svg]:opacity-70";

/** The part of a quiet line that says whether the act can be taken back, or who sees it: the last one, on a line of its own on a phone. */
export interface Loud {
  loud: string;
  /** What warns of it, which also makes its words as bright as the question. */
  sign?: MarkName;
}
const isLoud = (part: ReactNode | Loud): part is Loud => typeof part === "object" && part !== null && "loud" in part;

/** The dot between two parts of the quiet line. Each part has one before it, and the line cuts off its first 18 px: one that starts a line shows none. */
const DOT = <span aria-hidden="true" className={cn("w-[18px] shrink-0 text-center", sheetInk[3])}>·</span>;

function QuietLine({ parts }: { parts: readonly (ReactNode | Loud)[] }) {
  return (
    <div className="-ml-[18px] flex min-w-0 grow flex-wrap items-center md:[clip-path:inset(-8px_-8px_-8px_18px)] [&_button]:-my-1 max-md:[&_button]:-my-3">
      <p className="flex min-w-0 flex-wrap items-center max-md:basis-full max-md:[clip-path:inset(-8px_-8px_-8px_18px)] md:contents">
        {parts.filter((part): part is ReactNode => !isLoud(part)).map((part, index) => <span key={index} className="inline-flex min-w-0 items-center">{DOT}<span className="min-w-0">{part}</span></span>)}
      </p>
      {parts.filter(isLoud).map(({ loud, sign }) => (
        <p key={loud} className={cn("inline-flex items-center max-md:basis-full max-md:pl-[18px]", sign && sheetInk[1])}>
          <span className="contents max-md:hidden">{DOT}</span>
          {sign ? <span className="mr-[5px] max-md:mr-0 max-md:-ml-7 max-md:w-7"><Mark name={sign} small className="max-md:ml-0.5" /></span> : null}
          {loud}
        </p>
      ))}
    </div>
  );
}

/** How long after the user answered, or went on from what they decided, the sheet that comes is the one that follows, in ms: an answer takes a read to show. */
const FOLLOWS_MS = 3000;
let wentOnAt = -Infinity;
/** The user goes on from an ask: the sheet that comes in its place shows that it is another one. */
export const goesOn = (): void => {
  wentOnAt = performance.now();
};

const hasNoFocus = () => document.activeElement === null || document.activeElement === document.body;

/** The words that take the keyboard's place on a sheet once what held it is gone: the Tab key goes on from there, and Enter presses nothing. */
const HOLDS_FOCUS = "data-holds-focus";

export interface SheetSlots {
  /** How a calm sheet stands, before its quiet line. */
  sign?: MarkName | null;
  /** The kind, how long it has waited, whether it can be undone: short parts on one line. */
  quiet: readonly (ReactNode | Loud)[];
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
  /** The last quiet words, which scroll with the rest. */
  end?: ReactNode;
  /** What follows the press and the presses: a SheetBar, or on a calm sheet a SheetFoot, or null. */
  bar: ReactNode;
}

export function Sheet({ sign = null, quiet, question: asked, why = null, choice = null, unchecked = null, proof = null, behind = [], calm = false, end = null, bar }: SheetSlots) {
  const first = useContext(FirstBecause);
  const blocks = useContext(Blocks);
  const did = useContext(DecidedSheet);
  const ahead = useContext(WordAhead);
  // The words are a session's own, and a heading draws no markup.
  const question = plainWords(asked);
  const around = useContext(SheetAround);
  const behindIt = [...behind, ...(around?.behind ?? [])];
  const plain = calm || did !== null;
  const parts = [...(around?.lead ? [around.lead] : []), ...(did ? [did.line, ...quiet.filter(isLoud).map(({ loud }) => ({ loud }))] : quiet)];
  const stands = did ? "past" : sign;
  const [follows] = useState(() => performance.now() - wentOnAt < FOLLOWS_MS);
  const sheet = useRef<HTMLElement>(null);
  const waiting = useRef<HTMLDivElement>(null);
  const decided = did !== null;
  const wasDecided = useRef(decided);
  useEffect(() => {
    const turned = decided && !wasDecided.current;
    wasDecided.current = decided;
    if (turned && (hasNoFocus() || waiting.current?.contains(document.activeElement))) sheet.current?.querySelector<HTMLElement>(`[${HOLDS_FOCUS}]`)?.focus({ preventScroll: true });
  }, [decided]);
  useEffect(() => {
    if (follows && hasNoFocus()) sheet.current?.focus({ preventScroll: true });
  }, [follows]);
  const header = useRef<HTMLElement>(null);
  const stood = useRef<number | null>(null);
  // A decided sheet says less over its question: the space under it takes the difference, so what was pressed stays where it is.
  useLayoutEffect(() => {
    if (!header.current) return;
    if (!decided) stood.current = header.current.offsetHeight;
    const shrank = decided && stood.current !== null ? stood.current - header.current.offsetHeight : 0;
    header.current.style.marginBottom = shrank > 0 ? `${shrank}px` : "";
  });
  const under = did?.words ? <>{did.words.label}: <b className={cn("font-semibold whitespace-pre-wrap", sheetInk[1])}>{did.words.text}</b></> : plainNode(why);
  return (
    <section
      ref={sheet}
      tabIndex={-1}
      data-sheet={did ? "did" : calm ? "calm" : "asks"}
      aria-label={question}
      className={cn("@container flex h-full min-h-0 min-w-0 flex-col overflow-hidden border outline-none max-md:border-0", corner.sheet, frame.sheet, frame.letters, plain ? edge.plain : edge.asks)}
    >
      <SheetAround.Provider value={null}>
      <OnSheet.Provider value={true}>
      {/* A sheet that stands in a fold is a card of its own: its rows are drawn as on the page. */}
      <FoldDepth.Provider value={0}>
      {/* The page's sheet says it, and no sheet inside it does again. */}
      <AsOf.Provider value={null}>
      <OneCause>
      <ScrollBody fades={follows}>
        <header ref={header}>
          {around?.over}
          <div className={cn("mb-2 flex justify-between", sheetType.aside, sheetInk[2])}>
            {stands ? <span className="-ml-7 w-7 shrink-0"><Mark name={stands} /></span> : null}
            <QuietLine parts={parts} />
            {first && !plain ? <p className="shrink-0 pl-4 max-md:hidden">{first}</p> : null}
          </div>
          <h3 className={cn("max-w-[620px] text-balance [overflow-wrap:anywhere]", sheetType.question, did?.answer ? sheetInk[2] : sheetInk[1])}>
            {question}
            {did?.answer || ahead ? <EndWord ends={/[.?!]$/.test(question)} word={did?.answer ? plainWords(did.answer) : null} ahead={ahead} /> : null}
          </h3>
          {under ? <div className={cn("mt-2 max-w-[600px] text-pretty [overflow-wrap:anywhere]", sheetType.body, sheetInk[2])}>{under}</div> : null}
          {blocks && !plain ? <p className={cn("mt-2", sheetType.aside, sheetInk[2])}>Blocks <b className={cn("font-semibold", sheetInk[1])}>{blocks}</b></p> : null}
        </header>
        {/* One tree before the press and after it, so nothing the user opened shuts. What was pressed is pressed: the choice stays to read. */}
        <div inert={did !== null} className={cn("contents [&>*]:shrink-0", did && sheetInk[2], did && WENT)}>{choice}</div>
        <div className={cn("contents [&>*]:shrink-0", did && sheetInk[2], did && WENT)}>{unchecked}{proof}</div>
        {behindIt.some((part) => part !== null) || around?.after ? <div><Behind parts={behindIt} />{around?.after ? <div className="-mb-3 not-first:mt-3 first:-mt-3">{around.after}</div> : null}</div> : null}
        {end ? <p className={cn("text-pretty", sheetType.aside, sheetInk[2])}>{end}</p> : null}
      </ScrollBody>
      </OneCause>
      </AsOf.Provider>
      <AsOfLine on="sheet" />
      {/* Kept behind the decided sheet's own bar: a press taken back finds the words that were typed. */}
      <div ref={waiting} className={did ? "hidden" : "contents"}>{bar}</div>
      {did?.bar}
      </FoldDepth.Provider>
      </OnSheet.Provider>
      </SheetAround.Provider>
    </section>
  );
}

/** A whole sheet inside a chat message, as tall as what it holds, with the space of a paragraph under it. On a phone, where a page's sheet has no edge, it has one here. */
export function SheetInMessage({ children }: { children: ReactNode }) {
  return <div className={cn("mb-2 overflow-hidden rounded-xl max-md:border", frame.edge)}>{children}</div>;
}

/**
 * One part of a sheet under its own heading. `seen` heads the second column ("What was seen"), and the heading then
 * stands over the claims; `side` is one quiet line under the heading. `table`: the two only name the columns, both quiet.
 */
export function SheetPart({ label: named, seen = null, side = null, table = false, children }: { label: string; seen?: string | null; side?: ReactNode; table?: boolean; children: ReactNode }) {
  const label = plainWords(named);
  // In a fold, a heading stands under the fold's own title, so it is a step smaller.
  const head = cn(useContext(FoldDepth) > 0 ? cn(sheetType.aside, "font-semibold") : sheetType.part, sheetInk[1]);
  return (
    <section className={cn("flex min-w-0 flex-col", rhythm.title)}>
      {seen ? (
        <div className={cn(HANG, COLUMNS, "items-end", table && "@max-xl:hidden")}>
          <h4 data-quiet-heading={table ? "" : undefined} className={cn("col-start-2", table ? cn(sheetType.aside, sheetInk[2]) : head)}>{label}</h4>
          <p className={cn("hidden pl-5 @xl:block", sheetType.aside, sheetInk[2])}>{seen}</p>
        </div>
      ) : (
        <h4 className={head}>{label}</h4>
      )}
      {side ? <p className={cn("-mt-1", sheetType.aside, sheetInk[2])}>{side}</p> : null}
      <SheetItems>{children}</SheetItems>
    </section>
  );
}

export function SheetItems({ children }: { children: ReactNode }) {
  return <div className={cn("flex min-w-0 flex-col", rhythm.item)}>{children}</div>;
}

export function Words({ quiet = false, children }: { quiet?: boolean; children: ReactNode }) {
  const folded = useContext(FoldDepth) > 0;
  return <p className={cn("min-w-0 text-pretty [overflow-wrap:anywhere]", folded ? sheetType.aside : sheetType.body, quiet ? sheetInk[2] : sheetInk[1])}>{children}</p>;
}

/** How a claim stands: seen to be so, known before, not checked by anyone, seen not to be so, or said with nothing to check. */
const CLAIM = { seen: "ok", known: "past", unchecked: "gap", unmet: "bad", said: "none" } as const satisfies Record<string, MarkName>;

/**
 * The box a sheet scrolls in. Where a fold shuts at its end, what is left is shorter than what stands in view, and the
 * browser would pull the page down under the finger: `end`, a mark of one pixel, keeps the box as long as it was, and
 * goes up with the user's own scroll until the content ends under it again.
 */
export function ScrollBody({ sides = SIDES, fades = false, children }: { sides?: string; fades?: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLSpanElement>(null);
  const inView = () => (box.current ? Math.min(box.current.scrollTop + box.current.clientHeight, box.current.scrollHeight) - 1 : 0);
  const hold = useCallback(() => {
    if (end.current) end.current.style.top = `${inView()}px`;
  }, []);
  const follow = () => {
    if (end.current && inView() < end.current.offsetTop) hold();
  };
  const place = useMemo(() => ({
    box,
    hold,
    toTop: (row: HTMLElement) => {
      if (box.current) box.current.scrollTop += row.getBoundingClientRect().top - box.current.getBoundingClientRect().top;
    },
  }), [hold]);
  // The space over the first child is its margin: a padding of the box would hold a fold's pinned title that far from the top.
  return (
    <HoldPlace.Provider value={place}>
      <div ref={box} onScroll={follow} data-sheet-body className={cn("[&_a:not([data-host-component]_*)]:text-inherit relative flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto pb-8 [scrollbar-width:thin] [&>:first-child]:mt-7 max-md:[&>:first-child]:mt-4 max-md:pb-[max(32px,env(safe-area-inset-bottom))] [&>*]:shrink-0", fades && motion.fade, sides)}>
        {children}
        <span ref={end} aria-hidden="true" className="pointer-events-none absolute top-0 left-0 size-px" />
      </div>
    </HoldPlace.Provider>
  );
}

/** A name or a small act in a line of a sheet: it keeps the line's ink and height, and has a finger's room around it. */
export function SheetLink({ children, ...props }: { children: ReactNode; onClick: () => void; disabled?: boolean; "aria-expanded"?: boolean; "aria-controls"?: string }) {
  return <button type="button" className={cn("inline text-left text-inherit max-md:-my-3 max-md:py-3 disabled:opacity-60", DIM_LATE, frame.link, control.focus)} {...props}>{children}</button>;
}

export function SheetAnchor({ href, children }: { href: string; children: ReactNode }) {
  return <a href={href} target="_blank" rel="noreferrer" className={cn("inline text-inherit max-md:-my-3 max-md:py-3", frame.link, control.focus)}>{children}</a>;
}

/** The ways out of a sheet, on its last line. */
export function WayLinks({ children }: { children: ReactNode }) {
  return <span className="flex flex-wrap gap-x-5 gap-y-1 max-md:flex-col max-md:items-start max-md:gap-y-6">{children}</span>;
}

export function Claims({ children }: { children: ReactNode }) {
  return <ul className={cn("flex min-w-0 flex-col", rhythm.item)}>{children}</ul>;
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
    <li data-item={item} className={cn(HANG, COLUMNS, folded ? sheetType.aside : sheetType.body)}>
      <span data-sign className={SIGN}>{own ?? <Mark name={CLAIM[state]} />}</span>
      <div className={cn("min-w-0 [overflow-wrap:anywhere]", !proof && "@xl:col-span-2", sheetInk[1])}>{plainNode(claim)}</div>
      {proof ? <div data-proof className={cn(PROOF, sheetType.aside, loud ? sheetInk[1] : sheetInk[2])}>{plainNode(proof)}</div> : null}
    </li>
  );
}

/** The most boxes that stand side by side: with a fifth, a name no longer fits its box on one line. */
const ACROSS = 4;
const PART_SAID = { added: "new", changed: "changed", removed: "removed", untouched: "not touched" } as const;

/** The parts the work reaches, in the order a request flows, an arrow between two: side by side while they are few and the sheet is wide, else one under the other. */
export function PartsLine({ parts }: { parts: readonly { id: string; name: string; does: string; change: keyof typeof PART_SAID }[] }) {
  const across = parts.length <= ACROSS;
  return (
    <ol className={cn("flex flex-col", across && "@xl:flex-row @xl:items-stretch")}>
      {parts.map((part, index) => (
        <li key={part.id} className={cn("flex min-w-0 flex-col", across && "@xl:flex-1 @xl:flex-row")}>
          {index > 0 ? (
            <span className={cn("grid h-5 w-full place-items-center", across && "@xl:h-auto @xl:w-7 @xl:shrink-0", sheetInk[3])}>
              <Icon name="ArrowRight" aria-hidden="true" className={cn("size-3.5 rotate-90", across && "@xl:rotate-0")} />
            </span>
          ) : null}
          <span className={cn("min-w-0 flex-1 border px-2.5 py-2 [overflow-wrap:anywhere]", corner.row, part.change === "added" ? edge.added : frame.edge, part.change === "removed" && "border-dashed", sheetType.aside, part.change === "removed" ? sheetInk[2] : sheetInk[1])}>
            {part.name}
            <span className={cn("block", sheetInk[2])}>
              {`${PART_SAID[part.change]}${part.change === "untouched" ? "" : `: ${part.does}`}`}
            </span>
          </span>
        </li>
      ))}
    </ol>
  );
}

export function RowNumber({ children }: { children: ReactNode }) {
  return <span className={cn("w-full text-center tabular-nums", sheetType.aside, sheetInk[2])}>{children}</span>;
}

/** The arrow keys walk a group of radios and pick as they go, as a browser's own radios do. */
export function walkRadios(event: KeyboardEvent<HTMLElement>): void {
  const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
  const radios = [...event.currentTarget.querySelectorAll<HTMLElement>("[role=radio]:not(:disabled)")];
  const at = radios.indexOf(document.activeElement as HTMLElement);
  if (!by || at < 0) return;
  event.preventDefault();
  const to = radios[(at + by + radios.length) % radios.length]!;
  to.focus();
  to.click();
}

/** Several questions of one ask, one under the other: the one hairline of a list of questions stands between two of them, in twice the space of any inside one. */
export function SheetQuestions({ children }: { children: ReactNode }) {
  return <div data-questions className={cn("flex min-w-0 flex-col [&>*+*]:border-t [&>*+*]:border-border [&>*+*]:pt-[19px]", rhythm.question)}>{children}</div>;
}

/**
 * One question with its answers: every ask that offers answers is drawn here. `label` is the question, as the heading of
 * its answers; none where the sheet's own question is it. The answers are a SheetChoice, then what else answers it: a
 * field, or the press that opens one.
 */
export function SheetQuestion({ label = null, children }: { label?: string | null; children: ReactNode }) {
  return (
    <section data-question className={cn("flex min-w-0 flex-col", rhythm.title, label === null && "-mt-2")}>
      {label === null ? null : <h4 className={cn("text-pretty [overflow-wrap:anywhere]", sheetType.part, sheetInk[1])}>{plainWords(label)}</h4>}
      {children}
    </section>
  );
}

/**
 * An answer's name: in the body's weight, so the question over it reads as its heading, and bold once picked. The bold
 * form holds its room from the start, unseen, so a pick wraps no name and moves no row.
 */
function OptionName({ name, chosen }: { name: string; chosen: boolean }) {
  return (
    <span data-name={name} className={cn("grid *:[grid-area:1/1] after:invisible after:[grid-area:1/1] after:font-semibold after:content-[attr(data-name)]", sheetType.body, sheetInk[1])}>
      <span className={chosen ? "font-semibold" : "font-normal"}>{name}</span>
    </span>
  );
}

/**
 * The answers of a question, one effect each, inside a SheetQuestion. None is picked until the user picks it: the
 * recommended one carries the word, and why. An answer's box has its room before it is picked, so the picked one only
 * fills it.
 */
export function SheetChoice({ label, options, recommended = null, reason = null, choice: picked, locked = false, onChoose }: {
  label: string;
  options: readonly { label: string; effect?: string }[];
  recommended?: number | null;
  /** Why the recommended option is, after the word. */
  reason?: string | null;
  /** The option picked, or each one where several can be. */
  choice: number | null | readonly number[];
  locked?: boolean;
  onChoose: (index: number) => void;
}) {
  const decided = useContext(DecidedSheet)?.pick;
  const choice = decided === undefined ? picked : decided;
  const many = typeof choice === "object" && choice !== null;
  const isChosen = (index: number) => (many ? choice.includes(index) : index === choice);
  return (
    <div role={many ? "group" : "radiogroup"} aria-label={label} onKeyDown={many ? undefined : walkRadios} className={cn("flex flex-col", rhythm.detail)}>
      {options.map((option, index) => {
        const chosen = isChosen(index);
        return (
          <button
            key={index}
            type="button"
            role={many ? "checkbox" : "radio"}
            aria-checked={chosen}
            // One stop of the Tab key for the group: the one picked, or the first.
            tabIndex={many || chosen || (choice === null || choice === -1 ? index === 0 : false) ? 0 : -1}
            disabled={locked}
            onClick={() => {
              touch(Touch.picked);
              onChoose(index);
            }}
            className={cn(
              COLUMNS,
              // Its words stand on the sheet's edge, and on a phone its box keeps 8 px off the screen's.
              "-mr-3 -ml-10 w-[calc(100%+52px)] px-3 py-2 text-left max-md:-mr-2 max-md:-ml-9 max-md:min-h-11 max-md:w-[calc(100%+44px)] max-md:px-2", sheetType.body,
              corner.row,
              control.focus,
              chosen && frame.chosen,
              locked ? "cursor-default" : cn("cursor-pointer", !chosen && frame.hover),
            )}
          >
            <span data-sign className={SIGN}><RadioDot chosen={chosen} /></span>
            <span className={cn("flex min-w-0 flex-col [overflow-wrap:anywhere]", rhythm.detail, index !== recommended && "@xl:max-w-none")}>
              <OptionName name={plainWords(option.label)} chosen={chosen} />
              {option.effect ? <span className={cn(sheetType.aside, sheetInk[2])}>{plainWords(option.effect)}</span> : null}
            </span>
            {index === recommended ? (
              <span className={cn(PROOF, sheetType.aside, sheetInk[2])}>
                <span className={sheetInk[1]}>Recommended</span>
                {reason ? `: ${plainWords(reason)}` : null}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

function RadioDot({ chosen }: { chosen: boolean }) {
  return <span className={cn("block size-4 rounded-full border-current max-md:size-[18px]", chosen ? cn("border-[5px] max-md:border-[6px]", sheetInk[1]) : cn("border-[1.5px]", sheetInk[2]))} />;
}

/** One of several views of the same thing, by its name: the mockups of an answer. */
export function WayPress({ chosen, children, onClick }: { chosen: boolean; children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={chosen}
      tabIndex={chosen ? 0 : -1}
      onClick={onClick}
      className={cn("min-h-7 cursor-pointer border px-2.5 py-1 text-left hover:text-foreground max-md:min-h-11", corner.row, control.focus, sheetType.aside, chosen ? cn("border-[oklch(from_var(--foreground)_0.43_min(c,0.05)_h)] dark:border-[oklch(from_var(--foreground)_0.685_min(c,0.052)_h)]", sheetInk[1]) : cn(frame.edge, sheetInk[2]))}
    >
      {children}
    </button>
  );
}

export function OwnWordsPress({ children, icon = "Edit", ...props }: { children: ReactNode; icon?: "Edit" | "Check"; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className={cn(HANG, COLUMNS, "min-h-7 cursor-pointer items-center text-left hover:text-foreground max-md:min-h-11", control.focus, sheetType.aside, sheetInk[2])} {...props}>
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
        "grid min-h-12 w-full grid-cols-[20px_minmax(0,1fr)] items-center gap-x-2 max-md:gap-x-3 px-3 py-1.5 text-left max-md:min-h-[60px] max-md:border max-md:py-1.5",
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
        {detail ? <span className={cn(sheetType.aside, sheetInk[1])}>{detail}</span> : null}
        {follows ? <span className={cn(sheetType.aside, sheetInk[2])}>{follows}</span> : null}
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
export function PressOver({ label, follows, armed = null, working = false, loud = false }: {
  label: string;
  follows: string;
  /** What a second press commits to, laid out from the start so that arming moves nothing. */
  armed?: { shown: boolean; text: string } | null;
  working?: boolean;
  /** It stands on the one amber press, whose ink its second line takes. */
  loud?: boolean;
}) {
  const words = [label, "Confirm", "Working…"];
  const works = useLateSign(working) === "waiting";
  const holdOff = useContext(HoldOff);
  useEffect(() => holdOff(works), [holdOff, works]);
  return (
    <span className="flex min-w-0 flex-col items-start text-left">
      <span className="max-md:leading-[21px]"><Labels start top items={words} shown={works ? words.length - 1 : armed?.shown ? 1 : 0} /></span>
      <span className={cn("mt-0.5 font-normal max-md:mt-0.5", sheetType.aside, !loud && sheetInk[2])}>{armed ? <Labels start top items={[follows, armed.text]} shown={armed.shown ? 1 : 0} /> : follows}</span>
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
 * is where the user types, over them. `both`: two presses of one weight (PressOver) share the bar, with its line over them.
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
  const failed = error ? <p role="alert" className={cn("min-w-0 basis-full pl-7 [overflow-wrap:anywhere]", sheetType.aside, tone.bad)}>{error}</p> : null;
  return (
    <InBar.Provider value={true}>
      <footer data-sheet-bar className={cn("flex min-h-[76px] flex-wrap items-center gap-x-5 gap-y-2 max-md:min-h-0 max-md:gap-x-3", !field && !both && !failed && "md:@xl:flex-nowrap", line.top, BAR_PAD)}>
        {field ? <div className="min-w-0 basis-full">{field}</div> : null}
        {failed}
        {both && !failed && lines.length > 0 ? <p className={cn("min-w-0 basis-full text-pretty", sheetType.aside, sheetInk[2])}>{lines[shown]}</p> : null}
        {both ? (
          <div className="grid w-full grid-cols-2 gap-3 max-md:gap-2.5 [&>button]:min-h-[60px] [&>button]:items-start [&>button]:justify-start [&>button]:px-4 [&>button]:py-[9px] max-md:[&>button]:px-3 max-md:[&>button]:py-2">{children}</div>
        ) : (
          <>
            {target ? (
              <div className="-ml-3 min-w-0 grow basis-full max-md:ml-0 md:@xl:basis-0">
                <Follows.Provider value={failed ? null : lines[shown]}>{target}</Follows.Provider>
              </div>
            ) : (
              <div className={cn("min-w-0 grow basis-full pl-7 text-pretty md:@xl:basis-0", (failed || lines.length === 0) && "max-md:hidden", sheetType.aside, sheetInk[2])}>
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
        <div role="status" tabIndex={-1} {...{ [HOLDS_FOCUS]: "" }} className="outline-none min-w-0 grow basis-full md:@xl:basis-0">
          <p className={cn("grid grid-cols-[28px_minmax(0,1fr)] text-pretty", sheetType.part, sheetInk[1])}>
            <span className={SIGN}><Mark name={mark} className={motion.land} /></span>
            {said}
          </p>
          <p className={cn("mt-1 min-h-[1lh] pl-7", sheetType.aside, error ? tone.bad : sheetInk[2])} role={error ? "alert" : undefined}>{error ?? heard}</p>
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
    <Button data-next onClick={() => (goesOn(), onClick())} className={cn("max-md:justify-start md:max-w-[320px]", name === null && "max-md:justify-center")}>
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

/** The foot of a calm sheet: the one thing that still waits on the user, as a row that goes to it, or a link. The whole foot is the press. */
export function SheetFoot({ sign = null, children, href = null, onClick }: { sign?: MarkName | null; children: ReactNode; href?: string | null; onClick?: () => void }) {
  const row = cn("flex min-h-14 w-full shrink-0 cursor-pointer items-center py-3 pr-8 pl-8 text-left max-md:px-4 max-md:pb-[max(12px,env(safe-area-inset-bottom))]", line.top, sheetType.body, control.focus, frame.hover, sheetInk[1]);
  const inside = (
    <>
      <span aria-hidden={sign === null} className="w-7 shrink-0">{sign ? <Mark name={sign} /> : null}</span>
      <span className="min-w-0 grow [overflow-wrap:anywhere]">{children}</span>
      <Icon name={href ? "ArrowUpRight" : "ArrowRight"} aria-hidden="true" className={cn("ml-3 size-4 shrink-0", sheetInk[2])} />
    </>
  );
  return href ? <a data-sheet-foot href={href} target="_blank" rel="noreferrer" className={row}>{inside}</a> : <button type="button" data-sheet-foot onClick={onClick} className={row}>{inside}</button>;
}

/** The foot of a calm sheet that says how a setting stands, and the quiet press that turns it. */
export function SheetSays({ says, error = null, children }: { says: string; error?: string | null; children?: ReactNode }) {
  return (
    <footer data-sheet-says className={cn("flex min-h-14 shrink-0 flex-wrap items-center gap-x-4 gap-y-1 py-3 pr-5 pl-[60px] max-md:justify-between max-md:px-4 max-md:pb-[max(12px,env(safe-area-inset-bottom))]", line.top, sheetType.aside, sheetInk[1])}>
      {/* The press stands at the end, so other words before it move it nowhere. */}
      <span className="min-w-0 grow">{says}</span>
      {children}
      {error ? <span role="alert" className={cn("basis-full", sheetType.aside, tone.bad)}>{error}</span> : null}
    </footer>
  );
}

/** The foot of a calm sheet on a phone while the task is open: a line to type to Claude in. */
export function SheetTell({ children }: { children: ReactNode }) {
  return <footer className={cn("shrink-0 px-4 pt-2.5 pb-[max(12px,env(safe-area-inset-bottom))] md:hidden", line.top)}>{children}</footer>;
}
