// The box that tells the chief something, at the foot of a page's column. Nothing where no chief runs.
import { useChief } from "./chief";
import { useSay } from "./data";
import { TellBox } from "./ui";

function Box({ threadId }: { threadId: string }) {
  return <TellBox placeholder="Tell the chief..." send={useSay(threadId, "steer-if-active")} />;
}

export function ChiefTell() {
  const threadId = useChief()?.threadId;
  return threadId ? <Box threadId={threadId} /> : null;
}
