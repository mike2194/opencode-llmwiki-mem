/**
 * Minimal JSON-with-comments stripper.
 *
 * Removes `// line comments`, `/* block comments *\/`, and trailing commas
 * before `}` or `]`. It respects string literals (including escaped quotes),
 * so comment-like sequences inside strings survive untouched. This is not a
 * full JSON5 parser; it just handles what a human-authored jsonc config file
 * usually contains.
 */

export function stripJsonComments(input: string): string {
  const length = input.length;
  let out = "";
  let i = 0;
  let inString = false;
  let stringQuote: '"' | "'" | null = null;
  let inLineComment = false;
  let inBlockComment = false;

  while (i < length) {
    const ch = input[i] ?? "";
    const next = i + 1 < length ? input[i + 1] : "";

    if (inLineComment) {
      if (ch === "\n") {
        inLineComment = false;
        out += ch;
      }
      i += 1;
      continue;
    }

    if (inBlockComment) {
      if (ch === "*" && next === "/") {
        inBlockComment = false;
        i += 2;
      } else {
        i += 1;
      }
      continue;
    }

    if (inString) {
      out += ch;
      if (ch === "\\" && i + 1 < length) {
        out += input[i + 1] ?? "";
        i += 2;
        continue;
      }
      if (ch === stringQuote) {
        inString = false;
        stringQuote = null;
      }
      i += 1;
      continue;
    }

    if (ch === '"' || ch === "'") {
      inString = true;
      stringQuote = ch as '"' | "'";
      out += ch;
      i += 1;
      continue;
    }

    if (ch === "/" && next === "/") {
      inLineComment = true;
      i += 2;
      continue;
    }
    if (ch === "/" && next === "*") {
      inBlockComment = true;
      i += 2;
      continue;
    }

    out += ch;
    i += 1;
  }

  // Strip trailing commas before } or ] (handle whitespace and newlines).
  return out.replace(/,(\s*[}\]])/g, "$1");
}
