import type { PackageManager, SourceLocation } from "./types.js";

export interface ShellLine {
  text: string;
  line: number;
}

export interface ShellBlock {
  file: string;
  language: string;
  startLine: number;
  lines: ShellLine[];
}

export interface DirectoryAction extends SourceLocation {
  kind: "directory";
  target: string;
  raw: string;
}

export interface ScriptAction extends SourceLocation {
  kind: "script";
  manager: PackageManager;
  script: string;
  raw: string;
}

export type ShellAction = DirectoryAction | ScriptAction;

interface FenceState {
  character: "`" | "~";
  length: number;
  selected: boolean;
  block: ShellBlock | null;
}

const PNPM_BUILT_INS = new Set([
  "add",
  "audit",
  "config",
  "create",
  "deploy",
  "dlx",
  "exec",
  "fetch",
  "import",
  "init",
  "install",
  "link",
  "list",
  "outdated",
  "pack",
  "patch",
  "prune",
  "publish",
  "rebuild",
  "remove",
  "root",
  "setup",
  "store",
  "unlink",
  "update",
  "view",
  "why",
]);

const YARN_BUILT_INS = new Set([
  "add",
  "audit",
  "cache",
  "config",
  "create",
  "dlx",
  "exec",
  "import",
  "info",
  "init",
  "install",
  "link",
  "npm",
  "pack",
  "patch",
  "plugin",
  "rebuild",
  "remove",
  "set",
  "unlink",
  "up",
  "upgrade",
  "why",
  "workspace",
  "workspaces",
]);

function closingFence(line: string, state: FenceState): boolean {
  const match = /^\s{0,3}(`{3,}|~{3,})\s*$/u.exec(line);
  return Boolean(
    match?.[1] && match[1][0] === state.character && match[1].length >= state.length,
  );
}

export function extractShellBlocks(
  content: string,
  file: string,
  shellLanguages: string[],
): ShellBlock[] {
  const languages = new Set(shellLanguages.map((language) => language.toLowerCase()));
  const blocks: ShellBlock[] = [];
  let state: FenceState | null = null;
  const lines = content.split(/\r?\n/u);

  for (const [index, line] of lines.entries()) {
    if (state === null) {
      const opening = /^\s{0,3}(`{3,}|~{3,})\s*([^\s`]*)?.*$/u.exec(line);
      const marker = opening?.[1];
      if (!marker) {
        continue;
      }
      const language = (opening[2] ?? "").toLowerCase();
      const selected = languages.has(language);
      state = {
        character: marker[0] as "`" | "~",
        length: marker.length,
        selected,
        block: selected
          ? {
              file,
              language,
              startLine: index + 2,
              lines: [],
            }
          : null,
      };
      continue;
    }

    if (closingFence(line, state)) {
      if (state.block) {
        blocks.push(state.block);
      }
      state = null;
      continue;
    }

    if (state.block) {
      state.block.lines.push({ text: line, line: index + 1 });
    }
  }

  if (state?.block) {
    blocks.push(state.block);
  }
  return blocks;
}

function stripPrompt(line: string): { text: string; offset: number } {
  const whitespace = line.length - line.trimStart().length;
  let text = line.slice(whitespace);
  let offset = whitespace;

  const powershellPrompt = /^PS\s+[^>]+>\s*/u.exec(text);
  if (powershellPrompt) {
    offset += powershellPrompt[0].length;
    text = text.slice(powershellPrompt[0].length);
  } else if (text.startsWith("$ ") || text.startsWith("> ")) {
    offset += 2;
    text = text.slice(2);
  }

  return { text, offset };
}

function shellSegments(line: string): Array<{ text: string; offset: number }> {
  const segments: Array<{ text: string; offset: number }> = [];
  const separators = /\s*(?:&&|;)\s*/gu;
  let start = 0;

  for (const match of line.matchAll(separators)) {
    if (match.index === undefined) continue;
    segments.push({ text: line.slice(start, match.index), offset: start });
    start = match.index + match[0].length;
  }
  segments.push({ text: line.slice(start), offset: start });
  return segments;
}

function commandActions(
  segment: string,
  segmentOffset: number,
  file: string,
  line: number,
  raw: string,
): ScriptAction[] {
  const actions: ScriptAction[] = [];

  const addMatches = (
    manager: PackageManager,
    expression: RegExp,
    ignored: Set<string> = new Set(),
  ): void => {
    for (const match of segment.matchAll(expression)) {
      const script = match[1];
      if (!script || match.index === undefined || ignored.has(script)) continue;
      const scriptIndex = match[0].lastIndexOf(script);
      actions.push({
        kind: "script",
        manager,
        script,
        file,
        line,
        column: segmentOffset + match.index + scriptIndex + 1,
        raw,
      });
    }
  };

  addMatches("npm", /\bnpm\s+(?:run|run-script)\s+([A-Za-z0-9:._-]+)/gu);
  addMatches("npm", /\bnpm\s+(test)\b/gu);
  addMatches("pnpm", /\bpnpm\s+(?:run\s+)?([A-Za-z0-9:._-]+)/gu, PNPM_BUILT_INS);
  addMatches("yarn", /\byarn\s+(?:run\s+)?([A-Za-z0-9:._-]+)/gu, YARN_BUILT_INS);
  addMatches("bun", /\bbun\s+run\s+([A-Za-z0-9:._-]+)/gu);

  return actions.sort((a, b) => a.column - b.column);
}

export function parseShellLine(raw: string, file: string, line: number): ShellAction[] {
  const prompted = stripPrompt(raw);
  if (prompted.text.trimStart().startsWith("#") || prompted.text.trim() === "") {
    return [];
  }

  const actions: ShellAction[] = [];
  for (const segment of shellSegments(prompted.text)) {
    const leading = segment.text.length - segment.text.trimStart().length;
    const text = segment.text.trim();
    if (!text) continue;
    const offset = prompted.offset + segment.offset + leading;
    const directory = /^(?:cd|Set-Location)(?:\s+-Path)?\s+(?:"([^"]+)"|'([^']+)'|([^\s]+))/iu.exec(
      text,
    );
    const target = directory?.[1] ?? directory?.[2] ?? directory?.[3];
    if (target && directory) {
      const targetIndex = directory[0].lastIndexOf(target);
      actions.push({
        kind: "directory",
        target,
        file,
        line,
        column: offset + targetIndex + 1,
        raw,
      });
      continue;
    }
    actions.push(...commandActions(text, offset, file, line, raw));
  }

  return actions;
}
