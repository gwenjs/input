// @vitest-environment node
/**
 * Ticket #26 Verification "Suite and bundle": an app built with no scene (`__GWEN_SCENES__` false,
 * as `gwen:features` defines it) carries no code of the scene lock. The build bundles the built
 * package (`dist/index.js`, made by `pretest`) the way an app imports it.
 */
import { build } from "vite";
import { describe, expect, it } from "vitest";

const entry = decodeURIComponent(new URL("../dist/index.js", import.meta.url).pathname);

async function bundle(scenes: boolean): Promise<string> {
  const result = await build({
    configFile: false,
    logLevel: "silent",
    define: { __GWEN_SCENES__: String(scenes), __GWEN_DEV__: "false" },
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

describe("lockHeldOnSceneChange in a build", () => {
  // `_locked` is in every build since #98: a context that opens locks what is held, scene or not.
  it("V7 an app with no scene holds no lockHeld, _rawLocked, _entered or scene:enter string", async () => {
    const code = await bundle(false);
    expect(code).toContain("InputPlugin");
    expect(code.match(/lockHeld|_rawLocked|_entered|scene:enter|scene:stack/g)).toBeNull();
  }, 60_000);

  it("#29 A7 an app with scenes holds the raw key lock; one with no scene does not", async () => {
    expect(await bundle(true)).toContain("_rawLocked");
    expect(await bundle(false)).not.toContain("_rawLocked");
  }, 60_000);

  it("V7 an app with scenes holds the lock", async () => {
    const code = await bundle(true);
    expect(code).toContain("lockHeldOnSceneChange");
    expect(code).toContain("scene:enter");
  }, 60_000);
});
