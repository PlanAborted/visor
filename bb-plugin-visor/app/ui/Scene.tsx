// A drawn possibility and the user's press on it: its name, its picture in full, a real moment, what it makes possible
// and why it could fail. The picture stands over the words on a phone and beside them on a wide sheet. No press is
// marked as the recommended one, and none is needed: a second press takes one back.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { plainWords } from "../../read/spoken";
import { control, corner, frame, rhythm, sheetInk, sheetType } from "./tokens";
import { Touch, touch } from "./touch";

/** The scenes of a round, one under the other: each is a part of the sheet, as far from the next as two parts are. */
export function Scenes({ children }: { children: ReactNode }) {
  return <div className={cn("flex min-w-0 flex-col", rhythm.part)}>{children}</div>;
}

/** One line of a scene, after the words that say what it is. */
function SceneLine({ label, children }: { label: string; children: string }) {
  return <p className={sheetInk[1]}><span className={sheetInk[2]}>{label}</span> {plainWords(children)}</p>;
}

export function Scene({ name, moment, possible, couldFail, picture, presses }: { name: string; moment: string; possible: string | null; couldFail: string | null; picture: ReactNode; presses: ReactNode }) {
  return (
    <section data-scene className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-x-5 gap-y-2 @xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] @xl:grid-rows-[auto_1fr]">
      <h4 className={cn("[overflow-wrap:anywhere] @xl:col-start-2", sheetType.part, sheetInk[1])}>{plainWords(name)}</h4>
      <div className="min-w-0 @xl:col-start-1 @xl:row-span-2 @xl:row-start-1">{picture}</div>
      <div className={cn("flex min-w-0 flex-col text-pretty [overflow-wrap:anywhere] @xl:col-start-2", rhythm.detail, sheetType.body)}>
        <p className={sheetInk[2]}>{plainWords(moment)}</p>
        {possible ? <SceneLine label="Now possible:">{possible}</SceneLine> : null}
        {couldFail ? <SceneLine label="Why it could fail:">{couldFail}</SceneLine> : null}
        {presses}
      </div>
    </section>
  );
}

/** A possibility in one line, with the press that asks for its picture. */
export function Idea({ name, moment, press }: { name: string; moment: string; press: ReactNode }) {
  return (
    <li className="flex min-w-0 items-center justify-between gap-4">
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <p className={cn(sheetType.body, sheetInk[1])}>{plainWords(name)}</p>
        <p className={cn(sheetType.body, sheetInk[2])}>{plainWords(moment)}</p>
      </div>
      {press}
    </li>
  );
}

/** What the user wants so far, under the scenes: its own heading, the sentence that holds it, then its parts. */
export function SoFar({ title, purpose, children }: { title: string; purpose: string; children: ReactNode }) {
  return (
    <section className={cn("flex min-w-0 flex-col", rhythm.inner)}>
      <div>
        <h3 className={cn("text-balance [overflow-wrap:anywhere]", sheetType.question, sheetInk[1])}>{title}</h3>
        <p className={cn("text-pretty [overflow-wrap:anywhere]", sheetType.body, sheetInk[2])}>{plainWords(purpose)}</p>
      </div>
      {children}
    </section>
  );
}

/** One line of what the user wants so far, over what it comes from. */
export function SoFarLine({ text, from }: { text: string; from: string | null }) {
  return (
    <li className="min-w-0 [overflow-wrap:anywhere]">
      <p className={cn(sheetType.body, sheetInk[1])}>{plainWords(text)}</p>
      {from ? <p className={cn(sheetType.aside, sheetInk[2])}>{plainWords(from)}</p> : null}
    </li>
  );
}

/** What the user can say of one scene, side by side. */
export function Reactions({ label, children }: { label: string; children: ReactNode }) {
  return <div role="group" aria-label={label} className="mt-2 flex flex-wrap gap-2">{children}</div>;
}

/** One reaction, pressed or not. Its pressed form holds its room from the start, so a press moves nothing. */
export function ReactionPress({ label, of, pressed, locked, onPress }: { label: string; /** The scene's name, for a screen reader. */ of: string; pressed: boolean; locked: boolean; onPress: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={`${label}: ${plainWords(of)}`}
      disabled={locked}
      onClick={() => {
        touch(Touch.picked);
        onPress();
      }}
      className={cn(
        "min-h-8 shrink-0 border px-3 py-1 text-center max-md:min-h-11", corner.row, control.focus, sheetType.aside,
        pressed ? cn("border-attention bg-[color-mix(in_oklab,var(--attention)_14%,transparent)]", sheetInk[1], "dark:text-attention") : cn(frame.edge, sheetInk[1]),
        locked ? "cursor-default" : cn("cursor-pointer", !pressed && frame.hover),
      )}
    >
      <span data-name={label} className="grid *:[grid-area:1/1] after:invisible after:[grid-area:1/1] after:font-semibold after:content-[attr(data-name)]">
        <span className={pressed ? "font-semibold" : "font-normal"}>{label}</span>
      </span>
    </button>
  );
}
