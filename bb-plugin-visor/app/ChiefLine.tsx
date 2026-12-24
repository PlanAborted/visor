// What the chief decided in the user's place on one task, where it applies on the task page: one line each, with the
// chief's reason and a press that takes it back.
import type { ReactNode } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import type { DecisionRecord, RecordKind } from "../model";
import { useRecords, useTaskClosed } from "./data";
import { ClaimRow, Claims, Failed, Mark, QuietPress, useAct } from "./ui";

/** The decisions the chief took on a task, of the kinds given; `item` keeps only the built records of one report's version. */
export const chiefRecordsOf = (records: readonly DecisionRecord[], threadId: string, kinds: readonly RecordKind[], item: string | null) =>
  records.filter((record) => record.by === "chief" && record.threadId === threadId && kinds.includes(record.kind) && (item === null || record.kind !== "built" || record.item === item));

/**
 * `item` keeps only the built records of one report's version; a record of kind built names the report, so
 * its line says only what the chief chose. `fallback` shows when the chief decided nothing here.
 */
export function ChiefLines({ threadId, kinds, item = null, fallback = null }: { threadId: string; kinds: readonly RecordKind[]; item?: string | null; fallback?: ReactNode }) {
  const rpc = useRpc<typeof rpcContract>();
  const { records, failed } = useRecords();
  // A closed task's session takes no word: the chief's decisions stay to read, with no Take it back.
  const closed = useTaskClosed(threadId);
  if (failed) return <Failed reason={`The chief's decisions could not be read: ${failed}`} />;
  const chiefs = chiefRecordsOf(records ?? [], threadId, kinds, item);
  // Before the first read answers, no record is known: the fallback says none, so it waits for the read.
  if (chiefs.length === 0) return records === null ? null : fallback;
  return (
    <Claims>
      {chiefs.map((record) => (
        <ChiefLine
          key={record.id}
          text={record.kind === "built" ? record.choice : `${record.question} ${record.choice}`}
          reason={record.reason}
          overruled={record.overruled}
          onTakeBack={closed ? null : () => rpc.call("chief_overrule", { recordId: record.id })}
        />
      ))}
    </Claims>
  );
}

/** `onTakeBack` is null on a closed task: the line has no press. */
function ChiefLine({ text, reason, overruled, onTakeBack }: { text: string; reason: string | null; overruled: boolean; onTakeBack: (() => Promise<unknown>) | null }) {
  const press = useAct();
  return (
    <ClaimRow
      mark={<Mark name="chief" />}
      claim={overruled ? <s>{text}</s> : text}
      proof={
        <>
          {reason ? <p>{reason}</p> : null}
          {overruled ? <p>You took it back.</p> : onTakeBack ? <QuietPress disabled={press.pending} onClick={() => press.run(onTakeBack)}>Decide it myself</QuietPress> : null}
          <Failed reason={press.error} />
        </>
      }
    />
  );
}
