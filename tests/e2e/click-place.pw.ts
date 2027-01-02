/**
 * The place of a click, and the menu of the browser on the game only (#177). Real build, real
 * Chromium, games that the host of GWEN shows on elements of one page.
 */
import { expect, test, type Page } from "@playwright/test";

interface Options {
  right?: boolean;
  contextMenu?: boolean;
  canvas?: string;
}
declare global {
  // `openGame` and `games` are in game-point.pw.ts.
  interface Window {
    menus?: boolean[];
  }
}
test.use({ baseURL: "http://127.0.0.1:4196" });

/** Two games of 640 by 360, on elements of 320 by 180: `a` at 40, 20 and `b` at 440, 20. */
async function openGames(page: Page, a: Options, b: Options): Promise<void> {
  await page.goto("/");
  await page.waitForFunction(() => window.openGame !== undefined);
  await page.evaluate(
    async ([first, second]) => {
      const element = (id: string, left: number): string =>
        `<div style="position:absolute;left:${left}px;top:20px">` +
        `<div id="${id}" style="width:320px;height:180px"></div></div>`;
      document.body.insertAdjacentHTML(
        "beforeend",
        element("a", 40) +
          element("b", 440) +
          `<canvas id="own" width="80" height="80" style="position:absolute;left:800px;top:20px"></canvas>` +
          `<b style="position:absolute;left:40px;top:20px">Score</b>` +
          `<input style="position:absolute;left:200px;top:20px;width:100px;height:30px">`,
      );
      await window.openGame?.("a", [640, 360], first);
      await window.openGame?.("b", [640, 360], second);
      window.menus = [];
      // After the games: true when the menu of the browser opens.
      window.addEventListener("contextmenu", (event) =>
        window.menus?.push(!event.defaultPrevented),
      );
    },
    [a, b] as const,
  );
}
/** Whether the menu opens after a right click at each place. */
async function menusAt(page: Page, places: ReadonlyArray<readonly [number, number]>) {
  for (const [x, y] of places) await page.mouse.click(x, y, { button: "right" });
  return page.evaluate(() => window.menus);
}
const A = [120, 110] as const;
const B = [520, 110] as const;
const BESIDE = [400, 110] as const;
const SCORE = [50, 30] as const;
const FIELD = [250, 35] as const;

test("a click, then a move of the mouse before the step: the game reads the place of the click", async ({
  page,
}) => {
  await openGames(page, {}, {});
  await page.evaluate(() => {
    const { left, top } = document.getElementById("a")?.getBoundingClientRect() ?? new DOMRect();
    const at = (type: string, x: number, y: number): boolean =>
      document.body.dispatchEvent(
        new MouseEvent(type, { clientX: left + x, clientY: top + y, bubbles: true }),
      );
    at("mousedown", 80, 45);
    at("mouseup", 80, 45);
    at("mousemove", 160, 90);
  });
  await page.waitForFunction(() => window.games?.a?.point[0] === 320);
  expect(await page.evaluate(() => window.games?.a?.pressed)).toEqual([160, 90]);
});

test("the menu of the browser is stopped on the game that has the right button, and opens elsewhere", async ({
  page,
}) => {
  await openGames(page, { right: true }, {});
  expect(await menusAt(page, [A, SCORE, B, BESIDE, FIELD])).toEqual([
    false,
    false,
    true,
    true,
    true,
  ]);
});

test("each game stops the menu on itself only, as its setting says", async ({ page }) => {
  await openGames(page, { right: true, contextMenu: true }, { contextMenu: false });
  expect(await menusAt(page, [A, B, BESIDE])).toEqual([true, false, true]);
});

test("a canvas of your own is the game for the menu, as it is for the positions", async ({
  page,
}) => {
  await openGames(page, { contextMenu: false, canvas: "own" }, {});
  expect(await menusAt(page, [[840, 60], A, BESIDE])).toEqual([false, true, true]);
});
