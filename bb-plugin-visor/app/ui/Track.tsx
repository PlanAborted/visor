// Track: a task's stages in one mark of fixed width, as its list's rows, each bar coloured by whose move it is: it
// draws the same 52 px at 0, 1, 12 or 40 steps.
import { cn } from "@/lib/utils";
import { fill } from "./tokens";

export type TrackWho = "you" | "claude" | "other";
const WHO_WORD: Record<TrackWho, string> = { you: "your move", claude: "Claude's move", other: "waits on someone else" };

/** `stages` names the task's stages (read/workflow.ts, stagesOf); `stage` is the index of the one in hand, or past the last once the task is finished. */
export function Track({ stages, stage, who, className }: { stages: readonly string[]; stage: number; who: TrackWho; className?: string }) {
  const finished = stage >= stages.length;
  const label = finished ? "Finished" : `${stages[stage]}, ${WHO_WORD[who]}`;
  return (
    <span role="img" aria-label={label} title={label} className={cn("flex w-[52px] shrink-0 gap-0.5", className)}>
      {stages.map((_, index) => (
        <span key={index} className={cn("h-1.5 flex-1 rounded-[1px]", index < stage ? fill.ok : index === stage ? fill[who] : fill.none)} />
      ))}
    </span>
  );
}
