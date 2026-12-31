// The Decisions page: what the chief decides and what stays the user's, kind by kind, with how often its guess was the
// user's answer; beside it every answer the user and the chief gave, newest first, with a search. A kind's name lists its
// answers. The address opens the answers where the place is narrow (/record), and one part of them (/record/<kind>).
import { useEffect, useMemo, useRef, useState } from "react";
import { useBbNavigate, type PluginNavPanelProps } from "@get-bb/plugin-sdk/app";
import { useIsCompactViewport } from "@/components/ui/hooks/use-compact-viewport";
import { count, type DecisionRecord, type Ticket } from "../model";
import { lastRead } from "../read/blind";
import { DECIDER } from "../read/decider";
import { answersOf, askedSaid, BY_CHIEF, daysOf, decidesSaid, guessedOf, KINDS_OF_ASK, missed, standsAlone, whoDecides, type Decides } from "../read/decided";
import { plainWords } from "../read/spoken";
import { replacedBy } from "../read/stands";
import { leftSaid } from "../read/time";
import { ReplacedBy } from "./asks/parts";
import { KeptPresses, TakeBack } from "./ChiefDecided";
import { useAutomatic, useShownChief } from "./ChiefSwitches";
import { useAllTasks, useMinute, useOpenDecided, useRecords, useStands } from "./data";
import { FirstRead } from "./frame";
import { useKeptPlace, useReturn, useWayBack } from "./route";
import { KeyedTitle } from "./KeyedTitle";
import { Answer, Answers, ColumnHead, BackRow, ClaimRow, Claims, ColumnBody, ColumnFoot, EmptyState, GoRow, Hung, KindName, Mark, NameLink, NarrowWords, PageRoom, PageWord, QuietPress, SearchBox, Sheet, SheetAround, SheetLink, SheetPart, SheetSays, space, TaskFrame, TellPress, useHeldSign, type MarkName } from "./ui";

export const DECISIONS_PATH = "decisions";
const RECORD = "record";
export const recordPath = (part: string | null = null): string => (part ? `${RECORD}/${part}` : RECORD);

const EVERY = "Your last answers, and the chief's";
const MARK_OF = { chief: "chief", you: "me", always: "lock" } as const satisfies Record<Decides, MarkName>;

/** How many answers are drawn before the user asks for more: about three screens of a phone. Our choice, not measured. */
const DRAWN_AT_ONCE = 40;

const nameOfPart = (part: string | null): string | null => (part === BY_CHIEF ? "What the chief decided" : (KINDS_OF_ASK.find((kind) => kind.id === part)?.name ?? null));

function AnswerRow({ record, records, tickets, now }: { record: DecisionRecord; records: readonly DecisionRecord[]; tickets: readonly Ticket[]; now: number }) {
  const open = useOpenDecided()(record);
  const chief = record.by === "chief";
  const guess = missed(record);
  const precedent = records.find((each) => each.id === record.precedent);
  const replaced = records.find((each) => each.id === record.replaces);
  return (
    <Answer
      from={
        <KeyedTitle
          title={record.task}
          keys={record.keys}
          tickets={tickets}
          rest={(text) => {
            const said = [text || (open ? "The task" : ""), leftSaid(record.at, now)].filter(Boolean).join(", ");
            return open ? <NameLink onClick={open}>{said}</NameLink> : said;
          }}
        />
      }
      question={askedSaid(record)}
      offered={record.options.length > 0 ? `Offered: ${record.options.join(", or ")}` : null}
      by={DECIDER[record.by]}
      answer={record.choice}
      note={record.note}
      after={
        <>
          {record.recommended === false ? <p>Not the recommended option.</p> : null}
          {record.reason ? <p>{plainWords(record.reason)}</p> : null}
          {precedent ? <p>From your decision: {plainWords(`${askedSaid(precedent)} ${precedent.choice}`)}</p> : null}
          {replaced ? <p>It took the place of: {plainWords(`${askedSaid(replaced)} ${replaced.choice}`)}</p> : null}
          <ReplacedBy by={replacedBy(record, records)} />
          {guess ? <p>The chief's guess was: {plainWords(guess)}</p> : null}
          {record.source ? <p>From {record.source}</p> : null}
          {chief ? <TakeBack record={record} /> : null}
          {record.kind === "typed" ? <KeptPresses record={record} records={records} /> : null}
        </>
      }
    />
  );
}

const idsOf = (records: readonly DecisionRecord[]): ReadonlySet<string> => new Set(records.map((record) => record.id));

/**
 * The column of the answers: `part` alone when one is chosen. The list stands still while it is read: an answer that lands
 * meanwhile waits behind the line at its foot, until its press, another part or search, a new visit, or `side`: the user opens
 * the list where it stands alone.
 */
function AnswersColumn({ records, part, side, compact }: { records: readonly DecisionRecord[]; part: string | null; side: boolean; compact: boolean }) {
  const navigate = useBbNavigate();
  const now = useMinute();
  const { tasks, readClosed } = useAllTasks();
  const [query, setQuery] = useState("");
  const [most, setMost] = useState(DRAWN_AT_ONCE);
  const view = `${side}/${part ?? ""}/${query}`;
  const [taken, setTaken] = useState({ view, ids: idsOf(records) });
  const fits = useMemo(() => answersOf(records, part, query), [records, part, query]);
  // The rows come from the latest read, so an answer taken back says so in its place.
  const found = useMemo(() => fits.filter((record) => taken.ids.has(record.id)), [fits, taken]);
  const wait = fits.length - found.length;
  if (taken.view !== view || (found.length === 0 && wait > 0)) setTaken({ view, ids: idsOf(records) });
  const list = useRef<HTMLDivElement>(null);
  const showNew = () => {
    setTaken({ view, ids: idsOf(records) });
    list.current?.scrollTo(0, 0);
  };
  useReturn(showNew, wait > 0);
  const all = useMemo(() => answersOf(records, part, "").length, [records, part]);
  const shown = found.slice(0, most);
  // An answer's task may be closed: its tickets, which give its keys their links, come from a read of its own.
  const threads = [...new Set(shown.flatMap((record) => record.threadId ?? []))].join(" ");
  useEffect(() => {
    for (const threadId of threads.split(" ").filter(Boolean)) readClosed(threadId);
  }, [threads, readClosed]);
  const back = useWayBack();
  const name = nameOfPart(part);
  const searched = query.trim() !== "";
  return (
    <>
      <ColumnBody key={part ?? ""} ref={list}>
        {compact ? <Hung><BackRow onClick={() => back(DECISIONS_PATH)}>What the chief decides</BackRow></Hung> : null}
        <ColumnHead side={name ? <SheetLink onClick={() => (compact ? navigate.toPluginPanel(DECISIONS_PATH, { subPath: recordPath() }) : back(DECISIONS_PATH))}>Show all</SheetLink> : null}>{searched ? `${name ? `${name}: ` : ""}${found.length} found` : (name ?? EVERY)}</ColumnHead>
        {found.length === 0 ? (
          <EmptyState>{searched ? "Nothing matches." : "No answer yet. Each one you or the chief gives lands here."}</EmptyState>
        ) : (
          <Answers>{shown.map((record) => <AnswerRow key={record.id} record={record} records={records} tickets={tasks?.[record.threadId ?? ""]?.tickets ?? []} now={now} />)}</Answers>
        )}
        {found.length > most ? <QuietPress onClick={() => setMost(most + DRAWN_AT_ONCE)}>Show {Math.min(DRAWN_AT_ONCE, found.length - most)} more</QuietPress> : null}
      </ColumnBody>
      {wait > 0 ? <ColumnFoot><QuietPress onClick={showNew}>Show {count(wait, "new answer")}</QuietPress></ColumnFoot> : null}
      <SearchBox label={`Search ${count(all, "answer")}...`} value={query} onType={(value) => { setQuery(value); setMost(DRAWN_AT_ONCE); }} />
    </>
  );
}

/** Who decides, in one line, and the press that turns it: the chief's Automatic switch. Nothing where no chief runs. */
function WhoBar({ automatic }: { automatic: boolean }) {
  const { on, pending, turn } = useAutomatic(automatic);
  const many = KINDS_OF_ASK.filter((kind) => whoDecides(kind, true) === "chief").length;
  return (
    <SheetSays says={on ? `The chief decides ${count(many, "kind")}.` : "You decide everything."}>
      <SheetLink disabled={pending} onClick={turn}>{on ? "Decide everything myself" : "Let the chief decide"}</SheetLink>
    </SheetSays>
  );
}

function KindsSheet({ records, compact }: { records: readonly DecisionRecord[]; compact: boolean }) {
  const navigate = useBbNavigate();
  const chief = useShownChief();
  const now = useMinute();
  const { stands } = useStands();
  const automatic = chief?.automatic ?? false;
  const answers = records.filter(standsAlone).length;
  const open = (path: string) => navigate.toPluginPanel(DECISIONS_PATH, { subPath: path });
  return (
    <SheetAround.Provider value={{ after: compact ? <GoRow title={EVERY} onClick={() => open(recordPath())} /> : null }}>
    <Sheet
      calm
      sign={stands.at === "lost" ? "bad" : null}
      quiet={[...(stands.at === "lost" ? [lastRead(stands.asOf, now)] : []), ...(answers > 0 ? [`The last ${count(daysOf(records, now), "day")}`] : []), count(answers, "answer")]}
      question="What the chief decides, and what stays yours"
      why="The chief can write down its guess before you answer. What it decides for you, you can take back. A task in a work folder stays yours whatever its kind."
      proof={
        <SheetPart table label="Kind of ask" seen="The chief guessed right">
          <Claims>
            {KINDS_OF_ASK.map((kind) => {
              const guessed = guessedOf(records, kind);
              return (
                <ClaimRow
                  key={kind.id}
                  mark={<Mark name={MARK_OF[whoDecides(kind, automatic)]} />}
                  claim={
                    // Both wordings hold the row's room, so who decides turns with no row moved.
                    <div className="grid *:[grid-area:1/1]">
                      {[automatic, !automatic].map((each) => (
                        <div key={String(each)} aria-hidden={each !== automatic} className={each === automatic ? undefined : "invisible"}>
                          <KindName name={<SheetLink onClick={() => open(recordPath(kind.id))}>{kind.name}</SheetLink>} said={decidesSaid(kind, each)} />
                        </div>
                      ))}
                    </div>
                  }
                  proof={guessed.of > 0 ? <><NarrowWords>The chief guessed right</NarrowWords>{guessed.right} of {guessed.of}</> : "No guess yet"}
                />
              );
            })}
          </Claims>
        </SheetPart>
      }
      bar={chief?.threadId ? <WhoBar automatic={automatic} /> : null}
    />
    </SheetAround.Provider>
  );
}

export function DecisionsPage({ subPath }: PluginNavPanelProps) {
  const compact = useIsCompactViewport();
  const navigate = useBbNavigate();
  const { records, failed, retry } = useRecords();
  const [page, part = null] = (subPath ?? "").split("/");
  const side = page === RECORD;
  const back = useWayBack();
  const reads = useHeldSign(records === null && failed === null);
  const place = useKeptPlace(reads || records === null ? null : `${DECISIONS_PATH}/${subPath}`);
  if (reads || records === null) return <PageRoom><FirstRead what="The decisions" failed={failed} onRetry={retry} className={space.m[4]} /></PageRoom>;
  return (
    <PageRoom>
      {compact ? null : <PageWord><TellPress aria-pressed={side} onClick={() => (side ? back(DECISIONS_PATH) : navigate.toPluginPanel(DECISIONS_PATH, { subPath: recordPath() }))}>{EVERY}</TellPress></PageWord>}
      <div ref={place} className="min-h-0 flex-1">
        <TaskFrame label="The answers" side={side} wide={false} column={<AnswersColumn records={records} part={part} side={side} compact={compact} />}>
          <KindsSheet records={records} compact={compact} />
        </TaskFrame>
      </div>
    </PageRoom>
  );
}
