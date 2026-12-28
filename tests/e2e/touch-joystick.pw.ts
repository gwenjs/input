/** A joystick drives a one-axis action (#57). Real build, real Chromium, real touch events (CDP). */
import { expect, test } from "@playwright/test";
import { open, send } from "./frames.js";

test.use({ hasTouch: true });

/** The middle of the joystick of the fixture: 120px and its border, at 10% and 70% of 1280x720. */
const REST = { x: 190, y: 566, id: 1 };

test("a joystick pushed right on a left/right action reads 1, its horizontal part on a diagonal, 0 after release", async ({
  page,
}) => {
  const { frame, cdp } = await open(page);
  const seen: Array<string | undefined> = [];
  const read = async (): Promise<void> => void seen.push((await frame())["steer"]);
  await send(cdp, "touchStart", [REST]);
  await read();
  await send(cdp, "touchMove", [{ ...REST, x: REST.x + 300 }]);
  await read();
  await send(cdp, "touchMove", [{ ...REST, x: REST.x + 300, y: REST.y - 300 }]);
  await read();
  await send(cdp, "touchEnd", []);
  await read();
  await page.keyboard.down("ArrowLeft");
  await read();
  expect(seen).toEqual(["0.00", "1.00", "0.71", "0.00", "-1.00"]);
});
