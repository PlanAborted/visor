// The window's one copy of the tasks, their order and the chief (app/cache.ts): what a pane or a tab's probe reads on its first
// render, and which reads it takes to keep the copy.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createBesideCache, createKeptReads, createOneCache, createOverviewCache, createRanksCache, createTaskCache } from "../app/cache.js";
import { chiefStateSchema, taskSchema, type ChiefState, type ListedReview, type Overview, type Ranked, type SlackTalkRow, type Task } from "../model/index.js";

const task = (title: string): Task => taskSchema.parse({ carry: [title] });

/** A read the test answers by hand, in any order. */
function held<T>() {
  const calls: { resolve: (value: T) => void; reject: (cause: Error) => void }[] = [];
  const read = () => new Promise<T>((resolve, reject) => void calls.push({ resolve, reject }));
  return { read, calls };
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

function cacheWith() {
  const one = new Map<string, ReturnType<typeof held<Task | null>>>();
  const all = held<Record<string, Task>>();
  const cache = createTaskCache({
    one: (threadId) => {
      const reads = one.get(threadId) ?? held<Task | null>();
      one.set(threadId, reads);
      return reads.read();
    },
    all: all.read,
  });
  return { cache, one: (threadId: string) => one.get(threadId)?.calls ?? [], all: all.calls };
}

test("a thread the read of every task holds is known at once, before any read of the thread", async () => {
  const { cache, all } = cacheWith();
  assert.equal(cache.get("thr_a"), undefined);
  cache.readAll();
  all[0]!.resolve({ thr_a: task("A") });
  await settled();
  assert.equal(cache.get("thr_a")?.carry[0], "A");
});

test("once every task was read, a thread with no task reads as none, not as unknown", async () => {
  const { cache, all } = cacheWith();
  cache.readAll();
  all[0]!.resolve({ thr_a: task("A") });
  await settled();
  assert.equal(cache.get("thr_none"), null);
});

test("every task is read once in the window's life, however many readers ask", async () => {
  const { cache, all } = cacheWith();
  cache.readAll();
  cache.readAll();
  all[0]!.resolve({});
  await settled();
  cache.readAll();
  assert.equal(all.length, 1);
  cache.readAll(true);
  assert.equal(all.length, 2);
});

test("the answer of an older read never replaces a newer one", async () => {
  const { cache, all, one } = cacheWith();
  cache.readAll();
  cache.read("thr_a");
  one("thr_a")[0]!.resolve(task("A new"));
  await settled();
  all[0]!.resolve({ thr_a: task("A old") });
  await settled();
  assert.equal(cache.get("thr_a")?.carry[0], "A new");
});

test("every pane's handler of one change reads the thread once", async () => {
  const { cache, one } = cacheWith();
  cache.changed("thr_a");
  cache.changed("thr_a");
  cache.changed("thr_a");
  await settled();
  one("thr_a")[0]!.resolve(task("A"));
  await settled();
  assert.equal(one("thr_a").length, 1);
});

test("a change while a read of the thread runs reads it again once that read ends", async () => {
  const { cache, one } = cacheWith();
  cache.read("thr_a");
  cache.read("thr_a");
  assert.equal(one("thr_a").length, 1);
  cache.changed("thr_a");
  await settled();
  assert.equal(one("thr_a").length, 1);
  one("thr_a")[0]!.resolve(task("A before"));
  await settled();
  assert.equal(one("thr_a").length, 2);
  one("thr_a")[1]!.resolve(task("A after"));
  await settled();
  assert.equal(cache.get("thr_a")?.carry[0], "A after");
});

test("a failed read keeps the copy drawn, and reads as no task only when nothing of the thread landed", async () => {
  const { cache, one } = cacheWith();
  cache.read("thr_a");
  one("thr_a")[0]!.resolve(task("A"));
  await settled();
  cache.read("thr_a");
  one("thr_a")[1]!.reject(new Error("down"));
  await settled();
  assert.equal(cache.get("thr_a")?.carry[0], "A");
  cache.read("thr_b");
  one("thr_b")[0]!.reject(new Error("down"));
  await settled();
  assert.equal(cache.get("thr_b"), null);
});

test("the list of every task is the same object until a task changes, and a failed read says why", async () => {
  const { cache, all, one } = cacheWith();
  assert.equal(cache.all(), null);
  cache.readAll();
  all[0]!.reject(new Error("offline"));
  await settled();
  assert.equal(cache.failed(), "offline");
  assert.equal(cache.all(), null);
  cache.readAll(true);
  all[1]!.resolve({ thr_a: task("A") });
  await settled();
  assert.equal(cache.failed(), null);
  const first = cache.all();
  assert.equal(cache.all(), first);
  cache.read("thr_b");
  one("thr_b")[0]!.resolve(task("B"));
  await settled();
  assert.notEqual(cache.all(), first);
  assert.deepEqual(Object.keys(cache.all() ?? {}).sort(), ["thr_a", "thr_b"]);
});

test("a reader hears each landed read", async () => {
  const { cache, one } = cacheWith();
  let heard = 0;
  const stop = cache.subscribe(() => (heard += 1));
  cache.read("thr_a");
  one("thr_a")[0]!.resolve(task("A"));
  await settled();
  stop();
  cache.read("thr_a");
  one("thr_a")[1]!.resolve(task("A again"));
  await settled();
  assert.equal(heard, 1);
});

test("the chief's thread is known to every reader after one read, and a failed read keeps it", async () => {
  const reads = held<ChiefState>();
  const chief = createOneCache(reads.read);
  assert.equal(chief.get(), null);
  chief.read();
  chief.read();
  assert.equal(reads.calls.length, 1);
  reads.calls[0]!.resolve(chiefStateSchema.parse({ threadId: "thr_chief", brought: [] }));
  await settled();
  assert.equal(chief.get()?.threadId, "thr_chief");
  chief.changed();
  chief.changed();
  await settled();
  assert.equal(reads.calls.length, 2);
  reads.calls[1]!.reject(new Error("down"));
  await settled();
  assert.equal(chief.get()?.threadId, "thr_chief");
});

test("a failed read of a thread never hides the task a slower read of every task brings", async () => {
  const { cache, all, one } = cacheWith();
  cache.readAll();
  cache.read("thr_a");
  one("thr_a")[0]!.reject(new Error("blip"));
  await settled();
  assert.equal(cache.get("thr_a"), null);
  all[0]!.resolve({ thr_a: task("A") });
  await settled();
  assert.equal(cache.get("thr_a")?.carry[0], "A");
});

test("a failed read of a changed thread is said, until a read of it lands", async () => {
  const { cache, all, one } = cacheWith();
  cache.readAll();
  all[0]!.resolve({ thr_a: task("A") });
  await settled();
  cache.changed("thr_a");
  await settled();
  one("thr_a")[0]!.reject(new Error("The stored task of thr_a cannot be read"));
  await settled();
  assert.equal(cache.failedOf("thr_a"), "The stored task of thr_a cannot be read");
  assert.equal(cache.get("thr_a")?.carry[0], "A");
  cache.changed("thr_a");
  await settled();
  one("thr_a")[1]!.resolve(task("A again"));
  await settled();
  assert.equal(cache.failedOf("thr_a"), null);
});

test("a closed thread is unknown until its own read lands, not none: the read of every task holds only the open ones", async () => {
  const { cache, all, one } = cacheWith();
  cache.readAll();
  all[0]!.resolve({ thr_a: task("A") });
  await settled();
  assert.equal(cache.get("thr_closed", true), undefined);
  cache.read("thr_closed");
  one("thr_closed")[0]!.resolve(task("Closed"));
  await settled();
  assert.equal(cache.get("thr_closed", true)?.carry[0], "Closed");
});

test("a closed task read on its own stays once the read of every task lands again without it", async () => {
  const { cache, all, one } = cacheWith();
  cache.read("thr_closed");
  one("thr_closed")[0]!.resolve(task("Closed"));
  await settled();
  cache.readAll();
  all[0]!.resolve({ thr_a: task("A") });
  await settled();
  assert.equal(cache.all()?.thr_closed?.carry[0], "Closed");
});

test("a failed read of a thread is said for that thread until a read of it lands", async () => {
  const { cache, one } = cacheWith();
  cache.read("thr_closed");
  one("thr_closed")[0]!.reject(new Error("bb did not answer"));
  await settled();
  assert.match(cache.failedOf("thr_closed") ?? "", /bb did not answer/);
  assert.equal(cache.failedOf("thr_other"), null);
  cache.read("thr_closed");
  one("thr_closed")[1]!.resolve(task("Closed"));
  await settled();
  assert.equal(cache.failedOf("thr_closed"), null);
});

test("one task's failed read never says that the tasks did not load, while every task is still being read or after", async () => {
  const { cache, all, one } = cacheWith();
  cache.readAll();
  cache.read("thr_closed");
  one("thr_closed")[0]!.reject(new Error("bb did not answer"));
  await settled();
  assert.deepEqual([cache.all(), cache.failed(), cache.failedOf("thr_closed")], [null, null, "bb did not answer"]);
  all[0]!.reject(new Error("offline"));
  await settled();
  assert.equal(cache.failed(), "offline");
});

test("a closed thread's failed read is still said once the read of every task lands without it", async () => {
  const { cache, all, one } = cacheWith();
  cache.readAll();
  cache.read("thr_closed");
  one("thr_closed")[0]!.reject(new Error("bb did not answer"));
  await settled();
  all[0]!.resolve({ thr_a: task("A") });
  await settled();
  assert.match(cache.failedOf("thr_closed") ?? "", /bb did not answer/);
});

test("when the connection returns, every open task and each closed one held is read again", async () => {
  const { cache, all, one } = cacheWith();
  cache.readAll();
  all[0]!.resolve({ thr_a: task("A"), thr_b: task("B") });
  cache.read("thr_closed");
  one("thr_closed")[0]!.resolve(task("Closed"));
  await settled();
  // Each pane's hook asks on the one return.
  cache.returned();
  cache.returned();
  await settled();
  assert.equal(all.length, 2);
  // B closed while the page was cut off: the read of every task lacks it.
  all[1]!.resolve({ thr_a: task("A new") });
  await settled();
  one("thr_closed")[1]!.resolve(task("Closed new"));
  one("thr_b")[0]!.resolve(task("B closed"));
  await settled();
  assert.deepEqual(["thr_a", "thr_b", "thr_closed"].map((threadId) => cache.get(threadId)?.carry[0]), ["A new", "B closed", "Closed new"]);
  assert.equal(one("thr_a").length, 0);
  // A later read of every task with no return asks for no closed one.
  cache.readAll(true);
  all[2]!.resolve({ thr_a: task("A new") });
  await settled();
  assert.equal(one("thr_closed").length, 2);
});

test("a task closed while the page was cut off is read again, though a read ran at the return and the next one failed", async () => {
  const { cache, all, one } = cacheWith();
  cache.readAll();
  all[0]!.resolve({ thr_b: task("B open") });
  await settled();
  cache.readAll(true);
  cache.returned();
  await settled();
  // The read that ran at the return answers from before B closed, and the one after it fails.
  all[1]!.resolve({ thr_b: task("B open") });
  await settled();
  all[2]!.reject(new Error("bb did not answer"));
  await settled();
  assert.equal(one("thr_b").length, 0);
  cache.readAll(true);
  all[3]!.resolve({});
  await settled();
  one("thr_b")[0]!.resolve(task("B closed"));
  await settled();
  assert.equal(cache.get("thr_b", true)?.carry[0], "B closed");
});

const ranked = (threadId: string, rank: number): Ranked => ({ threadId, rank, level: "normal", rule: "user", blocks: null });

test("the order is read once for every reader that mounts, and once more for the changes of one event", async () => {
  const reads = held<Ranked[]>();
  const cache = createRanksCache(reads.read);
  // The task list and the three priority actions each mount and ask.
  for (let reader = 0; reader < 4; reader++) cache.read();
  reads.calls[0]!.resolve([ranked("thr_a", 1)]);
  await settled();
  for (let reader = 0; reader < 4; reader++) cache.read();
  assert.equal(reads.calls.length, 1);
  assert.equal(cache.get().ranks?.get("thr_a")?.rank, 1);
  // Each reader's handler of one realtime event asks.
  for (let reader = 0; reader < 4; reader++) cache.changed();
  await settled();
  assert.equal(reads.calls.length, 2);
});

test("a failed read of the order is said and keeps the order drawn, and a retry reads again", async () => {
  const reads = held<Ranked[]>();
  const cache = createRanksCache(reads.read);
  cache.read();
  reads.calls[0]!.resolve([ranked("thr_a", 1)]);
  await settled();
  cache.changed();
  await settled();
  reads.calls[1]!.reject(new Error("bb did not answer"));
  await settled();
  assert.match(cache.get().failed ?? "", /bb did not answer/);
  assert.equal(cache.get().ranks?.get("thr_a")?.rank, 1);
  cache.read(true);
  reads.calls[2]!.resolve([ranked("thr_a", 2)]);
  await settled();
  assert.deepEqual([cache.get().failed, cache.get().ranks?.get("thr_a")?.rank], [null, 2]);
});

test("the Overview asks once at a time: what changes while an answer is on its way is asked once, after it", async () => {
  const reads = held<Overview>();
  const cache = createOverviewCache(reads.read);
  cache.came();
  cache.read(true);
  for (let change = 0; change < 3; change++) {
    cache.changed();
    await settled();
  }
  cache.read(true);
  assert.equal(reads.calls.length, 1);
  const answer = { mains: { ok: false, why: "bb did not answer" } } as Overview;
  reads.calls[0]!.resolve(answer);
  await settled();
  assert.equal(cache.get().overview, answer);
  assert.equal(reads.calls.length, 2);
});

test("the Overview draws nothing of an earlier visit, not even an answer that was on its way as the user left", async () => {
  const reads = held<Overview>();
  const cache = createOverviewCache(reads.read);
  const [first, late, noted, fresh] = ["first", "late", "noted", "fresh"].map((why) => ({ mains: { ok: false, why } }) as Overview);
  const drawn = () => cache.get().overview;
  const lands = async (read: number, answer: Overview) => {
    reads.calls[read]!.resolve(answer);
    await settled();
  };
  cache.came();
  cache.changed();
  await settled();
  await lands(0, first!);
  assert.equal(drawn(), first);
  // One read is on its way and one is noted after it as the user leaves: the noted one starts with nobody on the page.
  cache.read(true);
  cache.changed();
  await settled();
  cache.left();
  assert.equal(drawn(), null);
  await lands(1, late!);
  await lands(2, noted!);
  cache.came();
  assert.equal(drawn(), null);
  cache.changed();
  await settled();
  assert.equal(drawn(), null);
  await lands(3, fresh!);
  assert.equal(drawn(), fresh);
  cache.read(true);
  cache.left();
  cache.came();
  reads.calls[4]!.reject(new Error("bb did not answer"));
  await settled();
  assert.equal(cache.get().failed, null);
});

test("a view that opens again draws what the last one read, while its own read is on its way", async () => {
  const reads = held<string>();
  const kept = createKeptReads();
  // Each view asks for its copy by what it reads, as it draws.
  const view = () => kept.of("people_list {}", reads.read);
  view().read(true);
  assert.equal(view().get().answer, null);
  reads.calls[0]!.resolve("first");
  await settled();
  view().read(true);
  assert.deepEqual(view().get(), { answer: { data: "first" }, failed: null });
  assert.equal(reads.calls.length, 2);
  reads.calls[1]!.resolve("second");
  await settled();
  assert.equal(view().get().answer?.data, "second");
});

test("views that open together read once, and another input is another read", async () => {
  const [ofA, ofB] = [held<string>(), held<string>()];
  const kept = createKeptReads();
  for (let view = 0; view < 3; view++) kept.of("config a", ofA.read).read(true);
  kept.of("config b", ofB.read).read(true);
  assert.deepEqual([ofA.calls.length, ofB.calls.length], [1, 1]);
  ofA.calls[0]!.resolve("a");
  await settled();
  assert.deepEqual([kept.of("config a", ofA.read).get().answer?.data, kept.of("config b", ofB.read).get().answer], ["a", null]);
});

test("a kept read that fails says why, keeps its answer, and says nothing more once one lands", async () => {
  const reads = held<string | null>();
  const copy = createKeptReads().of("config a", reads.read);
  copy.read(true);
  reads.calls[0]!.reject(new Error("bb did not answer"));
  await settled();
  assert.deepEqual(copy.get(), { answer: null, failed: "bb did not answer" });
  copy.read(true);
  // An answer of null is an answer: the read landed.
  reads.calls[1]!.resolve(null);
  await settled();
  assert.deepEqual(copy.get(), { answer: { data: null }, failed: null });
  copy.changed();
  await settled();
  reads.calls[2]!.reject(new Error("down"));
  await settled();
  assert.deepEqual(copy.get(), { answer: { data: null }, failed: "down" });
});

/** Whether a wait ended yet. */
const ended = (wait: Promise<void>) => {
  let over = false;
  void wait.then(() => (over = true));
  return () => over;
};
/** The signals of an act, on their way until the test brings them. */
function signalsOnTheirWay() {
  let arrive = () => {};
  const signals = new Promise<void>((resolve) => (arrive = resolve));
  return { signals, arrive: () => arrive() };
}

test("the wait for an act's result takes no read that began before the act ended", async () => {
  const { cache, one } = cacheWith();
  cache.read("thr_a");
  // No signal of the act came yet, so nothing but its end says that this read can be older than what it changed.
  const over = ended(cache.landedAfter(Promise.resolve()));
  one("thr_a")[0]!.resolve(task("before"));
  await settled();
  assert.deepEqual([over(), one("thr_a").length], [false, 2]);
  one("thr_a")[1]!.resolve(task("after"));
  await settled();
  assert.deepEqual([over(), cache.get("thr_a")?.carry[0]], [true, "after"]);
});

test("the wait for an act's result takes the read that a late signal starts, once", async () => {
  const { cache, one } = cacheWith();
  const { signals, arrive } = signalsOnTheirWay();
  const over = ended(cache.landedAfter(signals));
  await settled();
  assert.equal(over(), false);
  cache.changed("thr_a");
  await settled();
  arrive();
  await settled();
  assert.equal(over(), false);
  one("thr_a")[0]!.resolve(task("after"));
  await settled();
  assert.deepEqual([over(), one("thr_a").length], [true, 1]);
});

test("a change that comes once the signals arrived, or the read of every task, holds an act no longer", async () => {
  const { cache, one } = cacheWith();
  cache.readAll();
  cache.changed("thr_a");
  await settled();
  const over = ended(cache.landedAfter(Promise.resolve()));
  one("thr_a")[0]!.resolve(task("before"));
  await settled();
  cache.changed("thr_a");
  cache.read("thr_b");
  await settled();
  one("thr_a")[1]!.resolve(task("after"));
  await settled();
  assert.deepEqual([over(), one("thr_a").length], [true, 3]);
});

test("the wait for kept reads takes each one that runs, and ends as one fails", async () => {
  const [a, b] = [held<string>(), held<string>()];
  const { signals, arrive } = signalsOnTheirWay();
  const kept = createKeptReads();
  const copies = [kept.of("a", a.read), kept.of("b", b.read)];
  const over = ended(kept.landedAfter(signals));
  for (const copy of copies) copy.changed();
  await settled();
  arrive();
  a.calls[0]!.resolve("a");
  await settled();
  assert.equal(over(), false);
  b.calls[0]!.reject(new Error("down"));
  await settled();
  assert.equal(over(), true);
});

test("the window keeps the last copies opened, and each one a view draws", async () => {
  const kept = createKeptReads();
  const copyOf = (page: number) => kept.of(`page ${page}`, async () => page);
  const isKept = (page: number) => copyOf(page).get().answer !== null;
  copyOf(0).subscribe(() => {});
  for (let page = 0; page < 40; page++) {
    copyOf(page).read(true);
    await settled();
  }
  assert.deepEqual([isKept(0), isKept(39), isKept(1)], [true, true, false]);
});

test("an act waits for the chief's cards and the reviews, never for Slack, and each part shows as it lands", async () => {
  const [reviews, talks, chief] = [held<ListedReview[]>(), held<SlackTalkRow[]>(), held<ChiefState>()];
  const cache = createBesideCache({ reviews: reviews.read, talks: talks.read, chief: chief.read });
  const state = (threadId: string) => chiefStateSchema.parse({ threadId, brought: [] });
  cache.read();
  reviews.calls[0]!.resolve([]);
  chief.calls[0]!.resolve(state("thr_before"));
  await settled();
  // Before every part answered once, what waits first is not known.
  assert.equal(cache.get(), null);
  talks.calls[0]!.reject(new Error("Slack did not answer"));
  await settled();
  assert.deepEqual([cache.get()?.chief?.threadId, cache.get()?.unread], ["thr_before", ["Slack is not read"]]);
  cache.changed();
  await settled();
  const over = ended(cache.landedAfter(Promise.resolve()));
  // Each read under way began before the act ended, so each is asked again.
  for (const read of [0, 1]) {
    reviews.calls[1 + read]!.resolve([]);
    await settled();
    assert.equal(over(), false);
    chief.calls[1 + read]!.resolve(state(read === 0 ? "thr_older" : "thr_after"));
    await settled();
  }
  assert.deepEqual([over(), cache.get()?.chief?.threadId, talks.calls.length], [true, "thr_after", 2]);
});

test("a part beside the tasks that is refused keeps what it last read, and is said", async () => {
  const [reviews, talks, chief] = [held<ListedReview[]>(), held<SlackTalkRow[]>(), held<ChiefState>()];
  const cache = createBesideCache({ reviews: reviews.read, talks: talks.read, chief: chief.read });
  const [review, talk] = [{ url: "a review" } as unknown as ListedReview, { channel: "a talk" } as SlackTalkRow];
  let drawn = 0;
  cache.subscribe(() => (drawn += 1));
  cache.read();
  reviews.calls[0]!.resolve([review]);
  talks.calls[0]!.resolve([talk]);
  chief.calls[0]!.resolve(chiefStateSchema.parse({ threadId: "thr_chief", brought: [] }));
  await settled();
  const before = drawn;
  assert.ok(before > 0);
  // A view that opens later reads each part again.
  cache.read();
  for (const part of [reviews, talks, chief]) part.calls[1]!.reject(new Error("bb did not answer"));
  await settled();
  const { chief: kept, ...rest } = cache.get()!;
  assert.deepEqual(rest, { reviews: [review], talks: [talk], unread: ["The chief's questions are not read", "The reviews are not read", "Slack is not read"] });
  assert.equal(kept?.threadId, "thr_chief");
  assert.ok(drawn > before);
});
