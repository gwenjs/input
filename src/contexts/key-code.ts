import { Keys } from "../constants/keys.js";
import type { BindingEntry } from "./binding.js";

// Two functions and not two constants: a production build drops them with the check.

/** Names of `KeyboardEvent.key`, in lower case, whose code is another word. */
const keyNames = (): Readonly<Record<string, string>> => ({
  " ": Keys.Space,
  spacebar: Keys.Space,
  shift: Keys.ShiftLeft,
  control: Keys.ControlLeft,
  ctrl: Keys.ControlLeft,
  alt: Keys.AltLeft,
  option: Keys.AltLeft,
  altgraph: Keys.AltRight,
  altgr: Keys.AltRight,
  meta: Keys.MetaLeft,
  cmd: Keys.MetaLeft,
  command: Keys.MetaLeft,
  win: Keys.MetaLeft,
  os: Keys.MetaLeft,
  esc: Keys.Escape,
  del: Keys.Delete,
  ins: Keys.Insert,
  pgup: Keys.PageUp,
  pgdn: Keys.PageDown,
  return: Keys.Enter,
  up: Keys.ArrowUp,
  down: Keys.ArrowDown,
  left: Keys.ArrowLeft,
  right: Keys.ArrowRight,
});

/** The signs of a key, without and with Shift, on the US keyboard that names the codes. */
const keySigns = (): readonly (readonly [signs: string, code: string])[] => [
  [";:", Keys.Semicolon],
  ["'\"", Keys.Quote],
  ["`~", Keys.Backquote],
  ["[{", Keys.BracketLeft],
  ["]}", Keys.BracketRight],
  ["\\|", Keys.Backslash],
  [",<", Keys.Comma],
  [".>", Keys.Period],
  ["/?", Keys.Slash],
  ["-_", Keys.Minus],
  ["=+", Keys.Equal],
  ...[..."!@#$%^&*()"].map((sign, i) => [sign, `Digit${(i + 1) % 10}`] as const),
];

/**
 * What to write in place of `source`, `undefined` when it can be a code. Only a string that is surely
 * a mistake has one: no code is one character, but a keyboard can have codes that `Keys` does not list.
 */
function fixFor(source: string): string | undefined {
  const name = source.toLowerCase();
  const codes: readonly string[] = Object.values(Keys);
  if (codes.includes(source)) return undefined;
  const names = keyNames();
  const single = [...source].length === 1;
  const code =
    (Object.hasOwn(names, name) ? names[name] : undefined) ??
    (single ? keySigns().find(([signs]) => signs.includes(source))?.[1] : undefined) ??
    codes.find((known) => [name, `key${name}`, `digit${name}`].includes(known.toLowerCase()));
  if (code !== undefined) return JSON.stringify(code);
  return single ? "a code of Keys, such as Keys.Q" : undefined;
}

/** One mistake per string of a binding that names a key and is not its code: `"Q"` for `"KeyQ"`. */
export function keyMistakes(binding: BindingEntry): { expected: string; received: string }[] {
  const { action, source, interactions } = binding;
  const parts: [string, unknown][] =
    typeof source !== "object"
      ? [["", source]]
      : typeof source?._type === "string" && source._type.startsWith("composite")
        ? Object.entries(source)
        : [];
  // `brokenParts` names what is no interaction, and a value that is no list. Here they are nothing.
  for (const interaction of Array.isArray(interactions) ? interactions : [])
    if (interaction?._type === "allof" && Array.isArray(interaction.keys))
      // `Array.from` gives a hole of the list too, and `map` skips it.
      parts.push(...Array.from(interaction.keys, (key): [string, unknown] => ["AllOf", key]));
  return parts.flatMap(([part, key]) => {
    const fix = typeof key === "string" ? fixFor(key) : undefined;
    if (fix === undefined) return [];
    const expected = `a key code for the action ${JSON.stringify(action.name)}: write ${fix}`;
    return [{ expected, received: `${JSON.stringify(key)}${part && ` for ${part}`}` }];
  });
}
