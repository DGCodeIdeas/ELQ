/**
 * Normalizes chapter title text for reliable comparison across curly quotes,
 * dashes, HTML whitespace, and optional trailing punctuation.
 */
export function normalizeChapterTitleText(value: string): string {
  return (value || '')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u2018\u2019\u201a\u201b]/g, "'")
    .replace(/[\u201c\u201d\u201e\u201f]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[:.\-–—]+$/g, '')
    .trim()
    .toLowerCase();
}

function isWhitespaceOrEmptyElement(node: ChildNode): boolean {
  if (node.nodeType === Node.TEXT_NODE) {
    return !(node.textContent || '').replace(/\u00a0/g, ' ').trim();
  }
  if (node.nodeType === Node.COMMENT_NODE) {
    return true;
  }
  if (node.nodeType === Node.ELEMENT_NODE) {
    const el = node as Element;
    const tag = el.tagName.toUpperCase();
    if (tag === 'BR') return true;
    const text = (el.textContent || '').replace(/\u00a0/g, ' ').trim();
    if (!text && !el.querySelector('img, svg, hr, video, audio, iframe, table')) {
      return true;
    }
  }
  return false;
}

function isPurelyBoldBlock(el: Element): boolean {
  const tag = el.tagName.toUpperCase();
  if (tag !== 'P' && tag !== 'DIV') return false;
  const fullText = normalizeChapterTitleText(el.textContent || '');
  if (!fullText) return false;
  const boldChild = el.querySelector('strong, b');
  if (!boldChild) return false;
  return normalizeChapterTitleText(boldChild.textContent || '') === fullText;
}

/**
 * Strips a leading heading block from chapter HTML if its text duplicates the
 * chapter's `title` metadata (which Eloqui renders separately in the Chapter Title
 * input and prepends cleanly during document exports).
 */
export function stripLeadingDuplicateChapterTitle(html: string, chapterTitle: string): string {
  if (!html || !chapterTitle) return html;

  const normalizedTitle = normalizeChapterTitleText(chapterTitle);
  if (!normalizedTitle) return html;

  if (typeof DOMParser === 'undefined') {
    const leadingHeadingRegex = /^\s*<(h[1-4])(?:\s[^>]*)?>([\s\S]*?)<\/\1>\s*/i;
    const match = leadingHeadingRegex.exec(html);
    if (match) {
      const innerPlain = match[2].replace(/<[^>]*>/g, '');
      if (normalizeChapterTitleText(innerPlain) === normalizedTitle) {
        const remainder = html.slice(match[0].length).trim();
        return remainder || '<p></p>';
      }
    }
    return html;
  }

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    const body = doc.body;
    if (!body) return html;

    let stripped = false;
    const maxPasses = 2;

    for (let pass = 0; pass < maxPasses; pass++) {
      let firstMeaningful: ChildNode | null = null;
      const leadingEmpties: ChildNode[] = [];

      for (let i = 0; i < body.childNodes.length; i++) {
        const child = body.childNodes[i];
        if (isWhitespaceOrEmptyElement(child)) {
          leadingEmpties.push(child);
          continue;
        }
        firstMeaningful = child;
        break;
      }

      if (!firstMeaningful || firstMeaningful.nodeType !== Node.ELEMENT_NODE) {
        break;
      }

      const el = firstMeaningful as Element;
      const tag = el.tagName.toUpperCase();
      let matchedRemoval = false;

      if (/^H[1-4]$/.test(tag) || isPurelyBoldBlock(el)) {
        const headingText = normalizeChapterTitleText(el.textContent || '');
        if (headingText && headingText === normalizedTitle) {
          leadingEmpties.forEach(n => n.parentNode?.removeChild(n));
          el.parentNode?.removeChild(el);
          matchedRemoval = true;
        }
      } else if (tag === 'DIV' && !el.classList.contains('ao3-preface-container')) {
        // Handle wrapper DIVs (e.g. calibre chapter wrapper <div class="calibre1"><h2>Chapter 1</h2>...</div>)
        const firstElChild = el.firstElementChild;
        if (firstElChild && (/^H[1-4]$/.test(firstElChild.tagName.toUpperCase()) || isPurelyBoldBlock(firstElChild))) {
          const headingText = normalizeChapterTitleText(firstElChild.textContent || '');
          if (headingText && headingText === normalizedTitle) {
            firstElChild.parentNode?.removeChild(firstElChild);
            if (!(el.textContent || '').replace(/\u00a0/g, ' ').trim() && !el.querySelector('img, hr, table')) {
              el.parentNode?.removeChild(el);
            }
            leadingEmpties.forEach(n => n.parentNode?.removeChild(n));
            matchedRemoval = true;
          }
        }
      }

      if (!matchedRemoval) {
        break;
      }
      stripped = true;
    }

    if (!stripped) {
      return html;
    }

    const cleaned = body.innerHTML.trim();
    return cleaned || '<p></p>';
  } catch {
    return html;
  }
}
