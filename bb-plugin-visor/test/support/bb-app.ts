import { homedir } from "node:os";
import { join } from "node:path";

/** Where the bb this laptop runs is installed, as bin/practice-bb picks it: the pinned install, else the desktop app. */
export const BB_APPS = [join(homedir(), ".local/share/bb-app/node_modules/bb-app"), "/Applications/bb.app/Contents/Resources/app.asar.unpacked/node_modules/bb-app"];
