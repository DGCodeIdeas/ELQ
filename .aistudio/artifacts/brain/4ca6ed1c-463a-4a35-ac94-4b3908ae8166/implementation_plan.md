# Writing Productivity Analytics & Gemini Review Mode

This implementation plan details the architecture, UI/UX flows, and technical design for two major features in Eloqui:
1. **Writing Productivity Analytics**: A dedicated, interactive analytics component featuring Recharts-grade visualizations (daily word counts, writing streak calendar, active session duration dials, and hourly velocity), available both as an expandable sidebar panel and a full-screen dashboard modal.
2. **Interactive Gemini Review Mode**: A comprehensive inspection engine that scans manuscript text using `'gemini-3.8-flash'` to identify and visually tag grammar, style, and clarity issues directly within the editor using the pre-configured `.review-highlight` CSS classes (`.review-error`, `.review-style`, `.review-clarity`), with inline quick-fix cards and synchronized drawer navigation.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> - **Chart Visualization Technology**: As confirmed, we will implement high-fidelity native SVG and Canvas interactive charts tailored for Angular (delivering Recharts-grade visual aesthetics, smooth bezier area curves, animated bar charts, hover crosshairs, and rich interactive tooltips without React bridge overhead).
> - **Analytics Surface**: The analytics component will be accessible as an **expandable sidebar panel** in the Eloqui workspace AND can expand to a **full-screen dashboard modal** via an expand toggle.
> - **Review Mode Interaction Model**: Supports all three confirmed modes:
>   - **Mode 1**: Clickable inline spans directly in the editor with quick-fix popover cards (Accept, Dismiss, Reason).
>   - **Mode 2**: Split inspection drawer with a synchronized scrolling list categorized by Grammar, Style, and Clarity.
>   - **Mode 3**: On-demand vs continuous auto-scan toggle.
> - **AI Model**: Backend linguistic reviews use `'gemini-3.8-flash'` with failover to `'gemini-flash-latest'` for sub-second analysis.

---

## 1. Overview & Core Concept

### Writing Productivity Analytics
Authors need clear visibility into their daily output, habit momentum, and focus intervals. The new Analytics component tracks:
- **Daily Word Count Trajectory**: 7-day and 30-day interactive bar and smooth-area trend charts showing net words added vs daily targets.
- **Writing Streaks & Habit Matrix**: Heatmap grid showing consecutive active days, current streak count, and longest streak record.
- **Active Session Duration & Pacing**: Live timer with session duration dial, average words-per-minute (WPM), and hourly writing bursts.
- **Goal Progress**: Visual ring progress tracking toward chapter and document targets with estimated time-to-completion.

### Gemini Review Mode
Writers want professional editorial feedback directly in their canvas without losing their place. Review Mode provides:
- A dedicated **"Review Mode" switch** in the editor toolbar and floating action bar.
- On activation, editor paragraphs are scanned through the Gemini API.
- Issues are tagged with DOM spans using the CSS classes defined in `index.html`:
  - `.review-highlight.review-error`: Crimson underline and soft red wash for grammatical, spelling, and punctuation errors.
  - `.review-highlight.review-style`: Purple underline and soft violet wash for tone, passive voice, or register improvements.
  - `.review-highlight.review-clarity`: Sky-blue underline and soft cyan wash for conciseness, redundancy, or awkward cadence.
- Clicking any highlight opens a floating card displaying the explanation, original text, replacement candidate, and an **"Accept"** / **"Dismiss"** button.

---

## 2. User Experience & Visual Design

### Design System & Theme Alignment
- Built entirely within Eloqui's **Warm Charcoal** (`#1a1917` / `#22211e`) and **Softened Cream** (`#f3efe6`) design palette.
- Strict anti-slop principles:
  - No candy pill enclosures on informational metrics.
  - Strict tabular figures (`tabular-nums font-mono`) for all statistics and timestamps.
  - Subtle 1px hairline dividers (`#363430`) and single-elevation surfaces (`#272522`).
  - WCAG AA contrast compliance across both light and warm dark modes.

### Layout & Placement
```
┌─────────────────────────────────────────────────────────────────────────────┐
│ Header: [Eloqui Wordmark] ── [History] [Review Mode] [Analytics] ── [Avatar]│
├───────────────────────────────┬───────────────────────────────┬─────────────┤
│ Library / Chapters            │ Editor Canvas                 │ Analytics / │
│ • Chapter 1: The Arrival      │ Elena stepped into the mist.  │ Assistant   │
│ • Chapter 2: Iron Foundry     │ [She dont know] ← .review-err │ • 7-Day Bar │
│                               │                               │ • Streaks   │
│                               │ Quick Card:                   │ • Duration  │
│                               │ "Change 'dont' to 'doesn't'"  │ • WPM Dial  │
│                               │ [Accept]  [Dismiss]           │             │
└───────────────────────────────┴───────────────────────────────┴─────────────┘
```

1. **Toolbar Switch**: A prominent pill-toggle `[Review Mode: ON/OFF]` in the editor header with issue counter badge `(12)`.
2. **Analytics Access**:
   - A dedicated **Analytics tab** (`📊`) in the right sidebar beside Eloqui AI.
   - An **"Expand to Fullscreen"** icon button to open the full-screen Analytics Dashboard modal with deep historical trends and exportable habit stats.
   - Quick launcher in the desktop top bar and mobile bottom navigation bar.

---

## 3. Key Product Decisions & Trade-Offs

| Decision | Chosen Approach | Rationale |
| :--- | :--- | :--- |
| **Chart Visualization** | Custom Angular SVG / Canvas components styled to Recharts aesthetics | Eliminates bundling heavy React dependencies (`react`, `react-dom`, `recharts`), zero hydration lag, full TypeScript signal reactivity, and instant responsive resizing. |
| **Highlight Persistence** | Non-destructive overlay / DOM range markers with clean plain-text synchronization | Ensures that accepting/dismissing an edit doesn't scramble contenteditable caret positions or corrupt undo/redo stacks. |
| **Review Execution** | Debounced chunked scanning via `/api/ai/review` (or `/api/ai/content-assist`) | Avoids exceeding token limits on 20,000-word chapters by prioritizing the active chapter and visible paragraphs first, then caching results. |
| **Session Tracking** | Client-side SessionTimerService storing active writing intervals in IndexedDB | Pauses session timer automatically after 2 minutes of typing inactivity to prevent false session bloat. |

---

## 4. Technical Architecture & Implementation Steps

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                          SYSTEM ARCHITECTURE                                │
└─────────────────────────────────────────────────────────────────────────────┘

       [ EditorComponent ] ◄──────────────► [ ReviewModeService ]
              │                                      │
              ▼                                      ▼
     DOM Highlight Spans                   /api/ai/review (Gemini)
     (.review-highlight)                             │
                                                     ▼
                                          Gemini 3.8 Flash SDK

       [ ProductivityAnalyticsComponent ] ◄─► [ AnalyticsService ]
              │                                      │
              ▼                                      ▼
     Native SVG/Canvas Charts                IndexedDB EloquiDB
     • Daily Word Count Bars                 (wordCountHistory,
     • Streak Heatmap Matrix                  sessionDurations)
     • Active Duration Dial
```

### Step 1: Session Duration & Analytics Service (`src/services/analytics.service.ts`)
- Track daily word additions (start of day vs current).
- Measure active writing session duration with automated idle detection (idle timeout at 120s).
- Compute daily writing streak (consecutive calendar days with $\ge 50$ words).
- Record hourly velocity (words written per hour) and calculate reading/speaking time forecasts.
- Persist sessions in IndexedDB `EloquiDB`.

### Step 2: Productivity Analytics Sidebar & Dashboard (`src/components/analytics/`)
- Create `ProductivityAnalyticsComponent`:
  - **Daily Words Bar Chart**: Interactive SVG bar chart with target threshold line, hover tooltips showing date and word delta.
  - **Streak & Heatmap Grid**: Calendar blocks representing writing activity over the past 30/90 days with streak badges.
  - **Session Duration & Speed Dial**: Visual circular progress arc for current writing sprint (e.g., 25m Pomodoro or 60m session), showing WPM and pace.
  - **Expandable Modal View**: Fullscreen expansion view for comprehensive monthly and manuscript-wide productivity trends.

### Step 3: Backend Review Endpoint (`server-api.cjs`)
- Update/extend `POST /api/ai/review` or `POST /api/ai/content-assist` with structured JSON output:
  - Exact snippet offsets / original string matches.
  - Suggestion replacement.
  - Classification: `grammar` (maps to `.review-error`), `style` (maps to `.review-style`), `clarity` (maps to `.review-clarity`).
  - 1-sentence plain-language rationale.

### Step 4: Editor Review Mode Integration (`src/components/editor/`)
- Add `isReviewModeActive` signal in `EditorComponent`.
- Implement highlight applicator:
  - Wraps detected phrases in `<span class="review-highlight review-{type}" data-suggestion-id="{id}">{text}</span>`.
  - Attaches click listener to open the floating quick-fix card.
  - Supports instant `Accept` (replaces span with accepted text and removes highlight) and `Dismiss` (unwraps span).
- Synchronize with the side inspection drawer with filter tabs: **All**, **Grammar**, **Style**, **Clarity**.
- Add toggle for on-demand scan vs auto-scan on pause.

---

## 5. Verification Plan

1. **Compilation**: Run `compile_applet` to verify zero TypeScript errors and complete template compilation.
2. **Review Mode Highlights**:
   - Verify that clicking "Review Mode" initiates Gemini scan.
   - Verify that errors render with `.review-highlight.review-error`, style with `.review-highlight.review-style`, and clarity with `.review-highlight.review-clarity`.
   - Verify clicking any highlight opens the quick-fix popover and accepting replaces the text accurately.
3. **Analytics Visualizations**:
   - Verify daily word counts display in the SVG bar chart with hover tooltips.
   - Verify active session duration increments while typing and pauses when idle.
   - Verify streak calculations reflect consecutive days.
   - Verify sidebar docking and fullscreen modal expansion.
4. **Theme & Responsiveness**:
   - Verify contrast in both Light Mode and Warm Charcoal Dark Mode.
   - Verify responsive behavior on mobile (bottom nav / drawer) and desktop.
