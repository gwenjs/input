import type { ScreenInfoStore } from "@gwenjs/schema";

/** Where a point of the page is in the game, and how many game pixels one page pixel makes. */
export interface PointInGame {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
}

/** Reads the screen service of the engine: at each event, so it can be installed after input. */
export type ScreenReader = () => ScreenInfoStore | undefined;

/** Writes in `out` where the point `clientX`, `clientY` of the page is in the game. */
export type PagePointReader = (clientX: number, clientY: number, out: PointInGame) => void;

/** Whether a GWEN renderer draws the game on `canvas`: one that is only inside a layer is not that. */
export const isOfGame = (canvas: HTMLCanvasElement): boolean =>
  canvas.hasAttribute("data-gwen-layer");

/**
 * The first that exists: the box of a `canvas` that is not of the game, the screen service, the box
 * of `canvas`, the page. Only the screen service gives a ratio other than 1.
 */
export function pagePointReader(
  canvas: HTMLCanvasElement | undefined,
  readScreen: ScreenReader | undefined,
): PagePointReader {
  return (clientX, clientY, out) => {
    if (canvas === undefined || isOfGame(canvas)) {
      const screen = readScreen?.();
      if (screen?.toGamePoint) {
        screen.toGamePoint(clientX, clientY, out);
        return;
      }
    }
    const box = canvas?.getBoundingClientRect();
    out.x = clientX - (box?.left ?? 0);
    out.y = clientY - (box?.top ?? 0);
    out.scaleX = 1;
    out.scaleY = 1;
  };
}
