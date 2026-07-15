const MAX_PATTERN_LENGTH = 512;
const MAX_VALUE_LENGTH = 4096;
const PATTERN_CACHE_LIMIT = 128;

type Token =
  | { kind: "literal"; value: string }
  | { kind: "one" }
  | { kind: "star" }
  | { kind: "globstar" }
  | { kind: "globstar-directory" };

const patternCache = new Map<string, Token[]>();

function normalize(value: string): string {
  const normalized = value.replaceAll("\\", "/");
  return normalized.startsWith("./") ? normalized.slice(2) : normalized;
}

function tokenize(pattern: string): Token[] {
  const cached = patternCache.get(pattern);
  if (cached) {
    return cached;
  }

  const tokens: Token[] = [];
  for (let index = 0; index < pattern.length; index += 1) {
    const character = pattern[index];
    const next = pattern[index + 1];
    const afterNext = pattern[index + 2];

    if (character === "*" && next === "*" && afterNext === "/") {
      tokens.push({ kind: "globstar-directory" });
      index += 2;
    } else if (character === "*" && next === "*") {
      tokens.push({ kind: "globstar" });
      index += 1;
    } else if (character === "*") {
      tokens.push({ kind: "star" });
    } else if (character === "?") {
      tokens.push({ kind: "one" });
    } else if (character !== undefined) {
      tokens.push({ kind: "literal", value: character });
    }
  }

  if (patternCache.size >= PATTERN_CACHE_LIMIT) {
    const oldest = patternCache.keys().next().value as string | undefined;
    if (oldest !== undefined) {
      patternCache.delete(oldest);
    }
  }
  patternCache.set(pattern, tokens);
  return tokens;
}

export function matchesGlob(value: string, pattern: string): boolean {
  const normalizedValue = normalize(value);
  const normalizedPattern = normalize(pattern);

  if (normalizedPattern.length > MAX_PATTERN_LENGTH) {
    throw new RangeError(`Glob patterns cannot exceed ${MAX_PATTERN_LENGTH} characters.`);
  }
  if (normalizedValue.length > MAX_VALUE_LENGTH) {
    throw new RangeError(`Glob values cannot exceed ${MAX_VALUE_LENGTH} characters.`);
  }

  let previous = new Uint8Array(normalizedValue.length + 1);
  previous[0] = 1;

  for (const token of tokenize(normalizedPattern)) {
    const current = new Uint8Array(normalizedValue.length + 1);

    if (
      token.kind === "star" ||
      token.kind === "globstar" ||
      token.kind === "globstar-directory"
    ) {
      current[0] = previous[0] ?? 0;
    }

    let globstarCanStart = previous[0] === 1;
    for (let index = 1; index <= normalizedValue.length; index += 1) {
      const character = normalizedValue[index - 1];

      if (token.kind === "literal") {
        current[index] = Number(previous[index - 1] === 1 && character === token.value);
      } else if (token.kind === "one") {
        current[index] = Number(previous[index - 1] === 1 && character !== "/");
      } else if (token.kind === "star") {
        current[index] = Number(
          previous[index] === 1 || (character !== "/" && current[index - 1] === 1),
        );
      } else if (token.kind === "globstar") {
        current[index] = Number(previous[index] === 1 || current[index - 1] === 1);
      } else {
        current[index] = Number(
          previous[index] === 1 || (character === "/" && globstarCanStart),
        );
        globstarCanStart ||= previous[index] === 1;
      }
    }

    previous = current;
  }

  return previous[normalizedValue.length] === 1;
}

export function matchesAny(value: string, patterns: string[]): boolean {
  return patterns.some((pattern) => matchesGlob(value, pattern));
}

export function normalizeRelative(value: string): string {
  return normalize(value);
}
