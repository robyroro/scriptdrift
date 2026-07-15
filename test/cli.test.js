import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { run } from "../dist/index.js";

function outputBuffer() {
  let value = "";
  return {
    stream: { write(chunk) { value += String(chunk); return true; } },
    value: () => value,
  };
}

test("run emits JSON and returns zero for synchronized documentation", async (context) => {
  const root = await mkdtemp(path.join(tmpdir(), "scriptdrift-cli-clean-"));
  context.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, "package.json"), JSON.stringify({ scripts: { build: "tsc" } }));
  await writeFile(path.join(root, "package-lock.json"), "{}");
  await writeFile(path.join(root, "README.md"), "```sh\nnpm run build\n```\n");
  const stdout = outputBuffer();
  const stderr = outputBuffer();

  const code = await run(["--root", root, "--format", "json"], {
    stdout: stdout.stream,
    stderr: stderr.stream,
  });

  const report = JSON.parse(stdout.value());
  assert.equal(code, 0);
  assert.equal(stderr.value(), "");
  assert.equal(report.schemaVersion, 1);
  assert.equal(report.expectedManager, "npm");
  assert.deepEqual(report.findings, []);
});

test("run emits SARIF and returns one for documentation drift", async (context) => {
  const root = await mkdtemp(path.join(tmpdir(), "scriptdrift-cli-sarif-"));
  context.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, "package.json"), JSON.stringify({ scripts: {} }));
  await writeFile(path.join(root, "README.md"), "```sh\nnpm run missing\n```\n");
  const stdout = outputBuffer();

  const code = await run(["--root", root, "--format", "sarif"], {
    stdout: stdout.stream,
    stderr: outputBuffer().stream,
  });

  const sarif = JSON.parse(stdout.value());
  assert.equal(code, 1);
  assert.equal(sarif.version, "2.1.0");
  assert.equal(sarif.runs[0].tool.driver.name, "scriptdrift");
  assert.equal(sarif.runs[0].results[0].ruleId, "scriptdrift/missing-script");
  assert.equal(sarif.runs[0].results[0].locations[0].physicalLocation.artifactLocation.uri, "README.md");
});

test("run returns two for invalid configuration", async (context) => {
  const root = await mkdtemp(path.join(tmpdir(), "scriptdrift-cli-error-"));
  context.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, ".scriptdrift.json"), JSON.stringify({ unknown: true }));
  const stdout = outputBuffer();
  const stderr = outputBuffer();

  const code = await run(["--root", root], {
    stdout: stdout.stream,
    stderr: stderr.stream,
  });

  assert.equal(code, 2);
  assert.equal(stdout.value(), "");
  assert.match(stderr.value(), /Unknown configuration property/u);
});
