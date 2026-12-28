/**
 * A device bound only in `gwen.config.ts` works in the game (#58). Real Chromium, on a real build
 * and on the dev server. The gamepad and the gyroscope are simulated, the touches are real (CDP).
 */
import { expect, test, type CDPSession, type Page } from "@playwright/test";
import { FIRE } from "./frames.js";

declare global {
  interface Window {
    pad?: { x: number; south: boolean };
    actions?: {
      steer: number;
      jump: boolean;
      zoom: number;
      lean: number;
      fire: boolean;
      attacks: number;
    };
  }
}

async function open(page: Page, url: string): Promise<CDPSession> {
  await page.addInitScript(() => {
    window.pad = { x: 0, south: false };
    const button = (pressed: boolean) => ({ pressed, touched: pressed, value: pressed ? 1 : 0 });
    Object.defineProperty(navigator, "getGamepads", {
      value: () => [
        {
          index: 0,
          connected: true,
          axes: [window.pad?.x ?? 0, 0, 0, 0],
          buttons: [button(window.pad?.south ?? false)],
        },
      ],
    });
  });
  await page.goto(url);
  await page.waitForFunction(() => window.actions !== undefined);
  return page.context().newCDPSession(page);
}
const read = (page: Page) => page.evaluate(() => window.actions);
const touch = (cdp: CDPSession, type: "touchStart" | "touchMove" | "touchEnd", xs: number[]) =>
  cdp.send("Input.dispatchTouchEvent", {
    type,
    touchPoints: xs.map((x, id) => ({ x, y: type === "touchEnd" ? 0 : 300, id })),
  });

test.use({ hasTouch: true });

for (const [name, url] of [
  ["the built game", "http://127.0.0.1:4194/"],
  ["the dev server", "http://127.0.0.1:4195/"],
] as const) {
  test(`${name}: a gamepad stick and a gamepad button bound only in the config move their actions`, async ({
    page,
  }) => {
    await open(page, url);
    expect(await read(page)).toMatchObject({ steer: 0, jump: false });
    await page.evaluate(() => (window.pad = { x: 0.75, south: true }));
    await expect.poll(() => read(page)).toMatchObject({ steer: 0.75, jump: true });
  });

  test(`${name}: with a gamepad connected, a left click attacks one time, and gamepad button 0 does not (#64)`, async ({
    page,
  }) => {
    await open(page, url);
    await page.evaluate(() => (window.pad = { x: 0, south: true }));
    await expect.poll(() => read(page)).toMatchObject({ jump: true, attacks: 0 });
    await page.evaluate(() => (window.pad = { x: 0, south: false }));
    await expect.poll(async () => (await read(page))?.jump).toBe(false);
    await page.mouse.click(300, 300, { delay: 100 });
    await expect.poll(async () => (await read(page))?.attacks).toBe(1);
    await page.mouse.click(300, 300, { button: "right", delay: 100 });
    await page.mouse.click(300, 300, { delay: 100 });
    await expect.poll(async () => (await read(page))?.attacks).toBe(2);
  });

  test(`${name}: a touch gesture and a gyroscope axis bound only in the config move their actions`, async ({
    page,
  }) => {
    const cdp = await open(page, url);
    await touch(cdp, "touchStart", [300, 400]);
    await touch(cdp, "touchMove", [200, 500]);
    await expect.poll(async () => (await read(page))?.zoom).toBeGreaterThan(0);
    await touch(cdp, "touchEnd", []);
    await page.evaluate(() =>
      window.dispatchEvent(new DeviceOrientationEvent("deviceorientation", { gamma: 45 })),
    );
    await expect.poll(async () => (await read(page))?.lean).toBeGreaterThan(40);
  });

  test(`${name}: an on-screen button bound only in the config presses its action`, async ({
    page,
  }) => {
    const cdp = await open(page, url);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [FIRE],
    });
    await expect.poll(async () => (await read(page))?.fire).toBe(true);
  });
}
