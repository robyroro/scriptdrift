export type PackageManager = "npm" | "pnpm" | "yarn" | "bun";

export type FindingKind =
  | "missing-script"
  | "wrong-manager"
  | "missing-directory"
  | "missing-manifest";

export interface SourceLocation {
  file: string;
  line: number;
  column: number;
}

export interface DocumentedCommand extends SourceLocation {
  manager: PackageManager;
  script: string;
  cwd: string;
  raw: string;
}

interface BaseFinding extends SourceLocation {
  kind: FindingKind;
  message: string;
}

export interface MissingScriptFinding extends BaseFinding {
  kind: "missing-script";
  script: string;
  manifest: string;
}

export interface WrongManagerFinding extends BaseFinding {
  kind: "wrong-manager";
  actual: PackageManager;
  expected: PackageManager;
}

export interface MissingDirectoryFinding extends BaseFinding {
  kind: "missing-directory";
  directory: string;
}

export interface MissingManifestFinding extends BaseFinding {
  kind: "missing-manifest";
  directory: string;
}

export type Finding =
  | MissingScriptFinding
  | WrongManagerFinding
  | MissingDirectoryFinding
  | MissingManifestFinding;

export interface ScriptdriftConfig {
  include?: string[];
  exclude?: string[];
  ignoreScripts?: string[];
  packageManager?: PackageManager;
  failOn?: FindingKind[];
  shellLanguages?: string[];
}

export interface ScanOptions {
  root: string;
  include: string[];
  exclude: string[];
  ignoreScripts: string[];
  packageManager: PackageManager | null;
  failOn: FindingKind[];
  shellLanguages: string[];
}

export interface ScanResult {
  root: string;
  expectedManager: PackageManager | null;
  documentsScanned: number;
  shellBlocksScanned: number;
  commandsScanned: number;
  ignoredCommands: number;
  findings: Finding[];
  failedFindings: FindingKind[];
  ok: boolean;
}
