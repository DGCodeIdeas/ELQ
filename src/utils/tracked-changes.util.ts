export interface TrackedChangeUnit {
  id: string;
  original: string;
  proposed: string;
}

export function escapeTrackedHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function createTrackedChangeId(): string {
  return `tc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function buildTrackedChangeHtml(id: string, original: string, proposed: string): string {
  const safeId = escapeTrackedHtml(id);
  const safeOrig = escapeTrackedHtml(original);
  const safeProp = escapeTrackedHtml(proposed);
  return `<span class="eloqui-tc-unit" data-eloqui-tc-id="${safeId}" contenteditable="false"><del class="eloqui-tc-del">${safeOrig}</del><ins class="eloqui-tc-ins">${safeProp}</ins></span>`;
}

export function buildTrackedChangeElement(doc: Document, id: string, original: string, proposed: string): HTMLElement {
  const wrap = doc.createElement('span');
  wrap.className = 'eloqui-tc-unit';
  wrap.setAttribute('data-eloqui-tc-id', id);
  wrap.setAttribute('contenteditable', 'false');

  const del = doc.createElement('del');
  del.className = 'eloqui-tc-del';
  del.textContent = original;

  const ins = doc.createElement('ins');
  ins.className = 'eloqui-tc-ins';
  ins.textContent = proposed;

  wrap.appendChild(del);
  wrap.appendChild(ins);
  return wrap;
}

export function extractTrackedChanges(html: string): TrackedChangeUnit[] {
  if (!html || !html.includes('eloqui-tc-unit')) return [];
  if (typeof DOMParser === 'undefined') return [];
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html');
    const nodes = Array.from(doc.querySelectorAll('.eloqui-tc-unit[data-eloqui-tc-id]'));
    return nodes.map((el, idx) => ({
      id: el.getAttribute('data-eloqui-tc-id') || `tc_${idx}`,
      original: el.querySelector('.eloqui-tc-del')?.textContent || '',
      proposed: el.querySelector('.eloqui-tc-ins')?.textContent || ''
    }));
  } catch {
    return [];
  }
}

export function resolveSingleTrackedChangeInHtml(
  html: string,
  targetId: string,
  resolution: 'accept' | 'reject'
): string {
  if (!html || !html.includes('eloqui-tc-unit')) return html;
  if (typeof DOMParser === 'undefined') return html;
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div id="__tc_root">${html}</div>`, 'text/html');
    const root = doc.getElementById('__tc_root');
    if (!root) return html;

    const unit = root.querySelector(`.eloqui-tc-unit[data-eloqui-tc-id="${CSS.escape(targetId)}"]`);
    if (unit) {
      const replacementText =
        resolution === 'accept'
          ? (unit.querySelector('.eloqui-tc-ins')?.textContent ?? '')
          : (unit.querySelector('.eloqui-tc-del')?.textContent ?? '');
      unit.replaceWith(doc.createTextNode(replacementText));
    }
    return root.innerHTML;
  } catch {
    return html;
  }
}

export function stripTrackedChangeMarkup(html: string, resolution: 'accept' | 'reject' = 'reject'): string {
  if (!html) return html;
  let working = html;
  if (working.includes('eloqui-comment-ref')) {
    working = stripMarginCommentMarkup(working);
  }
  if (!working.includes('eloqui-tc-unit')) return working;
  if (typeof DOMParser === 'undefined') {
    return working.replace(
      /<span[^>]*class="[^"]*eloqui-tc-unit[^"]*"[^>]*><del[^>]*>([\s\S]*?)<\/del><ins[^>]*>([\s\S]*?)<\/ins><\/span>/gi,
      (_m, delText, insText) => (resolution === 'accept' ? insText : delText)
    );
  }
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div id="__tc_root">${working}</div>`, 'text/html');
    const root = doc.getElementById('__tc_root');
    if (!root) return working;

    const units = Array.from(root.querySelectorAll('.eloqui-tc-unit'));
    for (const unit of units) {
      const replacementText =
        resolution === 'accept'
          ? (unit.querySelector('.eloqui-tc-ins')?.textContent ?? '')
          : (unit.querySelector('.eloqui-tc-del')?.textContent ?? '');
      unit.replaceWith(doc.createTextNode(replacementText));
    }
    return root.innerHTML;
  } catch {
    return working;
  }
}

export function stripMarginCommentMarkup(html: string): string {
  if (!html || !html.includes('eloqui-comment-ref')) return html;
  if (typeof DOMParser === 'undefined') {
    return html.replace(/<span[^>]*class="[^"]*eloqui-comment-ref[^"]*"[^>]*>([\s\S]*?)<\/span>/gi, '$1');
  }
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div id="__cm_root">${html}</div>`, 'text/html');
    const root = doc.getElementById('__cm_root');
    if (!root) return html;

    const refs = Array.from(root.querySelectorAll('.eloqui-comment-ref'));
    for (const el of refs) {
      const frag = doc.createDocumentFragment();
      while (el.firstChild) {
        frag.appendChild(el.firstChild);
      }
      el.replaceWith(frag);
    }
    return root.innerHTML;
  } catch {
    return html;
  }
}

