// The time in which bb gives this window no answer: when it began, how long the user looked at it, and the reads that wait
// for its end. Every view draws from this one, so all of them name one moment and turn at once. No React here.
import { reasonOf } from "./ui/reason.js";

/** A shorter outage is not said: bb replaces a socket the phone cut in 1.5 s after the return to it (bb 0.52.1's own wait). */
const QUIET_S = 2;
/**
 * In view this long, an outage is no longer a phone that reconnects: on a network that does not answer, three whole tries
 * of bb end in 31.5 s (10 s each, with its pauses of 0.5 and 1 s between them; read in bb 0.52.1's code).
 */
const LONG_S = 32;
const SECOND_MS = 1000;
/** Between two tries of a read that got no answer: a small read, so six of them fit in one outage that is not long. */
const ASK_AGAIN_MS = 5000;
/**
 * How long a try of a read may take, as one sent on a network that is gone can hang for good. bb 0.52.1 ends its own reads
 * after 75 s. A small read once waited 16 s behind three slow ones (app/cache.ts), so its first try is given 20 s, and each
 * next one longer: a bb that is only slow gets its answer in.
 */
const SLOW_MS = 75_000;
const SMALL_MS = 20_000;
const LONGER = 2;
/** While the socket stays out, the list is read this often, as other requests can still reach bb: twice before an outage is long. */
const READ_OUT_MS = 15_000;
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
  /** A real fault: bb gave no answer for long, or refused the read of the tasks. `why` is the reason a server gave, null where none answered. */
  | { at: "lost"; asOf: number; why: string | null };

const KNOWN: Stands = { at: "known" };

/** bb's code of a call that reached no server. */
const NO_TRANSPORT = "transport_error";
/** HTTP's statuses for a server that a gateway got no answer from, or that cannot answer now (RFC 9110, 15.6.3 to 15.6.5). */
const HttpStatus = { badGateway: 502, unavailable: 503, gatewayTimeout: 504 } as const;
const GATEWAY: ReadonlySet<unknown> = new Set(Object.values(HttpStatus));
/** bb's own answers under those statuses: a machine it cannot reach, which is an answer, and a plugin that does not run, which can come back. */
const BbCode = { hostUnavailable: "host_unavailable", pluginStopped: "plugin_not_running" } as const;

/** How each browser words a fetch that reached no server or lost it midway: bb's SDK passes that error on as it is. */
const NO_FETCH = /failed to fetch|load failed|network ?error|network connection was lost|appears to be offline|request timed out|could not connect to the server|hostname could not be found/i;

/** Whether a call failed with no answer from bb: any other failure is an answer, and asking again would bring it again. */
function isUnanswered(cause: unknown): boolean {
  const { code, status } = (cause ?? {}) as { code?: unknown; status?: unknown };
  if (typeof status === "number") return GATEWAY.has(status) && code !== BbCode.hostUnavailable;
  return code === NO_TRANSPORT || (cause instanceof TypeError && NO_FETCH.test(cause.message));
}

/** A request of bb, which ends once its signal aborts. */
type Call<T> = (signal: AbortSignal) => Promise<T>;

export function createOutage() {
  /** What the window has no answer to. The outage lasts while one is left. */
  const open = new Set<unknown>();
  const CONNECTION = "connection";
  const TASKS = "tasks";
  const listeners = new Set<() => void>();
  /** Each read that waits, by what makes it ask again at once. */
  const asking = new Set<() => void>();
  const tasksDue = new Set<(returned: boolean) => void>();
  const whileOut = new Set<() => void>();
  /** The reads of the tasks under way, and when the last one ended. */
  let reading = 0;
  let readAt = 0;
  let wasConnected = false;
  let refusal: string | null = null;
  /** bb's words that the plugin does not run, while that is why it gives no answer. */
  let stopped: string | null = null;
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
    if (now - ranAt > FROZEN_MS && ranAt > 0) {
      [frozenAt, wokeAt] = [ranAt, now];
      giveTime();
    }
    ranAt = now;
  }

  /** Once the user is back, a reconnection has its whole time again. */
  function giveTime(): void {
    seen = Math.min(seen, QUIET_S);
  }

  function publish(): void {
    const at = refusal !== null || (open.size > 0 && seen >= LONG_S) ? "lost" : open.size > 0 && seen >= QUIET_S ? "reconnecting" : "known";
    const why = refusal ?? stopped;
    if (at === stands.at && (at === "known" || (stands.at !== "known" && stands.asOf === asOf && (stands.at !== "lost" || stands.why === why)))) return;
    stands = at === "known" ? KNOWN : at === "lost" ? { at, asOf, why } : { at, asOf };
    for (const listener of listeners) listener();
  }

  // Ticks and not the clock: a page that is frozen, or a laptop that sleeps, runs none, so that time is not counted.
  function tick(): void {
    beat();
    if (document.visibilityState === "visible") {
      seen += 1;
      readTasksIfDue();
    }
    publish();
  }

  /** Nothing else asks for the tasks after a refusal, or while no signal of a change can arrive. */
  function readTasksIfDue(): void {
    if (reading > 0 || seen < QUIET_S || (refusal === null && !open.has(CONNECTION))) return;
    if (Date.now() - readAt < (refusal === null ? READ_OUT_MS : ASK_AGAIN_MS)) return;
    for (const read of tasksDue) read(false);
    if (open.has(CONNECTION)) for (const read of whileOut) read();
  }

  function shown(): void {
    if (document.visibilityState !== "visible") return;
    giveTime();
    askAgain();
    publish();
  }

  function change(by: () => void): void {
    beat();
    const isKnown = () => open.size === 0 && refusal === null;
    const wasKnown = isKnown();
    by();
    if (wasKnown && !isKnown()) asOf = frozenAt > 0 && ranAt - wokeAt < WOKE_MS ? frozenAt : ranAt;
    if (!isKnown() && ticking === null) {
      seen = 0;
      ticking = setInterval(tick, SECOND_MS);
      document.addEventListener("visibilitychange", shown);
    } else if (isKnown() && ticking !== null) {
      clearInterval(ticking);
      ticking = null;
      stopped = null;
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
   * refuses rejects at once. Once `wanted` says no, a read with no answer asks no more, and never settles. A new try ends the
   * request before it: one that hangs keeps its connection, and a browser gives a server six at once and holds the rest back.
   * A try is given up after `limit` ms, and the next one is given longer.
   */
  function read<T>(call: Call<T>, wanted: () => boolean = () => true, limit = SLOW_MS): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const key = {};
      let tries = 0;
      let request = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const end = () => {
        clearTimeout(timer);
        asking.delete(ask);
        if (open.has(key)) change(() => open.delete(key));
      };
      const unanswered = () => {
        if (!open.has(key)) change(() => open.add(key));
      };
      const ask = (): void => {
        clearTimeout(timer);
        // The try before is no longer this read's, so the end of its request is not taken for an answer.
        const mine = ++tries;
        request.abort();
        if (!wanted()) return end();
        request = new AbortController();
        timer = setTimeout(() => {
          limit = Math.min(limit * LONGER, SLOW_MS);
          unanswered();
          ask();
        }, limit);
        call(request.signal).then(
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
            stopped = (cause as { code?: unknown } | null)?.code === BbCode.pluginStopped ? reasonOf(cause) : null;
            unanswered();
            clearTimeout(timer);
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
        if (connected) open.delete(CONNECTION);
        else {
          open.add(CONNECTION);
          stopped = null;
        }
        // What is shown is as old as before until the tasks are read again.
        if (returned && tasksDue.size > 0) open.add(TASKS);
      });
      // A first connection that took long leaves reads that hang as a lost one does. On a quick one they are on their way.
      if (returned || (connected && seen >= QUIET_S)) askAgain();
      if (!returned) return;
      for (const read of tasksDue) read(true);
    },
    /** Hears each time the tasks must be read again, and whether that is as the connection returned: `tasks` then ends the outage. */
    onTasksDue: (listener: (returned: boolean) => void): void => void tasksDue.add(listener),
    /** Hears each time the rest of what the list draws must be read, while no signal of a change can arrive. */
    onOut: (listener: () => void): void => void whileOut.add(listener),
    /** The read of every task: what the window shows is known once it lands, and is not once bb refuses it. */
    async tasks<T>(call: Call<T>): Promise<T> {
      const settle = (why: string | null) =>
        change(() => {
          open.delete(TASKS);
          refusal = why;
        });
      reading += 1;
      try {
        const answer = await read(call, undefined, SMALL_MS);
        // An outage from here on began now. One whose connection is still out stays as old as it was: bb's own list of the
        // threads, which says who works and what a card asks, comes on that connection alone.
        beat();
        frozenAt = 0;
        if (!open.has(CONNECTION)) asOf = ranAt;
        giveTime();
        settle(null);
        return answer;
      } catch (cause) {
        settle(reasonOf(cause));
        throw cause;
      } finally {
        reading -= 1;
        readAt = Date.now();
      }
    },
    read,
    /** The same for a read the server answers at once: one that hangs is found sooner. */
    readSmall: <T>(call: Call<T>, wanted?: () => boolean): Promise<T> => read(call, wanted, SMALL_MS),
    askAgain,
  };
}

export const outage = createOutage();
