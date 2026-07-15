import path from "node:path";
import { loadConfig } from "./config.js";
import { formatJson, formatSarif, formatText } from "./report.js";
import { scanProject } from "./scanner.js";
import type { FindingKind, PackageManager, ScanOptions } from "./types.js";
import { VERSION } from "./version.js";

const DEFAULT_INCLUDE = ["**/*.md"];
const DEFAULT_FAIL_ON: FindingKind[] = [
  "missing-script",
  "wrong-manager",
  "missing-directory",
  "missing-manifest",
];
const DEFAULT_SHELL_LANGUAGES = [
  "sh",
  "bash",
  "shell",
  "zsh",
  "console",
  "shell-session",
  "powershell",
  "ps1",
  "cmd",
];

const HELP = `scriptdrift ${VERSION}

Detect drift between package-manager commands in Markdown and package.json scripts.

Usage:
  scriptdrift [check] [options]

Options:
  -r, --root <directory>       Project root (default: current directory)
  -c, --config <path>          Configuration relative to root (default: .scriptdrift.json)
      --include <glob>         Markdown files to scan (repeatable)
      --exclude <glob>         Files or directories to skip (repeatable)
  -i, --ignore-script <glob>   Ignore matching script names (repeatable)
  -p, --package-manager <name> npm, pnpm, yarn, or bun
  -f, --format <format>        text, json, or sarif (default: text)
  -h, --help                   Show help
  -v, --version                Show version

Exit codes:
  0  No configured failures
  1  Documentation drift found
  2  Usage, configuration, or file error
`;

interface ParsedArguments {
  root: string;
  configPath?: string;
  include: string[];
  exclude: string[];
  ignoreScripts: string[];
  packageManager: PackageManager | null;
  format: "text" | "json" | "sarif";
  help: boolean;
  version: boolean;
}

function optionValue(args: string[], index: number, option: string): string {
  const value = args[index + 1];
  if (!value || value.startsWith("-")) {
    throw new Error(`Option ${option} requires a value.`);
  }
  return value;
}

function parseManager(value: string): PackageManager {
  if (value === "npm" || value === "pnpm" || value === "yarn" || value === "bun") {
    return value;
  }
  throw new Error('Option --package-manager must be "npm", "pnpm", "yarn", or "bun".');
}

function parseArguments(argv: string[], cwd: string): ParsedArguments {
  const parsed: ParsedArguments = {
    root: cwd,
    include: [],
    exclude: [],
    ignoreScripts: [],
    packageManager: null,
    format: "text",
    help: false,
    version: false,
  };
  const args = argv[0] === "check" ? argv.slice(1) : argv;

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "-h" || argument === "--help") {
      parsed.help = true;
    } else if (argument === "-v" || argument === "--version") {
      parsed.version = true;
    } else if (argument === "-r" || argument === "--root") {
      parsed.root = path.resolve(cwd, optionValue(args, index, argument));
      index += 1;
    } else if (argument === "-c" || argument === "--config") {
      parsed.configPath = optionValue(args, index, argument);
      index += 1;
    } else if (argument === "--include") {
      parsed.include.push(optionValue(args, index, argument));
      index += 1;
    } else if (argument === "--exclude") {
      parsed.exclude.push(optionValue(args, index, argument));
      index += 1;
    } else if (argument === "-i" || argument === "--ignore-script") {
      parsed.ignoreScripts.push(optionValue(args, index, argument));
      index += 1;
    } else if (argument === "-p" || argument === "--package-manager") {
      parsed.packageManager = parseManager(optionValue(args, index, argument));
      index += 1;
    } else if (argument === "-f" || argument === "--format") {
      const value = optionValue(args, index, argument);
      if (value !== "text" && value !== "json" && value !== "sarif") {
        throw new Error('Option --format must be "text", "json", or "sarif".');
      }
      parsed.format = value;
      index += 1;
    } else {
      throw new Error(`Unknown argument: ${argument ?? ""}`);
    }
  }
  return parsed;
}

export interface RunEnvironment {
  cwd?: string;
  stdout?: Pick<NodeJS.WriteStream, "write">;
  stderr?: Pick<NodeJS.WriteStream, "write">;
}

export async function run(argv: string[], environment: RunEnvironment = {}): Promise<number> {
  const cwd = path.resolve(environment.cwd ?? process.cwd());
  const stdout = environment.stdout ?? process.stdout;
  const stderr = environment.stderr ?? process.stderr;

  try {
    const args = parseArguments(argv, cwd);
    if (args.help) {
      stdout.write(HELP);
      return 0;
    }
    if (args.version) {
      stdout.write(`${VERSION}\n`);
      return 0;
    }

    const config = await loadConfig(args.root, args.configPath);
    const options: ScanOptions = {
      root: args.root,
      include: args.include.length > 0 ? args.include : config.include ?? DEFAULT_INCLUDE,
      exclude: [...(config.exclude ?? []), ...args.exclude],
      ignoreScripts: [...(config.ignoreScripts ?? []), ...args.ignoreScripts],
      packageManager: args.packageManager ?? config.packageManager ?? null,
      failOn: config.failOn ?? DEFAULT_FAIL_ON,
      shellLanguages: config.shellLanguages ?? DEFAULT_SHELL_LANGUAGES,
    };
    const result = await scanProject(options);
    const report =
      args.format === "json"
        ? formatJson(result)
        : args.format === "sarif"
          ? formatSarif(result)
          : formatText(result);
    stdout.write(report);
    return result.ok ? 0 : 1;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    stderr.write(`scriptdrift: ${message}\n`);
    return 2;
  }
}
