/** A virtual button is seen by the game (#47). Real build, real Chromium, real touch events (CDP). */
import { expect, test } from "@playwright/test";
import { FIRE, open, send } from "./frames.js";

test.use({ hasTouch: true });

test("a tap on a virtual button between two frames starts its action once, and the hero does not jump", async ({
  page,
}) => {
  const { frame, cdp } = await open(page);
  await send(cdp, "touchStart", [FIRE]);
  await send(cdp, "touchEnd", []);
  const seen = [(await frame()).fire, (await frame()).fire];
  const { fire, jumps } = await page.evaluate(() => ({
    fire: window.starts?.fire,
    jumps: window.jumps,
  }));
  expect({ seen, fire, jumps }).toEqual({ seen: ["-JR", "---"], fire: 1, jumps: 0 });
});

test("a finger cancelled on a virtual button before a frame saw it starts nothing", async ({
  page,
}) => {
  const { frame, cdp } = await open(page);
  await send(cdp, "touchStart", [FIRE]);
  await send(cdp, "touchCancel", []);
  await frame();
  expect(await page.evaluate(() => window.starts?.fire)).toBe(0);
});
