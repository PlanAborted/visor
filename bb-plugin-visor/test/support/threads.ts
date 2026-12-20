// Unresolved review conversations of a pull request, as the read keeps them, for tests that need a number of them.
import { WaitsOn, type PullThread } from "../../model/index.js";

/** `count` open conversations on shop's files, each waiting on `waitsOn`'s word: the user's unless named. */
export const threadsOf = (count: number, waitsOn: PullThread["waitsOn"] = WaitsOn.user): PullThread[] =>
  Array.from({ length: count }, (_, index) => ({
    thread: `PRRT_${waitsOn}_${index + 1}`,
    where: `src/shop.ts:${index + 1}`,
    url: `https://github.com/me/shop/pull/7#discussion_r${index + 1}`,
    author: "coderabbitai[bot]",
    waitsOn,
    last: null,
  }));
