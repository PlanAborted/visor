// The bb visor command line: each domain answers its own commands, and this routes a call to the one it names.
// A task and the decision record hold the user's decisions, so a session of this bb never writes them by hand:
// it goes through its tools, or asks the user's Go (visor_go), whose press runs the command in a bb terminal that
// carries no thread. Its shell carries its thread (BB_THREAD_ID). A thread this bb does not know, as a daily
// session writing to the practice bb, is no session here. The chief's writes count too: a fault lets the chief
// start work under the user's Automatic switch, an adopted task lets it answer for them.
// Help is no act: it prints the usage, generated from the commands, and runs nothing, so it passes from any shell.
import type { BbPluginApi, PluginCliContext, PluginCliResult } from "@get-bb/plugin-sdk";

/** One bb visor command, answered by the domain whose rule it serves. */
export interface Command {
  name: string;
  /** Its lines in the usage: what to type, and what it does. */
  usage: readonly (readonly [syntax: string, does: string])[];
  /** What bb's help lists for it without running the plugin; a command without it shows only in the usage. */
  help?: { summary: string; usage: string };
  /**
   * Whether it runs from a session's shell: a read, or a write the user gave a standing yes. A command with
   * subcommands decides by its first argument, and a refusal names that subcommand.
   */
  reads: boolean | ((args: readonly string[]) => boolean);
  /** Whether it takes a thread first: without one it prints the usage. */
  thread: boolean;
  /** Runs it on the arguments after its name. Null prints the usage and fails. */
  run(args: readonly string[], context: PluginCliContext | undefined): Promise<PluginCliResult | null>;
}

/** The JSON a command was given, or undefined when it is none: the command's schema then refuses it. */
export function parseJson(text: string | undefined): unknown {
  try {
    return text === undefined ? undefined : JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** The message of a failure, whatever was thrown. */
export const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

const USAGE_COLUMN = 47;
const USAGE_GAP = "  ";
/** The words that ask for the usage, never for an act: `bb visor help [command]`, or -h or --help anywhere. */
const HELP_COMMAND = "help";
const HELP_FLAGS = new Set(["-h", "--help"]);

/** Register the plugin's bb subcommand, answering each command with the domain's own. */
export function registerCli(bb: BbPluginApi, { name, summary, commands }: { name: string; summary: string; commands: readonly Command[] }): void {
  const usageOf = (shown: readonly Command[]) =>
    ["Usage:", ...shown.flatMap((command) => command.usage.map(([syntax, does]) => `  ${syntax.padEnd(USAGE_COLUMN - USAGE_GAP.length)}${USAGE_GAP}${does}`))].join("\n");
  const usage = usageOf(commands);

  /** Whether a thread lives on this bb. An unknown one does not; any other failure is thrown. */
  async function ownThread(threadId: string): Promise<boolean> {
    try {
      await bb.sdk.threads.get({ threadId });
      return true;
    } catch (cause) {
      if (/\b404\b|not found/i.test(messageOf(cause))) return false;
      throw cause;
    }
  }

  bb.cli.register({
    name,
    summary,
    commands: commands.flatMap((command) => (command.help ? [{ name: command.name, ...command.help }] : [])),
    rendersHelp: true,
    async run(argv, context) {
      if (argv[0] === HELP_COMMAND || argv.some((word) => HELP_FLAGS.has(word))) {
        const named = argv.find((word) => word !== HELP_COMMAND && !HELP_FLAGS.has(word));
        const shown = commands.filter((command) => command.name === named);
        return { exitCode: 0, stdout: usageOf(shown.length > 0 ? shown : commands) };
      }
      const [called, ...args] = argv;
      const command = commands.find((each) => each.name === called);
      const caller = context?.threadId ?? null;
      const session = caller !== null && (await ownThread(caller).catch(() => true));
      const read = command !== undefined && (typeof command.reads === "function" ? command.reads(args) : command.reads);
      if (session && called !== undefined && !read) {
        const named = typeof command?.reads === "function" ? `${called} ${args[0]}` : called;
        return {
          exitCode: 1,
          stderr: `bb visor ${named} writes by hand, which a session of this bb does only on the user's Go: call visor_go with this command, each variable of your shell written out as its value (this thread is ${caller}), and the user's press runs it in this thread's bb terminal. Otherwise a task's session and the chief use their tools.`,
        };
      }
      if (called === undefined) return { exitCode: 0, stdout: usage };
      if (!command || (command.thread && !args[0])) return { exitCode: 1, stderr: usage };
      return (await command.run(args, context)) ?? { exitCode: 1, stderr: usage };
    },
  });
}
