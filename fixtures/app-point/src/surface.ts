import { RENDERER_CONTRACT_VERSION, type RendererService } from "@gwenjs/renderer-core";

/** A renderer with one canvas that fills its game, as renderer-canvas and renderer-three have. */
export function surface(): RendererService {
  const canvas = document.createElement("canvas");
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  return {
    name: "surface",
    contractVersion: RENDERER_CONTRACT_VERSION,
    kind: "surface",
    layers: { scene: { order: 0, coordinate: "world" } },
    getLayerElement: () => canvas,
    mount() {},
    unmount() {},
    resize(width, height, dpr) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    },
    renderViews() {},
  };
}
