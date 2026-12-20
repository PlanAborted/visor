// A laptop's settings profile against the plugin's settings: bin/settings-check runs it before a change lands
// and before bb-setup applies a profile, so a shape change cannot land, or reach a laptop, while that laptop's
// profile fails it. It reads each setting as the plugin reads it at run time.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { z } from "zod";
import { reviewSourceSchema, SLACK_RETIRED, slackSettingSchema, ticketStatusesSchema } from "../../model/index.js";
import { readSetting } from "../../read/setting.js";
import { contextSchema } from "../context/index.js";
import { sessionsSchema } from "../sessions/index.js";
import { projectSchema, SETTING_DEFINITIONS, toolsSchema } from "./index.js";

type SettingName = keyof typeof SETTING_DEFINITIONS;

/** A JSON setting's shape, and the keys a commit retired from it. */
interface JsonShape {
  schema: z.ZodType;
  retired?: readonly string[];
}

const folderMap = (value: z.ZodType): JsonShape => ({ schema: z.record(z.string(), value) });

/** Each JSON setting's shape, as its reader reads it: a new string setting without one fails the type check. */
const JSON_SHAPES: Record<Exclude<SettingName, NumberSetting>, JsonShape> = {
  ghCommands: folderMap(z.string()),
  ghLogins: folderMap(z.string()),
  ticketStatuses: { schema: ticketStatusesSchema },
  reviewSources: { schema: z.array(reviewSourceSchema) },
  contextFiles: { schema: contextSchema },
  sessions: { schema: sessionsSchema },
  slack: { schema: slackSettingSchema, retired: SLACK_RETIRED },
  projects: folderMap(projectSchema),
  tools: { schema: toolsSchema },
};
type NumberSetting = { [Name in SettingName]: (typeof SETTING_DEFINITIONS)[Name]["type"] extends "number" ? Name : never }[SettingName];

/** bb-setup's own keys in a profile, never plugin settings. */
const BB_SETUP_KEYS = ["tailnet", "routines", "pinnedLabel"];
/** The placeholder bb-setup replaces with the laptop's home folder. */
const HOME_PLACEHOLDER = "{{HOME}}";

const isSetting = (key: string): key is SettingName => Object.hasOwn(SETTING_DEFINITIONS, key);
const isNumberSetting = (name: SettingName): name is NumberSetting => SETTING_DEFINITIONS[name].type === "number";

/** Each fault of one setting's value, as "<setting>: at <path>: <reason>". */
function faultsOf(name: SettingName, value: unknown, home: string): string[] {
  const issues = (error: z.ZodError) =>
    error.issues.map((issue) => `${name}: ${issue.path.length ? `at ${issue.path.map(String).join(".")}: ` : ""}${issue.message}`);
  if (isNumberSetting(name)) {
    const read = z.number().safeParse(value);
    return read.success ? [] : issues(read.error);
  }
  const text = (typeof value === "string" ? value : JSON.stringify(value)).replaceAll(HOME_PLACEHOLDER, home);
  try {
    JSON.parse(text);
  } catch {
    return [`${name}: not JSON`];
  }
  const shape = JSON_SHAPES[name];
  try {
    readSetting(text, shape.schema, shape.retired);
    return [];
  } catch (cause) {
    if (cause instanceof z.ZodError) return issues(cause);
    throw cause;
  }
}

/** A value as a plain object, reading JSON text: undefined for anything else. */
function asObject(value: unknown): Record<string, unknown> | undefined {
  let read = value;
  if (typeof value === "string") {
    try {
      read = JSON.parse(value);
    } catch {
      return undefined;
    }
  }
  return typeof read === "object" && read !== null && !Array.isArray(read) ? (read as Record<string, unknown>) : undefined;
}

/**
 * The profiles laid over each other in order (the core's default, then a layer's, then the laptop's own), as bb-setup
 * applies them: a later key replaces an earlier one whole, but for projects, which merge by folder, a later folder's entry
 * replacing an earlier one whole. A projects value that is no object (or JSON text of one) replaces whole, so its faults show.
 */
export function layered(profiles: readonly Record<string, unknown>[]): Record<string, unknown> {
  return profiles.reduce<Record<string, unknown>>((under, over) => {
    const merged = { ...under, ...over };
    const before = asObject(under.projects);
    const after = asObject(over.projects);
    if (before && after) merged.projects = { ...before, ...after };
    return merged;
  }, {});
}

/** The faults of a laptop's layered profile. A key the plugin does not declare is left out, as bb-setup drops it with its own notice. */
export function profileFaults(profile: Record<string, unknown>, home: string): string[] {
  return Object.entries(profile)
    .filter(([key]) => !BB_SETUP_KEYS.includes(key) && isSetting(key))
    .flatMap(([key, value]) => faultsOf(key as SettingName, value, home));
}

/** Read a profile file as a JSON object; a missing or unreadable one throws, naming the file. */
function profileAt(path: string): Record<string, unknown> {
  const json: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (typeof json !== "object" || json === null || Array.isArray(json)) throw new Error(`${path} is not a JSON object`);
  return json as Record<string, unknown>;
}

if (import.meta.main) {
  // bin/settings-check passes the profile files in order: node, this file, [--print], default.json, [profile.json], local.json.
  // --print prints the layered profile, which bb-setup applies.
  const [, , ...args] = process.argv;
  const print = args[0] === "--print";
  const profile = layered((print ? args.slice(1) : args).map(profileAt));
  const faults = profileFaults(profile, homedir());
  for (const fault of faults) console.error(fault);
  if (print) console.log(JSON.stringify(profile));
  process.exit(faults.length ? 1 : 0);
}
