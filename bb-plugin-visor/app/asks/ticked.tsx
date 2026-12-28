// The two presses of an act that leaves the laptop, in two places: the row that names what it reaches, then the verb.
import { useState } from "react";
import { isTicked, type Target } from "../../read/pullsheets";
import { Button, still, TargetRow, TickFirst, type useAct } from "../ui";

/** What the user ticked, held by its key and not as a yes: once the target's key changes, nothing is ticked. */
export function useTick(target: Target | null) {
  const [held, setHeld] = useState<string | null>(null);
  const ticked = isTicked(held, target);
  return {
    ticked,
    spend: () => setHeld(null),
    row: (locked: boolean) =>
      target ? (
        <TargetRow label={target.label} name={target.name} detail={target.detail} ticked={ticked} locked={locked} onTick={(on) => setHeld(on ? target.key : null)} />
      ) : null,
  };
}

/** The verb of a ticked act, or what it waits for. The press spends its tick: one that failed is ticked again first. */
export function TickedPress({ tick, label, press, act }: { tick: ReturnType<typeof useTick>; label: string; press: ReturnType<typeof useAct>; act: () => Promise<unknown> }) {
  const pending = press.pendingOn();
  if (!tick.ticked && !pending) return <TickFirst />;
  const take = () => {
    tick.spend();
    // The record can move on after the call answers: until then the second press of a double one would reach Tick it first.
    press.run(() => act().then(still));
  };
  return (
    <Button kind="primary" pending={pending} disabled={press.pending} onClick={take}>
      {label}
    </Button>
  );
}
