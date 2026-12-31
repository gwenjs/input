/** `touch.enabled: false` in `gwen.config.ts` (#122). Real build, real Chromium, real touches (CDP). */
import { expect, test } from "@playwright/test";
import { A, open, send } from "./frames.js";

test.use({ hasTouch: true, baseURL: "http://127.0.0.1:4197" });

test("no finger is read, and the browser makes a tap a left click", async ({ page }) => {
  const { frame, cdp } = await open(page);
  await send(cdp, "touchStart", [A]);
  const down = (await frame()).pointer;
  await send(cdp, "touchEnd", []);
  await expect.poll(async () => (await frame()).pointer).toBe("mouse:-JR");
  expect({ down, jumps: await page.evaluate(() => window.jumps) }).toEqual({
    down: "mouse:---",
    jumps: 0,
  });
});
