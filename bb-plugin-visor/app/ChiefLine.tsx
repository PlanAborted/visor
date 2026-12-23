// What the chief decided in the user's place on one task, where it applies on the task page: one line each, with the
// chief's reason and a press that takes it back.
import type { ReactNode } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import type { DecisionRecord, RecordKind } from "../model";
import { useRecords, useTaskClosed } from "./data";
import { Failed, ink, space, TextLink, type, useAct } from "./ui";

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
    <ul className={cn("flex flex-col", space.gap[2])}>
      {chiefs.map((record) => (
        <ChiefLine
          key={record.id}
          text={`The chief, for you: ${record.kind === "built" ? record.choice : `${record.question} → ${record.choice}`}.${record.reason ? ` Why: ${record.reason}` : ""}`}
          overruled={record.overruled}
          onTakeBack={closed ? null : () => rpc.call("chief_overrule", { recordId: record.id })}
        />
      ))}
    </ul>
  );
}

/** `onTakeBack` is null on a closed task: the line has no press. */
function ChiefLine({ text, overruled, onTakeBack }: { text: string; overruled: boolean; onTakeBack: (() => Promise<unknown>) | null }) {
  const press = useAct();
  return (
    <li className={cn(type.body, overruled ? ink[3] : ink[1])}>
      <span className={overruled ? "line-through" : undefined}>{text}</span>{" "}
      {overruled ? (
        <span className={cn(type.label, ink[2])}>You took it back.</span>
      ) : onTakeBack ? (
        <TextLink className={type.label} disabled={press.pending} onClick={() => press.run(onTakeBack)}>
          Take it back
        </TextLink>
      ) : null}
      <Failed reason={press.error} />
    </li>
  );
}
