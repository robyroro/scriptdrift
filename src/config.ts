import { readFile } from "node:fs/promises";
import path from "node:path";
import type { FindingKind, PackageManager, ScriptdriftConfig } from "./types.js";

const FINDING_KINDS = new Set<FindingKind>([
  "missing-script",
  "wrong-manager",
  "missing-directory",
  "missing-manifest",
]);
const PACKAGE_MANAGERS = new Set<PackageManager>(["npm", "pnpm", "yarn", "bun"]);

function assertStringArray(value: unknown, key: string): asserts value is string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new Error(`Configuration property "${key}" must be an array of strings.`);
  }
}

export async function loadConfig(root: string, configPath?: string): Promise<ScriptdriftConfig> {
  const resolved = path.resolve(root, configPath ?? ".scriptdrift.json");
  let source: string;

  try {
    source = await readFile(resolved, "utf8");
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" && configPath === undefined) {
      return {};
    }
    throw new Error(`Could not read configuration at ${resolved}.`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch {
    throw new Error(`Configuration at ${resolved} is not valid JSON.`);
  }

  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Configuration must be a JSON object.");
  }

  const config = parsed as Record<string, unknown>;
  const knownKeys = new Set([
    "include",
    "exclude",
    "ignoreScripts",
    "packageManager",
    "failOn",
    "shellLanguages",
  ]);
  const unknownKey = Object.keys(config).find((key) => !knownKeys.has(key));
  if (unknownKey) {
    throw new Error(`Unknown configuration property "${unknownKey}".`);
  }

  for (const key of ["include", "exclude", "ignoreScripts", "shellLanguages"] as const) {
    if (config[key] !== undefined) {
      assertStringArray(config[key], key);
    }
  }
  if (config.failOn !== undefined) {
    assertStringArray(config.failOn, "failOn");
    if (config.failOn.some((item) => !FINDING_KINDS.has(item as FindingKind))) {
      throw new Error(
        'Configuration property "failOn" accepts missing-script, wrong-manager, missing-directory, and missing-manifest.',
      );
    }
  }
  if (
    config.packageManager !== undefined &&
    (typeof config.packageManager !== "string" ||
      !PACKAGE_MANAGERS.has(config.packageManager as PackageManager))
  ) {
    throw new Error('Configuration property "packageManager" must be npm, pnpm, yarn, or bun.');
  }

  return config as ScriptdriftConfig;
}
