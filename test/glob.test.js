import assert from "node:assert/strict";
import test from "node:test";
import { matchesAny } from "../dist/index.js";

test("glob matching handles root files, nested paths, and single-segment wildcards", () => {
  assert.equal(matchesAny("README.md", ["**/*.md"]), true);
  assert.equal(matchesAny("docs/setup/quickstart.md", ["**/*.md"]), true);
  assert.equal(matchesAny("docs/setup/quickstart.md", ["docs/*.md"]), false);
  assert.equal(matchesAny("docs/setup.md", ["docs/*.md"]), true);
  assert.equal(matchesAny("docs/setup.md", ["**/generated/**"]), false);
  assert.equal(matchesAny("docs/generated/setup.md", ["**/generated/**"]), true);
});
