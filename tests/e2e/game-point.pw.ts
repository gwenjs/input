/**
 * The pointer gives the point of the game under it (#77). Real build, real Chromium, the real host
 * and screen service of GWEN, with a canvas that the browser stretches.
 */
import { expect, test, type Page } from "@playwright/test";

declare global {
  interface Window {
    openGame?: (
      id: string,
      size?: readonly [number, number],
      options?: { right?: boolean; contextMenu?: boolean; canvas?: string },
    ) => Promise<void>;
    games?: Record<string, { type: string; point: number[]; moved: number[]; pressed: number[] }>;
  }
}

test.use({ baseURL: "http://127.0.0.1:4196", hasTouch: true });

/** An element at a place of the page. The host of GWEN makes it `relative`: its parent holds it. */
const element = (id: string, left: number, width: number, height: number): string =>
  `<div style="position:absolute;left:${left}px;top:20px">` +
  `<div id="${id}" style="width:${width}px;height:${height}px"></div></div>`;

/** On elements of 320 by 180: `big`, a game of 640 by 360, and `same`, one of 320 by 180. */
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(() => window.openGame !== undefined);
  await page.evaluate(
    async (html) => {
      document.body.insertAdjacentHTML("beforeend", html);
      await window.openGame?.("big", [640, 360]);
      await window.openGame?.("same", [320, 180]);
      await window.openGame?.("fraction");
    },
    `<style>body{margin:0}</style><div style="height:3000px"></div>` +
      element("big", 40, 320, 180) +
      element("same", 440, 320, 180) +
      element("fraction", 840, 200.6, 150.6),
  );
});

/** What the game `id` read, once its frames ran. */
const read = (page: Page, id: string) =>
  page.evaluate(async (game) => {
    const picture = () => new Promise(requestAnimationFrame);
    for (let i = 0; i < 4; i += 1) await picture();
    return window.games?.[game];
  }, id);

test("the mouse on the quarter of a stretched game gives its quarter", async ({ page }) => {
  await page.mouse.move(120, 65);
  expect(await read(page, "big")).toMatchObject({ type: "mouse", point: [160, 90] });
});

test("a finger on the quarter of a stretched game gives its quarter", async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: 120, y: 65 }],
  });
  expect(await read(page, "big")).toMatchObject({ type: "touch", point: [160, 90] });
});

test("two games in one page each give their own point", async ({ page }) => {
  await page.mouse.move(520, 65);
  expect((await read(page, "same"))?.point).toEqual([80, 45]);
  expect((await read(page, "big"))?.point).toEqual([960, 90]);
});

test("a move of the mouse counts in pixels of each game", async ({ page }) => {
  const games = ["big", "same", "fraction"];
  const moved = () => Promise.all(games.map(async (id) => (await read(page, id))?.moved ?? []));
  await page.mouse.move(100, 50);
  const before = await moved();
  await page.mouse.move(110, 55);
  const after = await moved();
  expect(after.map((sum, i) => sum.map((side, axis) => side - (before[i]?.[axis] ?? 0)))).toEqual([
    [20, 10],
    [10, 5],
    [10, 5],
  ]);
});

test("the next event gives the right point after a scroll, and after a change of the size", async ({
  page,
}) => {
  await page.mouse.move(120, 65);
  await page.evaluate(() => window.scrollTo(0, 10));
  await page.mouse.move(120, 55);
  expect((await read(page, "big"))?.point).toEqual([160, 90]);
  await page.evaluate(() => {
    const box = document.getElementById("big");
    if (box) box.style.width = "1280px";
  });
  await page.mouse.move(360, 55);
  expect((await read(page, "big"))?.point).toEqual([160, 90]);
});
