function normalize(value: string): string {
  return value.replaceAll("\\", "/").replace(/^\.\//u, "");
}

export function globToRegExp(pattern: string): RegExp {
  const source = normalize(pattern);
  let expression = "^";

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    const next = source[index + 1];
    const afterNext = source[index + 2];

    if (character === "*" && next === "*" && afterNext === "/") {
      expression += "(?:.*/)?";
      index += 2;
    } else if (character === "*" && next === "*") {
      expression += ".*";
      index += 1;
    } else if (character === "*") {
      expression += "[^/]*";
    } else if (character === "?") {
      expression += "[^/]";
    } else if (character && /[|\\{}()[\]^$+?.]/u.test(character)) {
      expression += `\\${character}`;
    } else {
      expression += character ?? "";
    }
  }

  return new RegExp(`${expression}$`, "u");
}

export function matchesAny(value: string, patterns: string[]): boolean {
  const normalized = normalize(value);
  return patterns.some((pattern) => globToRegExp(pattern).test(normalized));
}

export function normalizeRelative(value: string): string {
  return normalize(value);
}
