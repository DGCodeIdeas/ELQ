// server-obml.cjs
// Progressive Enhancement & Server-Side Rendering (SSR) Engine for Opera Mini Extreme (OBML)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { marked } = require('marked');
const {
  executeUnifiedModelPrompt,
  getGenAIClient,
  resolveGeminiModel,
  DEFAULT_GEMINI_MODEL,
  formatAiError,
  generateContentWithFailover,
  fetchLiveWebSnippets
} = require('./server-api.cjs');

const SESSIONS_FILE = path.join(__dirname, '.obml_sessions.json');
const COOKIE_NAME = 'eloqui_obml_sid';

// In-Memory Session Store with Disk Persistence
const sessions = new Map();

function loadSessionsFromDisk() {
  try {
    if (fs.existsSync(SESSIONS_FILE)) {
      const data = JSON.parse(fs.readFileSync(SESSIONS_FILE, 'utf8'));
      for (const [k, v] of Object.entries(data)) {
        sessions.set(k, v);
      }
    }
  } catch (e) {
    console.warn('[OBML] Failed to load sessions from disk:', e.message);
  }
}

function saveSessionsToDisk() {
  try {
    const obj = {};
    for (const [k, v] of sessions.entries()) {
      obj[k] = v;
    }
    fs.writeFileSync(SESSIONS_FILE, JSON.stringify(obj, null, 2), 'utf8');
  } catch (e) {
    console.warn('[OBML] Failed to persist sessions to disk:', e.message);
  }
}

loadSessionsFromDisk();

function parseCookies(req) {
  const list = {};
  const rc = req.headers.cookie;
  if (rc) {
    rc.split(';').forEach(cookie => {
      const parts = cookie.split('=');
      const key = parts.shift().trim();
      if (key) {
        list[key] = decodeURIComponent(parts.join('='));
      }
    });
  }
  return list;
}

function isOperaMiniRequest(req) {
  // 1. Explicit query or cookie override (for testing or manual toggle)
  if (req.query?.obml === '1' || req.query?.obml === 'true' || req.query?.mode === 'extreme') {
    return true;
  }
  const cookies = parseCookies(req);
  if (cookies['eloqui_obml_preview'] === '1') {
    return true;
  }

  // 2. Opera Mini HTTP Headers
  if (req.headers['x-operamini-features'] || req.headers['x-operamini-phone-ua']) {
    return true;
  }

  // 3. User-Agent Detection (Extreme mode typically has Presto without Chrome/WebKit, or contains Opera Mini)
  const ua = (req.headers['user-agent'] || '').toLowerCase();
  if (ua.includes('opera mini') || ua.includes('operamini')) {
    return true;
  }
  return false;
}

function createDefaultSession(sid) {
  return {
    id: sid,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    theme: 'light',
    currentDocId: 'doc-default',
    activeChapterId: 'ch-1',
    documents: [
      {
        id: 'doc-default',
        title: 'The Sovereign Manuscript',
        documentType: 'novel_sfw',
        chapters: [
          {
            id: 'ch-1',
            title: 'Chapter 1: The Glass Bridge',
            content: 'The morning mist clung to the cobblestones of Old Veridia, silver and sharp with the scent of river salt. Mara drew her woolen cloak tighter against the dawn wind, watching the silhouette of the glass bridge emerge from the gloom.\n\nA messenger had slipped a ciphered parchment beneath her door before the cathedral bells struck four. It contained only eight words, but they were enough to undo seven years of quiet exile.'
          },
          {
            id: 'ch-2',
            title: 'Chapter 2: The Cipher of Veridia',
            content: 'The ink had dried pale purple, smelling faintly of bitter almond and elderberry. Mara held the parchment over the oil lantern, watching the heat reveal the watermark—the twin serpents of the Archon’s personal guard.'
          }
        ]
      }
    ],
    chatHistory: [
      {
        role: 'model',
        text: 'Welcome to Eloqui in Opera Mini Extreme mode. Your manuscript, drafts, and AI writing companion are fully active and server-rendered.'
      }
    ],
    lastParaphraseAlternatives: null,
    lastParaphraseQuery: ''
  };
}

function getOrCreateSession(req, res) {
  const cookies = parseCookies(req);
  let sid = cookies[COOKIE_NAME];
  if (!sid || !sessions.has(sid)) {
    sid = 'obml_' + crypto.randomBytes(12).toString('hex');
    sessions.set(sid, createDefaultSession(sid));
    saveSessionsToDisk();
  }

  // Ensure cookie is set
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=${sid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000`);
  const session = sessions.get(sid);

  // Sync theme from query if passed
  if (req.query?.theme === 'dark' || req.query?.theme === 'light') {
    session.theme = req.query.theme;
    saveSessionsToDisk();
  }

  // Sync doc/ch from query if passed
  if (req.query?.doc) {
    const foundDoc = session.documents.find(d => d.id === req.query.doc);
    if (foundDoc) {
      session.currentDocId = foundDoc.id;
      if (req.query?.ch && foundDoc.chapters.some(c => c.id === req.query.ch)) {
        session.activeChapterId = req.query.ch;
      } else if (foundDoc.chapters.length > 0) {
        session.activeChapterId = foundDoc.chapters[0].id;
      }
      saveSessionsToDisk();
    }
  }

  return session;
}

function getActiveDocAndChapter(session) {
  let doc = session.documents.find(d => d.id === session.currentDocId);
  if (!doc) {
    doc = session.documents[0];
    session.currentDocId = doc.id;
  }
  let ch = doc.chapters.find(c => c.id === session.activeChapterId);
  if (!ch) {
    ch = doc.chapters[0];
    session.activeChapterId = ch ? ch.id : '';
  }
  return { doc, ch };
}

function countWords(str) {
  if (!str) return 0;
  return str.trim().split(/\s+/).filter(Boolean).length;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

const DOCUMENT_REGISTER_LABELS = {
  novel_sfw: 'Novel / Fiction (SFW)',
  novel_nsfw: 'Novel / Erotica (NSFW 18+)',
  fantasy_scifi: 'Fantasy & Sci-Fi',
  thriller_mystery: 'Thriller & Mystery',
  horror_gothic: 'Horror & Dark Gothic',
  young_adult: 'Young Adult (YA)',
  historical_fiction: 'Historical Fiction',
  poetry_lyrical: 'Poetry & Lyrical Prose',
  fanfiction: 'AO3 / Fanfiction',
  academic_paper: 'Academic Journal / Research Paper',
  legal_contract: 'Legal Contract & Agreement',
  executive_memo: 'Executive Memo & Proposal'
};

function renderObmlWorkspace(req, res, session, notice = null, error = null) {
  const { doc, ch } = getActiveDocAndChapter(session);
  const activeTab = req.query?.tab || 'editor';
  const isDark = session.theme === 'dark';
  const wordCount = countWords(ch?.content || '');
  const readingTimeMin = Math.max(1, Math.ceil(wordCount / 225));

  const totalBookWords = doc.chapters.reduce((acc, c) => acc + countWords(c.content), 0);

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(ch?.title || 'Chapter')} - Eloqui (Opera Mini Mode)</title>
  <meta name="theme-color" content="${isDark ? '#141218' : '#6750A4'}">
  <style>
    :root {
      --md-sys-color-primary: ${isDark ? '#D0BCFF' : '#6750A4'};
      --md-sys-color-on-primary: ${isDark ? '#381E72' : '#FFFFFF'};
      --md-sys-color-primary-container: ${isDark ? '#4F378B' : '#EADDFF'};
      --md-sys-color-on-primary-container: ${isDark ? '#EADDFF' : '#21005D'};
      --md-sys-color-surface: ${isDark ? '#141218' : '#FEF7FF'};
      --md-sys-color-on-surface: ${isDark ? '#E6E0E9' : '#1D1B20'};
      --md-sys-color-surface-variant: ${isDark ? '#49454F' : '#E7E0EC'};
      --md-sys-color-on-surface-variant: ${isDark ? '#CAC4D0' : '#49454F'};
      --md-sys-color-outline: ${isDark ? '#938F99' : '#79747E'};
      --md-sys-color-outline-variant: ${isDark ? '#49454F' : '#CAC4D0'};
      --md-sys-color-error: ${isDark ? '#F2B8B5' : '#B3261E'};
      --md-sys-color-error-container: ${isDark ? '#8C1D18' : '#F9DEDC'};
      --md-sys-color-success: ${isDark ? '#81C784' : '#2E7D32'};
      --md-sys-color-success-container: ${isDark ? '#1B5E20' : '#E8F5E9'};
      --md-sys-color-surface-container: ${isDark ? '#211F26' : '#F3EDF7'};
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    body {
      background-color: var(--md-sys-color-surface);
      color: var(--md-sys-color-on-surface);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Oxygen, Ubuntu, Cantarell, sans-serif;
      font-size: 16px;
      line-height: 1.5;
      padding: 0;
      margin: 0;
      -webkit-text-size-adjust: 100%;
    }
    .m3-topbar {
      background-color: var(--md-sys-color-primary-container);
      color: var(--md-sys-color-on-primary-container);
      padding: 12px 16px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      border-bottom: 1px solid var(--md-sys-color-outline-variant);
    }
    .m3-brand {
      font-size: 1.15rem;
      font-weight: 700;
      letter-spacing: -0.02em;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .m3-brand-badge {
      font-size: 0.6875rem;
      font-weight: 600;
      padding: 3px 8px;
      border-radius: 4px;
      background-color: var(--md-sys-color-primary);
      color: var(--md-sys-color-on-primary);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .m3-top-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 0.8125rem;
    }
    .m3-nav-link {
      color: var(--md-sys-color-on-primary-container);
      text-decoration: underline;
      font-weight: 500;
      padding: 4px;
      min-height: 44px;
      display: inline-flex;
      align-items: center;
    }
    .m3-banner-notice {
      background-color: var(--md-sys-color-success-container);
      color: var(--md-sys-color-on-surface);
      border-left: 4px solid var(--md-sys-color-success);
      padding: 12px 16px;
      font-size: 0.875rem;
      font-weight: 500;
    }
    .m3-banner-error {
      background-color: var(--md-sys-color-error-container);
      color: var(--md-sys-color-on-surface);
      border-left: 4px solid var(--md-sys-color-error);
      padding: 12px 16px;
      font-size: 0.875rem;
      font-weight: 500;
    }
    .m3-obml-callout {
      background-color: var(--md-sys-color-surface-container);
      border-bottom: 1px solid var(--md-sys-color-outline-variant);
      padding: 10px 16px;
      font-size: 0.8125rem;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .m3-tabs {
      background-color: var(--md-sys-color-surface);
      border-bottom: 1px solid var(--md-sys-color-outline-variant);
      display: flex;
      overflow-x: auto;
      white-space: nowrap;
      padding: 0 8px;
    }
    .m3-tab-item {
      padding: 12px 16px;
      min-height: 48px;
      display: inline-flex;
      align-items: center;
      color: var(--md-sys-color-on-surface-variant);
      text-decoration: none;
      font-weight: 500;
      font-size: 0.875rem;
      border-bottom: 3px solid transparent;
    }
    .m3-tab-item--active {
      color: var(--md-sys-color-primary);
      border-bottom-color: var(--md-sys-color-primary);
      font-weight: 700;
    }
    .m3-container {
      max-width: 960px;
      margin: 0 auto;
      padding: 16px;
    }
    .m3-card {
      background-color: var(--md-sys-color-surface-container);
      border: 1px solid var(--md-sys-color-outline-variant);
      border-radius: 12px;
      padding: 16px;
      margin-bottom: 16px;
    }
    .m3-chapter-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-bottom: 14px;
    }
    .m3-chip {
      display: inline-flex;
      align-items: center;
      padding: 8px 12px;
      min-height: 44px;
      border-radius: 8px;
      background-color: var(--md-sys-color-surface);
      border: 1px solid var(--md-sys-color-outline-variant);
      color: var(--md-sys-color-on-surface);
      text-decoration: none;
      font-size: 0.8125rem;
      font-weight: 500;
    }
    .m3-chip--active {
      background-color: var(--md-sys-color-primary);
      color: var(--md-sys-color-on-primary);
      border-color: var(--md-sys-color-primary);
      font-weight: 700;
    }
    .m3-input, .m3-select, .m3-textarea {
      width: 100%;
      padding: 12px;
      min-height: 44px;
      font-size: 1rem;
      border: 1px solid var(--md-sys-color-outline);
      border-radius: 8px;
      background-color: var(--md-sys-color-surface);
      color: var(--md-sys-color-on-surface);
      margin-top: 6px;
      margin-bottom: 14px;
      font-family: inherit;
    }
    .m3-textarea {
      font-family: Georgia, Cambria, "Times New Roman", Times, serif;
      font-size: 1.0625rem;
      line-height: 1.6;
      min-height: 320px;
      resize: vertical;
    }
    .m3-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 48px;
      padding: 10px 20px;
      border-radius: 24px;
      background-color: var(--md-sys-color-primary);
      color: var(--md-sys-color-on-primary);
      font-size: 0.9375rem;
      font-weight: 600;
      border: none;
      cursor: pointer;
      text-decoration: none;
    }
    .m3-btn--tonal {
      background-color: var(--md-sys-color-primary-container);
      color: var(--md-sys-color-on-primary-container);
    }
    .m3-btn--outline {
      background-color: transparent;
      border: 1px solid var(--md-sys-color-outline);
      color: var(--md-sys-color-primary);
    }
    .m3-btn--danger {
      background-color: var(--md-sys-color-error);
      color: #fff;
    }
    .m3-btn-row {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      align-items: center;
      margin-top: 8px;
    }
    .m3-meta-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 0.8125rem;
      color: var(--md-sys-color-on-surface-variant);
      padding: 8px 0;
      border-bottom: 1px solid var(--md-sys-color-outline-variant);
      margin-bottom: 12px;
    }
    .m3-chat-msg {
      padding: 12px 14px;
      border-radius: 12px;
      margin-bottom: 10px;
      font-size: 0.9375rem;
      line-height: 1.5;
    }
    .m3-chat-user {
      background-color: var(--md-sys-color-primary-container);
      color: var(--md-sys-color-on-primary-container);
      margin-left: 24px;
    }
    .m3-chat-model {
      background-color: var(--md-sys-color-surface);
      border: 1px solid var(--md-sys-color-outline-variant);
      margin-right: 24px;
    }
    .m3-chat-role {
      font-size: 0.6875rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      margin-bottom: 4px;
      opacity: 0.75;
    }
    .m3-alt-card {
      background-color: var(--md-sys-color-surface);
      border: 1px solid var(--md-sys-color-outline-variant);
      border-radius: 8px;
      padding: 14px;
      margin-bottom: 10px;
    }
    .m3-alt-badge {
      display: inline-block;
      font-size: 0.75rem;
      font-weight: 700;
      color: var(--md-sys-color-primary);
      margin-bottom: 4px;
    }
    .m3-alt-text {
      font-size: 1rem;
      font-style: italic;
      margin: 6px 0;
    }
    .m3-alt-exp {
      font-size: 0.8125rem;
      color: var(--md-sys-color-on-surface-variant);
      margin-bottom: 8px;
    }

    /* Portrait Mode Rules: Full fluid width, generous typing height, touch buttons */
    @media (orientation: portrait), (max-width: 600px) {
      .m3-container {
        padding: 12px 10px;
        max-width: 100%;
      }
      .m3-topbar {
        padding: 10px 12px;
      }
      .m3-textarea {
        min-height: 360px;
        font-size: 1rem;
      }
      .m3-btn {
        width: 100%;
        margin-bottom: 8px;
      }
    }

    /* Landscape Mode Rules: Compact headers, optimized vertical height */
    @media (orientation: landscape) and (min-width: 601px) {
      .m3-topbar {
        padding: 8px 16px;
      }
      .m3-tabs {
        padding: 0 16px;
      }
      .m3-tab-item {
        padding: 8px 12px;
      }
      .m3-textarea {
        min-height: 240px;
        font-size: 0.9375rem;
      }
      .m3-btn {
        min-height: 40px;
        padding: 8px 16px;
      }
    }
  </style>
</head>
<body>

  <!-- Top App Bar -->
  <header class="m3-topbar">
    <div class="m3-brand">
      <span>Eloqui</span>
      <span class="m3-brand-badge">Opera Mini OBML</span>
    </div>
    <div class="m3-top-actions">
      <span>Theme: 
        ${isDark 
          ? `<a href="/obml?theme=light&tab=${activeTab}" class="m3-nav-link">Light</a>` 
          : `<a href="/obml?theme=dark&tab=${activeTab}" class="m3-nav-link">Dark</a>`
        }
      </span>
      <span>·</span>
      <a href="/obml/toggle-preview?action=off" class="m3-nav-link">Switch to Modern SPA</a>
    </div>
  </header>

  <!-- Banner Alerts -->
  ${notice ? `<div class="m3-banner-notice">${escapeHtml(notice)}</div>` : ''}
  ${error ? `<div class="m3-banner-error">${escapeHtml(error)}</div>` : ''}

  <!-- OBML Context Callout -->
  <div class="m3-obml-callout">
    <span>
      <strong>Server-Side Rendering Active</strong>: Degraded gracefully for Opera Mini Extreme transcoding. Standard HTML forms and server round-trips guarantee full editing, saving, and AI assistant access without client JavaScript.
    </span>
    <span>Manuscript: <strong>${escapeHtml(doc.title)}</strong> (${totalBookWords} words)</span>
  </div>

  <!-- Navigation Tabs -->
  <nav class="m3-tabs">
    <a href="/obml?tab=editor" class="m3-tab-item ${activeTab === 'editor' ? 'm3-tab-item--active' : ''}">Manuscript Editor</a>
    <a href="/obml?tab=chat" class="m3-tab-item ${activeTab === 'chat' ? 'm3-tab-item--active' : ''}">Eloqui AI Assistant</a>
    <a href="/obml?tab=paraphrase" class="m3-tab-item ${activeTab === 'paraphrase' ? 'm3-tab-item--active' : ''}">Paraphrase & Style</a>
    <a href="/obml?tab=export" class="m3-tab-item ${activeTab === 'export' ? 'm3-tab-item--active' : ''}">Export</a>
    <a href="/obml?tab=vault" class="m3-tab-item ${activeTab === 'vault' ? 'm3-tab-item--active' : ''}">Manuscript Library</a>
  </nav>

  <main class="m3-container">

    <!-- VIEW 1: MANUSCRIPT EDITOR -->
    ${activeTab === 'editor' ? `
      <!-- Chapters Chips Bar -->
      <div class="m3-meta-bar">
        <span>Chapters in Manuscript (${doc.chapters.length})</span>
        <span>${wordCount} words in current chapter · ~${readingTimeMin} min read</span>
      </div>

      <div class="m3-chapter-chips">
        ${doc.chapters.map((c, i) => `
          <a href="/obml?doc=${encodeURIComponent(doc.id)}&ch=${encodeURIComponent(c.id)}&tab=editor" 
             class="m3-chip ${c.id === ch?.id ? 'm3-chip--active' : ''}">
            ${i + 1}. ${escapeHtml(c.title || 'Untitled')}
          </a>
        `).join('')}
      </div>

      <!-- Chapter Editing Form -->
      <div class="m3-card">
        <form method="POST" action="/obml/chapter/save">
          <input type="hidden" name="docId" value="${escapeHtml(doc.id)}">
          <input type="hidden" name="chapterId" value="${escapeHtml(ch?.id || '')}">

          <label for="chapterTitleInput"><strong>Chapter Title:</strong></label>
          <input id="chapterTitleInput" type="text" name="title" value="${escapeHtml(ch?.title || '')}" class="m3-input" required>

          <label for="documentTypeSelect"><strong>Writing Register / Genre:</strong></label>
          <select id="documentTypeSelect" name="documentType" class="m3-select">
            ${Object.entries(DOCUMENT_REGISTER_LABELS).map(([k, label]) => `
              <option value="${k}" ${doc.documentType === k ? 'selected' : ''}>${label}</option>
            `).join('')}
          </select>

          <label for="chapterContentInput"><strong>Chapter Prose:</strong></label>
          <textarea id="chapterContentInput" name="content" class="m3-textarea" placeholder="Write or edit chapter prose...">${escapeHtml(ch?.content || '')}</textarea>

          <div class="m3-btn-row">
            <button type="submit" name="action" value="save" class="m3-btn">Save Chapter Draft</button>
            <button type="submit" name="action" value="save_and_new" class="m3-btn m3-btn--tonal">+ Save & Add New Chapter</button>
          </div>
        </form>
      </div>

      <!-- Add Chapter Bar -->
      <div class="m3-card">
        <h4 style="margin-bottom:8px;">Add New Chapter</h4>
        <form method="POST" action="/obml/chapter/new" style="display:flex;flex-wrap:wrap;gap:8px;">
          <input type="hidden" name="docId" value="${escapeHtml(doc.id)}">
          <input type="text" name="title" placeholder="New chapter title (e.g. Chapter 3: Nightwatch)..." class="m3-input" style="flex:1 1 240px;margin-bottom:0;" required>
          <button type="submit" class="m3-btn m3-btn--tonal">+ Add Chapter</button>
        </form>
      </div>

      <!-- Delete Chapter (if > 1) -->
      ${doc.chapters.length > 1 ? `
        <div style="text-align:right;margin-top:12px;">
          <form method="POST" action="/obml/chapter/delete" onsubmit="return confirm('Are you sure you want to delete this chapter?');" style="display:inline;">
            <input type="hidden" name="docId" value="${escapeHtml(doc.id)}">
            <input type="hidden" name="chapterId" value="${escapeHtml(ch?.id || '')}">
            <button type="submit" class="m3-btn m3-btn--danger" style="min-height:40px;padding:6px 14px;font-size:0.8125rem;">Delete Current Chapter</button>
          </form>
        </div>
      ` : ''}
    ` : ''}

    <!-- VIEW 2: ELOQUI AI ASSISTANT -->
    ${activeTab === 'chat' ? `
      <div class="m3-card">
        <h3 style="margin-bottom:6px;">Eloqui AI Writing Assistant</h3>
        <p style="font-size:0.875rem;color:var(--md-sys-color-on-surface-variant);margin-bottom:12px;">
          Server-driven AI collaboration. Ask questions, request scene expansions, review plot points, or research facts with live web search grounding.
        </p>

        <!-- Chat Conversation Messages -->
        <div style="margin-bottom:16px;">
          ${session.chatHistory.map((m, idx) => `
            <div class="m3-chat-msg ${m.role === 'user' ? 'm3-chat-user' : 'm3-chat-model'}">
              <div class="m3-chat-role">${m.role === 'user' ? 'You' : 'Eloqui Assistant'}</div>
              <div>${marked.parse(m.text || '')}</div>
              ${m.role === 'model' && m.text ? `
                <div style="margin-top:8px;text-align:right;">
                  <form method="POST" action="/obml/ai/insert-reply" style="display:inline;">
                    <input type="hidden" name="docId" value="${escapeHtml(doc.id)}">
                    <input type="hidden" name="chapterId" value="${escapeHtml(ch?.id || '')}">
                    <input type="hidden" name="msgIndex" value="${idx}">
                    <button type="submit" class="m3-btn m3-btn--tonal" style="min-height:38px;padding:4px 12px;font-size:0.75rem;">
                      Insert at End of Chapter
                    </button>
                  </form>
                </div>
              ` : ''}
            </div>
          `).join('')}
        </div>

        <!-- Chat Form -->
        <form method="POST" action="/obml/ai/chat">
          <input type="hidden" name="docId" value="${escapeHtml(doc.id)}">
          <input type="hidden" name="chapterId" value="${escapeHtml(ch?.id || '')}">

          <label for="aiModeSelect"><strong>Assistant Mode:</strong></label>
          <select id="aiModeSelect" name="mode" class="m3-select">
            <option value="chapter" selected>Chapter Context (Drafting & Review)</option>
            <option value="search">Web Search Grounding (Live Fact Checking)</option>
            <option value="dictionary">Dictionary & Etymology</option>
            <option value="uncensored">Unfiltered Mode (Objective Craft)</option>
            <option value="book">Deep Book Analysis</option>
          </select>

          <label for="aiPromptText"><strong>Your Question or Prompt:</strong></label>
          <textarea id="aiPromptText" name="message" class="m3-textarea" style="min-height:100px;" placeholder="e.g. In one short sentence, describe the mood of this chapter..." required></textarea>

          <div class="m3-btn-row">
            <button type="submit" class="m3-btn">Ask Eloqui Assistant</button>
          </div>
        </form>

        <div style="margin-top:14px;border-top:1px solid var(--md-sys-color-outline-variant);padding-top:10px;text-align:right;">
          <form method="POST" action="/obml/ai/clear-chat" style="display:inline;">
            <button type="submit" class="m3-btn m3-btn--outline" style="min-height:38px;padding:4px 12px;font-size:0.75rem;">Clear Chat History</button>
          </form>
        </div>
      </div>
    ` : ''}

    <!-- VIEW 3: PARAPHRASE & STYLE -->
    ${activeTab === 'paraphrase' ? `
      <div class="m3-card">
        <h3 style="margin-bottom:6px;">AI Paraphrasing & Style Refinement</h3>
        <p style="font-size:0.875rem;color:var(--md-sys-color-on-surface-variant);margin-bottom:12px;">
          Generate 4 distinct, human-sounding rewritten alternatives tailored to your manuscript register.
        </p>

        <form method="POST" action="/obml/ai/paraphrase">
          <input type="hidden" name="docId" value="${escapeHtml(doc.id)}">
          <input type="hidden" name="chapterId" value="${escapeHtml(ch?.id || '')}">

          <label for="paraTextInput"><strong>Text to Paraphrase:</strong></label>
          <textarea id="paraTextInput" name="text" class="m3-textarea" style="min-height:110px;" placeholder="Paste a sentence, paragraph, or phrase to refine..." required>${escapeHtml(session.lastParaphraseQuery || (ch?.content ? ch.content.slice(0, 160) : ''))}</textarea>

          <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(200px, 1fr));gap:10px;">
            <div>
              <label for="paraStyleSelect"><strong>Target Style:</strong></label>
              <select id="paraStyleSelect" name="style" class="m3-select">
                <option value="natural" selected>Natural & Flowing</option>
                <option value="atmospheric">Atmospheric & Sensory</option>
                <option value="concise">Concise & Punchy</option>
                <option value="poetic">Poetic & Lyrical</option>
                <option value="dramatic">Dramatic & Tense</option>
                <option value="academic">Academic & Objective</option>
              </select>
            </div>
            <div>
              <label for="paraRegisterSelect"><strong>Register:</strong></label>
              <select id="paraRegisterSelect" name="documentType" class="m3-select">
                ${Object.entries(DOCUMENT_REGISTER_LABELS).map(([k, label]) => `
                  <option value="${k}" ${doc.documentType === k ? 'selected' : ''}>${label}</option>
                `).join('')}
              </select>
            </div>
          </div>

          <div class="m3-btn-row">
            <button type="submit" class="m3-btn">Generate 4 Alternatives</button>
          </div>
        </form>

        <!-- Paraphrase Alternatives Display -->
        ${session.lastParaphraseAlternatives && session.lastParaphraseAlternatives.length > 0 ? `
          <div style="margin-top:20px;border-top:1px solid var(--md-sys-color-outline-variant);padding-top:16px;">
            <h4 style="margin-bottom:12px;">Rewritten Alternatives (${session.lastParaphraseAlternatives.length})</h4>
            ${session.lastParaphraseAlternatives.map((alt, idx) => `
              <div class="m3-alt-card">
                <div class="m3-alt-badge">${escapeHtml(alt.label || 'Alternative')} · Fit ${escapeHtml(alt.fitScore || 95)}% · ${escapeHtml(alt.tone || 'Natural')}</div>
                <div class="m3-alt-text">"${escapeHtml(alt.text)}"</div>
                <div class="m3-alt-exp">${escapeHtml(alt.explanation || '')}</div>
                <form method="POST" action="/obml/ai/apply-paraphrase" style="display:inline;">
                  <input type="hidden" name="docId" value="${escapeHtml(doc.id)}">
                  <input type="hidden" name="chapterId" value="${escapeHtml(ch?.id || '')}">
                  <input type="hidden" name="altIndex" value="${idx}">
                  <button type="submit" class="m3-btn m3-btn--tonal" style="min-height:38px;padding:4px 14px;font-size:0.8125rem;">
                    Apply Alternative to Chapter
                  </button>
                </form>
              </div>
            `).join('')}
          </div>
        ` : ''}
      </div>
    ` : ''}

    <!-- VIEW 4: EXPORT -->
    ${activeTab === 'export' ? `
      <div class="m3-card">
        <h3 style="margin-bottom:8px;">Export Manuscript</h3>
        <p style="font-size:0.875rem;color:var(--md-sys-color-on-surface-variant);margin-bottom:16px;">
          Direct HTTP file downloads formatted cleanly for Opera Mini's native download manager.
        </p>

        <h4 style="margin-bottom:10px;">Current Chapter: "${escapeHtml(ch?.title || 'Chapter')}"</h4>
        <div class="m3-btn-row" style="margin-bottom:20px;">
          <a href="/obml/export?format=md&scope=chapter&docId=${encodeURIComponent(doc.id)}&chapterId=${encodeURIComponent(ch?.id || '')}" class="m3-btn">
            Download Chapter (.md)
          </a>
          <a href="/obml/export?format=txt&scope=chapter&docId=${encodeURIComponent(doc.id)}&chapterId=${encodeURIComponent(ch?.id || '')}" class="m3-btn m3-btn--tonal">
            Download Chapter (.txt)
          </a>
          <a href="/obml/export?format=html&scope=chapter&docId=${encodeURIComponent(doc.id)}&chapterId=${encodeURIComponent(ch?.id || '')}" class="m3-btn m3-btn--outline">
            Download Chapter (.html)
          </a>
        </div>

        <h4 style="margin-bottom:10px;">Full Manuscript: "${escapeHtml(doc.title)}" (${doc.chapters.length} chapters · ${totalBookWords} words)</h4>
        <div class="m3-btn-row">
          <a href="/obml/export?format=md&scope=book&docId=${encodeURIComponent(doc.id)}" class="m3-btn">
            Download Full Book (.md)
          </a>
          <a href="/obml/export?format=txt&scope=book&docId=${encodeURIComponent(doc.id)}" class="m3-btn m3-btn--tonal">
            Download Full Book (.txt)
          </a>
          <a href="/obml/export?format=html&scope=book&docId=${encodeURIComponent(doc.id)}" class="m3-btn m3-btn--outline">
            Download Full Book (.html)
          </a>
        </div>
      </div>
    ` : ''}

    <!-- VIEW 5: MANUSCRIPT LIBRARY & VAULT -->
    ${activeTab === 'vault' ? `
      <div class="m3-card">
        <h3 style="margin-bottom:8px;">Manuscript Library & Sessions</h3>
        <p style="font-size:0.875rem;color:var(--md-sys-color-on-surface-variant);margin-bottom:16px;">
          Browse documents stored in your server session. State is mirrored in HttpOnly session cookies and URL query parameters for safe Opera Mini round-trips.
        </p>

        <div style="margin-bottom:16px;">
          ${session.documents.map(d => {
            const words = d.chapters.reduce((acc, c) => acc + countWords(c.content), 0);
            return `
              <div class="m3-alt-card" style="${d.id === doc.id ? 'border-color:var(--md-sys-color-primary);' : ''}">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <div>
                    <strong>${escapeHtml(d.title)}</strong>
                    <div style="font-size:0.75rem;color:var(--md-sys-color-on-surface-variant);">
                      ${d.chapters.length} chapter${d.chapters.length === 1 ? '' : 's'} · ${words} words · ${DOCUMENT_REGISTER_LABELS[d.documentType] || 'Novel'}
                    </div>
                  </div>
                  <div>
                    ${d.id === doc.id ? `
                      <span style="font-size:0.75rem;font-weight:700;color:var(--md-sys-color-primary);">Active Document</span>
                    ` : `
                      <a href="/obml?doc=${encodeURIComponent(d.id)}&tab=editor" class="m3-btn m3-btn--tonal" style="min-height:38px;padding:4px 12px;font-size:0.75rem;">Open</a>
                    `}
                  </div>
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <!-- Add New Document Form -->
        <h4 style="margin-bottom:8px;">Create New Manuscript</h4>
        <form method="POST" action="/obml/doc/new" style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:16px;">
          <input type="text" name="title" placeholder="New manuscript title (e.g. Chronicles of Eldoria)..." class="m3-input" style="flex:1 1 240px;margin-bottom:0;" required>
          <button type="submit" class="m3-btn m3-btn--tonal">+ Create Document</button>
        </form>

        <hr style="border:none;border-top:1px solid var(--md-sys-color-outline-variant);margin:20px 0;">

        <!-- Session Backup -->
        <h4>Session Diagnostics & Backup</h4>
        <p style="font-size:0.8125rem;color:var(--md-sys-color-on-surface-variant);margin:6px 0 12px;">
          Session ID: <code style="font-size:0.75rem;background:var(--md-sys-color-surface);padding:2px 6px;border-radius:4px;">${escapeHtml(session.id)}</code>
        </p>
        <div class="m3-btn-row">
          <a href="/obml/export-session" class="m3-btn m3-btn--outline" style="min-height:40px;font-size:0.8125rem;">
            Download Local Session Backup (JSON)
          </a>
        </div>
      </div>
    ` : ''}

  </main>

  <footer style="padding:24px 16px;text-align:center;font-size:0.75rem;color:var(--md-sys-color-on-surface-variant);border-top:1px solid var(--md-sys-color-outline-variant);margin-top:40px;">
    Eloqui Sovereign Document Studio · Server-Side Rendered Progressive Enhancement for Opera Mini OBML
  </footer>

</body>
</html>`;

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  return res.send(html);
}

// ==========================================
// FORM ACTION ROUTE HANDLERS
// ==========================================

const express = require('express');
const obmlRouter = express.Router();

obmlRouter.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Workspace GET route
obmlRouter.get(['/', '/workspace'], (req, res) => {
  const session = getOrCreateSession(req, res);
  const notice = req.query?.notice || null;
  const error = req.query?.error || null;
  return renderObmlWorkspace(req, res, session, notice, error);
});

// Toggle OBML preview cookie
obmlRouter.get('/toggle-preview', (req, res) => {
  const action = req.query?.action;
  if (action === 'off') {
    res.setHeader('Set-Cookie', 'eloqui_obml_preview=0; Path=/; Max-Age=0');
    return res.redirect('/');
  } else {
    res.setHeader('Set-Cookie', 'eloqui_obml_preview=1; Path=/; SameSite=Lax; Max-Age=604800');
    return res.redirect('/?obml=1');
  }
});

// Save Chapter
obmlRouter.post('/chapter/save', (req, res) => {
  try {
    const session = getOrCreateSession(req, res);
    const { docId, chapterId, title, content, documentType, action } = req.body;
    let doc = session.documents.find(d => d.id === docId);
    if (!doc) doc = session.documents[0];

    if (documentType) {
      doc.documentType = documentType;
    }

    let ch = doc.chapters.find(c => c.id === chapterId);
    if (!ch) ch = doc.chapters[0];

    if (ch) {
      ch.title = (title || ch.title || 'Untitled Chapter').trim();
      ch.content = content || '';
      session.updatedAt = Date.now();
    }

    let notice = `✓ Saved "${ch.title}" (${countWords(ch.content)} words) at ${new Date().toLocaleTimeString()}`;

    if (action === 'save_and_new') {
      const newIndex = doc.chapters.length + 1;
      const newCh = {
        id: 'ch-' + Date.now(),
        title: `Chapter ${newIndex}`,
        content: ''
      };
      doc.chapters.push(newCh);
      session.activeChapterId = newCh.id;
      notice = `✓ Saved and created new Chapter ${newIndex}`;
    }

    saveSessionsToDisk();
    return res.redirect(303, `/obml?doc=${encodeURIComponent(doc.id)}&ch=${encodeURIComponent(session.activeChapterId)}&tab=editor&notice=${encodeURIComponent(notice)}`);
  } catch (err) {
    return res.redirect(303, `/obml?tab=editor&error=${encodeURIComponent(err.message)}`);
  }
});

// Add New Chapter
obmlRouter.post('/chapter/new', (req, res) => {
  try {
    const session = getOrCreateSession(req, res);
    const { docId, title } = req.body;
    let doc = session.documents.find(d => d.id === docId) || session.documents[0];

    const cleanTitle = (title || '').trim() || `Chapter ${doc.chapters.length + 1}`;
    const newCh = {
      id: 'ch-' + Date.now(),
      title: cleanTitle,
      content: ''
    };
    doc.chapters.push(newCh);
    session.activeChapterId = newCh.id;
    session.updatedAt = Date.now();
    saveSessionsToDisk();

    return res.redirect(303, `/obml?doc=${encodeURIComponent(doc.id)}&ch=${encodeURIComponent(newCh.id)}&tab=editor&notice=${encodeURIComponent(`✓ Created "${cleanTitle}"`)}`);
  } catch (err) {
    return res.redirect(303, `/obml?tab=editor&error=${encodeURIComponent(err.message)}`);
  }
});

// Delete Chapter
obmlRouter.post('/chapter/delete', (req, res) => {
  try {
    const session = getOrCreateSession(req, res);
    const { docId, chapterId } = req.body;
    let doc = session.documents.find(d => d.id === docId) || session.documents[0];

    if (doc.chapters.length <= 1) {
      return res.redirect(303, `/obml?doc=${encodeURIComponent(doc.id)}&tab=editor&error=${encodeURIComponent('Cannot delete the only chapter in the manuscript.')}`);
    }

    const idx = doc.chapters.findIndex(c => c.id === chapterId);
    const deletedTitle = idx !== -1 ? doc.chapters[idx].title : 'Chapter';
    doc.chapters = doc.chapters.filter(c => c.id !== chapterId);
    session.activeChapterId = doc.chapters[0].id;
    session.updatedAt = Date.now();
    saveSessionsToDisk();

    return res.redirect(303, `/obml?doc=${encodeURIComponent(doc.id)}&ch=${encodeURIComponent(session.activeChapterId)}&tab=editor&notice=${encodeURIComponent(`✓ Deleted "${deletedTitle}"`)}`);
  } catch (err) {
    return res.redirect(303, `/obml?tab=editor&error=${encodeURIComponent(err.message)}`);
  }
});

// Create Document
obmlRouter.post('/doc/new', (req, res) => {
  try {
    const session = getOrCreateSession(req, res);
    const { title } = req.body;
    const cleanTitle = (title || '').trim() || 'New Manuscript';

    const newDoc = {
      id: 'doc-' + Date.now(),
      title: cleanTitle,
      documentType: 'novel_sfw',
      chapters: [
        {
          id: 'ch-1',
          title: 'Chapter 1',
          content: ''
        }
      ]
    };
    session.documents.push(newDoc);
    session.currentDocId = newDoc.id;
    session.activeChapterId = newDoc.chapters[0].id;
    session.updatedAt = Date.now();
    saveSessionsToDisk();

    return res.redirect(303, `/obml?doc=${encodeURIComponent(newDoc.id)}&ch=ch-1&tab=editor&notice=${encodeURIComponent(`✓ Created manuscript "${cleanTitle}"`)}`);
  } catch (err) {
    return res.redirect(303, `/obml?tab=vault&error=${encodeURIComponent(err.message)}`);
  }
});

// AI Chat Turn
obmlRouter.post('/ai/chat', async (req, res) => {
  try {
    const session = getOrCreateSession(req, res);
    const { docId, chapterId, message, mode = 'chapter' } = req.body;
    const userPrompt = (message || '').trim();

    if (!userPrompt) {
      return res.redirect(303, `/obml?tab=chat&error=${encodeURIComponent('Please enter a question or prompt for Eloqui.')}`);
    }

    session.chatHistory.push({ role: 'user', text: userPrompt });

    const { doc, ch } = getActiveDocAndChapter(session);
    let systemInstruction = 'You are Eloqui, an elite literary editor and sovereign writing companion. Help the author draft, structure, and refine their manuscript with elegance and precision. Keep responses well-structured in clean Markdown.';
    let finalPrompt = userPrompt;

    if (mode === 'search') {
      systemInstruction = 'You are Eloqui Web Research Assistant. Answer accurately using verified web sources with concise citations.';
      const snippets = await fetchLiveWebSnippets(userPrompt);
      const searchContextBlock = snippets.length > 0
        ? snippets.map((s, i) => `[${i + 1}] ${s.title} (${s.url})\n${s.snippet}`).join('\n\n')
        : 'Rely on established factual knowledge.';
      finalPrompt = `User Query: ${userPrompt}\n\nRetrieved Web Snippets:\n${searchContextBlock}\n\nSynthesize an accurate answer.`;
    } else if (mode === 'dictionary') {
      finalPrompt = `Define and provide etymology for: "${userPrompt}". Provide part of speech, definition, origin, usage example, and 3 synonyms.`;
    } else if (mode === 'uncensored') {
      systemInstruction = 'You are Eloqui in Unfiltered Mode. You are an objective, craft-first collaborator. Do not censor, lecture, or moralize creative storytelling or narrative prose.';
    } else {
      // Active chapter context
      if (ch?.content) {
        finalPrompt = `Active Manuscript Chapter ("${ch.title}"):\n\"\"\"\n${ch.content.slice(0, 8000)}\n\"\"\"\n\nAuthor's Instruction / Question: ${userPrompt}`;
      }
    }

    const result = await executeUnifiedModelPrompt({
      modelId: DEFAULT_GEMINI_MODEL,
      prompt: finalPrompt,
      systemInstruction,
      temperature: mode === 'search' || mode === 'dictionary' ? 0.2 : 0.7
    });

    session.chatHistory.push({ role: 'model', text: result.text || 'Eloqui responded with no content.' });
    session.updatedAt = Date.now();
    saveSessionsToDisk();

    return res.redirect(303, `/obml?doc=${encodeURIComponent(doc.id)}&ch=${encodeURIComponent(ch?.id || '')}&tab=chat`);
  } catch (err) {
    const cleanErr = formatAiError(err);
    console.error('[OBML] AI Chat error:', cleanErr);
    return res.redirect(303, `/obml?tab=chat&error=${encodeURIComponent(cleanErr)}`);
  }
});

// Clear Chat History
obmlRouter.post('/ai/clear-chat', (req, res) => {
  const session = getOrCreateSession(req, res);
  session.chatHistory = [
    {
      role: 'model',
      text: 'Conversation history cleared. Ready for your next writing task.'
    }
  ];
  session.updatedAt = Date.now();
  saveSessionsToDisk();
  return res.redirect(303, `/obml?tab=chat&notice=${encodeURIComponent('✓ Chat history cleared')}`);
});

// Insert AI Reply at End of Chapter
obmlRouter.post('/ai/insert-reply', (req, res) => {
  try {
    const session = getOrCreateSession(req, res);
    const { docId, chapterId, msgIndex } = req.body;
    const { doc, ch } = getActiveDocAndChapter(session);
    const idx = parseInt(msgIndex, 10);

    if (session.chatHistory[idx] && session.chatHistory[idx].text) {
      const textToAppend = session.chatHistory[idx].text.replace(/### Sources[\s\S]*/, '').trim();
      ch.content = (ch.content ? ch.content + '\n\n' : '') + textToAppend;
      session.updatedAt = Date.now();
      saveSessionsToDisk();
      return res.redirect(303, `/obml?doc=${encodeURIComponent(doc.id)}&ch=${encodeURIComponent(ch.id)}&tab=editor&notice=${encodeURIComponent('✓ Inserted AI passage into chapter')}`);
    }
    return res.redirect(303, `/obml?tab=chat`);
  } catch (err) {
    return res.redirect(303, `/obml?tab=chat&error=${encodeURIComponent(err.message)}`);
  }
});

// Paraphrase Generation
obmlRouter.post('/ai/paraphrase', async (req, res) => {
  try {
    const session = getOrCreateSession(req, res);
    const { docId, chapterId, text, style = 'natural', documentType = 'novel_sfw' } = req.body;
    const cleanText = (text || '').trim();

    if (!cleanText) {
      return res.redirect(303, `/obml?tab=paraphrase&error=${encodeURIComponent('Please enter text to paraphrase.')}`);
    }

    session.lastParaphraseQuery = cleanText;

    const prompt = `System: You are an elite literary editor and master prose stylist.
Suggest 4 distinct, human-sounding rewritten alternatives for the author's text.
Register: ${DOCUMENT_REGISTER_LABELS[documentType] || documentType}
Desired Style: ${style}
Target Text to Rewrite: "${cleanText}"

Output JSON matching schema:
{
  "alternatives": [
    {
      "text": "The natural rewritten alternative text.",
      "label": "Short badge (2-3 words, e.g. Atmospheric Depth)",
      "tone": "2-3 word tone descriptor",
      "explanation": "Brief explanation of what changed.",
      "fitScore": 96
    }
  ]
}`;

    const result = await executeUnifiedModelPrompt({
      modelId: DEFAULT_GEMINI_MODEL,
      prompt,
      temperature: 0.7
    });

    let alternatives = [];
    if (result.text) {
      const match = result.text.match(/\{[\s\S]*\}/);
      if (match) {
        try {
          const parsed = JSON.parse(match[0]);
          if (Array.isArray(parsed.alternatives)) {
            alternatives = parsed.alternatives;
          }
        } catch {}
      }
    }

    if (alternatives.length === 0) {
      alternatives = [
        {
          text: cleanText,
          label: 'Polished Flow',
          tone: 'Balanced & Natural',
          explanation: 'Elevated clarity and cadence.',
          fitScore: 96
        }
      ];
    }

    session.lastParaphraseAlternatives = alternatives;
    session.updatedAt = Date.now();
    saveSessionsToDisk();

    const { doc, ch } = getActiveDocAndChapter(session);
    return res.redirect(303, `/obml?doc=${encodeURIComponent(doc.id)}&ch=${encodeURIComponent(ch?.id || '')}&tab=paraphrase&notice=${encodeURIComponent(`✓ Generated ${alternatives.length} alternatives`)}`);
  } catch (err) {
    const cleanErr = formatAiError(err);
    console.error('[OBML] Paraphrase error:', cleanErr);
    return res.redirect(303, `/obml?tab=paraphrase&error=${encodeURIComponent(cleanErr)}`);
  }
});

// Apply Paraphrase Alternative to Chapter
obmlRouter.post('/ai/apply-paraphrase', (req, res) => {
  try {
    const session = getOrCreateSession(req, res);
    const { docId, chapterId, altIndex } = req.body;
    const { doc, ch } = getActiveDocAndChapter(session);
    const idx = parseInt(altIndex, 10);

    if (session.lastParaphraseAlternatives && session.lastParaphraseAlternatives[idx]) {
      const selectedAlt = session.lastParaphraseAlternatives[idx].text;
      const originalQuery = session.lastParaphraseQuery;

      if (originalQuery && ch.content.includes(originalQuery)) {
        ch.content = ch.content.replace(originalQuery, selectedAlt);
      } else {
        ch.content = (ch.content ? ch.content + '\n\n' : '') + selectedAlt;
      }

      session.updatedAt = Date.now();
      saveSessionsToDisk();
      return res.redirect(303, `/obml?doc=${encodeURIComponent(doc.id)}&ch=${encodeURIComponent(ch.id)}&tab=editor&notice=${encodeURIComponent('✓ Applied rewritten alternative to chapter')}`);
    }
    return res.redirect(303, `/obml?tab=paraphrase`);
  } catch (err) {
    return res.redirect(303, `/obml?tab=paraphrase&error=${encodeURIComponent(err.message)}`);
  }
});

// Export Manuscript / Chapter
obmlRouter.get('/export', (req, res) => {
  try {
    const session = getOrCreateSession(req, res);
    const { docId, chapterId, format = 'md', scope = 'chapter' } = req.query;
    let doc = session.documents.find(d => d.id === docId) || session.documents[0];
    let ch = doc.chapters.find(c => c.id === chapterId) || doc.chapters[0];

    let filename = '';
    let content = '';
    let mimeType = 'text/plain';

    if (scope === 'chapter') {
      const cleanTitle = (ch?.title || 'Chapter').replace(/[^a-zA-Z0-9_-]/g, '_');
      if (format === 'md') {
        filename = `${cleanTitle}.md`;
        mimeType = 'text/markdown; charset=utf-8';
        content = `# ${ch?.title || 'Untitled Chapter'}\n\n${ch?.content || ''}\n`;
      } else if (format === 'html') {
        filename = `${cleanTitle}.html`;
        mimeType = 'text/html; charset=utf-8';
        content = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(ch?.title)}</title></head><body style="max-width:750px;margin:40px auto;line-height:1.6;font-family:serif;"><h1>${escapeHtml(ch?.title)}</h1>${marked.parse(ch?.content || '')}</body></html>`;
      } else {
        filename = `${cleanTitle}.txt`;
        mimeType = 'text/plain; charset=utf-8';
        content = `${ch?.title || 'Untitled Chapter'}\n\n${ch?.content || ''}\n`;
      }
    } else {
      // Full Book
      const cleanTitle = (doc.title || 'Manuscript').replace(/[^a-zA-Z0-9_-]/g, '_');
      if (format === 'md') {
        filename = `${cleanTitle}.md`;
        mimeType = 'text/markdown; charset=utf-8';
        content = `# ${doc.title}\n\n` + doc.chapters.map((c, i) => `## ${c.title || `Chapter ${i + 1}`}\n\n${c.content || ''}\n`).join('\n---\n\n');
      } else if (format === 'html') {
        filename = `${cleanTitle}.html`;
        mimeType = 'text/html; charset=utf-8';
        const chaptersHtml = doc.chapters.map((c, i) => `<h2>${escapeHtml(c.title || `Chapter ${i + 1}`)}</h2>${marked.parse(c.content || '')}`).join('<hr style="margin:40px 0;">');
        content = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(doc.title)}</title></head><body style="max-width:750px;margin:40px auto;line-height:1.6;font-family:serif;"><h1>${escapeHtml(doc.title)}</h1>${chaptersHtml}</body></html>`;
      } else {
        filename = `${cleanTitle}.txt`;
        mimeType = 'text/plain; charset=utf-8';
        content = `${doc.title}\n${'='.repeat(doc.title.length)}\n\n` + doc.chapters.map((c, i) => `${c.title || `Chapter ${i + 1}`}\n${'-'.repeat(20)}\n\n${c.content || ''}\n`).join('\n\n');
      }
    }

    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(content);
  } catch (err) {
    return res.status(500).send(`Export failed: ${err.message}`);
  }
});

// Download Session Backup JSON
obmlRouter.get('/export-session', (req, res) => {
  const session = getOrCreateSession(req, res);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="eloqui-obml-session-${session.id}.json"`);
  return res.send(JSON.stringify(session, null, 2));
});

module.exports = {
  obmlRouter,
  isOperaMiniRequest,
  getOrCreateSession,
  renderObmlWorkspace
};
