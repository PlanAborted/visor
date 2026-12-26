// A round of a brainstorm on the sheet: every scene of it on one page, each with its picture in full, then the smaller
// ideas, then one field for the user's own words on all of it, which weigh most. Nothing is recommended. What they
// pressed and typed stays on this device until it is sent, all at once.
import { useRpc } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../../server";
import { count, Reaction, type Interview, type Round, type Scene as SceneRecord, type Task } from "../../model";
import { drawnOf, ideasOf, reactionSaid, waitingRound } from "../../read/brainstorm";
import { roundKey } from "../../read/workflow";
import { useMinute } from "../data";
import { useDraft } from "../draft";
import { ago } from "../frame";
import { ShowBack } from "../ShowAction";
import { Button, ClaimRow, Claims, Idea, Picture, ReactionPress, Reactions, Scene, Scenes, rhythm, Sheet, SheetBar, SheetPart, useAct, Words, type FoldPart } from "../ui";
import { OwnWords } from "./parts";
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

function RoundSheet({ threadId, interview, round, number }: { threadId: string; interview: Interview; round: Round; number: number }) {
  useMinute();
  const rpc = useRpc<typeof rpcContract>();
  const press = useAct();
  const draftKey = `work.react.${threadId}.${round.shownAt}`;
  const [draft, setDraft, forgetDraft] = useDraft(draftKey, round.words ?? "");
  const [kept, setKept, forgetKept] = useDraft(`${draftKey}.presses`, recorded(round));
  const pressed = JSON.parse(kept) as Pressed;
  const typed = draft.trim();
  const taken = press.pending || press.doneOn();
  const holds = typed !== "" || Object.values(pressed).some((reaction) => reaction !== Reaction.none);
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
    if (holds && !taken) press.run(() => react(typed || null), { keep: true });
  };
  return (
    <Sheet
      quiet={[`Round ${number}`, count(drawn.length, "scene"), ago(round.shownAt)]}
      question={round.title}
      why={round.why ?? "Say what strikes you. No answer is the right one."}
      choice={
        <>
          <Scenes>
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
          </Scenes>
          {ideas.length > 0 ? (
            <SheetPart label="Smaller ideas">
              <Claims>
                {ideas.map((idea) => (
                  <Idea key={idea.name} name={idea.name} moment={idea.moment} press={<ReactionPress label="Draw it" of={idea.name} pressed={pressed[idea.name] === Reaction.more} locked={taken} onPress={() => toggle(idea, Reaction.more)} />} />
                ))}
              </Claims>
            </SheetPart>
          ) : null}
          <SheetPart label="In your own words">
            <OwnWords
              value={draft}
              onChange={setDraft}
              onSend={send}
              placeholder="What strikes you, what to mix, or an idea of your own"
              label="In your own words"
              disabled={taken}
              beside={<ShowBack threadId={threadId} note={typed} clearNote={() => setDraft("")} sendBack={react} disabled={taken} />}
            />
          </SheetPart>
        </>
      }
      behind={roundParts(threadId, interview, round)}
      bar={
        <SheetBar lines={[`Claude draws round ${number + 1} from this.`]} error={press.error}>
          {holds ? (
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
export function roundParts(threadId: string, interview: Interview | null, now: Round | null = null, open: (key: string) => boolean = () => false): FoldPart[] {
  return (interview?.brainstorm?.rounds ?? []).flatMap((round, index) => {
    if (round === now) return [];
    return [{
      title: `Round ${index + 1}: ${round.title}`,
      holds: count(drawnOf(round).length, "scene"),
      open: open(roundKey(index + 1)),
      body: (
        <div data-item={roundKey(index + 1)} className={cn("flex flex-col", rhythm.inner)}>
          {round.words ? <SheetPart label="You said"><Words>{round.words}</Words></SheetPart> : null}
          <Claims>
            {round.scenes.map((scene) => <ClaimRow key={scene.name} state="said" claim={reactionSaid(scene) ?? scene.name} proof={<>{scene.moment}<ScenePicture threadId={threadId} scene={scene} /></>} />)}
          </Claims>
        </div>
      ),
    }];
  });
}

/** The round that waits. Each is mounted anew, so no press carries to the next. */
export const react: AskSheet = ({ threadId, task }: { threadId: string; task: Task }) => {
  const waits = waitingRound(task.interview);
  return waits && task.interview ? <RoundSheet key={waits.round.shownAt} threadId={threadId} interview={task.interview} {...waits} /> : null;
};
