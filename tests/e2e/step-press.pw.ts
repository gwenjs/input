/**
 * A press is seen by exactly one step, whatever the rate of the screen (gwen#1990).
 * Real build, real Chromium, real keyboard and mouse events. The clock is moved by hand.
 */
import { expect, test, type Page } from "@playwright/test";
import { open } from "./frames.js";

interface Screen {
  readonly name: string;
  /** Time between two pictures, in ms. */
  readonly picture: number;
  /** Length of the picture that follows a key down or a key up, when it is not `picture`. */
  readonly slow?: number;
}
const hz = (rate: number): Screen => ({ name: `${rate} Hz`, picture: 1000 / rate });
const S30 = hz(30);
const S60 = hz(60);
const S75 = hz(75);
const S144 = hz(144);
const S240 = hz(240);
const SLOW: Screen = { name: "144 Hz with pictures of 500 ms", picture: 1000 / 144, slow: 500 };
const SCREENS = [S30, S60, S75, S144, S240, SLOW];

interface Loop {
  readonly name: string;
  readonly baseURL: string;
  /** Length of a step in ms. With `physicsHz: 0` a step is a picture: only the points use it. */
  readonly step: number;
  /** Screens that draw a picture shorter than a step. */
  readonly fast: readonly Screen[];
  /** Screens that draw a picture longer than a step. */
  readonly late: readonly Screen[];
}
// The ports of playwright.config.ts: the same game, built with another `physicsHz`.
const LOOPS: readonly Loop[] = [
  {
    name: "no rate written",
    baseURL: "http://127.0.0.1:4191",
    step: 1000 / 60,
    fast: [S75, S144, S240],
    late: [S30, SLOW],
  },
  {
    name: "physicsHz: 120",
    baseURL: "http://127.0.0.1:4192",
    step: 1000 / 120,
    fast: [S144, S240],
    late: [S30, S60, SLOW],
  },
  {
    name: "physicsHz: 0",
    baseURL: "http://127.0.0.1:4193",
    step: 1000 / 60,
    fast: [],
    late: [],
  },
];

/** The press is placed at each twelfth of a step. */
const POINTS = Array.from({ length: 12 }, (_, i) => i / 12);

interface Press {
  readonly point: number;
  /** Steps run while the key was down, then after. */
  readonly held: number;
  readonly after: number;
  /** Steps of the picture that follows the key down, and of the one that follows the key up. */
  readonly downPicture: number;
  readonly upPicture: number;
  /** What each step read: the key, the mouse button, the action. */
  readonly reads: readonly string[];
}

async function play(page: Page, loop: Loop, screen: Screen) {
  const { frame } = await open(page);
  // The points are counted from the end of `open`.
  let time = 0;
  /** Draws one picture and gives the number of steps it ran. */
  const picture = (ms: number): Promise<number> => {
    time += ms;
    return page.evaluate(async (length) => {
      const before = window.reads?.length ?? 0;
      await window.__frame?.(length);
      return (window.reads?.length ?? 0) - before;
    }, ms);
  };
  const next = (): Promise<number> => picture(screen.picture);
  const afterEvent = (): Promise<number> => picture(screen.slow ?? screen.picture);
  const reads = (from: number): Promise<string[]> =>
    page.evaluate((start) => window.reads?.slice(start) ?? [], from);
  const count = async (): Promise<number> => (await reads(0)).length;
  const down = async (): Promise<void> => {
    await page.keyboard.down("Space");
    await page.mouse.down();
  };
  const up = async (): Promise<void> => {
    await page.keyboard.up("Space");
    await page.mouse.up();
  };
  /** One late picture brings the clock to this part of a step. */
  const goTo = async (point: number): Promise<void> => {
    const rest = (point * loop.step - time - screen.picture) % loop.step;
    await picture(screen.picture + ((rest + loop.step) % loop.step));
    time = point * loop.step;
  };
  /**
   * Holds the key while `more` asks for one more picture. `taps`: whole presses made just before,
   * with no picture between.
   */
  const press = async (
    point: number,
    more: (pictures: number, steps: number) => boolean,
    taps = 0,
  ): Promise<Press> => {
    await goTo(point);
    const from = await count();
    for (let i = 0; i < taps; i += 1) {
      await down();
      await up();
    }
    await down();
    let held = 0;
    let downPicture: number | undefined;
    for (let pictures = 0; more(pictures, held); pictures += 1) {
      const steps = downPicture === undefined ? await afterEvent() : await next();
      downPicture ??= steps;
      held += steps;
    }
    await up();
    const upPicture = await afterEvent();
    let after = upPicture;
    while (after < 3) after += await next();
    downPicture ??= upPicture;
    return { point, held, after, downPicture, upPicture, reads: await reads(from) };
  };
  /** A press and a release by step, ten times. `gap`: a step runs between two presses. */
  const ten = async (point: number, gap: boolean): Promise<string[]> => {
    await goTo(point);
    const from = await count();
    const step = async (): Promise<void> => {
      let steps = await afterEvent();
      while (steps === 0) steps = await next();
    };
    for (let i = 0; i < 10; i += 1) {
      await down();
      if (!gap) await step();
      await up();
      if (gap) await step();
    }
    await step();
    await step();
    return reads(from);
  };
  /** Fails when the page had an error. */
  const close = async (): Promise<void> => void (await frame());
  return { press, ten, close };
}

/** pressed, just pressed, just released: what one press must give in the steps that follow it. */
function expected({ held, after }: Press): string[] {
  const steps = [
    ...(held > 0 ? ["PJ-", ...Array<string>(held - 1).fill("P--"), "--R"] : ["-JR"]),
    ...Array<string>(after - 1).fill("---"),
  ];
  return steps.map((flags) => `${flags} ${flags} ${flags}`);
}

function expectSeenOnce(presses: readonly Press[]): void {
  expect(presses.map(({ point, reads }) => ({ point, reads }))).toEqual(
    presses.map((press) => ({ point: press.point, reads: expected(press) })),
  );
}

/** Just pressed and just released, for the key, the mouse button and the action. */
const edges = (reads: readonly string[]): number[] =>
  [0, 4, 8].flatMap((column) => [
    reads.filter((read) => read[column + 1] === "J").length,
    reads.filter((read) => read[column + 2] === "R").length,
  ]);

for (const loop of LOOPS) {
  test.describe(loop.name, () => {
    test.use({ baseURL: loop.baseURL });

    for (const screen of SCREENS) {
      test(`${screen.name}: a press held for several steps is seen by one step`, async ({
        page,
      }) => {
        const game = await play(page, loop, screen);
        const presses: Press[] = [];
        for (const point of POINTS) presses.push(await game.press(point, (_, steps) => steps < 3));
        expectSeenOnce(presses);
        await game.close();
      });

      test(`${screen.name}: a press shorter than a picture is seen by one step`, async ({
        page,
      }) => {
        const game = await play(page, loop, screen);
        const presses: Press[] = [];
        for (const point of POINTS) presses.push(await game.press(point, () => false));
        expectSeenOnce(presses);
        await game.close();
      });

      test(`${screen.name}: ten presses in a row are ten presses`, async ({ page }) => {
        const game = await play(page, loop, screen);
        for (const point of [0, 0.25, 0.5, 0.75]) {
          const apart = await game.ten(point, true);
          const joined = await game.ten(point, false);
          expect({ point, apart: edges(apart), joined: edges(joined) }).toEqual({
            point,
            apart: [10, 10, 10, 10, 10, 10],
            joined: [10, 10, 10, 10, 10, 10],
          });
        }
        await game.close();
      });
    }

    // Accepted: there is no queue of presses. The docs say it.
    test("two whole presses before the same step are one press", async ({ page }) => {
      const game = await play(page, loop, S144);
      const presses: Press[] = [];
      for (const point of POINTS) presses.push(await game.press(point, () => false, 1));
      expectSeenOnce(presses);
      await game.close();
    });

    test("ten presses during a picture of 500 ms are one press", async ({ page }) => {
      const game = await play(page, loop, SLOW);
      const presses: Press[] = [];
      for (const point of POINTS) presses.push(await game.press(point, () => false, 9));
      expectSeenOnce(presses);
      await game.close();
    });

    for (const screen of loop.fast) {
      test(`${screen.name}: a press longer than a picture and shorter than a step is seen by one step`, async ({
        page,
      }) => {
        const game = await play(page, loop, screen);
        const presses: Press[] = [];
        for (const point of POINTS)
          presses.push(
            await game.press(point, (pictures) => (pictures + 1) * screen.picture < loop.step),
          );
        expectSeenOnce(presses);
        // Both cases are here: a step ran while the key was down, and none did.
        expect(new Set(presses.map(({ held }) => held))).toEqual(new Set([0, 1]));
        await game.close();
      });

      test(`${screen.name}: a press that starts and ends in pictures that run no step is seen by one step`, async ({
        page,
      }) => {
        const game = await play(page, loop, screen);
        const presses: Press[] = [];
        for (const length of [0, 1])
          for (const point of POINTS)
            presses.push(await game.press(point, (pictures) => pictures < length));
        const unseen = presses.filter((p) => p.downPicture === 0 && p.upPicture === 0);
        expect(unseen.length).toBeGreaterThan(0);
        expectSeenOnce(unseen);
        await game.close();
      });
    }

    for (const screen of loop.late) {
      test(`${screen.name}: a press in a picture that runs several steps is seen by one of them`, async ({
        page,
      }) => {
        const game = await play(page, loop, screen);
        const presses: Press[] = [];
        for (const length of [0, 1])
          for (const point of POINTS)
            presses.push(await game.press(point, (pictures) => pictures < length));
        const several = presses.filter((p) => p.downPicture >= 2 && p.upPicture >= 2);
        // On the edge of a step, the rounding of the clock can move one step to the next picture.
        expect(several.length).toBeGreaterThanOrEqual(presses.length - 2);
        expectSeenOnce(several);
        await game.close();
      });
    }
  });
}
