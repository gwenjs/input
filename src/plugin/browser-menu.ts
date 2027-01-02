/** The menu that the browser opens on a right click: stopped on the game, and not beside it (#177). */
import { MouseButton } from "../contexts/mouse-sources.js";
import { conditionInputs, inputsOf } from "../contexts/inputs.js";
import { isForPage } from "../devices/page-element.js";
import type { PlayerInput } from "../players/player-input.js";

/** An action of the player has the right button, or the player chooses a button now. */
const wantsRight = (player: PlayerInput): boolean =>
  player._capturing ||
  player._context
    .getAllRegistered()
    .some(({ name }) =>
      player._context
        .getEntriesOf(name, player._bindingOverrides)
        .some((entry) =>
          [...inputsOf(entry.source), ...conditionInputs(entry)].some(
            (input) => input === MouseButton.Right || /^mouse:.*-position:2$/.test(input),
          ),
        ),
    );

/** The point of `event` is on `element`. A `body` can be less high than the page that it fills. */
function isOn(element: Element, { clientX, clientY }: MouseEvent): boolean {
  if (element === document.body) return true;
  const { left, top, right, bottom } = element.getBoundingClientRect();
  return clientX >= left && clientX < right && clientY >= top && clientY < bottom;
}

interface BrowserMenu {
  /** `true`: never stopped. `false`: always. `undefined`: when an action has the right button. */
  readonly setting: boolean | undefined;
  readonly players: () => readonly PlayerInput[];
  /** The elements that show the game. With none, it is all that the plugin listens to. */
  readonly game: () => readonly (Element | null | undefined)[];
}

/** The listener of `contextmenu` of one game. */
export const browserMenu =
  ({ setting, players, game }: BrowserMenu) =>
  (event: Event): void => {
    if (setting === true || !(event instanceof MouseEvent) || isForPage(event)) return;
    if (setting === undefined && !players().some(wantsRight)) return;
    const shown = game().filter((element) => element instanceof Element);
    if (shown.length === 0 || shown.some((element) => isOn(element, event))) event.preventDefault();
  };
