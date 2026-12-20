// Reading a JSON-valued plugin setting (slack, projects, sessions, contextFiles). setup-bb lays a laptop's profile
// over the plugin's settings and drops a top-level setting the plugin no longer declares, but it cannot see inside a
// JSON value: a key a commit removed there stays on the laptop. A key the plugin retired is dropped here and named,
// so the setting still loads and the user is told. Any other unknown key still fails the read, as a misspelt key in a
// setting that widens what a session may do (permissionMode, work, frozen) must never read as its absence.
import type { z } from "zod";

/** A setting's value as read, and the retired keys it held, each as its path. */
export interface SettingRead<T> {
  value: T;
  unknown: string[];
}

/**
 * Read a JSON setting against its shape. retired names the keys a commit removed from it, at any depth: such a key is
 * dropped and named. A commit that removes a key from a setting's shape adds it here, beside the shape. Throws on any
 * other fault, an unknown key that is not retired included.
 */
export function readSetting<T>(text: string, schema: z.ZodType<T>, retired: readonly string[] = []): SettingRead<T> {
  const json: unknown = JSON.parse(text);
  const first = schema.safeParse(json);
  if (first.success) return { value: first.data, unknown: [] };
  const dropped: { path: PropertyKey[]; key: string }[] = [];
  for (const issue of first.error.issues) {
    if (issue.code !== "unrecognized_keys" || !issue.keys.every((key) => retired.includes(key))) throw first.error;
    dropped.push(...issue.keys.map((key) => ({ path: issue.path, key })));
  }
  for (const { path, key } of dropped) {
    const holder = path.reduce<unknown>((at, step) => (at as Record<PropertyKey, unknown>)[step], json) as Record<string, unknown>;
    delete holder[key];
  }
  return { value: schema.parse(json), unknown: dropped.map(({ path, key }) => [...path.map(String), key].join(".")) };
}
