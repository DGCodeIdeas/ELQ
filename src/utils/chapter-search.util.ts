import { Chapter } from '../services/storage.service';

export interface ChapterSearchOptions {
  caseSensitive: boolean;
  wholeWord: boolean;
}

export interface ChapterSearchMatchSnippet {
  chapterId: string;
  chapterIndex: number;
  chapterTitle: string;
  matchIndexInChapter: number;
  before: string;
  match: string;
  after: string;
}

export interface ChapterSearchGroup {
  chapterId: string;
  chapterIndex: number;
  chapterTitle: string;
  matchCount: number;
  extraMatchCount: number;
  snippets: ChapterSearchMatchSnippet[];
}

export interface ChapterSearchSummary {
  totalMatches: number;
  matchedChapterCount: number;
  groups: ChapterSearchGroup[];
}

const SKIP_SELECTOR = 'pre, code, .eloqui-math-block, .eloqui-math-inline, .eloqui-diagram-block';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildSearchRegex(
  query: string,
  options: ChapterSearchOptions,
  global = true
): RegExp | null {
  if (!query) return null;
  const escaped = escapeRegex(query);
  let pattern = escaped;
  if (options.wholeWord) {
    const startWord = /^[A-Za-z0-9_]/.test(query);
    const endWord = /[A-Za-z0-9_]$/.test(query);
    const left = startWord ? '(?<![A-Za-z0-9_])' : '';
    const right = endWord ? '(?![A-Za-z0-9_])' : '';
    pattern = `${left}${escaped}${right}`;
  }
  const flags = `${global ? 'g' : ''}${options.caseSensitive ? '' : 'i'}`;
  try {
    return new RegExp(pattern, flags);
  } catch {
    // Fallback for engines without lookbehind support
    const fallbackPattern = options.wholeWord ? `\\b${escaped}\\b` : escaped;
    return new RegExp(fallbackPattern, flags);
  }
}

function getSearchableTextNodes(root: Node, doc: Document): Text[] {
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  let current: Node | null;
  while ((current = walker.nextNode())) {
    const parent = current.parentElement;
    if (parent?.closest(SKIP_SELECTOR)) continue;
    nodes.push(current as Text);
  }
  return nodes;
}

function buildSnippet(text: string, start: number, length: number, radius = 42): {
  before: string;
  match: string;
  after: string;
} {
  const rawBefore = text.slice(Math.max(0, start - radius), start).replace(/\s+/g, ' ');
  const rawAfter = text.slice(start + length, start + length + radius).replace(/\s+/g, ' ');
  const before = (start > radius ? '…' : '') + rawBefore.replace(/^\s+/, '');
  const after = rawAfter.replace(/\s+$/, '') + (start + length + radius < text.length ? '…' : '');
  return {
    before,
    match: text.slice(start, start + length),
    after
  };
}

export function searchAcrossChapters(
  chapters: Chapter[],
  query: string,
  options: ChapterSearchOptions,
  maxSnippetsPerChapter = 8
): ChapterSearchSummary {
  const baseRegex = buildSearchRegex(query, options, true);
  if (!baseRegex || chapters.length === 0 || typeof DOMParser === 'undefined') {
    return { totalMatches: 0, matchedChapterCount: 0, groups: [] };
  }

  let totalMatches = 0;
  const groups: ChapterSearchGroup[] = [];
  const parser = new DOMParser();

  chapters.forEach((chapter, chapterIndex) => {
    const html = chapter.content || '';
    if (!html) return;

    const parsed = parser.parseFromString(html, 'text/html');
    const nodes = getSearchableTextNodes(parsed.body, parsed);
    const snippets: ChapterSearchMatchSnippet[] = [];
    let matchCount = 0;

    for (const node of nodes) {
      const text = node.textContent || '';
      if (!text) continue;
      baseRegex.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = baseRegex.exec(text)) !== null) {
        if (match[0].length === 0) {
          baseRegex.lastIndex++;
          continue;
        }
        if (snippets.length < maxSnippetsPerChapter) {
          const piece = buildSnippet(text, match.index, match[0].length);
          snippets.push({
            chapterId: chapter.id,
            chapterIndex,
            chapterTitle: chapter.title || `Chapter ${chapterIndex + 1}`,
            matchIndexInChapter: matchCount,
            before: piece.before,
            match: piece.match,
            after: piece.after
          });
        }
        matchCount++;
      }
    }

    if (matchCount > 0) {
      totalMatches += matchCount;
      groups.push({
        chapterId: chapter.id,
        chapterIndex,
        chapterTitle: chapter.title || `Chapter ${chapterIndex + 1}`,
        matchCount,
        extraMatchCount: Math.max(0, matchCount - snippets.length),
        snippets
      });
    }
  });

  return {
    totalMatches,
    matchedChapterCount: groups.length,
    groups
  };
}

export function replaceTextNodesInHtml(
  html: string,
  query: string,
  replacement: string,
  options: ChapterSearchOptions,
  replaceFirstOnly = false
): { html: string; count: number } {
  const regex = buildSearchRegex(query, options, !replaceFirstOnly);
  if (!regex || !html || typeof DOMParser === 'undefined') {
    return { html, count: 0 };
  }

  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const nodes = getSearchableTextNodes(parsed.body, parsed);
  let totalCount = 0;

  for (const node of nodes) {
    const text = node.textContent || '';
    if (!text) continue;

    if (replaceFirstOnly) {
      regex.lastIndex = 0;
      const m = regex.exec(text);
      if (m && m[0].length > 0) {
        node.textContent = text.slice(0, m.index) + replacement + text.slice(m.index + m[0].length);
        totalCount = 1;
        break;
      }
    } else {
      regex.lastIndex = 0;
      let nodeCount = 0;
      const next = text.replace(regex, () => {
        nodeCount++;
        return replacement;
      });
      if (nodeCount > 0) {
        node.textContent = next;
        totalCount += nodeCount;
      }
    }
  }

  return {
    html: totalCount > 0 ? parsed.body.innerHTML : html,
    count: totalCount
  };
}
