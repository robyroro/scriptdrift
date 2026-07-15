import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { scanProject } from "../dist/index.js";

const defaultOptions = (root) => ({
  root,
  include: ["**/*.md"],
  exclude: [],
  ignoreScripts: [],
  packageManager: null,
  failOn: ["missing-script", "wrong-manager", "missing-directory", "missing-manifest"],
  shellLanguages: ["sh", "bash", "powershell"],
});

test("scanProject follows documented directories and validates monorepo scripts", async (context) => {
  const root = await mkdtemp(path.join(tmpdir(), "scriptdrift-scan-"));
  context.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, "packages", "api"), { recursive: true });
  await writeFile(
    path.join(root, "package.json"),
    JSON.stringify({ packageManager: "pnpm@10.0.0", scripts: { build: "tsc", test: "node --test" } }),
  );
  await writeFile(
    path.join(root, "packages", "api", "package.json"),
    JSON.stringify({ scripts: { dev: "node server.js", test: "node --test" } }),
  );
  await writeFile(
    path.join(root, "README.md"),
    [
      "# Commands",
      "```sh",
      "pnpm run build",
      "pnpm run missing",
      "cd packages/api && npm run dev",
      "cd ../missing && pnpm run test",
      "```",
    ].join("\n"),
  );

  const result = await scanProject(defaultOptions(root));

  assert.equal(result.expectedManager, "pnpm");
  assert.equal(result.documentsScanned, 1);
  assert.equal(result.shellBlocksScanned, 1);
  assert.equal(result.commandsScanned, 4);
  assert.deepEqual(
    result.findings.map((finding) => finding.kind),
    ["missing-script", "wrong-manager", "missing-directory"],
  );
  assert.equal(result.findings[0].message, "Script missing is not defined in package.json.");
  assert.equal(result.ok, false);
});

test("scanProject uses a parent manifest and detects a manager from its lockfile", async (context) => {
  const root = await mkdtemp(path.join(tmpdir(), "scriptdrift-parent-"));
  context.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, "tools"));
  await writeFile(path.join(root, "package.json"), JSON.stringify({ scripts: { build: "tsc" } }));
  await writeFile(path.join(root, "yarn.lock"), "");
  await writeFile(
    path.join(root, "README.md"),
    "```sh\ncd tools && yarn run build\n```\n",
  );

  const result = await scanProject(defaultOptions(root));

  assert.equal(result.expectedManager, "yarn");
  assert.deepEqual(result.findings, []);
  assert.equal(result.ok, true);
});

test("scanProject ignores configured scripts and non-included documents", async (context) => {
  const root = await mkdtemp(path.join(tmpdir(), "scriptdrift-ignore-"));
  context.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, "notes"));
  await writeFile(path.join(root, "package.json"), JSON.stringify({ scripts: {} }));
  await writeFile(path.join(root, "README.md"), "```sh\nnpm run example:one\n```\n");
  await writeFile(path.join(root, "notes", "draft.md"), "```sh\nnpm run broken\n```\n");

  const result = await scanProject({
    ...defaultOptions(root),
    include: ["README.md"],
    ignoreScripts: ["example:*"]
  });

  assert.equal(result.documentsScanned, 1);
  assert.equal(result.commandsScanned, 1);
  assert.equal(result.ignoredCommands, 1);
  assert.deepEqual(result.findings, []);
});

test("scanProject reports commands without an applicable package manifest", async (context) => {
  const root = await mkdtemp(path.join(tmpdir(), "scriptdrift-manifest-"));
  context.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, "README.md"), "```sh\nnpm run build\n```\n");

  const result = await scanProject({ ...defaultOptions(root), packageManager: "npm" });

  assert.equal(result.findings.length, 1);
  assert.equal(result.findings[0].kind, "missing-manifest");
  assert.equal(result.findings[0].directory, ".");
});

test("scanProject disables manager checks when lockfile families are ambiguous", async (context) => {
  const root = await mkdtemp(path.join(tmpdir(), "scriptdrift-ambiguous-"));
  context.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, "package.json"), JSON.stringify({ scripts: { build: "tsc" } }));
  await writeFile(path.join(root, "package-lock.json"), "{}");
  await writeFile(path.join(root, "yarn.lock"), "");
  await writeFile(path.join(root, "README.md"), "```sh\nyarn run build\n```\n");

  const result = await scanProject(defaultOptions(root));

  assert.equal(result.expectedManager, null);
  assert.deepEqual(result.findings, []);
});
