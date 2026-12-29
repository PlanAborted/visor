// The popup Defer's Pick a date opens: it asks for the day the thread returns, from tomorrow on.
import { useCallback, useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { useIsCompactViewport } from "@/components/ui/hooks/use-compact-viewport";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import { midnightOf, tomorrowDay } from "./defer-dates";
import { usePicking } from "./deferrals";
import { putOff } from "./put-offs";
import { useShutOnBack } from "./route";
import { putOffSaid, sayDone, unsay } from "./TaskMenu";
import { Button, ButtonBar, Dialog, Field, space, useAct } from "./ui";

export function DeferDialog() {
  const [threadId, setPicking] = usePicking();
  const close = useCallback(() => setPicking(null), [setPicking]);
  useShutOnBack(close);
  if (threadId === null) return null;
  return <DatePrompt key={threadId} threadId={threadId} close={close} />;
}

function DatePrompt({ threadId, close }: { threadId: string; close: () => void }) {
  const rpc = useRpc<typeof rpcContract>();
  // oxlint-disable-next-line design-system/act-says-failure -- the popup shuts at the press: bb's toast says it (putOff)
  const press = useAct();
  const compact = useIsCompactViewport();
  // The first day it can return, fixed when the popup opens.
  const [first] = useState(() => tomorrowDay(new Date()));
  const [day, setDay] = useState(first);
  const valid = day >= first;
  const defer = () => {
    if (!valid) return;
    const until = midnightOf(day);
    const said = putOffSaid(until);
    press.run(() => {
      close();
      if (compact) sayDone(threadId, said);
      return putOff(rpc, threadId, until, () => unsay(said));
    });
  };
  return (
    <Dialog title="Defer until" onClose={close}>
      <form
        className={cn("flex flex-col", space.gap[3])}
        onSubmit={(event) => {
          event.preventDefault();
          defer();
        }}
      >
        <Field type="date" aria-label="The day the thread returns" autoFocus min={first} value={day} onChange={(event) => setDay(event.target.value)} />
        <ButtonBar>
          <Button type="button" kind="quiet" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" kind="primary" disabled={!valid}>
            Defer
          </Button>
        </ButtonBar>
      </form>
    </Dialog>
  );
}
