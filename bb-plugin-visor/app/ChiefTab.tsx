// The chief's side pane: what waits on the user across every task, one sheet at a time, from edge to edge. All that is
// not the ask or its press scrolls with it: where it stands among the others, and the way to what the chief decided in
// the user's place, on the Decisions page.
import { useBbNavigate, type ExperimentalThreadTabProps } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import { BY_CHIEF } from "../read/decided";
import { chiefDecided } from "../read/home";
import { useChief, useTaskRows, useWaits } from "./chief";
import { useBlind, useRecords } from "./data";
import { DECISIONS_PATH, recordPath } from "./DecisionsPage";
import { EmptyPane, ReadFailed } from "./frame";
import { GoRow, Hung, SheetRoom, space, Text } from "./ui";
import { WaitsOnYou } from "./WaitsOnYou";

export function ChiefTab(_props: ExperimentalThreadTabProps) {
  const chief = useChief();
  const { rows, failed, retry } = useTaskRows();
  const items = useWaits();
  const recordsRead = useRecords();
  const blind = useBlind();
  const navigate = useBbNavigate();
  if (chief === null) return null;
  if (rows === null || items === null) {
    return failed ? <ReadFailed what="The tasks" why={failed} onRetry={retry} className={space.m[4]} /> : <Text as="p" role="label" ink={3} className={cn(space.px[4], space.py[2])}>Reading the tasks…</Text>;
  }
  // A task still open is a row of the sidebar: one finished or archived is not.
  const live = new Set(rows.filter((row) => row.task && row.move.group !== "resting").map((row) => row.thread.id));
  const { records } = recordsRead;
  const decided = chiefDecided(records ?? []).filter((record) => live.has(record.threadId!) && !record.overruled).length;
  // An unread record is said, never read as nothing decided.
  const says = decided > 0 ? `The chief decided ${decided} for you` : records === null && recordsRead.failed ? "What the chief decided for you" : null;
  const after = says ? <GoRow title={says} holds={decided > 0 ? null : "Not read"} onClick={() => navigate.toPluginPanel(DECISIONS_PATH, { subPath: recordPath(BY_CHIEF) })} /> : null;
  const empty = (
    <>
      <EmptyPane>{blind.since === null ? "Nothing waits on you. The chief brings each decision here when a task needs one." : "What waits on you now is not known: visor gets no answer from bb."}</EmptyPane>
      <div className={space.px[4]}><Hung>{after}</Hung></div>
    </>
  );
  return <SheetRoom><WaitsOnYou items={items} steps after={() => after} empty={empty} /></SheetRoom>;
}

export function useChiefTabVisible({ threadId }: ExperimentalThreadTabProps): boolean {
  return useChief()?.threadId === threadId;
}
