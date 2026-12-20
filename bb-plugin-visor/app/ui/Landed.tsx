// The week's landings as columns of chips, one column per day and one chip per landing, each chip split by where its
// time went; a dashed line at the usual day's height; and a bar of where the whole week's time went.
import { cn } from "@/lib/utils";
import { fill, ink, line, radius, space, tone, type } from "./tokens";

export interface ChipParts {
  claude: number;
  you: number;
  other: number;
}

/** A chip's height and the gap above it: a landing adds this much to its day's column. */
const CHIP = 5;
const CHIP_GAP = 2;
const PITCH = CHIP + CHIP_GAP;
/** The columns' least height, so a quiet week still draws its usual line above the labels. */
const LEAST = 44;

/** A chip or a bar split by where its time went, in the moves' colours. */
function Split({ parts, className }: { parts: ChipParts; className: string }) {
  return (
    <span className={cn("flex overflow-hidden", className)}>
      <i className={cn("block", fill.claude)} style={{ flexGrow: parts.claude }} />
      <i className={cn("block", fill.you)} style={{ flexGrow: parts.you }} />
      <i className={cn("block", fill.other)} style={{ flexGrow: parts.other }} />
    </span>
  );
}

export function DayStacks({ days, usual }: { days: readonly { key: number; label: string; today: boolean; chips: readonly (ChipParts & { title: string })[] }[]; usual: number }) {
  const most = Math.max(0, ...days.map((day) => day.chips.length));
  const height = Math.max(LEAST, most * PITCH);
  return (
    <div className={cn("flex min-w-0 flex-col", space.gap[1])}>
      <div className={cn("relative flex items-end", space.gap[2])} style={{ height }}>
        {days.map((day) => (
          <div key={day.key} className="flex min-w-0 flex-1 flex-col-reverse gap-0.5">
            {day.chips.map((chip, index) => (
              <span key={index} title={chip.title} className="block">
                <Split parts={chip} className={cn("h-[5px] w-full rounded-[2px]")} />
              </span>
            ))}
          </div>
        ))}
        {usual > 0 ? <div aria-hidden="true" className="absolute inset-x-0 h-0 border-t-[1.5px] border-dashed border-foreground/70" style={{ bottom: usual * PITCH }} /> : null}
      </div>
      <div className={cn("flex", space.gap[2])}>
        {days.map((day) => (
          <div key={day.key} className={cn("flex min-w-0 flex-1 flex-col items-center", line.top, day.today && "border-success")}>
            <span className={cn(type.code, day.today ? tone.ok : ink[2])}>{day.chips.length || "·"}</span>
            <span className={cn(type.label, day.today ? ink[1] : ink[3])}>{day.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Where the week's time went, as one bar. */
export function FlowBar({ parts }: { parts: ChipParts }) {
  return <Split parts={parts} className={cn("h-1.5 w-full gap-px", radius.box)} />;
}

/** The legend's mark of the usual day: a short dashed line. */
export function UsualMark() {
  return <span aria-hidden="true" className="inline-block h-0 w-3.5 border-t-[1.5px] border-dashed border-foreground" />;
}
