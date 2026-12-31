// What an error says of a value that it received. JavaScript can give anything: nothing here throws.

/** `typeof`, with `null` apart. */
export const typeName = (value: unknown): string => (value === null ? "null" : typeof value);

/** A number as `String()` gives it (`NaN`), a text in quotes, the type of what holds other values. */
export function plain(value: unknown): string {
  if (typeof value === "object" || typeof value === "function") return typeName(value);
  return typeof value === "string" ? JSON.stringify(value) : String(value);
}

/** The value as JSON, or its type: `JSON.stringify()` throws for a BigInt or a cycle. */
export function shown(value: unknown): string {
  try {
    return JSON.stringify(value) ?? typeof value;
  } catch {
    return typeName(value);
  }
}
