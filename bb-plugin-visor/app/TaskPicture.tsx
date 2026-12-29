// A picture or a recording a task shows, in the room of the size its record holds.
import type { ComponentProps } from "react";
import { useTask } from "./data";
import { Picture } from "./ui";

export function TaskPicture(props: Omit<ComponentProps<typeof Picture>, "size">) {
  const size = useTask(props.threadId)?.pictures[props.file] ?? null;
  return <Picture {...props} size={size} />;
}
