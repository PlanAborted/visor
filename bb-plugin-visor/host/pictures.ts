// The size of the pictures and recordings a session shows, read on the machine that holds them with macOS's own tools:
// sips for an image, avmediainfo for a recording, which reads no .webm.
import { resolve } from "node:path";
import { RECORDING, type HostHandlers, type PictureSize } from "../model/index.js";
import { run } from "./run.js";

async function sizeOf(path: string): Promise<PictureSize | null> {
  const recording = RECORDING.test(path);
  const said = recording ? await run("/usr/bin/avmediainfo", [path]) : await run("/usr/bin/sips", ["-g", "pixelWidth", "-g", "pixelHeight", path]);
  const [, width, height] = (recording ? /Presentation Dimensions: (\d+) x (\d+)/ : /pixelWidth: (\d+)\s+pixelHeight: (\d+)/).exec(said.stdout) ?? [];
  return Number(width) > 0 && Number(height) > 0 ? { width: Number(width), height: Number(height) } : null;
}

export const pictureHandlers: Pick<HostHandlers, "pictureSizes"> = {
  pictureSizes: async ({ root, files }) => {
    const read = await Promise.all(files.map(async (file) => [file, await sizeOf(resolve(root, file)).catch(() => null)] as const));
    return { sizes: Object.fromEntries(read.flatMap(([file, size]) => (size ? [[file, size]] : []))), unread: read.flatMap(([file, size]) => (size ? [] : [file])) };
  },
};
