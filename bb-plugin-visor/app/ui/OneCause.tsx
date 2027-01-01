// What a sheet draws to say one cause once (cause.ts): the list of its parts that failed, and the line of one of them.
import { useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { Cause, inPageOrder, Tellers, useCause, type Teller } from "./cause";

/** What is inside says one cause once. A sheet in a sheet stands on the page of the outer one. */
export function OneCause({ children }: { children: ReactNode }) {
  const around = useContext(Tellers);
  const [tellers, setTellers] = useState<readonly Teller[]>([]);
  const tell = useCallback((teller: Teller) => {
    setTellers((before) => inPageOrder([...before, teller]));
    return () => setTellers((before) => before.filter((each) => each !== teller));
  }, []);
  const own = useMemo(() => ({ tellers, tell }), [tellers, tell]);
  return <Tellers.Provider value={around ?? own}>{children}</Tellers.Provider>;
}

/** A line that says what is not read, with why at its end: "What runs now is not read: Host is not connected". */
export function NotRead({ said, why }: { said: string; why: string }) {
  const [cause, at] = useCause<HTMLSpanElement>(said, null, why);
  return <span ref={at}>{cause === Cause.whole ? `${said}: ${why}` : `${said}, for the same reason`}</span>;
}
