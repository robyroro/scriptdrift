import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { matchesAny, normalizeRelative } from "./glob.js";
import { extractShellBlocks, parseShellLine } from "./markdown.js";
import type {
  Finding,
  FindingKind,
  PackageManager,
  ScanOptions,
  ScanResult,
} from "./types.js";

const DEFAULT_EXCLUDED_DIRECTORIES = new Set([
  ".git",
  ".next",
  ".nuxt",
  ".output",
  ".turbo",
  "build",
  "coverage",
  "dist",
  "node_modules",
  "vendor",
]);

interface Manifest {
  file: string;
  scripts: Set<string>;
  packageManager: PackageManager | null;
}

function insideRoot(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

async function isDirectory(candidate: string): Promise<boolean> {
  try {
    return (await stat(candidate)).isDirectory();
  } catch {
    return false;
  }
}

async function fileExists(candidate: string): Promise<boolean> {
  try {
    return (await stat(candidate)).isFile();
  } catch {
    return false;
  }
}

function parsePackageManager(value: unknown): PackageManager | null {
  if (typeof value !== "string") return null;
  const name = value.split("@")[0];
  return name === "npm" || name === "pnpm" || name === "yarn" || name === "bun" ? name : null;
}

async function loadManifest(file: string): Promise<Manifest> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(`Package manifest at ${file} is not valid JSON.`);
    }
    throw error;
  }

  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`Package manifest at ${file} must contain a JSON object.`);
  }
  const record = parsed as Record<string, unknown>;
  const scriptsValue = record.scripts;
  const scripts =
    scriptsValue !== null && typeof scriptsValue === "object" && !Array.isArray(scriptsValue)
      ? new Set(Object.keys(scriptsValue))
      : new Set<string>();
  return {
    file,
    scripts,
    packageManager: parsePackageManager(record.packageManager),
  };
}

async function detectRootManager(root: string, configured: PackageManager | null): Promise<PackageManager | null> {
  if (configured) return configured;

  const rootManifest = path.join(root, "package.json");
  if (await fileExists(rootManifest)) {
    const manager = (await loadManifest(rootManifest)).packageManager;
    if (manager) return manager;
  }

  const lockfiles: Array<[PackageManager, string[]]> = [
    ["npm", ["package-lock.json", "npm-shrinkwrap.json"]],
    ["pnpm", ["pnpm-lock.yaml"]],
    ["yarn", ["yarn.lock"]],
    ["bun", ["bun.lock", "bun.lockb"]],
  ];
  const detected: PackageManager[] = [];
  for (const [manager, names] of lockfiles) {
    if (await Promise.all(names.map((name) => fileExists(path.join(root, name)))).then((values) => values.some(Boolean))) {
      detected.push(manager);
    }
  }
  return detected.length === 1 ? detected[0] ?? null : null;
}

async function markdownFiles(options: ScanOptions): Promise<string[]> {
  const files: string[] = [];

  async function visit(directory: string): Promise<void> {
    const entries = await readdir(directory, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      const absolute = path.join(directory, entry.name);
      const relative = normalizeRelative(path.relative(options.root, absolute));
      if (entry.isDirectory()) {
        if (
          DEFAULT_EXCLUDED_DIRECTORIES.has(entry.name) ||
          matchesAny(relative, options.exclude) ||
          matchesAny(`${relative}/`, options.exclude)
        ) {
          continue;
        }
        await visit(absolute);
      } else if (
        entry.isFile() &&
        path.extname(entry.name).toLowerCase() === ".md" &&
        matchesAny(relative, options.include) &&
        !matchesAny(relative, options.exclude)
      ) {
        files.push(absolute);
      }
    }
  }

  await visit(options.root);
  return files;
}

function relativeFrom(root: string, candidate: string): string {
  const relative = normalizeRelative(path.relative(root, candidate));
  return relative || ".";
}

function ignoredScript(script: string, patterns: string[]): boolean {
  return matchesAny(script, patterns);
}

export async function scanProject(options: ScanOptions): Promise<ScanResult> {
  const expectedManager = await detectRootManager(options.root, options.packageManager);
  const files = await markdownFiles(options);
  const findings: Finding[] = [];
  const manifestCache = new Map<string, Manifest | null>();
  let shellBlocksScanned = 0;
  let commandsScanned = 0;
  let ignoredCommands = 0;

  const nearestManifest = async (directory: string): Promise<Manifest | null> => {
    let current = directory;
    while (insideRoot(options.root, current)) {
      const manifestPath = path.join(current, "package.json");
      if (!manifestCache.has(manifestPath)) {
        manifestCache.set(
          manifestPath,
          (await fileExists(manifestPath)) ? await loadManifest(manifestPath) : null,
        );
      }
      const manifest = manifestCache.get(manifestPath) ?? null;
      if (manifest) return manifest;
      if (current === options.root) break;
      current = path.dirname(current);
    }
    return null;
  };

  for (const absolute of files) {
    const relativeFile = normalizeRelative(path.relative(options.root, absolute));
    const blocks = extractShellBlocks(
      await readFile(absolute, "utf8"),
      relativeFile,
      options.shellLanguages,
    );
    shellBlocksScanned += blocks.length;

    for (const block of blocks) {
      let currentDirectory = options.root;
      for (const shellLine of block.lines) {
        for (const action of parseShellLine(shellLine.text, relativeFile, shellLine.line)) {
          if (action.kind === "directory") {
            if (/^(?:~|\$|%|\$\{)/u.test(action.target)) continue;
            const candidate = path.resolve(currentDirectory, action.target);
            if (!insideRoot(options.root, candidate) || !(await isDirectory(candidate))) {
              findings.push({
                kind: "missing-directory",
                directory: action.target,
                file: action.file,
                line: action.line,
                column: action.column,
                message: `Directory ${action.target} does not exist inside the project.`,
              });
            } else {
              currentDirectory = candidate;
            }
            continue;
          }

          commandsScanned += 1;
          if (ignoredScript(action.script, options.ignoreScripts)) {
            ignoredCommands += 1;
            continue;
          }
          if (expectedManager && action.manager !== expectedManager) {
            findings.push({
              kind: "wrong-manager",
              actual: action.manager,
              expected: expectedManager,
              file: action.file,
              line: action.line,
              column: action.column,
              message: `Documented command uses ${action.manager}; this project uses ${expectedManager}.`,
            });
          }

          const manifest = await nearestManifest(currentDirectory);
          if (!manifest) {
            const directory = relativeFrom(options.root, currentDirectory);
            findings.push({
              kind: "missing-manifest",
              directory,
              file: action.file,
              line: action.line,
              column: action.column,
              message: `No package.json applies to commands run from ${directory}.`,
            });
          } else if (!manifest.scripts.has(action.script)) {
            findings.push({
              kind: "missing-script",
              script: action.script,
              manifest: relativeFrom(options.root, manifest.file),
              file: action.file,
              line: action.line,
              column: action.column,
              message: `Script ${action.script} is not defined in ${relativeFrom(options.root, manifest.file)}.`,
            });
          }
        }
      }
    }
  }

  findings.sort(
    (a, b) =>
      a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column || a.kind.localeCompare(b.kind),
  );
  const presentKinds = [...new Set(findings.map((finding) => finding.kind))] as FindingKind[];
  const failedFindings = presentKinds.filter((kind) => options.failOn.includes(kind));

  return {
    root: options.root,
    expectedManager,
    documentsScanned: files.length,
    shellBlocksScanned,
    commandsScanned,
    ignoredCommands,
    findings,
    failedFindings,
    ok: failedFindings.length === 0,
  };
}
