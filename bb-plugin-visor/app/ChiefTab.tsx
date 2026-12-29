// The chief's pane: what waits on the user across every task, one sheet at a time, from edge to edge. All that is
// not the ask or its press scrolls with it: where it stands among the others, and the way to what the chief decided in
// the user's place, on the Decisions page.
import { useBbNavigate, type ExperimentalThreadTabProps } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import { notReadSince } from "../read/blind";
import { BY_CHIEF } from "../read/decided";
import { chiefDecided } from "../read/home";
import { useChief, useTaskRows, useWaits } from "./chief";
import { useMinute, useRecords, useStands } from "./data";
import { DECISIONS_PATH, recordPath } from "./DecisionsPage";
import { EmptyPane, FirstRead, WithAsOf } from "./frame";
import { AsOfLine, Failed, GoRow, Hung, SheetRoom, space, useHeldSign } from "./ui";
import { WaitsOnYou } from "./WaitsOnYou";

/** What an empty page says: that nothing waits is said as a fact only while it is known. */
const EMPTY = {
  known: "Nothing waits on you. The chief brings each decision here when a task needs one.",
  reconnecting: "Nothing waited on you. The chief brings each decision here when a task needs one.",
  lost: "What waits on you now is not known.",
} as const;

export function ChiefTab(_props: ExperimentalThreadTabProps) {
  const chief = useChief();
  const { rows, failed, retry } = useTaskRows();
  const items = useWaits();
  const recordsRead = useRecords();
  const { stands } = useStands();
  const now = useMinute();
  const navigate = useBbNavigate();
  const reads = useHeldSign(failed === null && (chief === null || rows === null || items === null));
  if (reads || chief === null || rows === null || items === null) {
    return <FirstRead what="The tasks" failed={failed} onRetry={retry} className={failed ?? stands.at === "lost" ? space.m[4] : cn(space.px[4], space.py[2])} />;
  }
  // A task still open is a row of the sidebar: one finished or archived is not.
  const live = new Set(rows.filter((row) => row.task && row.move.group !== "resting").map((row) => row.thread.id));
  const { records } = recordsRead;
  const decided = chiefDecided(records ?? []).filter((record) => live.has(record.threadId!) && !record.overruled).length;
  // An unread record is said, never read as nothing decided.
  const says = decided > 0 ? `The chief decided ${decided} for you` : records === null && recordsRead.failed ? "What the chief decided for you" : null;
  const after = says ? <GoRow title={says} holds={decided > 0 ? null : "Not read"} onClick={() => navigate.toPluginPanel(DECISIONS_PATH, { subPath: recordPath(BY_CHIEF) })} /> : null;
  const empty = (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <EmptyPane>{EMPTY[stands.at]}</EmptyPane>
        {stands.at === "lost" ? <Failed reason={notReadSince(stands.asOf, stands.why, now)} className={space.px[4]} /> : null}
        <div className={space.px[4]}><Hung>{after}</Hung></div>
      </div>
      <AsOfLine on="pane" />
    </div>
  );
  return <WithAsOf><SheetRoom><WaitsOnYou items={items} steps after={() => after} empty={empty} /></SheetRoom></WithAsOf>;
}

export function useChiefTabVisible({ threadId }: ExperimentalThreadTabProps): boolean {
  return useChief()?.threadId === threadId;
}
