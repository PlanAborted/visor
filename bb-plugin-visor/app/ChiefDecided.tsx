// What the chief decided in the user's place, as rows of a sheet (sections.ts, CHIEF_RECORD): the task, the question and
// the choice; why, and the user's earlier decision it rests on; and the press that takes it back.
import { useBbNavigate, useRpc } from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import type { rpcContract } from "../server";
import type { DecisionRecord } from "../model";
import { pagePath, TASK_PAGE_PATH } from "../read/page";
import { askedSaid } from "../read/decided";
import { plainWords } from "../read/spoken";
import { overrules } from "../read/takeback";
import { titleKeysOf } from "../read/tickets";
import { useAllTasks } from "./data";
import { ClaimRow, Claims, Failed, SheetLink, useAct, useLateSign } from "./ui";

/** How a decision of the chief stands: the user took it back, or the press that does, while its task allows it. */
export function TakeBack({ record }: { record: DecisionRecord }) {
  const rpc = useRpc<typeof rpcContract>();
  const press = useAct();
  const works = useLateSign(press.pending) === "waiting";
  const { tasks } = useAllTasks();
  if (record.overruled) return <p>You took it back.</p>;
  if (!overrules(tasks?.[record.threadId ?? ""], record)) return null;
  return (
    <>
      <SheetLink disabled={press.pending} onClick={() => press.run(() => rpc.call("chief_overrule", { recordId: record.id }))}>{works ? "Taking it back" : "Take it back"}</SheetLink>
      <Failed reason={press.error} />
    </>
  );
}

function DecidedRow({ record, precedent }: { record: DecisionRecord; precedent: DecisionRecord | undefined }) {
  const navigate = useBbNavigate();
  const { threadId } = record;
  const task = titleKeysOf(record.task, record.keys).rest;
  return (
    <ClaimRow
      state="said"
      mark={<Icon name="Star" aria-label="The chief" className="size-4" />}
      claim={
        <>
          {threadId && task ? <><SheetLink onClick={() => navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: pagePath(threadId) })}>{task}</SheetLink>: </> : null}
          {plainWords(askedSaid(record))} <b>{plainWords(record.choice)}</b>
        </>
      }
      proof={
        <>
          {record.reason ? <p>{plainWords(record.reason)}</p> : null}
          {precedent ? <p>From your decision: {plainWords(`${askedSaid(precedent)} ${precedent.choice}`)}</p> : null}
          <TakeBack record={record} />
        </>
      }
    />
  );
}

/** A row for each of `records`. `all` holds the user's own decisions too, which a decision of the chief can rest on. */
export function DecidedRows({ records, all }: { records: readonly DecisionRecord[]; all: readonly DecisionRecord[] }) {
  return <Claims>{records.map((record) => <DecidedRow key={record.id} record={record} precedent={all.find((each) => each.id === record.precedent)} />)}</Claims>;
}
