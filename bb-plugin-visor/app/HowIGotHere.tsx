// How Claude got to a reply, folded under it: what it found, tried, gave up and decided, from the block it ends a longer
// turn's reply with (read/story.ts). What went wrong stands under the title, open and shut.
import type { ExperimentalCodeFenceRendererProps } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import { plainWords } from "../read/spoken";
import { storyOf, triedText, wrongTurnOf } from "../read/story";
import { Fold, FoldDepth, Hung, rhythm, tone } from "./ui";

export function HowIGotHere({ code, status }: ExperimentalCodeFenceRendererProps) {
  const story = storyOf(code);
  // Its lines come one by one while the reply is written, and the fold would change with each.
  if (status === "streaming" || story.length === 0) return null;
  const wrong = wrongTurnOf(story);
  return (
    <Hung>
      {/* Quieter than a sheet's own folds: it stands under a reply. */}
      <FoldDepth.Provider value={1}>
        <Fold title="How I got here" holds={wrong ? null : triedText(story)} under={wrong ? <span className={tone.warn}>{wrong.kind}: {plainWords(wrong.text)}</span> : null}>
          <div className={cn("flex flex-col", rhythm.title)}>
            {story.map(({ kind, text }, index) => (
              <div key={index}>{kind ? <span className={cn("font-semibold", tone.claude)}>{kind}: </span> : null}{plainWords(text)}</div>
            ))}
          </div>
        </Fold>
      </FoldDepth.Provider>
    </Hung>
  );
}
