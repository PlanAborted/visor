// The repo chip, and when it tells anything.
import { Chip } from "./ui";

/** Whether repo chips tell the user anything: only when the work spans more than one repo. */
export const spansRepos = (repos: readonly (string | null)[]) => new Set(repos.filter(Boolean)).size > 1;

export function RepoChip({ name }: { name: string }) {
  return <Chip>{name}</Chip>;
}

