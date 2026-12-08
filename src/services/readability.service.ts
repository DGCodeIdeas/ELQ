import { Injectable, signal, computed } from '@angular/core';

export interface ReadabilityMetrics {
  // Counts
  characterCount: number;
  letterCount: number;
  wordCount: number;
  sentenceCount: number;
  syllableCount: number;
  complexWordCount: number; // Words with 3+ syllables

  // Averages
  avgWordsPerSentence: number;
  avgSyllablesPerWord: number;
  avgLettersPerWord: number;
  complexWordPercentage: number;

  // Readability Scores
  fleschReadingEase: number; // 0 to 100 (higher = easier)
  fleschKincaidGradeLevel: number; // US School Grade Level
  gunningFogIndex: number;
  colemanLiauIndex: number;
  automatedReadabilityIndex: number;

  // Qualitative interpretations
  readingEaseLabel: string;
  readingEaseColor: string; // M3 semantic tone class name
  gradeLevelEquivalent: string;
  typicalAgeRange: string;
  estimatedReadingTimeMinutes: number;

  // Sentence distribution
  shortSentencesCount: number; // < 12 words
  mediumSentencesCount: number; // 12 - 24 words
  longSentencesCount: number; // > 24 words
  longestSentences: { text: string; wordCount: number }[];
}

export type AudienceLevelId =
  | 'middle_grade'
  | 'young_adult'
  | 'general_fiction'
  | 'literary_fiction'
  | 'academic_tech'
  | 'casual_web';

export interface AudienceProfile {
  id: AudienceLevelId;
  name: string;
  shortLabel: string;
  description: string;
  targetGradeMin: number;
  targetGradeMax: number;
  targetFleschMin: number;
  targetFleschMax: number;
  benchmarkExamples: string;
  recommendedSentenceLength: string;
}

export interface AudienceMatchResult {
  status: 'optimal' | 'slightly_dense' | 'too_dense' | 'slightly_simple' | 'too_simple';
  label: string;
  badgeClass: string; // M3 callout tone token
  badgeBg: string;
  message: string;
  actionableTip: string;
  deltaGrade: number;
}

export const AUDIENCE_PROFILES: AudienceProfile[] = [
  {
    id: 'middle_grade',
    name: 'Middle Grade (Ages 8–12)',
    shortLabel: 'Middle Grade',
    description: 'Adventurous, accessible prose for late-elementary to middle school readers.',
    targetGradeMin: 4.0,
    targetGradeMax: 6.5,
    targetFleschMin: 75,
    targetFleschMax: 90,
    benchmarkExamples: 'Percy Jackson, Roald Dahl, Harry Potter (Books 1–2)',
    recommendedSentenceLength: '10–14 words'
  },
  {
    id: 'young_adult',
    name: 'Young Adult (Ages 12–16)',
    shortLabel: 'Young Adult',
    description: 'Punchy, emotionally resonant pacing with moderate syntactic complexity.',
    targetGradeMin: 6.0,
    targetGradeMax: 8.5,
    targetFleschMin: 65,
    targetFleschMax: 80,
    benchmarkExamples: 'The Hunger Games, Divergent, John Green, Leigh Bardugo',
    recommendedSentenceLength: '12–17 words'
  },
  {
    id: 'general_fiction',
    name: 'Commercial & Bestseller Fiction',
    shortLabel: 'Commercial Fiction',
    description: 'Gold-standard balance for broad adult fiction, thrillers, romance, and memoirs.',
    targetGradeMin: 7.0,
    targetGradeMax: 9.5,
    targetFleschMin: 60,
    targetFleschMax: 75,
    benchmarkExamples: 'Stephen King, Dan Brown, Gillian Flynn, Colleen Hoover',
    recommendedSentenceLength: '14–19 words'
  },
  {
    id: 'literary_fiction',
    name: 'Literary & Complex Fiction',
    shortLabel: 'Literary Fiction',
    description: 'Rich cadence, layered metaphors, multi-clause periods, and elevated vocabulary.',
    targetGradeMin: 9.5,
    targetGradeMax: 13.0,
    targetFleschMin: 45,
    targetFleschMax: 62,
    benchmarkExamples: 'Toni Morrison, Cormac McCarthy, Donna Tartt, Hilary Mantel',
    recommendedSentenceLength: '18–26 words'
  },
  {
    id: 'academic_tech',
    name: 'Academic & Non-Fiction',
    shortLabel: 'Academic / Technical',
    description: 'Dense analysis, specialized domain terminology, citations, and formal discourse.',
    targetGradeMin: 12.0,
    targetGradeMax: 18.0,
    targetFleschMin: 30,
    targetFleschMax: 50,
    benchmarkExamples: 'Scientific papers, University Press monographs, Law Reviews',
    recommendedSentenceLength: '20–30 words'
  },
  {
    id: 'casual_web',
    name: 'Casual Web & Serial Fiction',
    shortLabel: 'Casual / Web Serial',
    description: 'Crisp, scannable reading optimized for mobile screens and quick narrative consumption.',
    targetGradeMin: 5.0,
    targetGradeMax: 7.5,
    targetFleschMin: 70,
    targetFleschMax: 88,
    benchmarkExamples: 'Royal Road, Wattpad, Substack newsletters, AO3 serials',
    recommendedSentenceLength: '11–15 words'
  }
];

@Injectable({
  providedIn: 'root'
})
export class ReadabilityService {
  readonly profiles = AUDIENCE_PROFILES;

  readonly selectedAudienceId = signal<AudienceLevelId>(this.getInitialAudience());

  readonly currentAudienceProfile = computed(() => {
    const id = this.selectedAudienceId();
    return this.profiles.find((p) => p.id === id) || this.profiles[2];
  });

  setTargetAudience(audienceId: AudienceLevelId) {
    this.selectedAudienceId.set(audienceId);
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        localStorage.setItem('doc_target_audience_level', audienceId);
      } catch {
        // Ignore storage exceptions
      }
    }
  }

  private getInitialAudience(): AudienceLevelId {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const saved = localStorage.getItem('doc_target_audience_level') as AudienceLevelId;
        if (saved && AUDIENCE_PROFILES.some((p) => p.id === saved)) {
          return saved;
        }
      } catch {
        // Fallback
      }
    }
    return 'general_fiction';
  }

  /**
   * Main analysis function: computes comprehensive readability metrics for any HTML or text input.
   */
  analyzeText(rawInput: string): ReadabilityMetrics {
    if (!rawInput || !rawInput.trim()) {
      return this.getEmptyMetrics();
    }

    const plainText = this.stripHtml(rawInput);
    if (!plainText.trim()) {
      return this.getEmptyMetrics();
    }

    const sentences = this.splitIntoSentences(plainText);
    const words = this.extractWords(plainText);

    const wordCount = words.length;
    if (wordCount === 0) {
      return this.getEmptyMetrics();
    }

    const sentenceCount = Math.max(1, sentences.length);
    const characterCount = plainText.length;
    const letterCount = plainText.replace(/[^a-zA-Z]/g, '').length;

    let totalSyllables = 0;
    let complexWordCount = 0;

    for (const word of words) {
      const syl = this.countSyllables(word);
      totalSyllables += syl;
      if (syl >= 3) {
        complexWordCount++;
      }
    }

    const avgWordsPerSentence = wordCount / sentenceCount;
    const avgSyllablesPerWord = totalSyllables / wordCount;
    const avgLettersPerWord = letterCount / wordCount;
    const complexWordPercentage = (complexWordCount / wordCount) * 100;

    let fleschReadingEase = 206.835 - 1.015 * avgWordsPerSentence - 84.6 * avgSyllablesPerWord;
    fleschReadingEase = Math.max(0, Math.min(100, Math.round(fleschReadingEase * 10) / 10));

    let fleschKincaidGradeLevel = 0.39 * avgWordsPerSentence + 11.8 * avgSyllablesPerWord - 15.59;
    fleschKincaidGradeLevel = Math.max(0, Math.round(fleschKincaidGradeLevel * 10) / 10);

    let gunningFogIndex = 0.4 * (avgWordsPerSentence + complexWordPercentage);
    gunningFogIndex = Math.max(0, Math.round(gunningFogIndex * 10) / 10);

    const L = (letterCount / wordCount) * 100;
    const S = (sentenceCount / wordCount) * 100;
    let colemanLiauIndex = 0.0588 * L - 0.296 * S - 15.8;
    colemanLiauIndex = Math.max(0, Math.round(colemanLiauIndex * 10) / 10);

    let automatedReadabilityIndex = 4.71 * (letterCount / wordCount) + 0.5 * avgWordsPerSentence - 21.43;
    automatedReadabilityIndex = Math.max(0, Math.round(automatedReadabilityIndex * 10) / 10);

    let shortSentencesCount = 0;
    let mediumSentencesCount = 0;
    let longSentencesCount = 0;

    const sentenceDetails: { text: string; wordCount: number }[] = [];

    for (const s of sentences) {
      const sWords = this.extractWords(s);
      const count = sWords.length;
      if (count === 0) continue;

      if (count < 12) shortSentencesCount++;
      else if (count <= 24) mediumSentencesCount++;
      else longSentencesCount++;

      sentenceDetails.push({
        text: s.trim(),
        wordCount: count
      });
    }

    sentenceDetails.sort((a, b) => b.wordCount - a.wordCount);
    const longestSentences = sentenceDetails.slice(0, 3);

    const interpretations = this.interpretFleschScore(fleschReadingEase, fleschKincaidGradeLevel);

    return {
      characterCount,
      letterCount,
      wordCount,
      sentenceCount,
      syllableCount: totalSyllables,
      complexWordCount,
      avgWordsPerSentence: Math.round(avgWordsPerSentence * 10) / 10,
      avgSyllablesPerWord: Math.round(avgSyllablesPerWord * 100) / 100,
      avgLettersPerWord: Math.round(avgLettersPerWord * 10) / 10,
      complexWordPercentage: Math.round(complexWordPercentage * 10) / 10,
      fleschReadingEase,
      fleschKincaidGradeLevel,
      gunningFogIndex,
      colemanLiauIndex,
      automatedReadabilityIndex,
      readingEaseLabel: interpretations.readingEaseLabel,
      readingEaseColor: interpretations.readingEaseColor,
      gradeLevelEquivalent: interpretations.gradeLevelEquivalent,
      typicalAgeRange: interpretations.typicalAgeRange,
      estimatedReadingTimeMinutes: Math.max(1, Math.ceil(wordCount / 200)),
      shortSentencesCount,
      mediumSentencesCount,
      longSentencesCount,
      longestSentences
    };
  }

  /**
   * Matches calculated metrics against a selected audience profile and gives actionable feedback.
   */
  evaluateAudienceMatch(metrics: ReadabilityMetrics, profile: AudienceProfile): AudienceMatchResult {
    if (metrics.wordCount < 15) {
      return {
        status: 'optimal',
        label: 'Awaiting Content',
        badgeClass: 'm3-callout--neutral',
        badgeBg: '#64748b',
        message: 'Write a few paragraphs to calculate audience calibration.',
        actionableTip: 'At least 50–100 words provide optimal statistical accuracy.',
        deltaGrade: 0
      };
    }

    const currentGrade = metrics.fleschKincaidGradeLevel;
    const targetMid = (profile.targetGradeMin + profile.targetGradeMax) / 2;
    const deltaGrade = Math.round((currentGrade - targetMid) * 10) / 10;

    if (currentGrade >= profile.targetGradeMin && currentGrade <= profile.targetGradeMax) {
      return {
        status: 'optimal',
        label: 'Optimal Audience Match',
        badgeClass: 'm3-callout--success',
        badgeBg: '#10b981',
        message: `Your prose matches the complexity level of typical ${profile.shortLabel} works.`,
        actionableTip: `Current sentence rhythm (${metrics.avgWordsPerSentence} words/sentence) and vocabulary fit comfortably within ${profile.recommendedSentenceLength}.`,
        deltaGrade
      };
    }

    if (currentGrade > profile.targetGradeMax + 2.5) {
      return {
        status: 'too_dense',
        label: 'Significantly Too Dense',
        badgeClass: 'm3-callout--danger',
        badgeBg: '#f43f5e',
        message: `Grade ${currentGrade} is much higher than the ${profile.targetGradeMin}–${profile.targetGradeMax} target for ${profile.shortLabel}.`,
        actionableTip: `Average sentence length is ${metrics.avgWordsPerSentence} words (target is ${profile.recommendedSentenceLength}). Split multi-clause sentences and replace high-syllable terms.`,
        deltaGrade
      };
    }

    if (currentGrade > profile.targetGradeMax) {
      return {
        status: 'slightly_dense',
        label: 'Slightly Dense for Audience',
        badgeClass: 'm3-callout--warning',
        badgeBg: '#f59e0b',
        message: `Grade ${currentGrade} slightly exceeds the ${profile.targetGradeMin}–${profile.targetGradeMax} range for ${profile.shortLabel}.`,
        actionableTip: `A few longer sentences or polysyllabic words are elevating the score. Review the longest sentences flagged below.`,
        deltaGrade
      };
    }

    if (currentGrade < profile.targetGradeMin - 2.5) {
      return {
        status: 'too_simple',
        label: 'Substantially Too Simple',
        badgeClass: 'm3-callout--info',
        badgeBg: '#3b82f6',
        message: `Grade ${currentGrade} is noticeably below the ${profile.targetGradeMin}–${profile.targetGradeMax} expectation for ${profile.shortLabel}.`,
        actionableTip: `Prose may feel overly choppy or repetitive. Consider combining short simple sentences to build narrative cadence.`,
        deltaGrade
      };
    }

    return {
      status: 'slightly_simple',
      label: 'Slightly More Accessible',
      badgeClass: 'm3-callout--info',
      badgeBg: '#0ea5e9',
      message: `Grade ${currentGrade} is slightly below the ${profile.targetGradeMin}–${profile.targetGradeMax} target, making it very quick and accessible.`,
      actionableTip: `Easy to read, but you have room to introduce more nuanced sentence structures if you want richer narrative texture.`,
      deltaGrade
    };
  }

  private stripHtml(html: string): string {
    return html
      .replace(/<br\s*[\/]?>/gi, '\n')
      .replace(/<\/(p|div|h[1-6]|li|blockquote)>/gi, '.\n')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\s+/g, ' ')
      .trim();
  }

  private splitIntoSentences(text: string): string[] {
    if (!text.trim()) return [];

    const protectedText = text
      .replace(/\bMr\./gi, 'Mr__DOT__')
      .replace(/\bMrs\./gi, 'Mrs__DOT__')
      .replace(/\bMs\./gi, 'Ms__DOT__')
      .replace(/\bDr\./gi, 'Dr__DOT__')
      .replace(/\bProf\./gi, 'Prof__DOT__')
      .replace(/\bSt\./gi, 'St__DOT__')
      .replace(/\bSr\./gi, 'Sr__DOT__')
      .replace(/\bJr\./gi, 'Jr__DOT__')
      .replace(/\be\.g\./gi, 'eg__DOT__')
      .replace(/\bi\.e\./gi, 'ie__DOT__')
      .replace(/\betc\./gi, 'etc__DOT__')
      .replace(/\bvs\./gi, 'vs__DOT__')
      .replace(/\bapprox\./gi, 'approx__DOT__')
      .replace(/\bNo\./gi, 'No__DOT__')
      .replace(/(\d+)\.(\d+)/g, '$1__DECIMAL__$2')
      .replace(/\.{3,}/g, '__ELLIPSIS__');

    const rawSentences = protectedText.split(/(?<=[.!?])\s+(?=[A-Z0-9"“'‘—])|[\r\n]+/);

    const cleanSentences: string[] = [];
    for (const raw of rawSentences) {
      const restored = raw
        .replace(/__DOT__/g, '.')
        .replace(/__DECIMAL__/g, '.')
        .replace(/__ELLIPSIS__/g, '...')
        .trim();

      if (restored && /[a-zA-Z0-9]/.test(restored)) {
        cleanSentences.push(restored);
      }
    }

    return cleanSentences.length > 0 ? cleanSentences : [text.trim()];
  }

  private extractWords(text: string): string[] {
    const matched = text.match(/[a-zA-Z0-9]+(?:'[a-zA-Z0-9]+)?/g);
    return matched ? matched.filter((w) => w.length > 0) : [];
  }

  countSyllables(rawWord: string): number {
    const word = rawWord.toLowerCase().replace(/[^a-z]/g, '');
    if (!word) return 0;
    if (word.length <= 3) return 1;

    let clean = word;

    if (clean.endsWith('e')) {
      if (clean.length > 2 && clean.endsWith('le') && !/[aeiouy]/.test(clean[clean.length - 3])) {
        // Keep syllable
      } else {
        clean = clean.slice(0, -1);
      }
    }

    if (clean.endsWith('ed')) {
      if (!clean.endsWith('ted') && !clean.endsWith('ded')) {
        clean = clean.slice(0, -2);
      }
    }

    if (clean.endsWith('es')) {
      if (!/(?:s|z|ch|sh)es$/.test(clean)) {
        clean = clean.slice(0, -2);
      }
    }

    const vowelMatches = clean.match(/[aeiouy]+/g);
    let count = vowelMatches ? vowelMatches.length : 0;

    if (/ia|io|iu|eo|ua|uo/.test(clean)) {
      count++;
    }

    return Math.max(1, count);
  }

  private interpretFleschScore(fre: number, grade: number): {
    readingEaseLabel: string;
    readingEaseColor: string;
    gradeLevelEquivalent: string;
    typicalAgeRange: string;
  } {
    let readingEaseLabel = 'Standard / Plain English';
    let readingEaseColor = 'm3-tone--success';

    if (fre >= 90) {
      readingEaseLabel = 'Very Easy / Conversational';
      readingEaseColor = 'm3-tone--success';
    } else if (fre >= 80) {
      readingEaseLabel = 'Easy / Plain English';
      readingEaseColor = 'm3-tone--success';
    } else if (fre >= 70) {
      readingEaseLabel = 'Fairly Easy / Fluid';
      readingEaseColor = 'm3-tone--success';
    } else if (fre >= 60) {
      readingEaseLabel = 'Standard / Commercial';
      readingEaseColor = 'm3-tone--success';
    } else if (fre >= 50) {
      readingEaseLabel = 'Fairly Difficult / Sophisticated';
      readingEaseColor = 'm3-tone--warning';
    } else if (fre >= 30) {
      readingEaseLabel = 'Difficult / Academic';
      readingEaseColor = 'm3-tone--info';
    } else {
      readingEaseLabel = 'Very Difficult / Technical';
      readingEaseColor = 'm3-tone--danger';
    }

    let gradeLevelEquivalent = '8th & 9th Grade';
    let typicalAgeRange = '13–15 years old';

    if (grade < 5) {
      gradeLevelEquivalent = '3rd–4th Grade (Elementary)';
      typicalAgeRange = '8–10 years old';
    } else if (grade < 7) {
      gradeLevelEquivalent = '5th–6th Grade (Middle School)';
      typicalAgeRange = '10–12 years old';
    } else if (grade < 9) {
      gradeLevelEquivalent = '7th–8th Grade (Junior High)';
      typicalAgeRange = '12–14 years old';
    } else if (grade < 11) {
      gradeLevelEquivalent = '9th–10th Grade (High School)';
      typicalAgeRange = '14–16 years old';
    } else if (grade < 13) {
      gradeLevelEquivalent = '11th–12th Grade (Senior High)';
      typicalAgeRange = '16–18 years old';
    } else if (grade < 16) {
      gradeLevelEquivalent = 'College Undergraduate';
      typicalAgeRange = '18–22 years old';
    } else {
      gradeLevelEquivalent = 'College Graduate / Professional';
      typicalAgeRange = '22+ years old';
    }

    return {
      readingEaseLabel,
      readingEaseColor,
      gradeLevelEquivalent,
      typicalAgeRange
    };
  }

  private getEmptyMetrics(): ReadabilityMetrics {
    return {
      characterCount: 0,
      letterCount: 0,
      wordCount: 0,
      sentenceCount: 0,
      syllableCount: 0,
      complexWordCount: 0,
      avgWordsPerSentence: 0,
      avgSyllablesPerWord: 0,
      avgLettersPerWord: 0,
      complexWordPercentage: 0,
      fleschReadingEase: 100,
      fleschKincaidGradeLevel: 0,
      gunningFogIndex: 0,
      colemanLiauIndex: 0,
      automatedReadabilityIndex: 0,
      readingEaseLabel: 'No Text Analyzed',
      readingEaseColor: 'm3-tone--neutral',
      gradeLevelEquivalent: 'N/A',
      typicalAgeRange: 'N/A',
      estimatedReadingTimeMinutes: 0,
      shortSentencesCount: 0,
      mediumSentencesCount: 0,
      longSentencesCount: 0,
      longestSentences: []
    };
  }
}
