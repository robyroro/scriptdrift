import assert from "node:assert/strict";
import test from "node:test";
import { extractShellBlocks, parseShellLine } from "../dist/index.js";

test("extractShellBlocks selects configured fences and preserves source lines", () => {
  const markdown = [
    "# Setup",
    "",
    "```js",
    "npm run ignored",
    "```",
    "",
    "```sh",
    "npm run build",
    "```",
    "",
    "~~~powershell",
    "npm test",
    "~~~",
  ].join("\n");

  const blocks = extractShellBlocks(markdown, "README.md", ["sh", "powershell"]);

  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].language, "sh");
  assert.deepEqual(blocks[0].lines, [{ text: "npm run build", line: 8 }]);
  assert.deepEqual(blocks[1].lines, [{ text: "npm test", line: 12 }]);
});

test("parseShellLine preserves action order across chained commands", () => {
  const actions = parseShellLine(
    "$ cd packages/api && pnpm run build && npm test",
    "README.md",
    20,
  );

  assert.deepEqual(
    actions.map((action) =>
      action.kind === "directory"
        ? { kind: action.kind, target: action.target }
        : { kind: action.kind, manager: action.manager, script: action.script },
    ),
    [
      { kind: "directory", target: "packages/api" },
      { kind: "script", manager: "pnpm", script: "build" },
      { kind: "script", manager: "npm", script: "test" },
    ],
  );
  assert.equal(actions.every((action) => action.line === 20), true);
});

test("parseShellLine ignores package-manager built-ins and comments", () => {
  assert.deepEqual(parseShellLine("# npm run not-real", "README.md", 1), []);
  assert.deepEqual(parseShellLine("pnpm install", "README.md", 2), []);
  assert.deepEqual(parseShellLine("yarn add react", "README.md", 3), []);
  assert.equal(parseShellLine("bun run test", "README.md", 4)[0].script, "test");
});
