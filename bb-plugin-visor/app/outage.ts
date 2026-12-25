// The time in which bb gives this window no answer: when it began, how long the user looked at it, and the reads that wait
// for its end. Every view draws from this one, so all of them name one moment and turn at once. No React here.

/** A shorter outage is not said: bb replaces a socket the phone cut in 1.5 s after the return to it (bb 0.49's own wait). */
const QUIET_S = 2;
/**
 * In view this long, an outage is no longer a phone that reconnects: on a network that does not answer, three whole tries
 * of bb end in 31.5 s (10 s each, with its pauses of 0.5 and 1 s between them; read in bb 0.49's code).
 */
const LONG_S = 32;
const SECOND_MS = 1000;
/** Between two tries of a read that got no answer: a small read, so six of them fit in one outage that is not long. */
const ASK_AGAIN_MS = 5000;
/** How often the page notes that it runs. */
const BEAT_MS = 10_000;
/** A page that noted nothing for this long was frozen: a browser runs a hidden page's timers once a minute at the least. */
const FROZEN_MS = 90_000;
/** An outage that shows this soon after the page woke began while it was frozen: bb's first whole try, with room. */
const WOKE_MS = 30_000;

/** How what the window shows stands. `asOf`: the last moment it was known to be true, in ms. */
export type Stands =
  | { at: "known" }
  /** bb gives no answer, as when a phone wakes: what is shown stays, with its time. */
  | { at: "reconnecting"; asOf: number }
  /** A real fault: bb gave no answer for long, or refused the read of the tasks, and `why` is then its reason. */
  | { at: "lost"; asOf: number; why: string | null };

const KNOWN: Stands = { at: "known" };

/** bb's code of a call that reached no server. */
const NO_TRANSPORT = "transport_error";
/** HTTP's statuses for a server that a gateway got no answer from, or that cannot answer now (RFC 9110, 15.6.3 to 15.6.5). */
const HttpStatus = { badGateway: 502, unavailable: 503, gatewayTimeout: 504 } as const;
const GATEWAY: ReadonlySet<unknown> = new Set(Object.values(HttpStatus));

/** Whether a call failed with no answer from bb: any other failure is an answer, and asking again would bring it again. */
function isUnanswered(cause: unknown): boolean {
  const { code, status } = (cause ?? {}) as { code?: unknown; status?: unknown };
  return code === NO_TRANSPORT || GATEWAY.has(status);
}

export function createOutage() {
  /** What the window has no answer to. The outage lasts while one is left. */
  const open = new Set<unknown>();
  const CONNECTION = "connection";
  const TASKS = "tasks";
  const listeners = new Set<() => void>();
  /** Each read that waits, by what makes it ask again at once. */
  const asking = new Set<() => void>();
  const onReturn = new Set<() => void>();
  let wasConnected = false;
  let refusal: string | null = null;
  let asOf = 0;
  /** The seconds of this outage the user had the page in view. */
  let seen = 0;
  let ticking: ReturnType<typeof setInterval> | null = null;
  let beating = false;
  let ranAt = 0;
  let frozenAt = 0;
  let wokeAt = 0;
  let stands: Stands = KNOWN;

  /** Notes that the page runs now, and whether it was frozen before. */
  function beat(): void {
    const now = Date.now();
    if (now - ranAt > FROZEN_MS && ranAt > 0) [frozenAt, wokeAt] = [ranAt, now];
    ranAt = now;
  }

  function publish(): void {
    const at = refusal !== null || (open.size > 0 && seen >= LONG_S) ? "lost" : open.size > 0 && seen >= QUIET_S ? "reconnecting" : "known";
    const why = refusal;
    if (at === stands.at && (at === "known" || (stands.at !== "known" && stands.asOf === asOf && (stands.at !== "lost" || stands.why === why)))) return;
    stands = at === "known" ? KNOWN : at === "lost" ? { at, asOf, why } : { at, asOf };
    for (const listener of listeners) listener();
  }

  // Ticks and not the clock: a page that is frozen, or a laptop that sleeps, runs none, so that time is not counted.
  function tick(): void {
    if (document.visibilityState === "visible") seen += 1;
    publish();
  }

  /** On the return to the page, the user gives a reconnection its whole time again. */
  function shown(): void {
    if (document.visibilityState !== "visible") return;
    seen = Math.min(seen, QUIET_S);
    publish();
  }

  /** Changes what is open, and starts or ends the outage with it. */
  function change(by: () => void): void {
    beat();
    const known = open.size === 0 && refusal === null;
    by();
    if (known && (open.size > 0 || refusal !== null)) asOf = frozenAt > 0 && ranAt - wokeAt < WOKE_MS ? frozenAt : ranAt;
    if (open.size > 0 && ticking === null) {
      seen = 0;
      ticking = setInterval(tick, SECOND_MS);
      document.addEventListener("visibilitychange", shown);
    } else if (open.size === 0 && ticking !== null) {
      clearInterval(ticking);
      ticking = null;
      document.removeEventListener("visibilitychange", shown);
    }
    publish();
  }

  /** Every read that waits asks again now. One already on its way is given up: it can hang on a network that is gone. */
  function askAgain(): void {
    for (const again of asking) again();
  }

  /**
   * One read of bb, asked again until bb answers it, so no reader takes a lost connection for a failure. An answer that
   * refuses rejects at once. Once `wanted` says no, a read with no answer asks no more, and never settles.
   */
  function read<T>(call: () => Promise<T>, wanted: () => boolean = () => true): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const key = {};
      let tries = 0;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const end = () => {
        clearTimeout(timer);
        asking.delete(ask);
        if (open.has(key)) change(() => open.delete(key));
      };
      const ask = (): void => {
        clearTimeout(timer);
        if (!wanted()) return end();
        const mine = ++tries;
        call().then(
          (answer) => {
            if (mine !== tries) return;
            end();
            resolve(answer);
          },
          (cause: unknown) => {
            if (mine !== tries) return;
            if (!isUnanswered(cause)) {
              end();
              reject(cause);
              return;
            }
            if (!wanted()) return end();
            if (!open.has(key)) change(() => open.add(key));
            timer = setTimeout(ask, ASK_AGAIN_MS);
          },
        );
      };
      asking.add(ask);
      ask();
    });
  }

  return {
    get: (): Stands => stands,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** What bb says of its connection to this window. Every view that listens says it, and the first one to is heard. */
    connection(connected: boolean): void {
      if (!beating) {
        beating = true;
        setInterval(beat, BEAT_MS);
      }
      if (connected === !open.has(CONNECTION)) {
        wasConnected ||= connected;
        return;
      }
      const returned = connected && wasConnected;
      wasConnected ||= connected;
      change(() => {
        if (!connected) open.add(CONNECTION);
        else open.delete(CONNECTION);
        // What is shown is as old as before until the tasks are read again.
        if (returned && onReturn.size > 0) open.add(TASKS);
      });
      if (!returned) return;
      askAgain();
      for (const listener of onReturn) listener();
    },
    /** Hears each return of the connection, to read the tasks again: `tasks` then ends the outage. */
    onReturn: (listener: () => void): void => void onReturn.add(listener),
    /** The read of every task: what the window shows is known once it lands, and is not once bb refuses it. */
    async tasks<T>(call: () => Promise<T>, reasonOf: (cause: unknown) => string): Promise<T> {
      const settle = (why: string | null) =>
        change(() => {
          open.delete(TASKS);
          refusal = why;
        });
      try {
        const answer = await read(call);
        settle(null);
        // Known since the page woke: an outage from here on began now.
        frozenAt = 0;
        return answer;
      } catch (cause) {
        settle(reasonOf(cause));
        throw cause;
      }
    },
    read,
    askAgain,
  };
}

/** The window's one outage. */
export const outage = createOutage();
