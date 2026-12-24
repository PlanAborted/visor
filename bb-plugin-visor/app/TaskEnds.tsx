// The small presses under a task's stages: leave it for later, pause Claude, end the task, and what brings a task back.
import { useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import type { Task } from "../model";
import { HoldPress, holdPressOf, isDeferredHold } from "../read/move";
import type { rpcContract } from "../server";
import { useDeferrals, useMinute, useSay } from "./data";
import { laterChoices } from "./defer-dates";
import { untilText, usePicking } from "./deferrals";
import { CloseNotice, useClose } from "./TaskClose";
import { GO_ON } from "./TaskMove";
import { Failed, PartActs, PartMenu, PartMenuPress, QuietPress, useAct } from "./ui";

export function TaskEnds({ threadId, task, closed }: { threadId: string; task: Task; closed: boolean }) {
  const rpc = useRpc<typeof rpcContract>();
  const say = useSay(threadId);
  const now = useMinute();
  const { deferrals } = useDeferrals();
  const [, pickDay] = usePicking();
  const [choosing, setChoosing] = useState(false);
  const [choices, setChoices] = useState<ReturnType<typeof laterChoices>>([]);
  const press = useAct();
  const close = useClose(threadId);
  if (closed) return <PartActs><span>This task is closed. Unarchive the thread to open it again.</span></PartActs>;
  const until = deferrals?.[threadId]?.until ?? 0;
  const waitsOnWord = isDeferredHold(task.hold);
  if (until > now || waitsOnWord) {
    const back = () => press.run(() => (waitsOnWord ? say(GO_ON) : rpc.call("defer_clear", { threadId })));
    return (
      <PartActs>
        <span>{waitsOnWord ? "Until you bring it back" : untilText(until)}</span>
        <QuietPress disabled={press.pending} onClick={back}>Bring it back</QuietPress>
        <Failed reason={press.error} />
      </PartActs>
    );
  }
  const later = (act: () => Promise<unknown>) => press.run(() => act().then(() => setChoosing(false)));
  if (choosing) {
    return (
      <PartMenu label="Bring it back">
        {choices.map(({ label, until: when }) => (
          <PartMenuPress key={label} disabled={press.pending} onClick={() => later(() => rpc.call("defer_set", { threadId, until: when }))}>{label}</PartMenuPress>
        ))}
        <PartMenuPress disabled={press.pending} onClick={() => (setChoosing(false), pickDay(threadId))}>On a day I pick</PartMenuPress>
        <PartMenuPress disabled={press.pending} onClick={() => later(() => rpc.call("task_defer", { threadId }))}>When I say so</PartMenuPress>
        <PartMenuPress onClick={() => setChoosing(false)}>Never mind</PartMenuPress>
        <Failed reason={press.error} />
      </PartMenu>
    );
  }
  const hold = holdPressOf(task, false, false);
  return (
    <>
      <PartActs>
        <QuietPress onClick={() => { setChoices(laterChoices(new Date())); setChoosing(true); }}>For later</QuietPress>
        {hold === null ? null : (
          <QuietPress disabled={press.pending} onClick={() => press.run(() => (hold === HoldPress.resume ? say(GO_ON) : rpc.call("task_hold", { threadId })))}>
            {hold === HoldPress.resume ? "Let Claude go on" : "Pause Claude"}
          </QuietPress>
        )}
        <QuietPress disabled={close.busy} onClick={close.press}>{close.label}</QuietPress>
      </PartActs>
      <CloseNotice left={close.left} error={close.error} />
      <Failed reason={press.error} />
    </>
  );
}
