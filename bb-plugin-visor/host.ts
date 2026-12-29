// Runs on the machine, outside any thread's sandbox: git reads, and the
// GitHub writes the user asked for with a click. Each concern's handlers live
// in host/, one file per concern; this entry only composes them.
import { experimental_defineHostEntry } from "@get-bb/plugin-sdk/host";
import { hostContract, hostSignals } from "./model/index.js";
import { buildHandlers } from "./host/build.js";
import { contextHandlers } from "./host/context.js";
import { flowHandlers } from "./host/flow.js";
import { landingHandlers } from "./host/landing.js";
import { mainHealthHandlers } from "./host/mainhealth.js";
import { slotHandlers } from "./host/slots.js";
import { pictureHandlers } from "./host/pictures.js";
import { pullHandlers } from "./host/pulls.js";
import { repoHandlers } from "./host/repos.js";
import { reviewHandlers } from "./host/reviews.js";
import { slackHandlers } from "./host/slack.js";
import { ticketHandlers } from "./host/tickets.js";
import { wakeHandlers } from "./host/wake.js";
import { gateHandlers } from "./host/gate.js";
import { showHandlers } from "./host/show.js";
import { tokenHandlers } from "./host/tokens.js";

export default experimental_defineHostEntry({
  contract: hostContract,
  experimental_signals: hostSignals,
  handlers: {
    ...repoHandlers,
    ...pullHandlers,
    ...ticketHandlers,
    ...buildHandlers,
    ...pictureHandlers,
    ...landingHandlers,
    ...mainHealthHandlers,
    ...slotHandlers,
    ...contextHandlers,
    ...reviewHandlers,
    ...flowHandlers,
    ...slackHandlers,
    ...wakeHandlers,
    ...gateHandlers,
    ...showHandlers,
    ...tokenHandlers,
  },
});
