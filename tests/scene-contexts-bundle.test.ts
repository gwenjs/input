// @vitest-environment node
/**
 * Ticket #27 Verification "Flags off": the scene flags as `gwen:features` defines them decide what an
 * app carries. With `sceneStack` and `sceneKeepAlive` off, no suspension code; with `scenes` off, no
 * ownership code either. The build bundles the built package (`dist/index.js`, made by `pretest`)
 * the way an app imports it.
 */
import { build } from "vite";
import { describe, expect, it } from "vitest";

const entry = decodeURIComponent(new URL("../dist/index.js", import.meta.url).pathname);

async function bundle(flags: {
  scenes: boolean;
  stack: boolean;
  keepAlive: boolean;
}): Promise<string> {
  const result = await build({
    configFile: false,
    logLevel: "silent",
    define: {
      __GWEN_SCENES__: String(flags.scenes),
      __GWEN_SCENE_STACK__: String(flags.stack),
      __GWEN_SCENE_KEEPALIVE__: String(flags.keepAlive),
      __GWEN_DEV__: "false",
    },
    build: {
      write: false,
      minify: true,
      lib: { entry, formats: ["es"], fileName: "app" },
      rollupOptions: { external: (id) => id.startsWith("@gwenjs/") },
    },
  });
  const outputs = Array.isArray(result) ? result : [result];
  let code = "";
  for (const out of outputs) {
    if (!("output" in out)) continue;
    for (const file of out.output) if (file.type === "chunk") code += file.code;
  }
  return code;
}

/** Which of the ownership and suspension markers a bundle holds. */
const markers = (code: string): string[] =>
  [...new Set(code.match(/\b(?:_owners|_suspended|onStateChange)\b/g) ?? [])].sort();

describe("scene-owned contexts in a build", () => {
  it("Flags off: every scene flag on holds ownership and suspension", async () => {
    const code = await bundle({ scenes: true, stack: true, keepAlive: true });
    expect(markers(code)).toEqual(["_owners", "_suspended", "onStateChange"]);
  }, 60_000);

  it("Flags off: sceneStack and sceneKeepAlive off hold ownership and no suspension code", async () => {
    const code = await bundle({ scenes: true, stack: false, keepAlive: false });
    expect(markers(code)).toEqual(["_owners"]);
  }, 60_000);

  it("Flags off: scenes off holds no ownership code", async () => {
    const code = await bundle({ scenes: false, stack: false, keepAlive: false });
    expect({ input: code.includes("InputPlugin"), markers: markers(code) }).toEqual({
      input: true,
      markers: [],
    });
  }, 60_000);
});
