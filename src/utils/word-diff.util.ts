export type WordDiffKind = 'same' | 'added' | 'removed';

export interface WordDiffToken {
  text: string;
  type: WordDiffKind;
}

function tokenizeWords(input: string): string[] {
  if (!input) return [];
  return input.match(/\s+|[^\s\w]+|\w+/g) || [input];
}

/**
 * Computes a safe, structured word-level diff using LCS over tokens.
 * Falls back to a simple changed-span summary for very long inputs so typing stays instant.
 */
export function computeWordDiff(original: string, revised: string): WordDiffToken[] {
  const a = tokenizeWords(original);
  const b = tokenizeWords(revised);

  if (a.length === 0 && b.length === 0) return [];
  if (a.length === 0) return [{ text: revised, type: 'added' }];
  if (b.length === 0) return [{ text: original, type: 'removed' }];
  if (original === revised) return [{ text: revised, type: 'same' }];

  // Guard against quadratic blowup on huge selections (> 320 tokens each)
  if (a.length * b.length > 90000) {
    let prefix = 0;
    while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++;
    let suffix = 0;
    while (
      suffix < a.length - prefix &&
      suffix < b.length - prefix &&
      a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
    ) {
      suffix++;
    }
    const tokens: WordDiffToken[] = [];
    if (prefix > 0) tokens.push({ text: a.slice(0, prefix).join(''), type: 'same' });
    const removed = a.slice(prefix, a.length - suffix).join('');
    const added = b.slice(prefix, b.length - suffix).join('');
    if (removed) tokens.push({ text: removed, type: 'removed' });
    if (added) tokens.push({ text: added, type: 'added' });
    if (suffix > 0) tokens.push({ text: a.slice(a.length - suffix).join(''), type: 'same' });
    return tokens;
  }

  const m = a.length;
  const n = b.length;
  const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const raw: WordDiffToken[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      raw.push({ text: a[i], type: 'same' });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      raw.push({ text: a[i], type: 'removed' });
      i++;
    } else {
      raw.push({ text: b[j], type: 'added' });
      j++;
    }
  }
  while (i < m) raw.push({ text: a[i++], type: 'removed' });
  while (j < n) raw.push({ text: b[j++], type: 'added' });

  // Merge adjacent tokens of the same type for clean rendering
  const merged: WordDiffToken[] = [];
  for (const tok of raw) {
    const prev = merged[merged.length - 1];
    if (prev && prev.type === tok.type) {
      prev.text += tok.text;
    } else {
      merged.push({ ...tok });
    }
  }
  return merged;
}

/**
 * Returns only the "revised" view tokens with changed spans marked as `added`
 * (matching the clean inline rewrite view where new/changed phrasing stands out).
 */
export function computeInlineChangedDiff(original: string, revised: string): WordDiffToken[] {
  return computeWordDiff(original, revised).filter(tok => tok.type !== 'removed');
}
