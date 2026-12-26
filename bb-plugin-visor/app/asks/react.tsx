// A round of a brainstorm on the sheet: every scene of it on one page, each with its picture in full, then the smaller
// ideas, then one field for the user's own words on all of it, which weigh most. Nothing is recommended. What they
// pressed and typed stays on this device until it is sent, all at once.
import { useRpc } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../../server";
import { count, DraftState, Reaction, type Interview, type Round, type Scene as SceneRecord, type Task } from "../../model";
import { agreeable, draftLines, draftSource, drawnOf, ideasOf, reactionSaid, waitingRound } from "../../read/brainstorm";
import { roundKey } from "../../read/workflow";
import { useMinute } from "../data";
import { useDraft } from "../draft";
import { ago } from "../frame";
import { ShowBack } from "../ShowAction";
import { Button, ClaimRow, Claims, Idea, Picture, ReactionPress, Reactions, Scene, Scenes, rhythm, Sheet, SheetBar, SheetPart, SoFar, SoFarLine, useAct, Words, type FoldPart } from "../ui";
import { OwnWords, useHoldsRow } from "./parts";
import type { AskSheet } from "./sheet";

/** A scene's picture is an absolute path, which bb serves from the thread's machine. */
const MACHINE_ROOT = "/";

/** What the user can press on a drawn scene, in the order shown. */
const PRESSES = [
  { reaction: Reaction.more, label: "More of this" },
  { reaction: Reaction.mix, label: "Mix it in" },
  { reaction: Reaction.not, label: "Not this" },
] as const;

type Pressed = Partial<Record<string, Reaction>>;

/** The presses the record holds, which a reaction taken back leaves. */
const recorded = (round: Round): string => JSON.stringify(Object.fromEntries(round.scenes.map((scene) => [scene.name, scene.reaction])));

const ScenePicture = ({ threadId, scene }: { threadId: string; scene: SceneRecord }) =>
  scene.picture === null ? null : <Picture threadId={threadId} root={MACHINE_ROOT} file={scene.picture} caption={scene.name} />;

const DRAFT_PARTS = [
  { state: DraftState.wanted, label: "Wanted" },
  { state: DraftState.ruledOut, label: "Ruled out" },
  { state: DraftState.open, label: "Still open" },
] as const;

/** What the user wants so far, each line over what of theirs it comes from. */
const DraftParts = ({ interview, round }: { interview: Interview; round: Round }) =>
  DRAFT_PARTS.map(({ state, label }) => {
    const lines = draftLines(round, state);
    return lines.length === 0 ? null : (
      <SheetPart key={state} label={label}>
        <Claims>
          {lines.map((line) => <SoFarLine key={line.text} text={line.text} from={draftSource(interview, line)} />)}
        </Claims>
      </SheetPart>
    );
  });

/** What follows the yes: the plan takes up what is still open, or the research in a task that answers. */
function followsYes(task: Task, round: Round): string {
  const open = draftLines(round, DraftState.open).length;
  if (task.kind === "answer") return open > 0 ? `${count(open, "point")} still open. Claude looks into ${open === 1 ? "it" : "them"} and answers.` : "Claude looks into it and answers.";
  return open > 0 ? `${count(open, "point")} still open. Claude proposes ${open === 1 ? "it" : "them"} in the plan.` : "Claude plans it and starts.";
}

const SEND = "send";
const AGREE = "agree";

function RoundSheet({ threadId, task, interview, round, number }: { threadId: string; task: Task; interview: Interview; round: Round; number: number }) {
  useMinute();
  const rpc = useRpc<typeof rpcContract>();
  const press = useAct();
  const holdsRow = useHoldsRow();
  // By the scenes themselves: what is pressed and typed stays when Claude writes the draft under them again, and goes with them when it draws others.
  const draftKey = `work.react.${threadId}.${number}.${round.scenes.map((scene) => `${scene.name}@${scene.picture ?? ""}`).join("|")}`;
  const [draft, setDraft, forgetDraft] = useDraft(draftKey, round.words ?? "");
  const [kept, setKept, forgetKept] = useDraft(`${draftKey}.presses`, recorded(round));
  const pressed = JSON.parse(kept) as Pressed;
  const typed = draft.trim();
  const taken = press.pending || press.doneOn(SEND) || press.doneOn(AGREE);
  const holds = typed !== "" || round.scenes.some((scene) => (pressed[scene.name] ?? Reaction.none) !== Reaction.none);
  const [drawn, ideas] = [drawnOf(round), ideasOf(round)];
  // A second press on the same reaction takes it back.
  const toggle = (scene: SceneRecord, reaction: Reaction) => setKept(JSON.stringify({ ...pressed, [scene.name]: pressed[scene.name] === reaction ? Reaction.none : reaction }));
  const react = (words: string | null, showId?: string) =>
    rpc
      .call("brainstorm_react", {
        threadId,
        round: round.shownAt,
        reactions: round.scenes.map((scene) => ({ name: scene.name, reaction: pressed[scene.name] ?? Reaction.none })),
        words,
        ...(showId ? { showId } : {}),
      })
      .then(() => {
        forgetDraft();
        forgetKept();
      });
  const send = () => {
    if (holds && !taken) press.run(() => react(typed || null), { key: SEND, keep: true });
  };
  const agree = () => press.run(() => rpc.call("brainstorm_agree", { threadId, round: round.shownAt }), { key: AGREE, keep: true });
  const { draft: soFar } = round;
  // The draft alone, with nothing left to draw: the sheet asks for the yes to it.
  const alone = soFar !== null && round.scenes.length === 0;
  const agrees = !holds && agreeable(round);
  const lines = [`Claude ${alone ? "writes it again" : `draws round ${number + 1}`} from this.`, followsYes(task, round)];
  return (
    <Sheet
      quiet={[...(alone ? ["What you want, so far"] : [`Round ${number}`, count(drawn.length, "scene")]), ago(round.shownAt)]}
      question={alone ? soFar.purpose.replace(/\.$/, "") : round.title}
      why={alone ? "Is this what you want? Everything is built and judged from this page." : (round.why ?? "Say what strikes you. No answer is the right one.")}
      choice={
        <>
          {alone ? null : <Scenes>
            {drawn.map((scene) => (
              <Scene
                key={scene.name}
                name={scene.name}
                moment={scene.moment}
                possible={scene.possible}
                couldFail={scene.couldFail}
                picture={<ScenePicture threadId={threadId} scene={scene} />}
                presses={
                  <Reactions label={`What you think of ${scene.name}`}>
                    {PRESSES.map(({ reaction, label }) => (
                      <ReactionPress key={reaction} label={label} of={scene.name} pressed={pressed[scene.name] === reaction} locked={taken} onPress={() => toggle(scene, reaction)} />
                    ))}
                  </Reactions>
                }
              />
            ))}
          </Scenes>}
          {ideas.length > 0 ? (
            <SheetPart label="Smaller ideas">
              <Claims>
                {ideas.map((idea) => (
                  <Idea key={idea.name} name={idea.name} moment={idea.moment} press={<ReactionPress label="Draw it" of={idea.name} pressed={pressed[idea.name] === Reaction.more} locked={taken} onPress={() => toggle(idea, Reaction.more)} />} />
                ))}
              </Claims>
            </SheetPart>
          ) : null}
          {soFar && !alone ? <SoFar title="What you want, so far" purpose={soFar.purpose}><DraftParts interview={interview} round={round} /></SoFar> : null}
          {alone ? <DraftParts interview={interview} round={round} /> : null}
          <SheetPart label="In your own words">
            <OwnWords
              value={draft}
              onChange={setDraft}
              onSend={send}
              placeholder={alone ? "What to change" : soFar ? "What to change, here or in the scenes" : "What strikes you, what to mix, or an idea of your own"}
              label="In your own words"
              disabled={taken}
              beside={<ShowBack threadId={threadId} note={typed} clearNote={() => setDraft("")} sendBack={react} disabled={taken} />}
            />
          </SheetPart>
        </>
      }
      behind={roundParts(threadId, interview, round, (key) => holdsRow([key]))}
      bar={
        <SheetBar lines={lines} shown={agrees ? 1 : 0} error={press.error}>
          {agrees ? (
            <Button kind="primary" pending={taken} disabled={taken} onClick={agree}>
              Yes, this is what I want
            </Button>
          ) : holds ? (
            <Button kind="primary" pending={taken} disabled={taken} onClick={send}>
              Send what I think
            </Button>
          ) : (
            <Button aria-disabled="true">Say what you think first</Button>
          )}
        </SheetBar>
      }
    />
  );
}

/** The rounds the user reacted to, each with its scenes and what they said, one part for each; `now` is the round the sheet itself shows. */
export function roundParts(threadId: string, interview: Interview | null, now: Round | null, open: (key: string) => boolean): FoldPart[] {
  return (interview?.brainstorm?.rounds ?? []).flatMap((round, index) => {
    if (round === now) return [];
    return [{
      title: `Round ${index + 1}: ${round.title}`,
      holds: round.scenes.length === 0 ? null : count(drawnOf(round).length, "scene"),
      open: open(roundKey(index + 1)),
      body: (
        <div data-item={roundKey(index + 1)} className={cn("flex flex-col", rhythm.inner)}>
          {round.words ? <SheetPart label="You said"><Words>{round.words}</Words></SheetPart> : null}
          {round.scenes.length === 0 ? null : <Claims>
            {round.scenes.map((scene) => <ClaimRow key={scene.name} state="said" claim={reactionSaid(scene) ?? scene.name} proof={<>{scene.moment}<ScenePicture threadId={threadId} scene={scene} /></>} />)}
          </Claims>}
          {interview && (round.agreed || round.scenes.length === 0) ? <DraftParts interview={interview} round={round} /> : null}
        </div>
      ),
    }];
  });
}

/** The round that waits, mounted anew each time it is shown. What was pressed is kept by its scenes, so none carries to others. */
export const react: AskSheet = ({ threadId, task }: { threadId: string; task: Task }) => {
  const waits = waitingRound(task.interview);
  return waits && task.interview ? <RoundSheet key={waits.round.shownAt} threadId={threadId} task={task} interview={task.interview} {...waits} /> : null;
};
