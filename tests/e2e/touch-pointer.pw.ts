/** A finger is seen by the game (#47). Real build, real Chromium, real touch events (CDP). */
import { expect, test } from "@playwright/test";
import { A, open, send } from "./frames.js";

test.use({ hasTouch: true });

test("a finger that comes down is just pressed for one frame, then pressed, then just released for one frame", async ({
  page,
}) => {
  const { frame, cdp } = await open(page);
  await send(cdp, "touchStart", [A]);
  const seen = [(await frame()).pointer];
  // Moved a little: neither a tap nor a swipe when it ends.
  await send(cdp, "touchMove", [{ ...A, x: 230 }]);
  seen.push((await frame()).pointer);
  await send(cdp, "touchEnd", []);
  seen.push((await frame()).pointer, (await frame()).pointer);
  expect(seen).toEqual(["touch:PJ-", "touch:P--", "touch:--R", "mouse:---"]);
});

test("a finger that comes and goes between two frames gives its press and its release in one frame", async ({
  page,
}) => {
  const { frame, cdp } = await open(page);
  await send(cdp, "touchStart", [A]);
  await send(cdp, "touchEnd", []);
  expect([(await frame()).pointer, (await frame()).pointer]).toEqual(["touch:-JR", "mouse:---"]);
});

test("a finger cancelled by the system is a release", async ({ page }) => {
  const { frame, cdp } = await open(page);
  await send(cdp, "touchStart", [A]);
  await send(cdp, "touchCancel", []);
  expect((await frame()).pointer).toBe("touch:-JR");
});
