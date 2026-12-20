// A host worker of its own, as bb runs one: it starts the landing job its argument names, prints "started", and
// runs until the test kills it, as a reload of the plugin ends the worker.
import entry from "../../host.js";

const land = entry.handlers.land as unknown as (input: unknown) => Promise<{ state: string }>;
const { state } = await land(JSON.parse(process.argv[2]!));
process.stdout.write(`${state}\n`);
setInterval(() => {}, 1 << 30);
