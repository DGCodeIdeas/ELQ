import { Injectable } from '@angular/core';
import JSZip from 'jszip';
import { marked } from 'marked';
import { Chapter } from './storage.service';
import { normalizeChapterTitleText, stripLeadingDuplicateChapterTitle } from '../utils/chapter-title.util';

@Injectable({
  providedIn: 'root'
})
export class ImportService {

  async importFile(file: File): Promise<{ title: string, chapters: Chapter[] }> {
    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith('.txt')) {
      return this.importTxt(file);
    } else if (lowerName.endsWith('.md') || lowerName.endsWith('.markdown')) {
      return this.importMarkdown(file);
    } else if (lowerName.endsWith('.epub')) {
      return this.importEpub(file);
    } else {
      throw new Error('Unsupported file type');
    }
  }

  private async importTxt(file: File): Promise<{ title: string, chapters: Chapter[] }> {
    const text = await file.text();
    const title = file.name.replace(/\.txt$/i, '');
    
    // Convert to simple HTML paragraphs
    const content = text.split(/\n\s*\n/)
        .filter(p => p.trim().length > 0)
        .map(p => `<p>${p.trim()}</p>`)
        .join('');

    const chapter: Chapter = {
        id: crypto.randomUUID(),
        title: title,
        content: content || '<p></p>',
        lastModified: Date.now()
    };

    return { title, chapters: [chapter] };
  }

  private async importMarkdown(file: File): Promise<{ title: string, chapters: Chapter[] }> {
    const raw = (await file.text()).replace(/\r\n/g, '\n');
    let docTitle = file.name.replace(/\.(md|markdown)$/i, '') || 'Imported Markdown';

    // Extract leading H1 as document title when present
    const lines = raw.split('\n');
    let bodyLines = lines;
    const firstNonEmptyIdx = lines.findIndex(l => l.trim().length > 0);
    if (firstNonEmptyIdx !== -1) {
      const firstLine = lines[firstNonEmptyIdx].trim();
      const h1Match = /^#\s+(.+)$/.exec(firstLine);
      if (h1Match) {
        docTitle = h1Match[1].trim();
      }
    }

    // Check if there are multiple H2 or H1 chapter breaks
    const h2Matches = raw.match(/^##\s+.+$/gm) || [];
    const h1Matches = raw.match(/^#\s+.+$/gm) || [];
    const splitLevel = h2Matches.length >= 2 ? 2 : (h1Matches.length >= 2 ? 1 : 0);

    const chapters: Chapter[] = [];
    const sanitizeHtml = (html: string) => html.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');

    if (splitLevel > 0) {
      const headingPrefix = splitLevel === 2 ? '## ' : '# ';
      let currentTitle = docTitle;
      let currentBuffer: string[] = [];

      for (let i = 0; i < bodyLines.length; i++) {
        const line = bodyLines[i];
        if (line.startsWith(headingPrefix)) {
          if (currentBuffer.join('\n').trim().length > 0) {
            const parsedHtml = sanitizeHtml(marked.parse(currentBuffer.join('\n'), { async: false }) as string);
            chapters.push({
              id: crypto.randomUUID(),
              title: currentTitle,
              content: parsedHtml || '<p></p>',
              lastModified: Date.now()
            });
          }
          currentTitle = line.slice(headingPrefix.length).trim() || `Chapter ${chapters.length + 1}`;
          currentBuffer = [];
        } else {
          // Skip duplicating top-level H1 if splitting by H2 and H1 was already extracted as docTitle
          if (splitLevel === 2 && i === firstNonEmptyIdx && /^#\s+/.test(line.trim())) {
            continue;
          }
          currentBuffer.push(line);
        }
      }

      if (currentBuffer.join('\n').trim().length > 0 || chapters.length === 0) {
        const parsedHtml = sanitizeHtml(marked.parse(currentBuffer.join('\n'), { async: false }) as string);
        chapters.push({
          id: crypto.randomUUID(),
          title: currentTitle,
          content: parsedHtml || '<p></p>',
          lastModified: Date.now()
        });
      }
    } else {
      const singleBodyLines =
        firstNonEmptyIdx !== -1 && /^#\s+(.+)$/.test(lines[firstNonEmptyIdx].trim())
          ? lines.filter((_, idx) => idx !== firstNonEmptyIdx)
          : lines;
      const parsedHtml = sanitizeHtml(marked.parse(singleBodyLines.join('\n'), { async: false }) as string);
      chapters.push({
        id: crypto.randomUUID(),
        title: docTitle,
        content: stripLeadingDuplicateChapterTitle(parsedHtml || '<p></p>', docTitle),
        lastModified: Date.now()
      });
    }

    const dedupedChapters = chapters.map((ch) => ({
      ...ch,
      content: stripLeadingDuplicateChapterTitle(ch.content, ch.title)
    }));

    return { title: docTitle, chapters: dedupedChapters };
  }

  private async importEpub(file: File): Promise<{ title: string, chapters: Chapter[] }> {
    const zip = await JSZip.loadAsync(file);
    
    // 1. Locate rootfile
    const containerXml = await zip.file('META-INF/container.xml')?.async('string');
    if (!containerXml) throw new Error('Invalid EPUB: missing container.xml');
    
    const parser = new DOMParser();
    const containerDoc = parser.parseFromString(containerXml, 'application/xml');
    const rootPath = containerDoc.querySelector('rootfile')?.getAttribute('full-path') || 'content.opf';
    const rootDir = rootPath.includes('/') ? rootPath.substring(0, rootPath.lastIndexOf('/') + 1) : '';
    
    // 2. Read OPF
    const opfContent = await zip.file(rootPath)?.async('string');
    if (!opfContent) throw new Error('Invalid EPUB: OPF file missing');
    
    const opfDoc = parser.parseFromString(opfContent, 'application/xml');
    
    const getMeta = (tag: string): string => {
      const el = opfDoc.getElementsByTagName(tag)[0] || 
                 opfDoc.getElementsByTagNameNS('http://purl.org/dc/elements/1.1/', tag.replace('dc:', ''))[0];
      return el ? el.textContent?.trim() || '' : '';
    };

    let title = getMeta('dc:title') || file.name.replace('.epub', '');
    const creator = getMeta('dc:creator') || 'Unknown Author';
    const description = getMeta('dc:description') || '';

    // Manifest: ID -> Href
    const manifest = new Map<string, string>();
    const items = opfDoc.getElementsByTagName('item');
    for (let i = 0; i < items.length; i++) {
      manifest.set(items[i].getAttribute('id') || '', items[i].getAttribute('href') || '');
    }

    // TOC mapping (src -> Chapter Title) supporting both NCX and EPUB 3 XHTML nav
    const tocMap = new Map<string, string>();
    const addTocMapping = (rawSrc: string, label: string) => {
      const cleanLabel = (label || '').replace(/\s+/g, ' ').trim();
      if (!rawSrc || !cleanLabel) return;
      const cleanSrc = rawSrc.split('#')[0];
      let decodedSrc = cleanSrc;
      try {
        decodedSrc = decodeURIComponent(cleanSrc);
      } catch {}
      const basename = decodedSrc.split('/').pop() || decodedSrc;
      for (const key of [cleanSrc, decodedSrc, basename]) {
        if (key && !tocMap.has(key)) {
          tocMap.set(key, cleanLabel);
        }
      }
    };

    const ncxCandidates = [rootDir + 'toc.ncx', 'toc.ncx', rootDir + 'toc.xhtml', 'toc.xhtml'];
    for (const cand of ncxCandidates) {
      const content = await zip.file(cand)?.async('string');
      if (content) {
        if (cand.endsWith('.ncx')) {
          const ncxDoc = parser.parseFromString(content, 'application/xml');
          const navPoints = ncxDoc.getElementsByTagName('navPoint');
          for (let i = 0; i < navPoints.length; i++) {
            const text = navPoints[i].getElementsByTagName('text')[0]?.textContent?.trim() || '';
            const src = navPoints[i].getElementsByTagName('content')[0]?.getAttribute('src') || '';
            addTocMapping(src, text);
          }
        } else {
          const navDoc = parser.parseFromString(content, 'text/html');
          const links = navDoc.querySelectorAll('nav a[href]');
          links.forEach((a) => {
            addTocMapping(a.getAttribute('href') || '', a.textContent || '');
          });
        }
        if (tocMap.size > 0) break;
      }
    }

    const spineRefs: string[] = [];
    const itemrefs = opfDoc.getElementsByTagName('itemref');
    for (let i = 0; i < itemrefs.length; i++) {
      const id = itemrefs[i].getAttribute('idref') || '';
      const href = manifest.get(id);
      if (href) spineRefs.push(href);
    }

    // Scan all files to detect AO3 and extract metadata
    const fileEntries: { href: string; filename: string; doc: Document; raw: string }[] = [];
    let isAO3 = false;
    let ao3Url = '';
    const ao3Tags: Record<string, string> = {};
    let ao3Author = creator;
    let ao3Summary = description;

    for (const href of spineRefs) {
      const cleanHref = decodeURIComponent(href);
      const fullPath = rootDir + cleanHref;
      let raw = await zip.file(fullPath)?.async('string');
      if (!raw) raw = await zip.file(rootDir + href)?.async('string');
      if (!raw) continue;

      const doc = parser.parseFromString(raw, 'text/html');
      const filename = href.split('/').pop() || href;
      fileEntries.push({ href, filename, doc, raw });

      if (raw.includes('archiveofourown.org') || doc.querySelector('.userstuff, .userstuff1, .userstuff2, dl.tags')) {
        isAO3 = true;
      }

      const link = doc.querySelector('a[href*="archiveofourown.org/works/"]');
      if (link && !ao3Url) {
        ao3Url = link.getAttribute('href') || '';
      }

      const dlTags = doc.querySelector('dl.tags');
      if (dlTags) {
        const dts = dlTags.querySelectorAll('dt');
        const dds = dlTags.querySelectorAll('dd');
        for (let j = 0; j < Math.min(dts.length, dds.length); j++) {
          const key = dts[j].textContent?.replace(':', '').trim() || '';
          const val = dds[j].textContent?.trim() || '';
          if (key && val) ao3Tags[key] = val;
        }
      }

      const byline = doc.querySelector('.byline');
      if (byline && byline.textContent) {
        ao3Author = byline.textContent.replace(/^by\s+/i, '').trim();
      }

      const sum = doc.querySelector('blockquote.userstuff');
      if (sum && !ao3Summary) {
        ao3Summary = sum.innerHTML.trim();
      }
    }

    const chapters: Chapter[] = [];

    const cleanElementInnerHtml = (el: Element): string => {
      const clone = el.cloneNode(true) as Element;
      const stripAttrs = (node: Node) => {
        if (node.nodeType === Node.ELEMENT_NODE) {
          const elem = node as HTMLElement;
          const toRemove: string[] = [];
          for (let i = 0; i < elem.attributes.length; i++) {
            const attr = elem.attributes[i].name;
            if (attr.startsWith('on') || attr.startsWith('mso-') || attr === 'style' || attr === 'class' || attr === 'id') {
              toRemove.push(attr);
            }
          }
          toRemove.forEach(a => elem.removeAttribute(a));
          elem.childNodes.forEach(stripAttrs);
        }
      };
      stripAttrs(clone);
      return clone.innerHTML.trim();
    };

    if (isAO3) {
      // 1. Build an official AO3 Work Info & Preface Chapter
      const rating = ao3Tags['Rating'] || '';
      const warnings = ao3Tags['Archive Warning'] || '';
      const categories = ao3Tags['Categories'] || '';
      const fandom = ao3Tags['Fandom'] || '';
      const relationships = ao3Tags['Relationships'] || '';
      const tags = ao3Tags['Additional Tags'] || '';
      const stats = ao3Tags['Stats'] || '';

      const ratingToneClass = rating.includes('General')
        ? 'ao3-meta-value--rating-gen'
        : rating.includes('Teen')
        ? 'ao3-meta-value--rating-teen'
        : rating.includes('Mature')
        ? 'ao3-meta-value--rating-mature'
        : 'ao3-meta-value--rating-explicit';

      let prefaceHtml = `
        <div class="ao3-preface-container">
          <div class="ao3-header">
            <h1 class="ao3-title">${title}</h1>
            <p class="ao3-byline">by <span class="ao3-author">${ao3Author}</span></p>
            ${ao3Url ? `<p class="ao3-source-link"><a href="${ao3Url}" target="_blank" rel="noopener noreferrer">View Original on Archive of Our Own ↗</a></p>` : ''}
          </div>

          <div class="ao3-meta-card">
            ${rating ? `
              <div class="ao3-meta-row">
                <span class="ao3-meta-label">Rating</span>
                <span class="ao3-meta-value ${ratingToneClass}">${rating}</span>
              </div>
            ` : ''}

            ${warnings ? `
              <div class="ao3-meta-row">
                <span class="ao3-meta-label">Warnings</span>
                <span class="ao3-meta-value">${warnings}</span>
              </div>
            ` : ''}

            ${categories ? `
              <div class="ao3-meta-row">
                <span class="ao3-meta-label">Categories</span>
                <span class="ao3-meta-value">${categories}</span>
              </div>
            ` : ''}

            ${fandom ? `
              <div class="ao3-meta-row">
                <span class="ao3-meta-label">Fandom</span>
                <span class="ao3-meta-value"><strong>${fandom}</strong></span>
              </div>
            ` : ''}

            ${relationships ? `
              <div class="ao3-meta-row">
                <span class="ao3-meta-label">Relationships</span>
                <span class="ao3-meta-value">${relationships.split(',').map(r => r.trim()).filter(Boolean).join(' · ')}</span>
              </div>
            ` : ''}

            ${tags ? `
              <div class="ao3-meta-row">
                <span class="ao3-meta-label">Tags</span>
                <span class="ao3-meta-value">${tags.split(',').map(t => t.trim()).filter(Boolean).join(' · ')}</span>
              </div>
            ` : ''}

            ${stats ? `
              <div class="ao3-meta-stats">
                ${stats.replace(/\s+/g, ' ')}
              </div>
            ` : ''}
          </div>

          ${ao3Summary ? `
            <div class="ao3-summary-block">
              <h3>Summary</h3>
              <blockquote class="ao3-summary-quote">
                ${ao3Summary}
              </blockquote>
            </div>
          ` : ''}
        </div>
      `.trim();

      chapters.push({
        id: crypto.randomUUID(),
        title: 'Work Info & Preface',
        content: prefaceHtml,
        lastModified: Date.now()
      });

      // 2. Process each subsequent story chapter
      for (const item of fileEntries) {
        // Skip metadata/preface/cover files
        const isPrefaceOrCover = item.doc.querySelector('dl.tags') || 
          (item.doc.querySelector('.byline') && item.doc.querySelector('blockquote.userstuff') && !item.doc.querySelector('.userstuff2'));
        if (isPrefaceOrCover) continue;

        let decodedFilename = item.filename;
        let decodedHref = item.href;
        try {
          decodedFilename = decodeURIComponent(item.filename);
          decodedHref = decodeURIComponent(item.href);
        } catch {}

        let chapterTitle =
          tocMap.get(item.filename) ||
          tocMap.get(decodedFilename) ||
          tocMap.get(item.href) ||
          tocMap.get(decodedHref) ||
          '';
        const headingEls = Array.from(item.doc.querySelectorAll('h1, h2.heading, h2, h3.heading, h3, h4'));
        if (!chapterTitle && headingEls.length > 0) {
          chapterTitle = headingEls[0].textContent?.trim() || '';
        }
        if (!chapterTitle) {
          chapterTitle = `Chapter ${chapters.length}`;
        }

        // Remove heading elements that duplicate the extracted chapter title
        const normalizedChTitle = normalizeChapterTitleText(chapterTitle);
        headingEls.forEach((el, idx) => {
          if (idx === 0 || normalizeChapterTitleText(el.textContent || '') === normalizedChTitle) {
            el.remove();
          }
        });

        // Check for Chapter Notes
        let notesHtml = '';
        const notesEl = item.doc.querySelector('.notes, .endnote-link');
        if (notesEl) {
          const notesText = notesEl.textContent?.trim();
          if (notesText && notesText.length > 5) {
            notesHtml = `<div class="ao3-chapter-notes"><strong>Chapter Notes:</strong> ${cleanElementInnerHtml(notesEl)}</div>`;
          }
          notesEl.remove();
        }

        // Clean paragraphs
        const mainContainer = item.doc.querySelector('.userstuff2, .userstuff, #chapters, body');
        const paragraphs: string[] = [];
        if (mainContainer) {
          mainContainer.querySelectorAll('p, blockquote, hr').forEach(el => {
            const tag = el.tagName.toLowerCase();
            if (tag === 'hr') {
              paragraphs.push('<hr />');
            } else {
              const text = el.textContent?.trim() || '';
              if (text.length > 0) {
                const cleanedHtml = cleanElementInnerHtml(el);
                paragraphs.push(`<${tag}>${cleanedHtml}</${tag}>`);
              }
            }
          });
        }

        const rawChapterContent = (notesHtml + paragraphs.join('')).trim() || '<p>No content in chapter.</p>';
        const chapterContent = stripLeadingDuplicateChapterTitle(rawChapterContent, chapterTitle);

        chapters.push({
          id: crypto.randomUUID(),
          title: chapterTitle,
          content: chapterContent,
          lastModified: Date.now()
        });
      }
    } else {
      // Standard Non-AO3 EPUB
      for (let i = 0; i < fileEntries.length; i++) {
        const item = fileEntries[i];
        let decodedFilename = item.filename;
        let decodedHref = item.href;
        try {
          decodedFilename = decodeURIComponent(item.filename);
          decodedHref = decodeURIComponent(item.href);
        } catch {}

        let chapterTitle =
          tocMap.get(item.filename) ||
          tocMap.get(decodedFilename) ||
          tocMap.get(item.href) ||
          tocMap.get(decodedHref) ||
          '';
        const headingEls = Array.from(item.doc.querySelectorAll('h1, h2, h3, h4'));
        if (!chapterTitle && headingEls.length > 0) {
          chapterTitle = headingEls[0].textContent?.trim() || '';
        }
        if (!chapterTitle) {
          chapterTitle = `Chapter ${i + 1}`;
        }
        const normalizedChTitle = normalizeChapterTitleText(chapterTitle);
        headingEls.forEach((el, idx) => {
          if (idx === 0 || normalizeChapterTitleText(el.textContent || '') === normalizedChTitle) {
            el.remove();
          }
        });

        const paragraphs: string[] = [];
        const body = item.doc.body || item.doc;
        body.querySelectorAll('p, blockquote, hr, div').forEach(el => {
          const tag = el.tagName.toLowerCase();
          if (tag === 'hr') {
            paragraphs.push('<hr />');
          } else if (tag === 'p' || tag === 'blockquote') {
            const text = el.textContent?.trim() || '';
            if (text.length > 0) {
              paragraphs.push(`<${tag}>${cleanElementInnerHtml(el)}</${tag}>`);
            }
          }
        });

        const rawContent = paragraphs.join('') || '<p>No content found.</p>';
        const content = stripLeadingDuplicateChapterTitle(rawContent, chapterTitle);
        chapters.push({
          id: crypto.randomUUID(),
          title: chapterTitle,
          content: content,
          lastModified: Date.now()
        });
      }
    }

    if (chapters.length === 0) {
      chapters.push({ 
        id: crypto.randomUUID(), 
        title: 'Empty Import', 
        content: '<p>No content found in EPUB file.</p>', 
        lastModified: Date.now() 
      });
    }

    return { title, chapters };
  }
}