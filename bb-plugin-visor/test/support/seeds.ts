// The tasks the UI gallery seeds (ui-gallery/seed/seeds.py), as bb's `work set` takes each, for the tests that read
// every one of them.
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { taskSchema, type Task } from "../../model/index.js";

export interface Seed {
  project: string;
  task: { landing?: Task["landing"] };
  working?: boolean;
  archive?: boolean;
  waits?: { step: number; on: string };
}

export const SEEDS: Record<string, Seed> = JSON.parse(execFileSync("python3", ["-I", join(process.cwd(), "../ui-gallery/seed/seeds.py")], { encoding: "utf8" })).seeds;

/** A seed's task, with its project's landing: a project's setting, which the gallery sets from the seeds that name it (ui-gallery/fast/host.mjs's landingOf). */
export function seedTask(name: string): Task {
  const seed = SEEDS[name]!;
  const landing = Object.values(SEEDS).find((each) => each.project === seed.project && each.task.landing)?.task.landing ?? null;
  return { ...taskSchema.parse(seed.task), landing };
}
