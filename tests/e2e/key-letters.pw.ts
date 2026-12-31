/**
 * A controls menu shows what is on the key of the player (#144). Real Chromium, its real
 * `navigator.keyboard`, on a real build. `IntlBackslash` is the key that no name of `Keys` has: its
 * name is its code when the browser says nothing, whatever the layout of the machine.
 */
import { expect, test } from "@playwright/test";

declare global {
  interface Window {
    nameOf?: (action: string) => string | undefined;
  }
}

// The headless shell of Playwright knows no layout on Linux.
test.use({ channel: "chromium" });

test("the name of a key is the character that the browser gives for it (#144)", async ({
  page,
}) => {
  await page.goto("http://127.0.0.1:4194/");
  const character = await page.evaluate(async () => {
    const keyboard: unknown = Reflect.get(navigator, "keyboard");
    if (typeof keyboard !== "object" || keyboard === null || !("getLayoutMap" in keyboard)) return;
    if (typeof keyboard.getLayoutMap !== "function") return;
    const layout: Map<string, string> = await keyboard.getLayoutMap();
    return layout.get("IntlBackslash");
  });
  expect(character).toMatch(/^.$/);
  await expect
    .poll(() => page.evaluate(() => window.nameOf?.("Swap")))
    .toBe(character?.toUpperCase());
});
