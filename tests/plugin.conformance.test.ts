import { describePluginConformance } from "@gwenjs/plugin-conformance/vitest";

describePluginConformance({
  packageName: "@gwenjs/input",
  factories: [{ export: "InputPlugin", options: { players: 4 }, invalidOptions: { players: 5 } }],
});
