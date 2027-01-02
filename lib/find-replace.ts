export const FIND_REPLACE_MAX_INPUT_CHARACTERS = 100_000;
export const FIND_REPLACE_MAX_PAIRS = 50;
export const FIND_REPLACE_MAX_REGEX_CHARACTERS = 200;
export const FIND_REPLACE_REGEX_TIMEOUT_MS = 2_000;

export type FindReplacePair = { find: string; replace: string };
export type FindReplaceOptions = {
  caseSensitive?: boolean;
  wholeWord?: boolean;
  regex?: boolean;
};
export type FindReplaceMatch = { pairIndex: number; start: number; end: number; text: string };

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function pairPattern(pair: FindReplacePair, options: FindReplaceOptions): string {
  const source = options.regex ? pair.find : escapeRegExp(pair.find);
  return options.wholeWord
    ? `(?<![\\p{L}\\p{N}_])${source}(?![\\p{L}\\p{N}_])`
    : source;
}

function flags(options: FindReplaceOptions): string {
  return options.caseSensitive ? 'gu' : 'giu';
}

export function validateFindReplaceInput(
  value: string,
  pairs: FindReplacePair[],
  options: FindReplaceOptions = {},
): void {
  if (Array.from(value).length > FIND_REPLACE_MAX_INPUT_CHARACTERS) {
    throw new Error(`Find & Replace input is limited to ${FIND_REPLACE_MAX_INPUT_CHARACTERS.toLocaleString('en-US')} characters.`);
  }
  if (!Array.isArray(pairs) || pairs.length > FIND_REPLACE_MAX_PAIRS) {
    throw new Error(`Use no more than ${FIND_REPLACE_MAX_PAIRS} find/replace pairs.`);
  }
  for (const pair of pairs) {
    if (!pair || typeof pair.find !== 'string' || typeof pair.replace !== 'string' || !pair.find) {
      throw new Error('Every pair needs a non-empty find value and a replacement string.');
    }
    if (options.regex && Array.from(pair.find).length > FIND_REPLACE_MAX_REGEX_CHARACTERS) {
      throw new Error(`Regular expressions are limited to ${FIND_REPLACE_MAX_REGEX_CHARACTERS} characters.`);
    }
    try {
      new RegExp(pairPattern(pair, options), flags(options));
    } catch {
      throw new Error('One of the find patterns is not a valid regular expression.');
    }
  }
}

function matchesForPair(value: string, pair: FindReplacePair, pairIndex: number, options: FindReplaceOptions): FindReplaceMatch[] {
  const expression = new RegExp(pairPattern(pair, options), flags(options));
  const matches: FindReplaceMatch[] = [];
  let match: RegExpExecArray | null;
  while ((match = expression.exec(value)) !== null) {
    if (match[0].length === 0) {
      expression.lastIndex += 1;
      continue;
    }
    matches.push({ pairIndex, start: match.index, end: match.index + match[0].length, text: match[0] });
    if (matches.length > FIND_REPLACE_MAX_INPUT_CHARACTERS) throw new Error('Too many matches to preview safely.');
  }
  return matches;
}

/** Ranges are based on the original text and are intended for live highlighting. */
export function findReplaceMatches(value: string, pairs: FindReplacePair[], options: FindReplaceOptions = {}): FindReplaceMatch[] {
  validateFindReplaceInput(value, pairs, options);
  return pairs.flatMap((pair, index) => matchesForPair(value, pair, index, options))
    .sort((a, b) => a.start - b.start || a.end - b.end);
}

export function applyFindReplace(
  value: string,
  pairs: FindReplacePair[],
  options: FindReplaceOptions = {},
): { text: string; count: number } {
  validateFindReplaceInput(value, pairs, options);
  let result = value;
  let count = 0;
  for (const pair of pairs) {
    const expression = new RegExp(pairPattern(pair, options), flags(options));
    let pairCount = 0;
    // Count with a separate expression so JavaScript's native replacement
    // string semantics ($1, $&, $`) are preserved for regex mode.
    const counter = new RegExp(expression.source, expression.flags);
    let match: RegExpExecArray | null;
    while ((match = counter.exec(result)) !== null) {
      pairCount += 1;
      if (match[0].length === 0) counter.lastIndex += 1;
      if (pairCount > FIND_REPLACE_MAX_INPUT_CHARACTERS) throw new Error('Too many matches to apply safely.');
    }
    result = result.replace(expression, pair.replace);
    count += pairCount;
  }
  return { text: result, count };
}

export function caseConvert(value: string, mode: 'upper' | 'lower' | 'title'): string {
  if (mode === 'upper') return value.toLocaleUpperCase();
  if (mode === 'lower') return value.toLocaleLowerCase();
  return value.replace(/\p{L}[\p{L}\p{N}’']*/gu, (word) => word.charAt(0).toLocaleUpperCase() + word.slice(1).toLocaleLowerCase());
}

export function removeDuplicateLines(value: string): string {
  const seen = new Set<string>();
  return value.split(/\r?\n/).filter((line) => {
    if (seen.has(line)) return false;
    seen.add(line);
    return true;
  }).join('\n');
}

export function sortLines(value: string, direction: 'asc' | 'desc' = 'asc'): string {
  const lines = value.split(/\r?\n/).sort((a, b) => a.localeCompare(b));
  if (direction === 'desc') lines.reverse();
  return lines.join('\n');
}

export function trimWhitespace(value: string, removeEmptyLines = true): string {
  return value.split(/\r?\n/).map((line) => line.trim()).filter((line) => !removeEmptyLines || line.length > 0).join('\n');
}
