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

  const powershellPromptEnd =
    text.startsWith("PS") && /\s/u.test(text[2] ?? "") ? text.indexOf(">", 3) : -1;
  if (powershellPromptEnd >= 0) {
    let commandStart = powershellPromptEnd + 1;
    while (/\s/u.test(text[commandStart] ?? "")) {
      commandStart += 1;
    }
    offset += commandStart;
    text = text.slice(commandStart);
  } else if (text.startsWith("$ ") || text.startsWith("> ")) {
    offset += 2;
    text = text.slice(2);
  }

  return { text, offset };
}

function shellSegments(line: string): Array<{ text: string; offset: number }> {
  const segments: Array<{ text: string; offset: number }> = [];
  let start = 0;
  let quote: "'" | '"' | null = null;
  let escaped = false;

  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (character === "\\" && quote !== "'") {
      escaped = true;
      continue;
    }
    if (quote !== null) {
      if (character === quote) {
        quote = null;
      }
      continue;
    }
    if (character === "'" || character === '"') {
      quote = character;
      continue;
    }

    const separatorLength = character === ";" ? 1 : character === "&" && line[index + 1] === "&" ? 2 : 0;
    if (separatorLength > 0) {
      segments.push({ text: line.slice(start, index), offset: start });
      index += separatorLength - 1;
      start = index + 1;
    }
  }
  segments.push({ text: line.slice(start), offset: start });
  return segments;
}

function whitespaceEnd(value: string, start: number): number {
  let index = start;
  while (/\s/u.test(value[index] ?? "")) {
    index += 1;
  }
  return index;
}

function wordEnd(value: string, start: number): number {
  let index = start;
  while (index < value.length && !/\s/u.test(value[index] ?? "")) {
    index += 1;
  }
  return index;
}

function directoryCommand(text: string): { target: string; index: number } | null {
  const commandEnd = wordEnd(text, 0);
  const command = text.slice(0, commandEnd).toLowerCase();
  if (command !== "cd" && command !== "set-location") {
    return null;
  }

  let cursor = whitespaceEnd(text, commandEnd);
  if (command === "set-location") {
    const optionEnd = wordEnd(text, cursor);
    if (text.slice(cursor, optionEnd).toLowerCase() === "-path") {
      cursor = whitespaceEnd(text, optionEnd);
    }
  }
  if (cursor >= text.length) {
    return null;
  }

  const quote = text[cursor];
  if (quote === '"' || quote === "'") {
    const targetStart = cursor + 1;
    const targetEnd = text.indexOf(quote, targetStart);
    return targetEnd < 0
      ? null
      : { target: text.slice(targetStart, targetEnd), index: targetStart };
  }

  const targetEnd = wordEnd(text, cursor);
  return { target: text.slice(cursor, targetEnd), index: cursor };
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
    const directory = directoryCommand(text);
    if (directory?.target) {
      actions.push({
        kind: "directory",
        target: directory.target,
        file,
        line,
        column: offset + directory.index + 1,
        raw,
      });
      continue;
    }
    actions.push(...commandActions(text, offset, file, line, raw));
  }

  return actions;
}
