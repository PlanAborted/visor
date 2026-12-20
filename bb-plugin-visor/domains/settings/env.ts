// The environment a project's sessions start with, from its entry in the projects setting.
import { CRUNCH_ENV } from "../../model/index.js";

/** The env name Claude Code reads to load, or not, the user's claude.ai connectors. */
export const CONNECTORS_ENV = "ENABLE_CLAUDEAI_MCP_SERVERS";

/**
 * The env a project's sessions start with. A project that uses no claude.ai
 * connector (Jira, Slack, Datadog...) turns them all off, so their
 * instructions and tools never reach its sessions. Claude Code offers no
 * switch per connector: all of them, or none.
 */
export function providerEnv(project: { connectors?: boolean; crunch?: boolean } | null): ProviderEnv {
  const connectors = project?.connectors === false ? connectorsOff("This project uses no claude.ai connector (the visor plugin's projects setting).") : [];
  return project?.crunch ? [...connectors, crunchOn("This project is in crunch mode (the visor plugin's projects setting).")] : connectors;
}

type ProviderEnv = { name: string; value: string; reason: string }[];

/** The env that loads no claude.ai connector, with why. */
export function connectorsOff(reason: string): ProviderEnv {
  return [{ name: CONNECTORS_ENV, value: "false", reason }];
}

/** The env that tells a project's scripts it is in crunch mode, with why. */
function crunchOn(reason: string) {
  return { name: CRUNCH_ENV, value: "1", reason };
}
