// The chief's side pane: what waits on the user across every task, one sheet at a time, from edge to edge. All that is
// not the ask or its press scrolls with it: where it stands among the others, and the way to what the chief decided in
// the user's place, which they can take back.
import { useState } from "react";
import type { ExperimentalThreadTabProps } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import { chiefDecided } from "../read/home";
import { DecidedByKind } from "./ChiefDecided";
import { useChief, useQueue, useTaskRows } from "./chief";
import { useBlind, useRecords, type RecordsRead } from "./data";
import { EmptyPane, ReadFailed } from "./frame";
import { BackRow, GoRow, Hung, Sheet, SheetAround, SheetRoom, space, Text } from "./ui";
import { WaitsOnYou } from "./WaitsOnYou";

/** What the chief decided in the user's place, on a page of its own. */
function DecidedForYou({ live, read, onBack }: { live: ReadonlySet<string>; read: RecordsRead; onBack: () => void }) {
  // A decision on a task that finished or was archived leaves the list: the Decisions page keeps it.
  const records = (read.records === null ? [] : chiefDecided(read.records)).filter((record) => live.has(record.threadId!));
  const failed = read.records === null && read.failed ? <ReadFailed what="The decisions" why={read.failed} onRetry={read.retry} /> : null;
  return (
    <SheetRoom>
      <SheetAround.Provider value={{ over: <BackRow onClick={onBack}>What waits on you</BackRow> }}>
        <Sheet
          calm
          quiet={["On the tasks still open"]}
          question={records.length > 0 ? "What the chief decided for you" : "The chief decided nothing for you"}
          why={records.length > 0 || failed ? null : "With Automatic Off, it answers only a question a revert undoes, from a decision you took before."}
          proof={failed ?? (records.length > 0 ? <DecidedByKind records={records} all={read.records ?? []} /> : null)}
          bar={null}
        />
      </SheetAround.Provider>
    </SheetRoom>
  );
}

export function ChiefTab(_props: ExperimentalThreadTabProps) {
  const chief = useChief();
  const { rows, failed, retry } = useTaskRows();
  const items = useQueue();
  const recordsRead = useRecords();
  const blind = useBlind();
  const [decidedShown, setDecidedShown] = useState(false);
  if (chief === null) return null;
  if (rows === null || items === null) {
    return failed ? <ReadFailed what="The tasks" why={failed} onRetry={retry} className={space.m[4]} /> : <Text as="p" role="label" ink={3} className={cn(space.px[4], space.py[2])}>Reading the tasks…</Text>;
  }
  // A task still open is a row of the sidebar: one finished or archived is not.
  const live = new Set(rows.filter((row) => row.task && row.move.group !== "resting").map((row) => row.thread.id));
  if (decidedShown) return <DecidedForYou live={live} read={recordsRead} onBack={() => setDecidedShown(false)} />;
  const { records } = recordsRead;
  const decided = chiefDecided(records ?? []).filter((record) => live.has(record.threadId!) && !record.overruled).length;
  // An unread record is said, never read as nothing decided.
  const says = decided > 0 ? `The chief decided ${decided} for you` : records === null && recordsRead.failed ? "What the chief decided for you" : null;
  const after = says ? <GoRow title={says} holds={decided > 0 ? null : "Not read"} onClick={() => setDecidedShown(true)} /> : null;
  const empty = (
    <>
      <EmptyPane>{blind.since === null ? "Nothing waits on you. The chief brings each decision here when a task needs one." : "What waits on you now is not known: visor gets no answer from bb."}</EmptyPane>
      <div className={space.px[4]}><Hung>{after}</Hung></div>
    </>
  );
  return <SheetRoom><WaitsOnYou items={items} steps after={after} empty={empty} /></SheetRoom>;
}

export function useChiefTabVisible({ threadId }: ExperimentalThreadTabProps): boolean {
  return useChief()?.threadId === threadId;
}
