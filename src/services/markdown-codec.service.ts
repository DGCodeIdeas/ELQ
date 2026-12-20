import { Injectable } from '@angular/core';
import { marked } from 'marked';

export interface OutlineHeading {
  id: string;
  level: number;
  text: string;
  index: number;
}

const GREEK_MAP: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε',
  zeta: 'ζ', eta: 'η', theta: 'θ', iota: 'ι', kappa: 'κ', lambda: 'λ',
  mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ',
  upsilon: 'υ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π',
  Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω'
};

const SYMBOL_MAP: Record<string, string> = {
  sum: '∑', prod: '∏', int: '∫', iint: '∬', oint: '∮', infty: '∞',
  partial: '∂', nabla: '∇', pm: '±', mp: '∓', times: '×', div: '÷',
  cdot: '·', ast: '∗', star: '⋆', le: '≤', leq: '≤', ge: '≥', geq: '≥',
  ne: '≠', neq: '≠', approx: '≈', equiv: '≡', sim: '∼', propto: '∝',
  in: '∈', notin: '∉', subset: '⊂', subseteq: '⊆', supset: '⊃', cup: '∪',
  cap: '∩', forall: '∀', exists: '∃', empty: '∅', emptyset: '∅',
  rightarrow: '→', to: '→', leftarrow: '←', Rightarrow: '⇒', Leftarrow: '⇐',
  leftrightarrow: '↔', Leftrightarrow: '⇔', mapsto: '↦', ldots: '…', cdots: '⋯',
  degree: '°', angle: '∠', perp: '⊥', parallel: '∥', therefore: '∴', because: '∵'
};

@Injectable({
  providedIn: 'root'
})
export class MarkdownCodecService {
  constructor() {
    marked.setOptions({
      gfm: true,
      breaks: true
    });
  }

  /**
   * Convert GitHub Flavored Markdown (+ LaTeX math & Mermaid fences) to sanitized Eloqui HTML.
   */
  markdownToHtml(markdown: string): string {
    if (!markdown || !markdown.trim()) {
      return '<p></p>';
    }

    const normalized = markdown.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

    // Protect Mermaid fences, display math ($$...$$), and inline math ($...$) before marked runs
    const tokens: { key: string; html: string }[] = [];
    const reserve = (html: string): string => {
      const key = `ELOQUITOKEN${tokens.length}X`;
      tokens.push({ key, html });
      return key;
    };

    let work = normalized;

    // 1. Mermaid fenced code blocks
    work = work.replace(/```mermaid[ \t]*\n([\s\S]*?)```/gi, (_m, body: string) => {
      const src = body.trim();
      const rendered = this.renderMermaidSvg(src);
      return `\n\n${reserve(
        `<div class="eloqui-diagram-block" contenteditable="false" data-mermaid="${this.escapeAttr(src)}">` +
        `<span class="eloqui-diagram-label">Mermaid · tap to edit</span>${rendered}</div>`
      )}\n\n`;
    });

    // 2. Display math blocks ($$...$$)
    work = work.replace(/\$\$([\s\S]+?)\$\$/g, (_m, expr: string) => {
      const latex = expr.trim();
      return `\n\n${reserve(
        `<div class="eloqui-math-block" contenteditable="false" data-latex="${this.escapeAttr(latex)}">` +
        `${this.renderMathHtml(latex, true)}</div>`
      )}\n\n`;
    });

    // 3. Inline math ($...$) outside code spans
    const segments = work.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
    work = segments
      .map((seg, i) => {
        if (i % 2 === 1) return seg; // leave code intact
        return seg.replace(/(?<!\$)\$(?!\$|\s)([^$\n]+?)(?<!\s)\$(?!\$)/g, (_m, expr: string) => {
          const latex = expr.trim();
          return reserve(
            `<span class="eloqui-math-inline" contenteditable="false" data-latex="${this.escapeAttr(latex)}">` +
            `${this.renderMathHtml(latex, false)}</span>`
          );
        });
      })
      .join('');

    let parsed = '';
    try {
      parsed = marked.parse(work, { async: false }) as string;
    } catch {
      parsed = `<p>${this.escapeHtml(normalized).replace(/\n/g, '<br>')}</p>`;
    }

    // Restore protected tokens
    for (const t of tokens) {
      parsed = parsed.replace(new RegExp(`<p>\\s*${t.key}\\s*</p>`, 'g'), t.html);
      parsed = parsed.replace(new RegExp(t.key, 'g'), t.html);
    }

    return this.postProcessHtml(parsed);
  }

  /**
   * Post-process HTML: convert GFM checkboxes to Eloqui checklists, wrap tables for mobile scroll,
   * add code language labels & syntax highlighting, and strictly sanitize.
   */
  postProcessHtml(rawHtml: string): string {
    if (typeof DOMParser === 'undefined') {
      return rawHtml.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
    }

    const parser = new DOMParser();
    const doc = parser.parseFromString(rawHtml, 'text/html');

    // Remove unsafe tags
    const forbidden = ['script', 'style', 'iframe', 'object', 'embed', 'link', 'meta', 'form', 'textarea', 'select', 'button'];
    forbidden.forEach(tag => {
      doc.body.querySelectorAll(tag).forEach(el => el.remove());
    });

    // Convert marked GFM task lists to Eloqui interactive checklists
    doc.body.querySelectorAll('ul').forEach(ul => {
      const items = Array.from(ul.children).filter(c => c.tagName === 'LI');
      const hasCheckbox = items.some(li => li.querySelector('input[type="checkbox"]'));
      if (hasCheckbox) {
        ul.classList.add('eloqui-checklist');
        items.forEach(li => {
          const cb = li.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
          if (cb) {
            const checked = cb.hasAttribute('checked') || cb.checked;
            li.setAttribute('data-checked', checked ? 'true' : 'false');
            cb.remove();
            li.innerHTML = li.innerHTML.replace(/^\s+/, '');
          } else if (!li.hasAttribute('data-checked')) {
            li.setAttribute('data-checked', 'false');
          }
        });
      }
    });

    // Remove any remaining stray inputs
    doc.body.querySelectorAll('input').forEach(el => el.remove());

    // Style images
    doc.body.querySelectorAll('img').forEach(img => {
      img.classList.add('eloqui-md-img');
      img.setAttribute('loading', 'lazy');
      img.setAttribute('referrerpolicy', 'no-referrer');
      const src = img.getAttribute('src') || '';
      if (!this.isSafeUrl(src)) {
        img.removeAttribute('src');
      }
    });

    // Sanitize links
    doc.body.querySelectorAll('a').forEach(a => {
      const href = a.getAttribute('href') || '';
      if (!this.isSafeUrl(href)) {
        a.removeAttribute('href');
      } else {
        a.setAttribute('rel', 'noopener noreferrer');
        if (!a.getAttribute('target')) {
          a.setAttribute('target', '_blank');
        }
      }
    });

    // Enhance code fences with language attribute & lightweight highlighting
    doc.body.querySelectorAll('pre').forEach(pre => {
      const code = pre.querySelector('code');
      if (!code) return;
      const cls = code.className || '';
      const langMatch = /language-([a-z0-9_+-]+)/i.exec(cls);
      const lang = (pre.getAttribute('data-lang') || langMatch?.[1] || '').toLowerCase();
      if (lang) {
        pre.setAttribute('data-lang', lang);
      }
      const rawText = code.textContent || '';
      if (lang && lang !== 'text' && lang !== 'plain') {
        code.innerHTML = this.highlightCodeHtml(rawText, lang);
      }
    });

    // Wrap tables in horizontal touch-scroll wrapper
    doc.body.querySelectorAll('table').forEach(table => {
      const parent = table.parentElement;
      if (parent && parent.classList.contains('eloqui-table-scroll')) return;
      const wrap = doc.createElement('div');
      wrap.className = 'eloqui-table-scroll';
      table.parentNode?.insertBefore(wrap, table);
      wrap.appendChild(table);
    });

    // Strip dangerous event attributes while keeping Eloqui semantic data-* attributes
    const allowedData = new Set(['data-checked', 'data-latex', 'data-mermaid', 'data-lang', 'data-align']);
    doc.body.querySelectorAll('*').forEach(el => {
      if (el.tagName === 'SVG' || el.closest('svg')) return;
      const toRemove: string[] = [];
      for (let i = 0; i < el.attributes.length; i++) {
        const attr = el.attributes[i].name.toLowerCase();
        if (attr.startsWith('on')) {
          toRemove.push(el.attributes[i].name);
        } else if (attr.startsWith('data-') && !allowedData.has(attr)) {
          toRemove.push(el.attributes[i].name);
        }
      }
      toRemove.forEach(a => el.removeAttribute(a));
    });

    return doc.body.innerHTML.trim() || '<p></p>';
  }

  /**
   * Sanitize pasted HTML cleanly (strips Word/Google Docs inline style clutter & unsafe tags).
   */
  sanitizePastedHtml(rawHtml: string): string {
    if (typeof DOMParser === 'undefined') return '';
    try {
      const clean = rawHtml
        .replace(/<!--StartFragment-->/gi, '')
        .replace(/<!--EndFragment-->/gi, '');
      const doc = new DOMParser().parseFromString(clean, 'text/html');
      const forbidden = ['script', 'style', 'iframe', 'object', 'embed', 'link', 'meta', 'form', 'input', 'button', 'select', 'textarea'];
      forbidden.forEach(t => doc.body.querySelectorAll(t).forEach(el => el.remove()));

      doc.body.querySelectorAll('*').forEach(el => {
        const removeAttrs: string[] = [];
        for (let i = 0; i < el.attributes.length; i++) {
          const name = el.attributes[i].name.toLowerCase();
          if (
            name.startsWith('on') ||
            name.startsWith('mso-') ||
            name.startsWith('v:') ||
            name.startsWith('o:') ||
            name === 'style' ||
            name === 'id' ||
            (name === 'class' && el.getAttribute('class') !== 'eloqui-checklist') ||
            (name.startsWith('data-') && !['data-checked', 'data-latex', 'data-mermaid', 'data-lang'].includes(name))
          ) {
            removeAttrs.push(el.attributes[i].name);
          }
        }
        removeAttrs.forEach(a => el.removeAttribute(a));
      });

      return this.postProcessHtml(doc.body.innerHTML);
    } catch {
      return '';
    }
  }

  /**
   * Convert Eloqui HTML cleanly back into GitHub Flavored Markdown.
   */
  htmlToMarkdown(html: string): string {
    if (!html || !html.trim()) return '';
    if (typeof DOMParser === 'undefined') {
      return html.replace(/<[^>]+>/g, '').trim();
    }

    const doc = new DOMParser().parseFromString(html, 'text/html');
    const output = this.serializeChildren(doc.body, 0).trim();
    return output.replace(/\n{3,}/g, '\n\n');
  }

  private serializeChildren(parent: Node, listDepth: number): string {
    const parts: string[] = [];
    parent.childNodes.forEach(node => {
      parts.push(this.serializeNode(node, listDepth));
    });
    return parts.join('');
  }

  private serializeNode(node: Node, listDepth: number): string {
    if (node.nodeType === Node.TEXT_NODE) {
      return (node.textContent || '').replace(/\u00A0/g, ' ');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';

    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    // Special Eloqui blocks
    if (el.classList.contains('eloqui-diagram-block')) {
      const src = el.getAttribute('data-mermaid') || '';
      return `\n\n\`\`\`mermaid\n${src}\n\`\`\`\n\n`;
    }
    if (el.classList.contains('eloqui-math-block')) {
      const latex = el.getAttribute('data-latex') || '';
      return `\n\n$$\n${latex}\n$$\n\n`;
    }
    if (el.classList.contains('eloqui-math-inline')) {
      const latex = el.getAttribute('data-latex') || '';
      return `$${latex}$`;
    }
    if (el.classList.contains('eloqui-table-scroll')) {
      return this.serializeChildren(el, listDepth);
    }

    switch (tag) {
      case 'h1': return `\n\n# ${this.serializeInline(el).trim()}\n\n`;
      case 'h2': return `\n\n## ${this.serializeInline(el).trim()}\n\n`;
      case 'h3': return `\n\n### ${this.serializeInline(el).trim()}\n\n`;
      case 'h4': return `\n\n#### ${this.serializeInline(el).trim()}\n\n`;
      case 'h5': return `\n\n##### ${this.serializeInline(el).trim()}\n\n`;
      case 'h6': return `\n\n###### ${this.serializeInline(el).trim()}\n\n`;
      case 'p': {
        const inner = this.serializeInline(el).trim();
        return inner ? `\n\n${inner}\n\n` : '\n\n';
      }
      case 'div': {
        const inner = this.serializeChildren(el, listDepth).trim();
        return inner ? `\n\n${inner}\n\n` : '';
      }
      case 'br': return '\n';
      case 'hr': return '\n\n---\n\n';
      case 'blockquote': {
        const raw = this.serializeChildren(el, listDepth).trim();
        const quoted = raw
          .split('\n')
          .map(line => (line.trim() ? `> ${line}` : '>'))
          .join('\n');
        return `\n\n${quoted}\n\n`;
      }
      case 'pre': {
        const codeEl = el.querySelector('code');
        const lang = el.getAttribute('data-lang') || /language-([a-z0-9_+-]+)/i.exec(codeEl?.className || '')?.[1] || '';
        const text = (codeEl ? codeEl.textContent : el.textContent) || '';
        return `\n\n\`\`\`${lang}\n${text.replace(/\n$/, '')}\n\`\`\`\n\n`;
      }
      case 'ul': {
        const isChecklist = el.classList.contains('eloqui-checklist');
        const indent = '  '.repeat(listDepth);
        const lines: string[] = [];
        Array.from(el.children).forEach(child => {
          if (child.tagName.toLowerCase() !== 'li') return;
          const li = child as HTMLElement;
          if (isChecklist) {
            const checked = li.getAttribute('data-checked') === 'true';
            lines.push(`${indent}- [${checked ? 'x' : ' '}] ${this.serializeListItem(li, listDepth + 1).trim()}`);
          } else {
            lines.push(`${indent}- ${this.serializeListItem(li, listDepth + 1).trim()}`);
          }
        });
        return listDepth === 0 ? `\n\n${lines.join('\n')}\n\n` : `\n${lines.join('\n')}`;
      }
      case 'ol': {
        const indent = '  '.repeat(listDepth);
        const lines: string[] = [];
        let num = 1;
        Array.from(el.children).forEach(child => {
          if (child.tagName.toLowerCase() !== 'li') return;
          lines.push(`${indent}${num}. ${this.serializeListItem(child as HTMLElement, listDepth + 1).trim()}`);
          num++;
        });
        return listDepth === 0 ? `\n\n${lines.join('\n')}\n\n` : `\n${lines.join('\n')}`;
      }
      case 'table':
        return `\n\n${this.serializeTable(el)}\n\n`;
      default:
        return this.serializeInline(el);
    }
  }

  private serializeListItem(li: HTMLElement, nextDepth: number): string {
    const parts: string[] = [];
    li.childNodes.forEach(child => {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const t = (child as HTMLElement).tagName.toLowerCase();
        if (t === 'ul' || t === 'ol') {
          parts.push(this.serializeNode(child, nextDepth));
          return;
        }
      }
      parts.push(this.serializeInlineNode(child));
    });
    return parts.join('');
  }

  private serializeInline(el: HTMLElement): string {
    const out: string[] = [];
    el.childNodes.forEach(child => out.push(this.serializeInlineNode(child)));
    return out.join('');
  }

  private serializeInlineNode(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) {
      return (node.textContent || '').replace(/\u00A0/g, ' ');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';

    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (el.classList.contains('eloqui-math-inline')) {
      return `$${el.getAttribute('data-latex') || ''}$`;
    }

    switch (tag) {
      case 'strong':
      case 'b': {
        const inner = this.serializeInline(el);
        return inner ? `**${inner}**` : '';
      }
      case 'em':
      case 'i': {
        const inner = this.serializeInline(el);
        return inner ? `*${inner}*` : '';
      }
      case 'del':
      case 's':
      case 'strike': {
        const inner = this.serializeInline(el);
        return inner ? `~~${inner}~~` : '';
      }
      case 'u': {
        const inner = this.serializeInline(el);
        return inner ? `<u>${inner}</u>` : '';
      }
      case 'code': {
        const text = el.textContent || '';
        return text ? `\`${text}\`` : '';
      }
      case 'a': {
        const href = el.getAttribute('href') || '';
        const inner = this.serializeInline(el) || href;
        return href ? `[${inner}](${href})` : inner;
      }
      case 'img': {
        const src = el.getAttribute('src') || '';
        const alt = el.getAttribute('alt') || '';
        return src ? `![${alt}](${src})` : '';
      }
      case 'br': return '\n';
      default:
        return this.serializeInline(el);
    }
  }

  private serializeTable(table: HTMLElement): string {
    const rows = Array.from(table.querySelectorAll('tr'));
    if (rows.length === 0) return '';

    const matrix = rows.map(row =>
      Array.from(row.querySelectorAll('th, td')).map(cell => ({
        text: this.serializeInline(cell as HTMLElement).replace(/\n+/g, ' ').replace(/\|/g, '\\|').trim(),
        align: (cell as HTMLElement).style.textAlign || (cell as HTMLElement).getAttribute('data-align') || 'left'
      }))
    );

    const colCount = Math.max(...matrix.map(r => r.length), 1);
    const padRow = (r: { text: string; align: string }[]) => {
      const cells = [...r];
      while (cells.length < colCount) cells.push({ text: '', align: 'left' });
      return cells;
    };

    const header = padRow(matrix[0]);
    const lines: string[] = [];
    lines.push(`| ${header.map(c => c.text || ' ').join(' | ')} |`);
    lines.push(
      `| ${header
        .map(c => {
          if (c.align === 'center') return ':---:';
          if (c.align === 'right') return '---:';
          return '---';
        })
        .join(' | ')} |`
    );

    for (let i = 1; i < matrix.length; i++) {
      const row = padRow(matrix[i]);
      lines.push(`| ${row.map(c => c.text || ' ').join(' | ')} |`);
    }
    return lines.join('\n');
  }

  /**
   * Detect whether pasted plain text contains clear Markdown syntax for smart auto-conversion.
   */
  looksLikeMarkdown(text: string): boolean {
    if (!text || text.length < 4) return false;
    const patterns = [
      /^#{1,6}\s+\S+/m,
      /^\s*[-*]\s+\[[ xX]\]\s+\S+/m,
      /```[\s\S]*```/m,
      /^\|.+\|\s*\n\|[-: |]+\|/m,
      /\*\*[^*\n]+\*\*/,
      /^\s*>\s+\S+/m,
      /!\[[^\]]*\]\([^)]+\)/,
      /\[[^\]]+\]\(https?:\/\/[^)]+\)/,
      /^\s*---\s*$/m,
      /\$\$[\s\S]+?\$\$/m
    ];
    let matches = 0;
    for (const p of patterns) {
      if (p.test(text)) matches++;
    }
    return matches >= 1;
  }

  /**
   * Extract H1-H6 outline headings cleanly from HTML or Markdown.
   */
  extractOutline(content: string, isMarkdown = false): OutlineHeading[] {
    if (!content || !content.trim()) return [];
    const headings: OutlineHeading[] = [];

    if (isMarkdown) {
      const lines = content.replace(/\r\n/g, '\n').split('\n');
      let inCode = false;
      lines.forEach((line, idx) => {
        if (/^```/.test(line.trim())) {
          inCode = !inCode;
          return;
        }
        if (inCode) return;
        const m = /^(#{1,6})\s+(.+)$/.exec(line.trim());
        if (m) {
          headings.push({
            id: `md-h-${idx}`,
            level: m[1].length,
            text: m[2].replace(/[*_`~]/g, '').trim(),
            index: headings.length
          });
        }
      });
      return headings;
    }

    if (typeof DOMParser === 'undefined') return [];
    const doc = new DOMParser().parseFromString(content, 'text/html');
    doc.body.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach((el, idx) => {
      const text = (el.textContent || '').trim();
      if (!text) return;
      headings.push({
        id: `wy-h-${idx}`,
        level: Number(el.tagName[1]) || 2,
        text,
        index: idx
      });
    });
    return headings;
  }

  /**
   * Zero-dependency lightweight LaTeX -> readable HTML math renderer with graceful fallback.
   */
  renderMathHtml(latex: string, display = false): string {
    if (!latex || !latex.trim()) {
      return '<span class="eloqui-math-empty">Empty equation</span>';
    }
    try {
      let s = this.escapeHtml(latex.trim());

      // Text / style commands
      s = s.replace(/\\text\{([^{}]+)\}/g, '<span style="font-style:normal;">$1</span>');
      s = s.replace(/\\mathbf\{([^{}]+)\}/g, '<strong>$1</strong>');
      s = s.replace(/\\mathit\{([^{}]+)\}/g, '<em>$1</em>');
      s = s.replace(/\\mathbb\{R\}/g, 'ℝ');
      s = s.replace(/\\mathbb\{N\}/g, 'ℕ');
      s = s.replace(/\\mathbb\{Z\}/g, 'ℤ');
      s = s.replace(/\\mathbb\{Q\}/g, 'ℚ');
      s = s.replace(/\\mathbb\{C\}/g, 'ℂ');

      // Fractions (handle simple nested once)
      for (let pass = 0; pass < 2; pass++) {
        s = s.replace(
          /\\frac\{([^{}]+)\}\{([^{}]+)\}/g,
          '<span class="eloqui-math-frac"><span class="eloqui-math-num">$1</span><span class="eloqui-math-den">$2</span></span>'
        );
      }

      // Square roots
      s = s.replace(
        /\\sqrt\{([^{}]+)\}/g,
        '<span class="eloqui-math-sqrt">√<span class="eloqui-math-sqrt-body">$1</span></span>'
      );

      // Greek letters & math symbols
      s = s.replace(/\\([a-zA-Z]+)/g, (full, cmd: string) => {
        if (GREEK_MAP[cmd]) return GREEK_MAP[cmd];
        if (SYMBOL_MAP[cmd]) return SYMBOL_MAP[cmd];
        return full;
      });

      // Superscripts and subscripts
      s = s.replace(/\^\{([^{}]+)\}/g, '<sup>$1</sup>');
      s = s.replace(/_\{([^{}]+)\}/g, '<sub>$1</sub>');
      s = s.replace(/\^([a-zA-Z0-9])/g, '<sup>$1</sup>');
      s = s.replace(/_([a-zA-Z0-9])/g, '<sub>$1</sub>');

      // Clean spacing commands
      s = s.replace(/\\[,;:!]/g, ' ');
      s = s.replace(/\\left|\\right/g, '');
      if (display) {
        s = s.replace(/\\\\/g, '<br>');
      }
      return s;
    } catch {
      return `<code>${this.escapeHtml(latex)}</code>`;
    }
  }

  /**
   * Zero-dependency lightweight Mermaid -> SVG renderer (flowchart/graph TD/LR + sequenceDiagram).
   * Falls back gracefully to clean monospace source if syntax isn't recognized.
   */
  renderMermaidSvg(source: string): string {
    const clean = (source || '').trim();
    if (!clean) {
      return '<div style="font-size:0.8rem;color:var(--ds-text-muted);">Empty diagram</div>';
    }

    const lines = clean
      .split('\n')
      .map(l => l.trim())
      .filter(l => l.length > 0 && !l.startsWith('%%'));
    if (lines.length === 0) return '';

    const first = lines[0];

    // Flowchart / Graph
    const flowMatch = /^(?:flowchart|graph)\s+(TD|TB|LR|RL|BT)/i.exec(first);
    if (flowMatch) {
      return this.renderFlowchartSvg(lines.slice(1), flowMatch[1].toUpperCase());
    }

    // Sequence Diagram
    if (/^sequenceDiagram/i.test(first)) {
      return this.renderSequenceSvg(lines.slice(1));
    }

    // Graceful raw-source fallback
    return `<pre style="text-align:left;margin:0;background:transparent;"><code>${this.escapeHtml(clean)}</code></pre>`;
  }

  private renderFlowchartSvg(bodyLines: string[], dir: string): string {
    const nodes = new Map<string, string>();
    const edges: { from: string; to: string; label?: string }[] = [];

    const parseNodeToken = (raw: string): string => {
      const token = raw.trim();
      const shapeMatch = /^([A-Za-z0-9_]+)\s*(?:\[([^\]]+)\]|\(([^)]+)\)|\{([^}]+)\}|\(\(([^)]+)\)\))?/.exec(token);
      if (!shapeMatch) return token;
      const id = shapeMatch[1];
      const label = (shapeMatch[2] || shapeMatch[3] || shapeMatch[4] || shapeMatch[5] || id).trim();
      if (!nodes.has(id) || label !== id) {
        nodes.set(id, label);
      }
      return id;
    };

    for (const line of bodyLines) {
      const edgeMatch = /^(.+?)\s*(?:-->|-.->|==>)(?:\|([^|]+)\|)?\s*(.+)$/.exec(line);
      if (edgeMatch) {
        const fromId = parseNodeToken(edgeMatch[1]);
        const label = edgeMatch[2]?.trim();
        const toId = parseNodeToken(edgeMatch[3]);
        edges.push({ from: fromId, to: toId, label });
      } else {
        parseNodeToken(line);
      }
    }

    const nodeIds = Array.from(nodes.keys());
    if (nodeIds.length === 0) {
      return `<pre style="text-align:left;margin:0;background:transparent;"><code>${this.escapeHtml(bodyLines.join('\n'))}</code></pre>`;
    }

    const horizontal = dir === 'LR' || dir === 'RL';
    const boxW = 128;
    const boxH = 40;
    const gap = 52;
    const pad = 20;

    const coords = new Map<string, { x: number; y: number }>();
    nodeIds.forEach((id, idx) => {
      const i = dir === 'RL' || dir === 'BT' ? nodeIds.length - 1 - idx : idx;
      if (horizontal) {
        coords.set(id, { x: pad + i * (boxW + gap), y: pad });
      } else {
        coords.set(id, { x: pad + 40, y: pad + i * (boxH + gap) });
      }
    });

    const width = horizontal ? pad * 2 + nodeIds.length * boxW + Math.max(0, nodeIds.length - 1) * gap : boxW + pad * 2 + 80;
    const height = horizontal ? boxH + pad * 2 + 12 : pad * 2 + nodeIds.length * boxH + Math.max(0, nodeIds.length - 1) * gap;

    const arrowSvg = edges
      .map(e => {
        const a = coords.get(e.from);
        const b = coords.get(e.to);
        if (!a || !b) return '';
        const x1 = horizontal ? a.x + boxW : a.x + boxW / 2;
        const y1 = horizontal ? a.y + boxH / 2 : a.y + boxH;
        const x2 = horizontal ? b.x : b.x + boxW / 2;
        const y2 = horizontal ? b.y + boxH / 2 : b.y;
        const midX = (x1 + x2) / 2;
        const midY = (y1 + y2) / 2;
        const lbl = e.label
          ? `<text x="${midX}" y="${midY - 6}" text-anchor="middle" font-size="10" fill="currentColor" opacity="0.72">${this.escapeHtml(e.label)}</text>`
          : '';
        return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="currentColor" stroke-opacity="0.45" stroke-width="1.5" marker-end="url(#elqArrow)"/>${lbl}`;
      })
      .join('');

    const nodeSvg = nodeIds
      .map(id => {
        const c = coords.get(id)!;
        const label = nodes.get(id) || id;
        const truncated = label.length > 16 ? `${label.slice(0, 15)}…` : label;
        return (
          `<g>` +
          `<rect x="${c.x}" y="${c.y}" width="${boxW}" height="${boxH}" rx="8" fill="var(--ds-bg-surface, #fff)" stroke="var(--ds-accent, #7c3aed)" stroke-opacity="0.55" stroke-width="1.5"/>` +
          `<text x="${c.x + boxW / 2}" y="${c.y + boxH / 2 + 4}" text-anchor="middle" font-size="12" font-family="var(--eloqui-font-ui, sans-serif)" fill="currentColor">${this.escapeHtml(truncated)}</text>` +
          `</g>`
        );
      })
      .join('');

    return (
      `<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Flowchart diagram">` +
      `<defs><marker id="elqArrow" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">` +
      `<polygon points="0 0, 8 3, 0 6" fill="currentColor" opacity="0.55"/></marker></defs>` +
      `${arrowSvg}${nodeSvg}</svg>`
    );
  }

  private renderSequenceSvg(bodyLines: string[]): string {
    const actors: string[] = [];
    const msgs: { from: string; to: string; text: string }[] = [];

    const addActor = (name: string) => {
      const clean = name.trim();
      if (clean && !actors.includes(clean)) actors.push(clean);
    };

    for (const line of bodyLines) {
      const pMatch = /^participant\s+(.+)$/i.exec(line);
      if (pMatch) {
        addActor(pMatch[1]);
        continue;
      }
      const mMatch = /^([^:>-]+?)\s*->>?\+?-?\s*([^:]+?)\s*:\s*(.*)$/.exec(line);
      if (mMatch) {
        addActor(mMatch[1]);
        addActor(mMatch[2]);
        msgs.push({ from: mMatch[1].trim(), to: mMatch[2].trim(), text: mMatch[3].trim() });
      }
    }

    if (actors.length === 0) {
      return `<pre style="text-align:left;margin:0;background:transparent;"><code>${this.escapeHtml(bodyLines.join('\n'))}</code></pre>`;
    }

    const colW = 140;
    const width = Math.max(260, actors.length * colW + 40);
    const height = 80 + Math.max(1, msgs.length) * 44;

    const lifeLines = actors
      .map((a, idx) => {
        const cx = 20 + idx * colW + colW / 2;
        return (
          `<rect x="${cx - 50}" y="12" width="100" height="30" rx="6" fill="var(--ds-bg-surface, #fff)" stroke="var(--ds-accent, #7c3aed)" stroke-opacity="0.5" stroke-width="1.5"/>` +
          `<text x="${cx}" y="31" text-anchor="middle" font-size="11" font-family="var(--eloqui-font-ui, sans-serif)" fill="currentColor">${this.escapeHtml(a.slice(0, 12))}</text>` +
          `<line x1="${cx}" y1="42" x2="${cx}" y2="${height - 16}" stroke="currentColor" stroke-opacity="0.2" stroke-dasharray="4 4"/>`
        );
      })
      .join('');

    const msgLines = msgs
      .map((m, idx) => {
        const y = 70 + idx * 42;
        const x1 = 20 + actors.indexOf(m.from) * colW + colW / 2;
        const x2 = 20 + actors.indexOf(m.to) * colW + colW / 2;
        return (
          `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="currentColor" stroke-opacity="0.55" stroke-width="1.5" marker-end="url(#elqSeqArrow)"/>` +
          `<text x="${(x1 + x2) / 2}" y="${y - 6}" text-anchor="middle" font-size="10.5" fill="currentColor" opacity="0.85">${this.escapeHtml(m.text.slice(0, 26))}</text>`
        );
      })
      .join('');

    return (
      `<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Sequence diagram">` +
      `<defs><marker id="elqSeqArrow" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">` +
      `<polygon points="0 0, 8 3, 0 6" fill="currentColor" opacity="0.6"/></marker></defs>` +
      `${lifeLines}${msgLines}</svg>`
    );
  }

  /**
   * Lightweight regex syntax highlighter for fenced code blocks.
   */
  highlightCodeHtml(rawCode: string, lang: string): string {
    const escaped = this.escapeHtml(rawCode);
    const l = (lang || '').toLowerCase();
    if (!['js', 'ts', 'javascript', 'typescript', 'json', 'py', 'python', 'sql', 'css', 'html', 'bash', 'sh', 'md'].includes(l)) {
      return escaped;
    }

    let out = escaped;
    // Comments
    out = out.replace(/(\/\/[^\n]*|#[^\n]*)/g, '<span class="md-tok-com">$1</span>');
    // Strings
    out = out.replace(/(&quot;[^&]*?&quot;|&#39;[^&]*?&#39;|"[^"\n]*"|'[^'\n]*')/g, '<span class="md-tok-str">$1</span>');
    // Numbers
    out = out.replace(/\b(\d+(?:\.\d+)?)\b/g, '<span class="md-tok-num">$1</span>');
    // Keywords
    out = out.replace(
      /\b(const|let|var|function|return|import|export|from|if|else|for|while|class|interface|type|async|await|try|catch|true|false|null|undefined|def|SELECT|FROM|WHERE|INSERT|UPDATE|DELETE)\b/g,
      '<span class="md-tok-kw">$1</span>'
    );
    return out;
  }

  private isSafeUrl(url: string): boolean {
    const trimmed = (url || '').trim().toLowerCase();
    if (!trimmed) return false;
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('mailto:') || trimmed.startsWith('#') || trimmed.startsWith('/')) {
      return true;
    }
    if (trimmed.startsWith('data:image/')) {
      return true;
    }
    return false;
  }

  escapeHtml(text: string): string {
    return (text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  escapeAttr(text: string): string {
    return this.escapeHtml(text).replace(/"/g, '&quot;');
  }
}
