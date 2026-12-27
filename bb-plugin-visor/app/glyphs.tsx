// The repo chip, and when it tells anything.
import { Chip } from "./ui";

export const spansRepos = (repos: readonly (string | null)[]) => new Set(repos.filter(Boolean)).size > 1;

export function RepoChip({ name }: { name: string }) {
  return <Chip>{name}</Chip>;
}

