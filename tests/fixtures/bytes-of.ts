import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";

setFlagsFromString("--expose_gc");
const gc: () => void = runInNewContext("gc");

const FRAMES = 40;

/** The bytes of one call, once warm: the median of 15 rounds, so that a collection hides none. */
export async function bytesOf(call: () => unknown): Promise<number> {
  for (let i = 0; i < 3000; i += 1) await call();
  const rounds: number[] = [];
  for (let round = 0; round < 15; round += 1) {
    gc();
    const before = process.memoryUsage().heapUsed;
    for (let i = 0; i < FRAMES; i += 1) await call();
    rounds.push((process.memoryUsage().heapUsed - before) / FRAMES);
  }
  return rounds.sort((a, b) => a - b)[7];
}
