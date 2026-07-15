import assert from "node:assert/strict";
import test from "node:test";
import { matchesAny, matchesGlob } from "../dist/index.js";

test("glob matching handles root files, nested paths, and single-segment wildcards", () => {
  assert.equal(matchesAny("README.md", ["**/*.md"]), true);
  assert.equal(matchesAny("docs/setup/quickstart.md", ["**/*.md"]), true);
  assert.equal(matchesAny("docs/setup/quickstart.md", ["docs/*.md"]), false);
  assert.equal(matchesAny("docs/setup.md", ["docs/*.md"]), true);
  assert.equal(matchesAny("docs/setup.md", ["**/generated/**"]), false);
  assert.equal(matchesAny("docs/generated/setup.md", ["**/generated/**"]), true);
});

test("glob matching stays bounded for adversarial inputs", () => {
  const longestSupportedPath = `${"a/".repeat(2044)}file.md`;
  assert.equal(longestSupportedPath.length, 4095);
  assert.equal(matchesGlob(longestSupportedPath, "**/*.md"), true);
  assert.equal(matchesGlob("a".repeat(1000), "**a".repeat(100)), true);

  assert.throws(
    () => matchesGlob("README.md", "*".repeat(513)),
    /cannot exceed 512 characters/u,
  );
  assert.throws(
    () => matchesGlob("a".repeat(4097), "**"),
    /cannot exceed 4096 characters/u,
  );
});
