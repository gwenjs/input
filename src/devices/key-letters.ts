/** The part of `navigator.keyboard` that is read here: TypeScript does not know it. */
interface LayoutReader {
  getLayoutMap(): Promise<unknown>;
}
/** The character of each writing key, by code. */
interface Layout {
  get(code: string): unknown;
  values(): Iterable<unknown>;
}

const isObject = (value: unknown): value is object => typeof value === "object" && value !== null;

const readsLayout = (value: unknown): value is LayoutReader =>
  isObject(value) && "getLayoutMap" in value && typeof value.getLayoutMap === "function";

const isLayout = (value: unknown): value is Layout =>
  isObject(value) &&
  "get" in value &&
  typeof value.get === "function" &&
  "values" in value &&
  typeof value.values === "function";

/**
 * The letters and the signs that are on the keys of the player (#144). Chrome, Edge and Opera say
 * them, on an HTTPS page. Nothing is known until the browser answers, nor in another browser, nor in
 * an iframe that has no right to read them.
 */
export class KeyLetters {
  private _layout: Layout | undefined;
  /** The language of the capitals: a keyboard with `ı` writes `I` on its key, and `İ` on the key `i`. */
  private _capitals = "en";

  /** Asks the browser. It never throws and never rejects: the game runs without the answer. */
  async ask(): Promise<void> {
    if (typeof navigator === "undefined") return;
    try {
      const keyboard: unknown = Reflect.get(navigator, "keyboard");
      if (!readsLayout(keyboard)) return;
      const layout = await keyboard.getLayoutMap();
      if (!isLayout(layout)) return;
      this._capitals = [...layout.values()].includes("ı") ? "tr" : "en";
      this._layout = layout;
    } catch {
      // Refused: the keys keep their names of a US keyboard.
    }
  }

  /**
   * What is on the key with this code, or `undefined` when nothing says it. A letter is a capital, but
   * one whose capital is not its own: `ß` makes `SS`, `µ` a Greek letter that looks like M. A digit is
   * not asked: the map gives what the key writes with no Shift, `&` for the key 1 of a French
   * keyboard.
   */
  of(code: string): string | undefined {
    const character = /^Digit\d$/.test(code) ? undefined : this._layout?.get(code);
    if (typeof character !== "string" || character === "") return undefined;
    const capital = character.toLocaleUpperCase(this._capitals);
    return capital.toLocaleLowerCase(this._capitals) === character ? capital : character;
  }
}
