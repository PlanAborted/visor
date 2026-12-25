// The visit domain: when the user last touched visor on any device, kept on the server so the laptop and the phone count
// "since you left" from the same moment.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { touched, VISIT_CHANGED, visitSchema, type Visit } from "../../model/index.js";

const KEY = "visit";

export function createVisit(bb: BbPluginApi) {
  const read = async (): Promise<Visit | null> => visitSchema.nullable().parse((await bb.storage.kv.get<unknown>(KEY)) ?? null);
  const handlers = {
    /** When the user left before this visit; null in their first one. */
    visit_left: async (): Promise<number | null> => (await read())?.left ?? null,
    /** The user touches a window in view. */
    visit_touch: async () => {
      const before = await read();
      const visit = touched(before, Date.now());
      await bb.storage.kv.set(KEY, visit);
      if (visit.left !== (before?.left ?? null)) bb.realtime.publish(VISIT_CHANGED, null);
      return null;
    },
  };
  return { handlers };
}
