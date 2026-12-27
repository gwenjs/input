/** Gestures are seen by the game (#47). Real build, real Chromium, real touch events (CDP, two fingers). */
import { expect, test } from "@playwright/test";
import { A, B, open, send } from "./frames.js";

test.use({ hasTouch: true });

test("a hero on the ground, a tap between two frames: it jumps once", async ({ page }) => {
  const { frame, cdp } = await open(page);
  await send(cdp, "touchStart", [A]);
  await send(cdp, "touchEnd", []);
  await frame();
  await frame();
  await frame();
  expect(await page.evaluate(() => window.jumps)).toBe(1);
});

test("a tap in two frames in a row jumps twice", async ({ page }) => {
  const { frame, cdp } = await open(page);
  for (let i = 0; i < 2; i += 1) {
    await send(cdp, "touchStart", [A]);
    await send(cdp, "touchEnd", []);
    await frame();
  }
  await frame();
  expect(await page.evaluate(() => window.jumps)).toBe(2);
});

test("a swipe between two frames starts its action once", async ({ page }) => {
  const { frame, cdp } = await open(page);
  await send(cdp, "touchStart", [A]);
  await send(cdp, "touchMove", [{ ...A, x: 320 }]);
  await send(cdp, "touchEnd", []);
  const seen = [(await frame()).swipe, (await frame()).swipe, (await frame()).swipe];
  const swipes = await page.evaluate(() => window.starts?.swipe);
  expect({ seen, swipes }).toEqual({ seen: ["PJ-", "--R", "---"], swipes: 1 });
});

test("a pinch gives the whole move made since the last frame, and it ends with the fingers", async ({
  page,
}) => {
  const { frame, cdp } = await open(page);
  await send(cdp, "touchStart", [A, B]);
  await frame();
  await send(cdp, "touchMove", [
    { ...A, x: 199 },
    { ...B, x: 401 },
  ]);
  await send(cdp, "touchMove", [
    { ...A, x: 198 },
    { ...B, x: 402 },
  ]);
  await send(cdp, "touchMove", [
    { ...A, x: 197 },
    { ...B, x: 403 },
  ]);
  await send(cdp, "touchEnd", []);
  const zoom = (await frame()).zoom;
  expect([zoom, (await frame()).zoom]).toEqual(["6", "0"]);
});

test("a finger cancelled by the system gives no jump", async ({ page }) => {
  const { frame, cdp } = await open(page);
  await send(cdp, "touchStart", [A]);
  await send(cdp, "touchCancel", []);
  await frame();
  expect(await page.evaluate(() => window.jumps)).toBe(0);
});
