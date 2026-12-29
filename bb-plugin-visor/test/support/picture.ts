// A picture of 3 by 2 pixels, for a test that reads its size on this machine.
import { writeFileSync } from "node:fs";

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAAEElEQVR4nGOIsrGBIAY4CwAyAATtubZjkgAAAABJRU5ErkJggg==";
export const SIZE = { width: 3, height: 2 };
export const writePicture = (path: string): void => writeFileSync(path, Buffer.from(PNG, "base64"));
