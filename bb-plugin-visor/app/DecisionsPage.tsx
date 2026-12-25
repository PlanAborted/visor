// The Decisions page: what the chief decides and what stays the user's, kind by kind, with how often its guess was the
// user's answer; beside it every answer the user and the chief gave, newest first, with a search. A kind's name lists its
// answers. The address opens the answers where the place is narrow (/record), and one part of them (/record/<kind>).
import { useEffect, useMemo, useState } from "react";
import { useBbNavigate, useRpc, type PluginNavPanelProps } from "@get-bb/plugin-sdk/app";
import { useIsCompactViewport } from "@/components/ui/hooks/use-compact-viewport";
import type { rpcContract } from "../server";
import { CHIEF_NAME, count, type DecisionRecord, type Ticket } from "../model";
import { lastRead } from "../read/blind";
import { DECIDER } from "../read/decider";
import { answersOf, askedSaid, BY_CHIEF, daysOf, decidesSaid, guessedOf, KINDS_OF_ASK, missed, standsAlone, whoDecides, type Decides } from "../read/decided";
import { pagePath, TASK_PAGE_PATH } from "../read/page";
import { plainWords } from "../read/spoken";
import { leftSaid } from "../read/time";
import { TakeBack } from "./ChiefDecided";
import { useChief } from "./chief";
import { useAllTasks, useMinute, useRecords, useStands } from "./data";
import { ReadFailed } from "./frame";
import { KeyedTitle } from "./KeyedTitle";
import { Answer, Answers, ColumnHead, BackRow, ClaimRow, Claims, ColumnBody, EmptyState, GoRow, Hung, KindName, Mark, NameLink, NarrowWords, PageRoom, PageWord, QuietPress, SearchBox, Sheet, SheetAround, SheetLink, SheetPart, SheetSays, space, TaskFrame, TellPress, useAct, type MarkName } from "./ui";

export const DECISIONS_PATH = "decisions";
const RECORD = "record";
/** The page's address that lists one part of the answers, or all of them. */
export const recordPath = (part: string | null = null): string => (part ? `${RECORD}/${part}` : RECORD);

const EVERY = "Your last answers, and the chief's";
const MARK_OF = { chief: "chief", you: "me", always: "lock" } as const satisfies Record<Decides, MarkName>;

/** How many answers are drawn before the user asks for more: about three screens of a phone. Our choice, not measured. */
const DRAWN_AT_ONCE = 40;

const nameOfPart = (part: string | null): string | null => (part === BY_CHIEF ? "What the chief decided" : (KINDS_OF_ASK.find((kind) => kind.id === part)?.name ?? null));

function AnswerRow({ record, precedent, tickets, now }: { record: DecisionRecord; precedent: DecisionRecord | undefined; tickets: readonly Ticket[]; now: number }) {
  const navigate = useBbNavigate();
  const { threadId } = record;
  // The chief's own card: its thread carries no task, so the name opens its chat.
  const chiefs = record.task === CHIEF_NAME && record.keys.length === 0;
  const chief = record.by === "chief";
  const guess = missed(record);
  return (
    <Answer
      from={
        <KeyedTitle
          title={record.task}
          keys={record.keys}
          tickets={tickets}
          rest={(text) => {
            const said = [text || (threadId ? "The task" : ""), leftSaid(record.at, now)].filter(Boolean).join(", ");
            return threadId ? <NameLink onClick={() => (chiefs ? navigate.toThread(threadId) : navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: pagePath(threadId) }))}>{said}</NameLink> : said;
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
          {guess ? <p>The chief's guess was: {plainWords(guess)}</p> : null}
          {record.source ? <p>From {record.source}</p> : null}
          {chief ? <TakeBack record={record} /> : null}
        </>
      }
    />
  );
}

/** The column of the answers: `part` alone when one is chosen. */
function AnswersColumn({ records, part, compact }: { records: readonly DecisionRecord[]; part: string | null; compact: boolean }) {
  const navigate = useBbNavigate();
  const now = useMinute();
  const { tasks, readClosed } = useAllTasks();
  const [query, setQuery] = useState("");
  const [most, setMost] = useState(DRAWN_AT_ONCE);
  const found = useMemo(() => answersOf(records, part, query), [records, part, query]);
  const all = useMemo(() => answersOf(records, part, "").length, [records, part]);
  const shown = found.slice(0, most);
  // An answer's task may be closed: its tickets, which give its keys their links, come from a read of its own.
  const threads = [...new Set(shown.flatMap((record) => record.threadId ?? []))].join(" ");
  useEffect(() => {
    for (const threadId of threads.split(" ").filter(Boolean)) readClosed(threadId);
  }, [threads, readClosed]);
  const open = (path?: string) => navigate.toPluginPanel(DECISIONS_PATH, path === undefined ? undefined : { subPath: path });
  const name = nameOfPart(part);
  const searched = query.trim() !== "";
  return (
    <>
      <ColumnBody key={part ?? ""}>
        {compact ? <Hung><BackRow onClick={() => open()}>What the chief decides</BackRow></Hung> : null}
        <ColumnHead side={name ? <SheetLink onClick={() => open(compact ? recordPath() : undefined)}>Show all</SheetLink> : null}>{searched ? `${name ? `${name}: ` : ""}${found.length} found` : (name ?? EVERY)}</ColumnHead>
        {found.length === 0 ? (
          <EmptyState>{searched ? "Nothing matches." : "No answer yet. Each one you or the chief gives lands here."}</EmptyState>
        ) : (
          <Answers>{shown.map((record) => <AnswerRow key={record.id} record={record} precedent={records.find((each) => each.id === record.precedent)} tickets={tasks?.[record.threadId ?? ""]?.tickets ?? []} now={now} />)}</Answers>
        )}
        {found.length > most ? <QuietPress onClick={() => setMost(most + DRAWN_AT_ONCE)}>Show {Math.min(DRAWN_AT_ONCE, found.length - most)} more</QuietPress> : null}
      </ColumnBody>
      <SearchBox label={`Search ${count(all, "answer")}...`} value={query} onType={(value) => { setQuery(value); setMost(DRAWN_AT_ONCE); }} />
    </>
  );
}

/** Who decides, in one line, and the press that turns it: the chief's Automatic switch. Nothing where no chief runs. */
function WhoBar({ automatic }: { automatic: boolean }) {
  const rpc = useRpc<typeof rpcContract>();
  const press = useAct();
  const many = KINDS_OF_ASK.filter((kind) => whoDecides(kind, true) === "chief").length;
  return (
    <SheetSays error={press.error} says={automatic ? `The chief decides ${count(many, "kind")}.` : "You decide everything."}>
      <SheetLink disabled={press.pending} onClick={() => press.run(() => rpc.call("chief_automatic", { on: !automatic }))}>{automatic ? "Decide everything myself" : "Let the chief decide"}</SheetLink>
    </SheetSays>
  );
}

function KindsSheet({ records, compact }: { records: readonly DecisionRecord[]; compact: boolean }) {
  const navigate = useBbNavigate();
  const chief = useChief();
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
                  claim={<KindName name={<SheetLink onClick={() => open(recordPath(kind.id))}>{kind.name}</SheetLink>} said={decidesSaid(kind, automatic)} />}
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
  if (records === null) return <PageRoom>{failed ? <ReadFailed what="The decisions" why={failed} onRetry={retry} className={space.m[4]} /> : <EmptyState className={space.m[4]}>Reading the decisions…</EmptyState>}</PageRoom>;
  return (
    <PageRoom>
      {compact ? null : <PageWord><TellPress aria-pressed={side} onClick={() => navigate.toPluginPanel(DECISIONS_PATH, side ? undefined : { subPath: recordPath() })}>{EVERY}</TellPress></PageWord>}
      <div className="min-h-0 flex-1">
        <TaskFrame label="The answers" side={side} wide={false} column={<AnswersColumn records={records} part={part} compact={compact} />}>
          <KindsSheet records={records} compact={compact} />
        </TaskFrame>
      </div>
    </PageRoom>
  );
}
