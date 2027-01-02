/** `"off"`: what the player does there is for the page. `"on"`: it is for the game. The nearest wins. */
const MARK = "data-gwen-input";
/** With no mark, the elements that keep what the player does on them. */
const OF_PAGE =
  'button, a[href], input, select, textarea, label, summary, dialog, [role="button"], ' +
  '[role="menu"], [role="dialog"], [contenteditable]:not([contenteditable="false"])';

/** Where the player types a text, or a letter that chooses a line of a `<select>`. */
const FIELD =
  'textarea, select, input:not([type="button"], [type="checkbox"], [type="color"], ' +
  '[type="file"], [type="image"], [type="radio"], [type="range"], [type="reset"], ' +
  '[type="submit"]), [contenteditable]:not([contenteditable="false"])';

/**
 * `true` when the key of `event` is typed in a field of the page. Only `"on"` on the field itself gives
 * its keys to the game, and `"off"` on a menu keeps none: the key that closes the menu is for the game.
 */
export function isTyped(event: Event): boolean {
  for (const node of event.composedPath()) {
    if (!(node instanceof Element)) continue;
    if (node.matches(FIELD)) return node.getAttribute(MARK) !== "on";
    if (node.matches('[contenteditable="false"]')) return false;
  }
  return false;
}

/**
 * `true` when the press, the wheel or the finger of `event` is for a menu of the page, and not for
 * the game. The path of the event also goes through an open shadow root, where the target stops.
 */
export function isForPage(event: Event): boolean {
  let forPage: boolean | undefined;
  for (const node of event.composedPath()) {
    if (!(node instanceof Element)) continue;
    const mark = node.getAttribute(MARK);
    if (mark === "on" || mark === "off") return mark === "off";
    // A layer of the game, or what the plugin listens to: a dialog around it is not a menu over it.
    if (node === event.currentTarget || node.hasAttribute("data-gwen-layer")) forPage ??= false;
    else if (node.matches(OF_PAGE)) forPage ??= true;
  }
  return forPage ?? false;
}
