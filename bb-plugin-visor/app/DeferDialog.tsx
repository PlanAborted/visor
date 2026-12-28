// The popup Defer's Pick a date opens: it asks for the day the thread returns, from tomorrow on.
import { useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { useIsCompactViewport } from "@/components/ui/hooks/use-compact-viewport";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import { midnightOf, tomorrowDay } from "./defer-dates";
import { usePicking } from "./deferrals";
import { putOffSaid, sayDone } from "./TaskMenu";
import { Button, ButtonBar, Dialog, Failed, Field, space, useAct, useStay, useStill } from "./ui";

export function DeferDialog() {
  const [threadId, setPicking] = usePicking();
  if (threadId === null) return null;
  return <DatePrompt key={threadId} threadId={threadId} close={() => setPicking(null)} />;
}

function DatePrompt({ threadId, close }: { threadId: string; close: () => void }) {
  const rpc = useRpc<typeof rpcContract>();
  const press = useAct();
  const stay = useStay();
  const compact = useIsCompactViewport();
  // The popup opens under the press that asked for it: the second press of a double one lands outside its box.
  const arrives = useStill();
  // The first day it can return, fixed when the popup opens.
  const [first] = useState(() => tomorrowDay(new Date()));
  const [day, setDay] = useState(first);
  const valid = day >= first;
  const defer = () => {
    if (!valid) return;
    press.run(async () => {
      const until = midnightOf(day);
      await rpc.call("defer_set", { threadId, until });
      const here = await stay();
      if (here) close();
      // Once the user left the popup, a menu open now was opened since.
      if (compact) sayDone(here ? threadId : null, putOffSaid(until));
    });
  };
  return (
    <Dialog title="Defer until" onClose={() => { if (!arrives) close(); }}>
      <form
        className={cn("flex flex-col", space.gap[3])}
        onSubmit={(event) => {
          event.preventDefault();
          defer();
        }}
      >
        <Field type="date" aria-label="The day the thread returns" autoFocus min={first} value={day} onChange={(event) => setDay(event.target.value)} />
        <Failed reason={press.error} />
        <ButtonBar>
          <Button type="button" kind="quiet" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" kind="primary" pending={press.pending} disabled={!valid}>
            Defer
          </Button>
        </ButtonBar>
      </form>
    </Dialog>
  );
}
