// A show: the user's recording of the screen and their voice, made by show-tell (github.com/PlanAborted/show-tell), which writes
// its result.json in the shape of ShowTellCore.ShowResult.
import { z } from "zod";

export const ShowStatus = { sent: "sent", cancelled: "cancelled", failed: "failed" } as const;

/** Why show-tell picked a frame (ShowTellCore.FrameReason). */
export const FrameWhy = { cue: "cue", click: "click", first: "first", last: "last" } as const;

/** How long one showWait host call waits on a show: far under bb's 300 s cut of a host call. */
export const SHOW_WAIT_SLICE_MS = 60_000;
/** How much longer than its wait a showWait host call may take: the reads around the wait. */
export const SHOW_HOST_MARGIN_MS = 10_000;

/**
 * How long a show that started no task keeps its files: a week. The user's shows of 2026-12-17 and 18 that started
 * a task started it within 11 hours, and a week also covers a show sent before a weekend.
 */
export const SHOW_KEEP_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
export const SHOW_KEEP_MS = SHOW_KEEP_DAYS * DAY_MS;

/** The folder of a thread's storage that holds its shows, one folder each. */
export const SHOWS = "show";
/** A show's folder: <thread storage>/show/<showId>, the id being the epoch ms it started at. */
export const SHOW_FOLDER = new RegExp(`/${SHOWS}/\\d+$`);

/** A show's folder as the host finds it in the thread storage, for the cleanup's rule. */
export const showFolderSchema = z.object({
  threadId: z.string(),
  showId: z.string(),
  /** The task threads visor_chief_start started from it, from its started.json. */
  started: z.array(z.string()),
  /** It has no result yet and show-tell still runs on it. */
  recording: z.boolean(),
});
export type ShowFolder = z.infer<typeof showFolderSchema>;

export const showResultSchema = z.object({
  status: z.enum([ShowStatus.sent, ShowStatus.cancelled, ShowStatus.failed]),
  durationMs: z.number().int().optional(),
  words: z.array(z.object({ startMs: z.number().int(), endMs: z.number().int(), text: z.string() })).optional(),
  sentences: z.array(z.object({ startMs: z.number().int(), text: z.string(), locale: z.string() })).optional(),
  frames: z
    .array(
      z.object({
        atMs: z.number().int(),
        path: z.string(),
        why: z.enum([FrameWhy.cue, FrameWhy.click, FrameWhy.first, FrameWhy.last]),
        /** The word that pointed, for a cue's frame. */
        word: z.string().optional(),
        /** The pointer on the frame in its pixels, absent when it was off the recorded screen. */
        pointer: z.object({ x: z.number().int(), y: z.number().int() }).optional(),
        /** The app and window under the pointer: bb's window is named by its open thread and tab. */
        app: z.string().optional(),
        window: z.string().optional(),
        /** The screen around the pointer, zoomed 2 times, the pointer ringed in red. */
        crop: z.string().optional(),
      }),
    )
    .optional(),
  video: z.string().optional(),
  audio: z.string().optional(),
  error: z.string().optional(),
});
export type ShowResult = z.infer<typeof showResultSchema>;

const MS_PER_S = 1000;
const S_PER_MIN = 60;
/** The seconds of a show time always take two digits: 1:07, never 1:7. */
const SECONDS_DIGITS = 2;

/** A time in a show as the user reads it: 0:07, 1:42. */
export function showTime(ms: number): string {
  const seconds = Math.floor(ms / MS_PER_S);
  return `${Math.floor(seconds / S_PER_MIN)}:${String(seconds % S_PER_MIN).padStart(SECONDS_DIGITS, "0")}`;
}

/** How a frame that no word pointed at is named on the Frames line: the show's start and end, or the user's click. */
const UNWORDED = { [FrameWhy.first]: "start", [FrameWhy.last]: "end", [FrameWhy.click]: "click", [FrameWhy.cue]: "pointed" } as const;

type ShowFrame = NonNullable<ShowResult["frames"]>[number];

/** A frame as both the user and the session name it: its time, and the word it was taken at or its moment. */
function frameName(frame: ShowFrame): string {
  return `${showTime(frame.atMs)} ${frame.word ? `"${frame.word}"` : UNWORDED[frame.why]}`;
}

/**
 * What a sent show says in the user's message, which they see: its length, what they said with the time of each
 * sentence, and one line naming each attached frame by its time and the word it was taken at.
 */
export function showLines(result: ShowResult): string[] {
  const sentences = result.sentences ?? [];
  const frames = result.frames ?? [];
  const length = showTime(result.durationMs ?? 0);
  return [
    ...(sentences.length > 0
      ? [`I showed what to change (${length}), and said:`, ...sentences.map((each) => `${showTime(each.startMs)} ${each.text}`)]
      : [`I showed what to change (${length}), and said nothing.`]),
    ...(frames.length > 0 ? [`Frames: ${frames.map(frameName).join(" · ")}`] : []),
  ];
}

/** What the user said in a sent show, sentence by sentence, without the plugin's framing: their own words. */
export function showWords(result: ShowResult): string[] {
  return (result.sentences ?? []).map((each) => each.text);
}

/** Where a frame's pointer was, and what lay under it, for the session. */
function pointedAt(frame: ShowFrame): string {
  if (!frame.pointer) return "the pointer was off the recorded screen";
  const under = frame.app ? ` over ${[frame.app, frame.window].filter(Boolean).join(" · ")}` : "";
  return `pointer at ${frame.pointer.x},${frame.pointer.y}${under}${frame.crop ? `, zoom ${frame.crop}` : ""}`;
}

/** The app show-tell names under the pointer when it lies over bb's own window. */
export const BB_APP = "bb";

/** The one app every pointing frame (a cue's or a click's, or every frame when none pointed) lay over, or null. */
export function shownApp(result: ShowResult): string | null {
  const frames = result.frames ?? [];
  const pointing = frames.filter((frame) => frame.why === FrameWhy.cue || frame.why === FrameWhy.click);
  const apps = new Set((pointing.length > 0 ? pointing : frames).map((frame) => frame.app ?? null));
  const [app] = apps;
  return apps.size === 1 && app ? app : null;
}

/** A sent show in a task's ask: what the user said, then each frame's file, pointer and zoom, then the video and the mic. */
export function showBrief(result: ShowResult): string {
  return [
    "The user's show:",
    ...showLines(result),
    ...(result.frames ?? []).map((frame) => `${frameName(frame)}: frame ${frame.path}, ${pointedAt(frame)}`),
    ...(result.video ? [`Video ${result.video}${result.audio ? `, mic ${result.audio}` : ""}.`] : []),
  ].join("\n");
}

/**
 * What a sent show tells the session alone, out of the user's sight: where each frame's pointer was with its zoom,
 * and where the video and the mic are, for a frame at another moment.
 */
export function showDetail(result: ShowResult, showId: string): string | null {
  if (!result.video) return null;
  const frames = result.frames ?? [];
  const pointed = frames.some((frame) => frame.pointer);
  return [
    `This is show ${showId}. The frames are attached in the order of the Frames line. The show's video is ${result.video}${result.audio ? `, and its mic ${result.audio}` : ""}.`,
    ...(pointed
      ? [
          "Read a zoom first: the frame's screen around the pointer at twice its size, the pointer ringed in red. Read the whole frame only when the zoom leaves the target unclear.",
          ...frames.map((frame) => `${frameName(frame)}: ${pointedAt(frame)}`),
        ]
      : []),
    "For a frame at another moment: ffmpeg -ss <m:ss> -i <video> -frames:v 1 <out>.jpg",
    `Its files (the video, the mic and the zooms) are deleted once every task started from it closed; one that started none goes with its thread when that is a task that closes, else ${SHOW_KEEP_DAYS} days after it. A path of it that is missing was cleaned up; the frames stay attached to this message.`,
  ].join("\n");
}
