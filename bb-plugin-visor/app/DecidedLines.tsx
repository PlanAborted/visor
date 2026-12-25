// What someone decided in the user's place on one task, where it applies on the task page: one line each, with its
// reason and a press that takes it back. The chief decides on a task of its own, and a swarm's lead on its parts.
import { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { DECIDED_BY_LEAD, type DecisionRecord, type RecordKind, type Task } from "../model";
import { overrules } from "../read/takeback";
import { plainWords } from "../read/spoken";
import { useAllTasks, useRecords, useTaskClosed } from "./data";
import { ClaimRow, Claims, Failed, Mark, QuietPress, SheetPart, useAct } from "./ui";

/** The parts of the swarm a task leads, by their threads: their lead's answers are the user's to take back on its page. */
const partsBy = (task: Task): ReadonlyMap<string, string> => new Map(Object.entries(task.swarm?.threads ?? {}).map(([name, thread]) => [thread, name]));

/** Whether a record is a line of the task's page. `item` keeps only the built records of one report's version. */
function isLine(record: DecisionRecord, threadId: string, parts: ReadonlyMap<string, string>, kinds: readonly RecordKind[], item: string | null): boolean {
  if (record.by === "lead") return DECIDED_BY_LEAD.includes(record.kind) && (record.threadId === threadId || parts.has(record.threadId ?? ""));
  return record.by === "chief" && record.threadId === threadId && kinds.includes(record.kind) && (item === null || record.kind !== "built" || record.item === item);
}

/** What was decided for the user on a task, under its heading; nothing where nothing was. */
export function DecidedForYou({ threadId, task, kinds, item = null }: { threadId: string; task: Task; kinds: readonly RecordKind[]; item?: string | null }) {
  const { records, failed } = useRecords();
  const parts = partsBy(task);
  const lines = (records ?? []).filter((record) => isLine(record, threadId, parts, kinds, item));
  if (!failed && lines.length === 0) return null;
  return (
    <SheetPart label="Decided for you">
      {failed ? <Failed reason={`What was decided for you could not be read: ${failed}`} /> : <Claims>{lines.map((record) => <DecidedLine key={record.id} record={record} part={parts.get(record.threadId ?? "") ?? null} />)}</Claims>}
    </SheetPart>
  );
}

/** One decision. A record of kind built names the report, so its line says only what was chosen; an answer to a part of a swarm names the part. */
function DecidedLine({ record, part }: { record: DecisionRecord; part: string | null }) {
  const rpc = useRpc<typeof rpcContract>();
  const press = useAct();
  const { tasks } = useAllTasks();
  // A closed task's session takes no word: what was decided stays to read, with no press.
  const closed = useTaskClosed(record.threadId);
  const said = record.kind === "built" ? record.choice : `${record.question} ${record.choice}`;
  const text = part ? `${part}: ${said}` : said;
  const open = !closed && (record.by === "chief" || overrules(tasks?.[record.threadId ?? ""], record));
  return (
    <ClaimRow
      mark={<Mark name={record.by === "lead" ? "lead" : "chief"} />}
      claim={record.overruled ? <s>{plainWords(text)}</s> : text}
      proof={
        <>
          {record.reason ? <p>{plainWords(record.reason)}</p> : null}
          {record.overruled ? <p>You took it back.</p> : open ? <QuietPress disabled={press.pending} onClick={() => press.run(() => rpc.call("chief_overrule", { recordId: record.id }))}>Decide it myself</QuietPress> : null}
          <Failed reason={press.error} />
        </>
      }
    />
  );
}
