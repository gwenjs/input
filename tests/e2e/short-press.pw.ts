/** A press shorter than one frame (#46). Real build, real Chromium, real keyboard and mouse events. */
import { expect, test } from "@playwright/test";

declare global {
  interface Window {
    __frame?: (ms: number) => Promise<void>;
    __pending?: () => number;
    reads?: string[];
    jumps?: number;
    attacks?: number;
  }
}

test("a key, a mouse button, and the actions bound to them (#64), pressed and released between two frames are just pressed for one frame", async ({
  page,
}) => {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  // The frames are run by hand: a real key down and up always fit between two of them.
  await page.addInitScript(() => {
    let now = 1000;
    let id = 0;
    const callbacks = new Map<number, FrameRequestCallback>();
    window.requestAnimationFrame = (callback) => {
      callbacks.set((id += 1), callback);
      return id;
    };
    window.cancelAnimationFrame = (handle) => void callbacks.delete(handle);
    performance.now = () => now;
    const settle = (): Promise<void> =>
      new Promise((resolve) => {
        const channel = new MessageChannel();
        channel.port1.onmessage = () => resolve();
        channel.port2.postMessage(0);
      });
    window.__frame = async (ms) => {
      now += ms;
      const due = [...callbacks.values()];
      callbacks.clear();
      for (const callback of due) callback(now);
      await settle();
      await settle();
    };
    window.__pending = () => callbacks.size;
  });
  await page.goto("/");
  await page.waitForFunction(
    () => (window.__pending?.() ?? 0) > 0 && window.reads !== undefined,
    null,
    {
      timeout: 15_000,
      polling: 50,
    },
  );
  const frame = (): Promise<void> => page.evaluate(() => window.__frame?.(1000 / 60));
  await frame();
  await frame();
  // Between two steps: there, a picture of a sixtieth of a second runs exactly one.
  await page.evaluate(() => window.__frame?.(1000 / 120));

  await page.keyboard.down("Space");
  await page.keyboard.up("Space");
  await page.mouse.move(20, 20);
  await page.mouse.down();
  await page.mouse.up();
  await frame();
  await frame();
  const reads = await page.evaluate(() => window.reads?.slice(-3) ?? []);
  const jumps = await page.evaluate(() => window.jumps);

  const attacks = await page.evaluate(() => window.attacks);

  expect({ reads: reads.slice(1), jumps, attacks }).toEqual({
    reads: ["-JR -JR -JR", "--- --- ---"],
    jumps: 1,
    attacks: 1,
  });
  expect(problems).toEqual([]);
});
