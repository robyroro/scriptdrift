export { run } from "./cli.js";
export { loadConfig } from "./config.js";
export { matchesAny, matchesGlob, normalizeRelative } from "./glob.js";
export { extractShellBlocks, parseShellLine } from "./markdown.js";
export { formatJson, formatSarif, formatText } from "./report.js";
export { scanProject } from "./scanner.js";
export { VERSION } from "./version.js";
export type {
  DocumentedCommand,
  Finding,
  FindingKind,
  MissingDirectoryFinding,
  MissingManifestFinding,
  MissingScriptFinding,
  PackageManager,
  ScanOptions,
  ScanResult,
  ScriptdriftConfig,
  SourceLocation,
  WrongManagerFinding,
} from "./types.js";
