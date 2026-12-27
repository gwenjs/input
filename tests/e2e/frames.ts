/** What the touch specs share (#47): a page whose frames are run by hand, and real touch events. */
import { expect, type CDPSession, type Page } from "@playwright/test";

declare global {
  interface Window {
    __frame?: (ms: number) => Promise<void>;
    __pending?: () => number;
    reads?: string[];
    jumps?: number;
    touchReads?: Array<Record<string, string>>;
    starts?: { swipe: number; fire: number };
  }
}

export interface Point {
  readonly x: number;
  readonly y: number;
  readonly id: number;
}
export const A: Point = { x: 200, y: 300, id: 1 };
export const B: Point = { x: 400, y: 300, id: 2 };
/** The virtual button of the fixture, at 80% of a 1280x720 viewport. */
export const FIRE: Point = { x: 1024, y: 576, id: 1 };

/**
 * Opens the fixture. `frame()` runs one frame and gives what the game read of the finger in it
 * (`window.touchReads`), by name.
 * The frames are run by hand: a real tap always fits between two of them.
 */
export async function open(
  page: Page,
): Promise<{ frame: () => Promise<Record<string, string>>; cdp: CDPSession }> {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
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
    () => (window.__pending?.() ?? 0) > 0 && window.touchReads !== undefined,
    null,
    // The page owns no frame clock here: a wait on animation frames would never end.
    { timeout: 15_000, polling: 50 },
  );
  const cdp = await page.context().newCDPSession(page);
  const frame = async (): Promise<Record<string, string>> => {
    await page.evaluate(() => window.__frame?.(1000 / 60));
    const reads = await page.evaluate(() => window.touchReads ?? []);
    expect(problems).toEqual([]);
    return reads.at(-1) ?? {};
  };
  await frame();
  await frame();
  // Between two steps: there, a picture of a sixtieth of a second runs exactly one.
  await page.evaluate(() => window.__frame?.(1000 / 120));
  return { frame, cdp };
}

export const send = async (
  cdp: CDPSession,
  type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel",
  points: readonly Point[],
): Promise<void> => {
  await cdp.send("Input.dispatchTouchEvent", {
    type,
    touchPoints: points.map(({ x, y, id }) => ({ x, y, id })),
  });
};
