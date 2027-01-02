/** A menu over the game keeps its clicks (#178). Real build, real Chromium, real mouse and touch. */
import { expect, test, type Page } from "@playwright/test";
import { A, open, send } from "./frames.js";

declare global {
  interface Window {
    attacks?: number;
    clicks?: string[];
    ups?: string[];
  }
}
test.use({ hasTouch: true });

const at = (left: number): string =>
  `style="position:fixed;left:${left}px;top:300px;width:100px;height:50px"`;
/** On a page of 1280 by 720, over the game: a button, a text, a panel and a card. */
const MENU =
  `<button id="shop" ${at(300)}>Shop</button><span ${at(500)}>Score</span>` +
  `<div data-gwen-input="off" ${at(700)}>Paused</div>` +
  `<button id="card" data-gwen-input="on" ${at(900)}>Card</button>`;
const SHOP = { x: 350, y: 325, id: 1 };

/** The fixture with the menu. The page keeps the clicks of its buttons, and the fingers that go up on them. */
async function openMenu(page: Page) {
  const game = await open(page);
  await page.evaluate((html) => {
    document.body.insertAdjacentHTML("beforeend", html);
    window.clicks = [];
    window.ups = [];
    for (const button of document.querySelectorAll("button")) {
      button.addEventListener("click", () => window.clicks?.push(button.id));
      button.addEventListener("mouseup", (event) => event.stopPropagation());
      button.addEventListener("pointerup", () => window.ups?.push(button.id));
    }
  }, MENU);
  return game;
}
const clicks = (page: Page) => page.evaluate(() => window.clicks);

test("a click on a button or a panel is not for the game, a click on a text or a card is", async ({
  page,
}) => {
  const { frame } = await openMenu(page);
  const attacks: unknown[] = [];
  for (const x of [350, 550, 750, 950]) {
    await page.mouse.click(x, 325);
    await frame();
    attacks.push(await page.evaluate(() => window.attacks));
  }
  expect(attacks).toEqual([0, 1, 1, 2]);
  expect(await clicks(page)).toEqual(["shop", "card"]);
});

test("a press in the game that ends on a button is released", async ({ page }) => {
  const { frame } = await openMenu(page);
  const left = async () => {
    await frame();
    return page.evaluate(() => window.reads?.at(-1)?.split(" ")[1]);
  };
  await page.mouse.move(100, 100);
  await page.mouse.down();
  const seen = [await left(), await left()];
  await page.mouse.move(SHOP.x, SHOP.y);
  await page.mouse.up();
  seen.push(await left(), await left());
  expect(seen).toEqual(["PJ-", "P--", "--R", "---"]);
});

test("a finger on a button clicks it, and the game does not see it", async ({ page }) => {
  const { frame, cdp } = await openMenu(page);
  await send(cdp, "touchStart", [SHOP]);
  const seen = [(await frame()).pointer];
  await send(cdp, "touchEnd", []);
  await expect.poll(() => clicks(page)).toEqual(["shop"]);
  seen.push((await frame()).pointer);
  const { attacks, jumps } = await page.evaluate(() => ({
    attacks: window.attacks,
    jumps: window.jumps,
  }));
  expect({ seen, attacks, jumps }).toEqual({
    seen: ["mouse:---", "mouse:---"],
    attacks: 0,
    jumps: 0,
  });
});

test("a finger that slides from a button to the game stays on the button, and the opposite stays in the game", async ({
  page,
}) => {
  const { frame, cdp } = await openMenu(page);
  await send(cdp, "touchStart", [SHOP]);
  await send(cdp, "touchMove", [{ ...SHOP, x: 200 }]);
  const seen = [(await frame()).pointer];
  await send(cdp, "touchEnd", []);
  await send(cdp, "touchStart", [A]);
  await send(cdp, "touchMove", [{ ...A, x: SHOP.x, y: SHOP.y }]);
  seen.push((await frame()).pointer, (await frame()).pointer);
  await send(cdp, "touchEnd", []);
  seen.push((await frame()).pointer);
  expect(seen).toEqual(["mouse:---", "touch:PJ-", "touch:P--", "touch:--R"]);
  expect(await clicks(page)).toEqual([]);
});

test("one finger on the stick, one on a button: each does its own", async ({ page }) => {
  const { frame, cdp } = await openMenu(page);
  // The middle of the stick of the fixture, then its right side.
  const stick = { x: 188, y: 564, id: 1 };
  const right = { ...stick, x: 300 };
  await send(cdp, "touchStart", [stick]);
  await send(cdp, "touchMove", [right]);
  const seen = [await frame()];
  await send(cdp, "touchStart", [right, { ...SHOP, id: 2 }]);
  seen.push(await frame());
  // Only this finger goes up. Chromium gives no click to a second finger, with no plugin too.
  await send(cdp, "touchEnd", [{ ...SHOP, id: 2 }]);
  seen.push(await frame());
  expect(await page.evaluate(() => window.ups)).toEqual(["shop"]);
  const held = { steer: "1.00", pointer: "mouse:---" };
  expect(seen).toMatchObject([held, held, held]);
});

test("Space typed in a field is written there, and the hero does not jump", async ({ page }) => {
  const { frame } = await openMenu(page);
  const jumps = async () => {
    await frame();
    return page.evaluate(() => window.jumps);
  };
  await page.evaluate(() => {
    document.body.append(document.createElement("input"));
  });
  await page.focus("input");
  await page.keyboard.press("Space");
  const typed = await jumps();
  const text = await page.inputValue("input");
  await page.evaluate(() => document.querySelector("input")?.blur());
  await page.keyboard.press("Space");
  expect([typed, text, await jumps()]).toEqual([0, " ", 1]);
});
