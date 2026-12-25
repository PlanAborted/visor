// What the chief decided in the user's place, as rows of a sheet (sections.ts, CHIEF_RECORD): the task, the question and
// the choice; why, and the user's earlier decision it rests on; and the press that takes it back.
import { useBbNavigate, useRpc } from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import type { rpcContract } from "../server";
import type { DecisionRecord } from "../model";
import { byKind } from "../read/home";
import { pagePath, TASK_PAGE_PATH } from "../read/page";
import { titleKeysOf } from "../read/tickets";
import { ClaimRow, Claims, Failed, SheetPart, SheetLink, useAct } from "./ui";

function DecidedRow({ record, precedent }: { record: DecisionRecord; precedent: DecisionRecord | undefined }) {
  const rpc = useRpc<typeof rpcContract>();
  const navigate = useBbNavigate();
  const press = useAct();
  const { threadId } = record;
  const task = titleKeysOf(record.task, record.keys).rest;
  return (
    <ClaimRow
      state="said"
      mark={<Icon name="Star" aria-label="The chief" className="size-4" />}
      claim={
        <>
          {threadId && task ? <><SheetLink onClick={() => navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: pagePath(threadId) })}>{task}</SheetLink>: </> : null}
          {record.question} <b>{record.choice}</b>
        </>
      }
      proof={
        <>
          {record.reason ? <p>{record.reason}</p> : null}
          {precedent ? <p>From your decision: {precedent.question} {precedent.choice}</p> : null}
          {record.overruled ? <p>You took it back.</p> : (
            <SheetLink disabled={press.pending} onClick={() => press.run(() => rpc.call("chief_overrule", { recordId: record.id }))}>{press.pending ? "Taking it back" : "Take it back"}</SheetLink>
          )}
          <Failed reason={press.error} />
        </>
      }
    />
  );
}

/** A row for each of `records`. `all` holds the user's own decisions too, which a decision of the chief can rest on. */
export function DecidedRows({ records, all }: { records: readonly DecisionRecord[]; all: readonly DecisionRecord[] }) {
  return <Claims>{records.map((record) => <DecidedRow key={record.id} record={record} precedent={all.find((each) => each.id === record.precedent)} />)}</Claims>;
}

/** The same rows, each kind under its heading. */
export function DecidedByKind({ records, all }: Parameters<typeof DecidedRows>[0]) {
  return <>{byKind(records).map(({ kind, records: of }) => <SheetPart key={kind} label={kind}><DecidedRows records={of} all={all} /></SheetPart>)}</>;
}
