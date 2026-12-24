export type ProseCategory =
  | 'grammar'
  | 'spelling'
  | 'homophone'
  | 'preposition'
  | 'agreement'
  | 'punctuation'
  | 'compounding'
  | 'casing'
  | 'redundancy'
  | 'style'
  | 'clarity'
  | 'tone';

export type ProseSeverity = 'critical' | 'suggestion';

export type ProsePackId =
  | 'spelling_typos'
  | 'homophones_confused'
  | 'prepositions_verbs'
  | 'prepositions_adjectives'
  | 'prepositions_nouns'
  | 'agreement_modals'
  | 'punctuation_apostrophes'
  | 'comma_splices'
  | 'compounding_hyphenation'
  | 'casing_proper'
  | 'redundancy_conciseness'
  | 'plain_english_clarity'
  | 'style_cliches'
  | 'passive_long'
  | 'typography'
  | 'formal_encyclopedia'
  | 'creative_eprime';

export type ProsePackGroup = 'accuracy' | 'prepositions' | 'style' | 'specialized';

export interface ProsePackDefinition {
  id: ProsePackId;
  label: string;
  shortLabel: string;
  group: ProsePackGroup;
  defaultEnabled: boolean;
  advisoryOnly: boolean;
  description: string;
  categoryHint: ProseCategory;
}

export interface ProseRuleExample {
  wrong: string;
  right: string;
  note?: string;
}

export interface OfflineProseRule {
  id: string;
  packId: ProsePackId;
  category: ProseCategory;
  severity: ProseSeverity;
  pattern: RegExp;
  suggestion: string;
  explanation: string;
  advisoryOnly?: boolean;
  preserveCase?: boolean;
  skipInQuotes?: boolean;
  refId?: string;
  example?: ProseRuleExample;
}

export interface PrepositionRefEntry {
  id: string;
  cat: 'Prepositions';
  subGroup: 'Verbs' | 'Adjectives' | 'Nouns & Phrases';
  slug: 'prepositions';
  packId: ProsePackId;
  title: string;
  quick: string;
  wrong: string;
  right: string;
  note?: string;
}

export const PROSE_RULE_PACKS: ProsePackDefinition[] = [
  {
    id: 'spelling_typos',
    label: 'Misspellings & Typos',
    shortLabel: 'Spelling',
    group: 'accuracy',
    defaultEnabled: true,
    advisoryOnly: false,
    description: 'High-frequency misspellings, doubled letters, transposed vowels, and stray typos.',
    categoryHint: 'spelling'
  },
  {
    id: 'homophones_confused',
    label: 'Confused Homophones & Word Choice',
    shortLabel: 'Word choice',
    group: 'accuracy',
    defaultEnabled: true,
    advisoryOnly: false,
    description: 'Contextual fixes for sound-alikes (their/they\'re, your/you\'re, then/than, lose/loose) and malapropisms.',
    categoryHint: 'homophone'
  },
  {
    id: 'agreement_modals',
    label: 'Subject-Verb & Modal Verbs',
    shortLabel: 'Agreement',
    group: 'accuracy',
    defaultEnabled: true,
    advisoryOnly: false,
    description: 'Modal + "of" slips, indefinite pronouns, auxiliary doubles, and basic agreement fixes.',
    categoryHint: 'agreement'
  },
  {
    id: 'punctuation_apostrophes',
    label: 'Punctuation & Apostrophes',
    shortLabel: 'Punctuation',
    group: 'accuracy',
    defaultEnabled: true,
    advisoryOnly: false,
    description: 'Missing contraction apostrophes, spacing before marks, double punctuation, and -ly hyphens.',
    categoryHint: 'punctuation'
  },
  {
    id: 'compounding_hyphenation',
    label: 'Compounding & Hyphenation',
    shortLabel: 'Compounding',
    group: 'accuracy',
    defaultEnabled: true,
    advisoryOnly: false,
    description: 'Open, closed, and hyphenated forms such as checkbox, decision-making, and everyday.',
    categoryHint: 'compounding'
  },
  {
    id: 'casing_proper',
    label: 'Casing & Proper Nouns',
    shortLabel: 'Casing',
    group: 'accuracy',
    defaultEnabled: true,
    advisoryOnly: false,
    description: 'Standard capitalization for acronyms, nationalities, holidays, proper places, and standalone "I".',
    categoryHint: 'casing'
  },
  {
    id: 'prepositions_verbs',
    label: 'Prepositions — Verbs',
    shortLabel: 'Prep · Verb',
    group: 'prepositions',
    defaultEnabled: true,
    advisoryOnly: false,
    description: 'Dependent prepositions after verbs (depend on, arrive at/in, listen to, discuss).',
    categoryHint: 'preposition'
  },
  {
    id: 'prepositions_adjectives',
    label: 'Prepositions — Adjectives',
    shortLabel: 'Prep · Adj',
    group: 'prepositions',
    defaultEnabled: true,
    advisoryOnly: false,
    description: 'Dependent prepositions after adjectives (interested in, afraid of, good at, different from).',
    categoryHint: 'preposition'
  },
  {
    id: 'prepositions_nouns',
    label: 'Prepositions — Nouns & Phrases',
    shortLabel: 'Prep · Noun',
    group: 'prepositions',
    defaultEnabled: true,
    advisoryOnly: false,
    description: 'Fixed prepositional phrases (by mistake, on purpose, by accident, in addition, regarding).',
    categoryHint: 'preposition'
  },
  {
    id: 'redundancy_conciseness',
    label: 'Wordiness & Redundancy',
    shortLabel: 'Redundancy',
    group: 'style',
    defaultEnabled: true,
    advisoryOnly: false,
    description: 'Pleonasms and duplicate modifiers (repeat again, past history, free gift, in order to).',
    categoryHint: 'redundancy'
  },
  {
    id: 'plain_english_clarity',
    label: 'Plain English Simplifier',
    shortLabel: 'Plain English',
    group: 'style',
    defaultEnabled: true,
    advisoryOnly: true,
    description: 'Replaces bureaucratic and legalistic phrasing with crisp, direct wording.',
    categoryHint: 'clarity'
  },
  {
    id: 'style_cliches',
    label: 'Clichés, Hedges & Intensifiers',
    shortLabel: 'Style & Tone',
    group: 'style',
    defaultEnabled: true,
    advisoryOnly: true,
    description: 'Weak "very +" pairs, worn clichés, casual hedges, and filler adverbs.',
    categoryHint: 'style'
  },
  {
    id: 'comma_splices',
    label: 'Comma Splice Heuristics',
    shortLabel: 'Comma splice',
    group: 'style',
    defaultEnabled: true,
    advisoryOnly: true,
    description: 'Dialogue-safe advisory check for independent clauses joined only by a comma.',
    categoryHint: 'punctuation'
  },
  {
    id: 'passive_long',
    label: 'Passive Voice & Long Sentences',
    shortLabel: 'Pacing',
    group: 'style',
    defaultEnabled: true,
    advisoryOnly: true,
    description: 'Highlights passive verb constructions and sentences over 32 words.',
    categoryHint: 'clarity'
  },
  {
    id: 'typography',
    label: 'Typography & Smart Quotes',
    shortLabel: 'Typography',
    group: 'specialized',
    defaultEnabled: false,
    advisoryOnly: true,
    description: 'Flags straight ellipses (...), double hyphens (--), and inconsistent apostrophe styles.',
    categoryHint: 'punctuation'
  },
  {
    id: 'formal_encyclopedia',
    label: 'Formal / Encyclopedia Mode',
    shortLabel: 'Formal',
    group: 'specialized',
    defaultEnabled: false,
    advisoryOnly: true,
    description: 'Flags contractions and vague time words ("currently", "12 am") for formal reports.',
    categoryHint: 'tone'
  },
  {
    id: 'creative_eprime',
    label: 'Creative Craft: E-Prime',
    shortLabel: 'E-Prime',
    group: 'specialized',
    defaultEnabled: false,
    advisoryOnly: true,
    description: 'Optional craft mode highlighting "to be" verbs to inspire vivid action writing.',
    categoryHint: 'style'
  }
];

export const PROSE_PACK_MAP = new Map<ProsePackId, ProsePackDefinition>(
  PROSE_RULE_PACKS.map(p => [p.id, p])
);

export const DEFAULT_DISABLED_PACKS: ProsePackId[] = PROSE_RULE_PACKS
  .filter(p => !p.defaultEnabled)
  .map(p => p.id);

export const PROSE_PRESETS: Array<{ id: 'defaults' | 'balanced' | 'exam' | 'all'; label: string; disabled: ProsePackId[] }> = [
  {
    id: 'defaults',
    label: 'Defaults',
    disabled: DEFAULT_DISABLED_PACKS
  },
  {
    id: 'balanced',
    label: 'Balanced fiction',
    disabled: ['plain_english_clarity', 'style_cliches', 'comma_splices', 'passive_long', 'typography', 'formal_encyclopedia', 'creative_eprime']
  },
  {
    id: 'exam',
    label: 'Strict exam',
    disabled: ['creative_eprime']
  },
  {
    id: 'all',
    label: 'Enable all',
    disabled: []
  }
];

export const OFFLINE_PROSE_RULES: OfflineProseRule[] = [
  // --- 1. Misspellings & Typos ---
  { id: 'sp-definately', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bdefinately\b/gi, suggestion: 'definitely', explanation: 'Common misspelling ("finite" is inside definitely).', example: { wrong: 'I will definately attend.', right: 'I will definitely attend.' } },
  { id: 'sp-seperate', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bseperate\b/gi, suggestion: 'separate', explanation: 'Spelled with "a" in the middle ("a rat" inside separate).', example: { wrong: 'Keep them seperate.', right: 'Keep them separate.' } },
  { id: 'sp-recieve', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\brecieve\b/gi, suggestion: 'receive', explanation: '"i" before "e" except after "c".' },
  { id: 'sp-recieved', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\brecieved\b/gi, suggestion: 'received', explanation: '"i" before "e" except after "c".' },
  { id: 'sp-beleive', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bbeleive\b/gi, suggestion: 'believe', explanation: 'Transposed "ie" vowel pair.' },
  { id: 'sp-achive', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bachive\b/gi, suggestion: 'achieve', explanation: 'Missing "e" before "v" in achieve.' },
  { id: 'sp-acheive', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bacheive\b/gi, suggestion: 'achieve', explanation: 'Spelled "ie" after "ch".' },
  { id: 'sp-occured', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\boccured\b/gi, suggestion: 'occurred', explanation: 'Double "r" in past tense.' },
  { id: 'sp-occuring', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\boccuring\b/gi, suggestion: 'occurring', explanation: 'Double "r" before "-ing".' },
  { id: 'sp-occassion', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\boccassion\b/gi, suggestion: 'occasion', explanation: 'Double "c", single "s".' },
  { id: 'sp-accomodate', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\baccomodate\b/gi, suggestion: 'accommodate', explanation: 'Double "c" and double "m".' },
  { id: 'sp-embarass', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bembarass\b/gi, suggestion: 'embarrass', explanation: 'Double "r" and double "s".' },
  { id: 'sp-enviroment', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\benviroment\b/gi, suggestion: 'environment', explanation: 'Keep the silent "n" before "m".' },
  { id: 'sp-goverment', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bgoverment\b/gi, suggestion: 'government', explanation: 'Keep the "n" before "m".' },
  { id: 'sp-neccessary', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bneccessary\b/gi, suggestion: 'necessary', explanation: 'One "c", two "s"s (one collar, two sleeves).' },
  { id: 'sp-necesary', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bnecesary\b/gi, suggestion: 'necessary', explanation: 'One "c", two "s"s.' },
  { id: 'sp-untill', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\buntill\b/gi, suggestion: 'until', explanation: 'Single "l" at the end.' },
  { id: 'sp-wierd', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bwierd\b/gi, suggestion: 'weird', explanation: 'Exception to the "i before e" rule.' },
  { id: 'sp-alot', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\balot\b/gi, suggestion: 'a lot', explanation: 'Always written as two words.' },
  { id: 'sp-teh', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bteh\b/gi, suggestion: 'the', explanation: 'Transposed letters.' },
  { id: 'sp-wich', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bwich\b/gi, suggestion: 'which', explanation: 'Missing "h".' },
  { id: 'sp-tommorow', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\btommorow\b/gi, suggestion: 'tomorrow', explanation: 'Single "m", double "r".' },
  { id: 'sp-tomorow', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\btomorow\b/gi, suggestion: 'tomorrow', explanation: 'Single "m", double "r".' },
  { id: 'sp-refered', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\brefered\b/gi, suggestion: 'referred', explanation: 'Double "r" before "-ed".' },
  { id: 'sp-publically', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bpublically\b/gi, suggestion: 'publicly', explanation: 'Standard adverb form is "publicly".' },
  { id: 'sp-rythm', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\brythm\b/gi, suggestion: 'rhythm', explanation: 'Missing "h" after "r".' },
  { id: 'sp-calender', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bcalender\b/gi, suggestion: 'calendar', explanation: 'Ends with "-ar" for dates/schedules.' },
  { id: 'sp-persistant', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bpersistant\b/gi, suggestion: 'persistent', explanation: 'Ends with "-ent".' },
  { id: 'sp-existance', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bexistance\b/gi, suggestion: 'existence', explanation: 'Ends with "-ence".' },
  { id: 'sp-garentee', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bgarentee\b/gi, suggestion: 'guarantee', explanation: 'Common misspelling.' },
  { id: 'sp-guarentee', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bguarentee\b/gi, suggestion: 'guarantee', explanation: 'Uses "a" after "gu".' },
  { id: 'sp-sucess', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bsucess\b/gi, suggestion: 'success', explanation: 'Double "c" and double "s".' },
  { id: 'sp-truely', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\btruely\b/gi, suggestion: 'truly', explanation: 'Drop the "e" before "-ly".' },
  { id: 'sp-arguement', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\barguement\b/gi, suggestion: 'argument', explanation: 'Drop the "e" before "-ment".' },
  { id: 'sp-begining', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bbegining\b/gi, suggestion: 'beginning', explanation: 'Double "n" before "-ing".' },
  { id: 'sp-commited', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bcommited\b/gi, suggestion: 'committed', explanation: 'Double "t" in past tense.' },
  { id: 'sp-concious', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bconcious\b/gi, suggestion: 'conscious', explanation: 'Missing "s" after "con".' },
  { id: 'sp-foriegn', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bforiegn\b/gi, suggestion: 'foreign', explanation: '"e" before "i" in foreign.' },
  { id: 'sp-foward', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bfoward\b/gi, suggestion: 'forward', explanation: 'Missing "r" after "o".' },
  { id: 'sp-freind', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bfreind\b/gi, suggestion: 'friend', explanation: 'Transposed "ie" vowel pair.' },
  { id: 'sp-greatful', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bgreatful\b/gi, suggestion: 'grateful', explanation: 'Derived from gratitude, not great.' },
  { id: 'sp-independant', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bindependant\b/gi, suggestion: 'independent', explanation: 'Ends with "-ent".' },
  { id: 'sp-knowlege', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bknowlege\b/gi, suggestion: 'knowledge', explanation: 'Missing "d" before "g".' },
  { id: 'sp-maintenence', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bmaintenence\b/gi, suggestion: 'maintenance', explanation: 'Uses "a" in the final syllable.' },
  { id: 'sp-mispelled', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bmispelled\b/gi, suggestion: 'misspelled', explanation: 'Double "s" (mis + spelled).' },
  { id: 'sp-noticable', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bnoticable\b/gi, suggestion: 'noticeable', explanation: 'Keep the "e" before "-able".' },
  { id: 'sp-prefered', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bprefered\b/gi, suggestion: 'preferred', explanation: 'Double "r" in past tense.' },
  { id: 'sp-priviledge', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bpriviledge\b/gi, suggestion: 'privilege', explanation: 'No "d" before "g".' },
  { id: 'sp-recomend', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\brecomend\b/gi, suggestion: 'recommend', explanation: 'Single "c", double "m".' },
  { id: 'sp-shedule', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bshedule\b/gi, suggestion: 'schedule', explanation: 'Missing "c" after "s".' },
  { id: 'sp-succesful', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bsuccesful\b/gi, suggestion: 'successful', explanation: 'Double "c" and double "s".' },
  { id: 'sp-suprise', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bsuprise\b/gi, suggestion: 'surprise', explanation: 'Missing "r" after "u".' },
  { id: 'sp-throughly', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bthroughly\b/gi, suggestion: 'thoroughly', explanation: 'Use "thoroughly" for completely.' },
  { id: 'sp-afterall', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bafterall\b/gi, suggestion: 'after all', explanation: 'Written as two words.', refId: 'typos-69' },
  { id: 'sp-wold', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bwold\b/gi, suggestion: 'world', explanation: 'Likely typo for "world" (unless referring to an upland plain).', advisoryOnly: true, refId: 'typos-41' },
  { id: 'sp-anther', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\banther\b/gi, suggestion: 'another', explanation: 'Likely typo for "another" (unless referring to a flower part).', advisoryOnly: true, refId: 'typos-42' },
  { id: 'sp-what-split', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bw hat\b/gi, suggestion: 'what', explanation: 'Stray space inside "what".', refId: 'typos-45' },
  { id: 'sp-alzheimers', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\balzheimers\b/gi, suggestion: "Alzheimer's", explanation: 'Capitalize and include the possessive apostrophe.', preserveCase: false },
  { id: 'sp-hawaiian', packId: 'spelling_typos', category: 'spelling', severity: 'critical', pattern: /\bhawaian\b/gi, suggestion: 'Hawaiian', explanation: 'Double "i" and capitalized proper adjective.', preserveCase: false },

  // --- 2. Confused Homophones & Word Choice ---
  { id: 'hm-your-welcome', packId: 'homophones_confused', category: 'homophone', severity: 'critical', pattern: /\byour\s+welcome\b/gi, suggestion: "you're welcome", explanation: 'Use the contraction "you\'re" (you are).', example: { wrong: 'Your welcome to join us.', right: "You're welcome to join us." } },
  { id: 'hm-your-going', packId: 'homophones_confused', category: 'homophone', severity: 'critical', pattern: /\byour\s+(going|doing|saying|making|missing|getting|being|looking)\b/gi, suggestion: "you're $1", explanation: 'Use "you\'re" (you are) before a present participle.', example: { wrong: 'Your going to love this.', right: "You're going to love this." } },
  { id: 'hm-their-going', packId: 'homophones_confused', category: 'homophone', severity: 'critical', pattern: /\btheir\s+(going|coming|trying|making|getting|being|looking|saying|leaving)\b/gi, suggestion: "they're $1", explanation: 'Use "they\'re" (they are) instead of possessive "their".', example: { wrong: 'Their going home early.', right: "They're going home early." } },
  { id: 'hm-there-car', packId: 'homophones_confused', category: 'homophone', severity: 'critical', pattern: /\btheir\s+are\b/gi, suggestion: 'there are', explanation: 'Use "there" with "are" for location or existence.', example: { wrong: 'Their are three chapters left.', right: 'There are three chapters left.' } },
  { id: 'hm-their-is', packId: 'homophones_confused', category: 'homophone', severity: 'critical', pattern: /\btheir\s+is\b/gi, suggestion: 'there is', explanation: 'Use "there" with "is" for existence.' },
  { id: 'hm-its-own', packId: 'homophones_confused', category: 'homophone', severity: 'critical', pattern: /\bit['’]s\s+own\b/gi, suggestion: 'its own', explanation: 'Possessive "its" never takes an apostrophe.', example: { wrong: "The book found it's own voice.", right: 'The book found its own voice.' } },
  { id: 'hm-its-place', packId: 'homophones_confused', category: 'homophone', severity: 'critical', pattern: /\bit['’]s\s+(way|place|tail|root|roots|size|color|colour|name|purpose|impact|value)\b/gi, suggestion: 'its $1', explanation: 'Possessive "its" takes no apostrophe ("it\'s" means "it is/has").' },
  { id: 'hm-comparative-then', packId: 'homophones_confused', category: 'homophone', severity: 'critical', pattern: /\b(more|less|fewer|better|worse|bigger|smaller|faster|slower|higher|lower|older|younger|rather|other)\s+then\b/gi, suggestion: '$1 than', explanation: 'Use "than" for comparisons ("then" refers to time).', example: { wrong: 'Better late then never.', right: 'Better late than never.' } },
  { id: 'hm-loose-focus', packId: 'homophones_confused', category: 'homophone', severity: 'critical', pattern: /\bloose\s+(weight|track|sight|touch|hope|interest|patience|control|focus|sleep|mind|my mind|your mind)\b/gi, suggestion: 'lose $1', explanation: '"Lose" is the verb (misplace); "loose" means not tight.', example: { wrong: "Don't loose track of time.", right: "Don't lose track of time." } },
  { id: 'hm-intensive-purposes', packId: 'homophones_confused', category: 'homophone', severity: 'critical', pattern: /\bfor all intensive purposes\b/gi, suggestion: 'for all intents and purposes', explanation: 'Correct idiom is "for all intents and purposes".' },
  { id: 'hm-could-care-less', packId: 'homophones_confused', category: 'homophone', severity: 'suggestion', pattern: /\bcould care less\b/gi, suggestion: "couldn't care less", explanation: 'If you care the least possible, use "couldn\'t care less".', advisoryOnly: false },
  { id: 'hm-take-awhile', packId: 'homophones_confused', category: 'homophone', severity: 'suggestion', pattern: /\b(for|take|in)\s+awhile\b/gi, suggestion: '$1 a while', explanation: 'Use two words ("a while") after a preposition or verb.', refId: 'typos-76' },
  { id: 'hm-nip-butt', packId: 'homophones_confused', category: 'homophone', severity: 'critical', pattern: /\bnip it in the butt\b/gi, suggestion: 'nip it in the bud', explanation: 'Idiom refers to stopping a flower bud before it grows.', refId: 'nonstandard-328' },
  { id: 'hm-make-since', packId: 'homophones_confused', category: 'homophone', severity: 'critical', pattern: /\bmake(?:s|d)?\s+since\b/gi, suggestion: 'make sense', explanation: 'Use "sense" (meaning/logic), not "since" (time).', refId: 'nonstandard-335' },
  { id: 'hm-all-sudden', packId: 'homophones_confused', category: 'homophone', severity: 'critical', pattern: /\ball of the sudden\b/gi, suggestion: 'all of a sudden', explanation: 'Standard idiom is "all of a sudden".', refId: 'nonstandard-345' },
  { id: 'hm-all-and-all', packId: 'homophones_confused', category: 'homophone', severity: 'critical', pattern: /\ball and all\b/gi, suggestion: 'all in all', explanation: 'Standard idiom is "all in all".', refId: 'nonstandard-334' },
  { id: 'hm-damp-squid', packId: 'homophones_confused', category: 'homophone', severity: 'critical', pattern: /\bdamp squid\b/gi, suggestion: 'damp squib', explanation: 'A "squib" is a small firework that fails to ignite.', refId: 'typos-562' },
  { id: 'hm-death-nail', packId: 'homophones_confused', category: 'homophone', severity: 'critical', pattern: /\bdeath nail\b/gi, suggestion: 'death knell', explanation: 'A "knell" is a bell tolled to mark an ending.', refId: 'typos-559' },
  { id: 'hm-old-wise-tail', packId: 'homophones_confused', category: 'homophone', severity: 'critical', pattern: /\bold wise tail\b/gi, suggestion: "old wives' tale", explanation: 'Standard phrase is "old wives\' tale".', refId: 'typos-552' },
  { id: 'hm-reap-sew', packId: 'homophones_confused', category: 'homophone', severity: 'critical', pattern: /\breap what you sew\b/gi, suggestion: 'reap what you sow', explanation: '"Sow" means to plant seeds; "sew" uses a needle.', refId: 'typos-558' },
  { id: 'hm-money-no-option', packId: 'homophones_confused', category: 'homophone', severity: 'critical', pattern: /\bmoney is no option\b/gi, suggestion: 'money is no object', explanation: 'Standard idiom is "money is no object".', refId: 'nonstandard-329' },
  { id: 'hm-hand-and-hand', packId: 'homophones_confused', category: 'homophone', severity: 'critical', pattern: /\bhand and hand\b/gi, suggestion: 'hand in hand', explanation: 'Standard idiom is "hand in hand".', refId: 'typos-567' },
  { id: 'hm-grasping-for', packId: 'homophones_confused', category: 'homophone', severity: 'suggestion', pattern: /\bgrasping for straws\b/gi, suggestion: 'grasping at straws', explanation: 'Standard idiom uses "at straws".', refId: 'typos-566' },
  { id: 'hm-now-and-days', packId: 'homophones_confused', category: 'homophone', severity: 'critical', pattern: /\bnow and days\b/gi, suggestion: 'nowadays', explanation: 'One word: "nowadays".', refId: 'nonstandard-327' },
  { id: 'hm-whip-cream', packId: 'homophones_confused', category: 'homophone', severity: 'critical', pattern: /\bwhip cream\b/gi, suggestion: 'whipped cream', explanation: 'Past participle adjective: "whipped cream".', refId: 'nonstandard-324' },
  { id: 'hm-state-of-art', packId: 'homophones_confused', category: 'homophone', severity: 'suggestion', pattern: /\bstate of art\b/gi, suggestion: 'state of the art', explanation: 'Include the article "the" (hyphenate before a noun).' },
  { id: 'hm-early-adapter', packId: 'homophones_confused', category: 'homophone', severity: 'suggestion', pattern: /\bearly adapter\b/gi, suggestion: 'early adopter', explanation: 'Use "adopter" for someone who adopts new tech/ideas.', refId: 'nonstandard-331' },
  { id: 'hm-far-be-it-for', packId: 'homophones_confused', category: 'homophone', severity: 'critical', pattern: /\bfar be it for me\b/gi, suggestion: 'far be it from me', explanation: 'Standard idiom uses "from".', refId: 'nonstandard-330' },
  { id: 'hm-affect-vs-effect', packId: 'homophones_confused', category: 'homophone', severity: 'suggestion', pattern: /\b(positive|negative|big|major|direct|side|long-term)\s+affect\b/gi, suggestion: '$1 effect', explanation: '"Effect" is usually the noun (outcome); "affect" is the verb.', example: { wrong: 'It had a big affect on sales.', right: 'It had a big effect on sales.' } },
  { id: 'hm-fewer-less', packId: 'homophones_confused', category: 'homophone', severity: 'suggestion', pattern: /\bless\s+(people|items|words|errors|mistakes|options|books|chapters|hours|days|weeks|years|dollars|reasons)\b/gi, suggestion: 'fewer $1', explanation: 'Use "fewer" with countable plural nouns.', advisoryOnly: true },

  // --- 3. Prepositions — Verbs ---
  { id: 'pv-depend-of', packId: 'prepositions_verbs', category: 'preposition', severity: 'critical', pattern: /\bdepend(?:s|ed|ing)?\s+of\b/gi, suggestion: 'depend on', explanation: '"Depend" always pairs with "on" or "upon".', refId: 'pv-1164', example: { wrong: 'Results depend of timing.', right: 'Results depend on timing.' } },
  { id: 'pv-arrive-to', packId: 'prepositions_verbs', category: 'preposition', severity: 'critical', pattern: /\barrived?\s+to\s+(the|a|an|my|our|their|his|her|london|paris|tokyo|new york|work|school|home)\b/gi, suggestion: 'arrived at $1', explanation: 'Use "arrive at" (building/spot) or "arrive in" (city/country), never "to".', example: { wrong: 'We arrived to the station.', right: 'We arrived at the station.' } },
  { id: 'pv-discuss-about', packId: 'prepositions_verbs', category: 'preposition', severity: 'critical', pattern: /\bdiscuss(?:es|ed|ing)?\s+about\b/gi, suggestion: 'discuss', explanation: '"Discuss" is transitive — drop "about".', example: { wrong: 'Let us discuss about the plot.', right: 'Let us discuss the plot.' } },
  { id: 'pv-emphasize-on', packId: 'prepositions_verbs', category: 'preposition', severity: 'critical', pattern: /\bemphasize(?:s|d)?\s+on\b/gi, suggestion: 'emphasize', explanation: 'Drop "on" after the verb "emphasize".' },
  { id: 'pv-request-for', packId: 'prepositions_verbs', category: 'preposition', severity: 'critical', pattern: /\brequest(?:s|ed|ing)?\s+for\b/gi, suggestion: 'request', explanation: 'Drop "for" after the verb "request" (keep it after the noun "a request for").' },
  { id: 'pv-marry-with', packId: 'prepositions_verbs', category: 'preposition', severity: 'critical', pattern: /\bmarry(?:ing|ed)?\s+with\b/gi, suggestion: 'marry', explanation: 'Drop "with" after "marry" (for passive/adjective use "married to").', refId: 'pa-517' },
  { id: 'pv-explain-me', packId: 'prepositions_verbs', category: 'preposition', severity: 'critical', pattern: /\bexplain(?:s|ed|ing)?\s+(me|him|her|us|them)\b/gi, suggestion: 'explain to $1', explanation: 'Use "explain to [person]".', refId: 'grammar-1533', example: { wrong: 'Explain me the rule.', right: 'Explain the rule to me.' } },
  { id: 'pv-listen-music', packId: 'prepositions_verbs', category: 'preposition', severity: 'critical', pattern: /\blisten(?:s|ed|ing)?\s+(music|podcasts|radio|him|her|me|them|us)\b/gi, suggestion: 'listen to $1', explanation: 'Always use "listen to" before an object.', example: { wrong: 'She listens music while writing.', right: 'She listens to music while writing.' } },
  { id: 'pv-sign-into', packId: 'prepositions_verbs', category: 'preposition', severity: 'suggestion', pattern: /\bsign\s+into\b/gi, suggestion: 'sign in to', explanation: 'Use two words "in to" after the phrasal verb "sign in".' },
  { id: 'pv-for-time-to-time', packId: 'prepositions_verbs', category: 'preposition', severity: 'critical', pattern: /\bfor time to time\b/gi, suggestion: 'from time to time', explanation: 'Standard expression is "from time to time".', refId: 'typos-64' },
  { id: 'pv-complied-to', packId: 'prepositions_verbs', category: 'preposition', severity: 'critical', pattern: /\bcompl(?:y|ies|ied|ying)\s+to\b/gi, suggestion: 'comply with', explanation: 'Use "comply with" rules or requests.' },
  { id: 'pv-consists-from', packId: 'prepositions_verbs', category: 'preposition', severity: 'critical', pattern: /\bconsist(?:s|ed|ing)?\s+(?:from|in)\b/gi, suggestion: 'consists of', explanation: '"Consist of" introduces parts/ingredients.' },
  { id: 'pv-insist-about', packId: 'prepositions_verbs', category: 'preposition', severity: 'critical', pattern: /\binsist(?:s|ed|ing)?\s+about\b/gi, suggestion: 'insist on', explanation: 'Use "insist on" or "insist upon".', refId: 'pv-1427' },
  { id: 'pv-rely-of', packId: 'prepositions_verbs', category: 'preposition', severity: 'critical', pattern: /\brel(?:y|ies|ied|ying)\s+of\b/gi, suggestion: 'rely on', explanation: 'Use "rely on" or "rely upon".' },
  { id: 'pv-wait-him', packId: 'prepositions_verbs', category: 'preposition', severity: 'critical', pattern: /\bwaiting\s+(me|him|her|us|them)\b/gi, suggestion: 'waiting for $1', explanation: 'Use "wait for [someone/something]".' },
  { id: 'pv-mean-for-sb', packId: 'prepositions_verbs', category: 'preposition', severity: 'suggestion', pattern: /\bmeans?\s+a\s+lot\s+for\s+(me|you|him|her|us|them)\b/gi, suggestion: 'means a lot to $1', explanation: 'Idiomatic phrase is "mean a lot to [person]".' },
  { id: 'pv-recover-of', packId: 'prepositions_verbs', category: 'preposition', severity: 'critical', pattern: /\b(recover(?:s|ed|ing)?)\s+of\b/gi, suggestion: '$1 from', explanation: 'Use "recover from" an illness, shock, or setback.', refId: 'pv-1689' },
  { id: 'pv-participate-to', packId: 'prepositions_verbs', category: 'preposition', severity: 'critical', pattern: /\b(participat(?:e|es|ed|ing))\s+to\b/gi, suggestion: '$1 in', explanation: 'Use "participate in" an event or activity.' },
  { id: 'pv-suffer-of', packId: 'prepositions_verbs', category: 'preposition', severity: 'critical', pattern: /\b(suffer(?:s|ed|ing)?)\s+of\b/gi, suggestion: '$1 from', explanation: 'Use "suffer from" a condition or problem.' },
  { id: 'pv-apologize-about', packId: 'prepositions_verbs', category: 'preposition', severity: 'suggestion', pattern: /\b(apologiz(?:e|es|ed|ing))\s+about\b/gi, suggestion: '$1 for', explanation: 'Use "apologize for [mistake]" and "apologize to [person]".' },
  { id: 'pv-agree-with-plan', packId: 'prepositions_verbs', category: 'preposition', severity: 'suggestion', pattern: /\b(agree(?:s|d)?)\s+with\s+a\s+(plan|deadline|schedule|date|price)\b/gi, suggestion: '$1 on a $2', explanation: 'Agree WITH a person, ON a plan/deadline, TO a demand.', refId: 'pv-992' },

  // --- 4. Prepositions — Adjectives ---
  { id: 'pa-interested-on', packId: 'prepositions_adjectives', category: 'preposition', severity: 'critical', pattern: /\binterested\s+(?:on|about)\b/gi, suggestion: 'interested in', explanation: 'Use "interested in".', example: { wrong: 'I am interested on history.', right: 'I am interested in history.' } },
  { id: 'pa-afraid-from', packId: 'prepositions_adjectives', category: 'preposition', severity: 'critical', pattern: /\bafraid\s+from\b/gi, suggestion: 'afraid of', explanation: 'Use "afraid of".', refId: 'pa-36', example: { wrong: 'She is afraid from heights.', right: 'She is afraid of heights.' } },
  { id: 'pa-good-in', packId: 'prepositions_adjectives', category: 'preposition', severity: 'critical', pattern: /\b(good|bad|great|terrible|skilled)\s+in\s+(math|writing|speaking|english|cooking|music|coding|chess|sports|painting|drawing)\b/gi, suggestion: '$1 at $2', explanation: 'Use "good/bad at" for skills and activities.' },
  { id: 'pa-different-of', packId: 'prepositions_adjectives', category: 'preposition', severity: 'critical', pattern: /\bdifferent\s+of\b/gi, suggestion: 'different from', explanation: 'Use "different from" (preferred in formal prose).', refId: 'pa-203', example: { wrong: 'This draft is different of the first.', right: 'This draft is different from the first.' } },
  { id: 'pa-married-with', packId: 'prepositions_adjectives', category: 'preposition', severity: 'critical', pattern: /\bmarried\s+with\b/gi, suggestion: 'married to', explanation: 'Use "married to [someone]".', refId: 'pa-517' },
  { id: 'pa-fond-to', packId: 'prepositions_adjectives', category: 'preposition', severity: 'critical', pattern: /\bfond\s+to\b/gi, suggestion: 'fond of', explanation: 'Use "fond of".', refId: 'pa-314' },
  { id: 'pa-obvious-for', packId: 'prepositions_adjectives', category: 'preposition', severity: 'critical', pattern: /\bobvious\s+for\b/gi, suggestion: 'obvious to', explanation: 'Use "obvious to [someone]".', refId: 'pa-584' },
  { id: 'pa-superior-than', packId: 'prepositions_adjectives', category: 'preposition', severity: 'critical', pattern: /\b(superior|inferior|prior|senior|junior)\s+than\b/gi, suggestion: '$1 to', explanation: 'Latin-origin comparatives pair with "to", not "than".' },
  { id: 'pa-proud-for', packId: 'prepositions_adjectives', category: 'preposition', severity: 'critical', pattern: /\bproud\s+for\b/gi, suggestion: 'proud of', explanation: 'Use "proud of".' },
  { id: 'pa-responsible-of', packId: 'prepositions_adjectives', category: 'preposition', severity: 'critical', pattern: /\bresponsible\s+of\b/gi, suggestion: 'responsible for', explanation: 'Use "responsible for".', refId: 'pa-727' },
  { id: 'pa-capable-to', packId: 'prepositions_adjectives', category: 'preposition', severity: 'critical', pattern: /\bcapable\s+(?:to|in)\b/gi, suggestion: 'capable of', explanation: 'Use "capable of [gerund/noun]".', refId: 'pa-102' },
  { id: 'pa-dependent-of', packId: 'prepositions_adjectives', category: 'preposition', severity: 'critical', pattern: /\bdependent\s+of\b/gi, suggestion: 'dependent on', explanation: 'Use "dependent on".' },
  { id: 'pa-allergic-of', packId: 'prepositions_adjectives', category: 'preposition', severity: 'critical', pattern: /\ballergic\s+(?:of|for|with)\b/gi, suggestion: 'allergic to', explanation: 'Use "allergic to" for medical or figurative reactions.', refId: 'pa-48' },
  { id: 'pa-jealous-from', packId: 'prepositions_adjectives', category: 'preposition', severity: 'critical', pattern: /\bjealous\s+(?:from|on)\b/gi, suggestion: 'jealous of', explanation: 'Use "jealous of".', refId: 'pa-459' },
  { id: 'pa-scared-from', packId: 'prepositions_adjectives', category: 'preposition', severity: 'critical', pattern: /\bscared\s+from\b/gi, suggestion: 'scared of', explanation: 'Use "scared of".' },
  { id: 'pa-similar-with', packId: 'prepositions_adjectives', category: 'preposition', severity: 'critical', pattern: /\bsimilar\s+with\b/gi, suggestion: 'similar to', explanation: 'Use "similar to".', refId: 'pa-780' },
  { id: 'pa-keen-in', packId: 'prepositions_adjectives', category: 'preposition', severity: 'critical', pattern: /\bkeen\s+in\b/gi, suggestion: 'keen on', explanation: 'Use "keen on".' },
  { id: 'pa-accustomed-in-with', packId: 'prepositions_adjectives', category: 'preposition', severity: 'critical', pattern: /\baccustomed\s+(?:in|with)\b/gi, suggestion: 'accustomed to', explanation: '"Accustomed" always takes "to" (not "in" or "with").', refId: 'pa-15', example: { wrong: 'He grew accustomed with the noise.', right: 'He grew accustomed to the noise.' } },
  { id: 'pa-abhorrent-wrong', packId: 'prepositions_adjectives', category: 'preposition', severity: 'critical', pattern: /\babhorrent\s+(?:of|for)\b/gi, suggestion: 'abhorrent to', explanation: 'Standard adjective complement is "abhorrent to [someone]".', refId: 'pa-1' },
  { id: 'pa-adverse-wrong', packId: 'prepositions_adjectives', category: 'preposition', severity: 'critical', pattern: /\badverse\s+(?:of|from)\b/gi, suggestion: 'adverse to', explanation: 'Use "adverse to" for opposition or dislike.', refId: 'pa-30' },
  { id: 'pa-beholden-wrong', packId: 'prepositions_adjectives', category: 'preposition', severity: 'critical', pattern: /\bbeholden\s+(?:for|with)\b/gi, suggestion: 'beholden to', explanation: 'Use "beholden to [someone/something]".', refId: 'pa-68' },
  { id: 'pa-bereft-wrong', packId: 'prepositions_adjectives', category: 'preposition', severity: 'critical', pattern: /\bbereft\s+(?:at|by|in)\b/gi, suggestion: 'bereft of', explanation: 'Use "bereft of" to mean lacking or deprived of something.', refId: 'pa-72' },
  { id: 'pa-basic-of', packId: 'prepositions_adjectives', category: 'preposition', severity: 'suggestion', pattern: /\bbasic\s+of\b/gi, suggestion: 'basic to', explanation: 'Use "basic to" when meaning fundamental to something.', refId: 'pa-66' },
  { id: 'pa-grateful-for-person', packId: 'prepositions_adjectives', category: 'preposition', severity: 'suggestion', pattern: /\bgrateful\s+for\s+(you|him|her|them|us)\s+for\b/gi, suggestion: 'grateful to $1 for', explanation: 'Use "grateful to [person] for [help]".', refId: 'pa-354' },

  // --- 5. Prepositions — Nouns & Fixed Phrases ---
  { id: 'pn-for-mistake', packId: 'prepositions_nouns', category: 'preposition', severity: 'critical', pattern: /\b(?:for|with)\s+mistake\b/gi, suggestion: 'by mistake', explanation: 'Fixed phrase is "by mistake".', example: { wrong: 'I deleted it for mistake.', right: 'I deleted it by mistake.' } },
  { id: 'pn-by-purpose', packId: 'prepositions_nouns', category: 'preposition', severity: 'critical', pattern: /\bby\s+purpose\b/gi, suggestion: 'on purpose', explanation: 'Fixed phrase is "on purpose".' },
  { id: 'pn-on-accident', packId: 'prepositions_nouns', category: 'preposition', severity: 'suggestion', pattern: /\bon\s+accident\b/gi, suggestion: 'by accident', explanation: 'Formal/standard English uses "by accident".' },
  { id: 'pn-by-foot', packId: 'prepositions_nouns', category: 'preposition', severity: 'critical', pattern: /\bby\s+foot\b/gi, suggestion: 'on foot', explanation: 'Use "on foot" (but "by car / train / plane").' },
  { id: 'pn-on-addition', packId: 'prepositions_nouns', category: 'preposition', severity: 'critical', pattern: /\bon\s+addition\b/gi, suggestion: 'in addition', explanation: 'Fixed transitional phrase is "in addition".' },
  { id: 'pn-in-regards', packId: 'prepositions_nouns', category: 'preposition', severity: 'critical', pattern: /\b(?:in|with)\s+regards\s+(?:to|of)\b/gi, suggestion: 'regarding', explanation: 'Use "regarding" or "with regard to" (singular "regard").' },
  { id: 'pn-exception-of-rule', packId: 'prepositions_nouns', category: 'preposition', severity: 'critical', pattern: /\bexception\s+(?:of|from)\s+the\s+rule\b/gi, suggestion: 'exception to the rule', explanation: 'Use "exception to the rule".' },
  { id: 'pn-in-anyway', packId: 'prepositions_nouns', category: 'preposition', severity: 'critical', pattern: /\bin\s+anyway\b/gi, suggestion: 'in any way', explanation: 'Use two words "any way" after "in".', refId: 'typos-79' },
  { id: 'pn-in-the-night-at', packId: 'prepositions_nouns', category: 'preposition', severity: 'suggestion', pattern: /\bon\s+the\s+(morning|afternoon|evening)\b/gi, suggestion: 'in the $1', explanation: 'Use "in the morning/afternoon/evening" (but "at night").' },
  { id: 'pn-at-home-prep', packId: 'prepositions_nouns', category: 'preposition', severity: 'suggestion', pattern: /\b(go|went|going|come|came|return|returned)\s+to\s+home\b/gi, suggestion: '$1 home', explanation: 'Omit "to" before adverbial "home" (say "go home", "stay at home").', refId: 'pn-1919' },

  // --- 6. Subject-Verb Agreement & Modal Verbs ---
  { id: 'ag-could-of', packId: 'agreement_modals', category: 'agreement', severity: 'critical', pattern: /\bcould\s+of\b/gi, suggestion: 'could have', explanation: 'Use "have" after modal verbs (sounds like "could\'ve").', example: { wrong: 'She could of warned us.', right: 'She could have warned us.' } },
  { id: 'ag-should-of', packId: 'agreement_modals', category: 'agreement', severity: 'critical', pattern: /\bshould\s+of\b/gi, suggestion: 'should have', explanation: 'Use "have" after modal verbs.' },
  { id: 'ag-would-of', packId: 'agreement_modals', category: 'agreement', severity: 'critical', pattern: /\bwould\s+of\b/gi, suggestion: 'would have', explanation: 'Use "have" after modal verbs.' },
  { id: 'ag-must-of', packId: 'agreement_modals', category: 'agreement', severity: 'critical', pattern: /\bmust\s+of\b(?!\s+the\b)/gi, suggestion: 'must have', explanation: 'Use "have" after "must".' },
  { id: 'ag-might-of', packId: 'agreement_modals', category: 'agreement', severity: 'critical', pattern: /\bmight\s+of\b/gi, suggestion: 'might have', explanation: 'Use "have" after "might".' },
  { id: 'ag-must-of-the-time', packId: 'agreement_modals', category: 'agreement', severity: 'critical', pattern: /\bmust\s+of\s+the\s+time\b/gi, suggestion: 'most of the time', explanation: 'Likely meant "most of the time".', refId: 'typos-67' },
  { id: 'ag-he-dont', packId: 'agreement_modals', category: 'agreement', severity: 'critical', pattern: /\b(he|she|it)\s+don['’]t\b/gi, suggestion: "$1 doesn't", explanation: 'Third-person singular takes "doesn\'t".', example: { wrong: "He don't know yet.", right: "He doesn't know yet." } },
  { id: 'ag-everyone-have', packId: 'agreement_modals', category: 'agreement', severity: 'critical', pattern: /\b(everyone|everybody|someone|somebody|anyone|anybody|nobody|no one)\s+(have|are|were)\b/gi, suggestion: '$1 has', explanation: 'Indefinite pronouns are singular — match with is/was/has.', advisoryOnly: true, example: { wrong: 'Everyone have a role.', right: 'Everyone has a role.' } },
  { id: 'ag-did-went', packId: 'agreement_modals', category: 'agreement', severity: 'critical', pattern: /\bdid\s+went\b/gi, suggestion: 'did go', explanation: 'Use the base verb after "did".' },
  { id: 'ag-did-saw', packId: 'agreement_modals', category: 'agreement', severity: 'critical', pattern: /\bdid\s+saw\b/gi, suggestion: 'did see', explanation: 'Use the base verb after "did".' },
  { id: 'ag-did-came', packId: 'agreement_modals', category: 'agreement', severity: 'critical', pattern: /\bdid\s+came\b/gi, suggestion: 'did come', explanation: 'Use the base verb after "did".' },
  { id: 'ag-can-able-to', packId: 'agreement_modals', category: 'agreement', severity: 'critical', pattern: /\bcan\s+able\s+to\b/gi, suggestion: 'is able to', explanation: 'Avoid stacking "can" and "able to".' },
  { id: 'ag-double-aux-were-are', packId: 'agreement_modals', category: 'agreement', severity: 'critical', pattern: /\bwere\s+are\b/gi, suggestion: 'we are', explanation: 'Extra/misplaced letters in "we are".', refId: 'typos-548' },
  { id: 'ag-double-aux-its-is', packId: 'agreement_modals', category: 'agreement', severity: 'critical', pattern: /\bits\s+is\b/gi, suggestion: 'it is', explanation: 'Redundant "s" in "it is".', refId: 'typos-549' },
  { id: 'ag-double-aux-ive-have', packId: 'agreement_modals', category: 'agreement', severity: 'critical', pattern: /\bi['’]?ve\s+have\b/gi, suggestion: 'I have', explanation: 'Avoid doubling "have" after "I\'ve".', refId: 'typos-90' },
  { id: 'ag-double-aux-im-am', packId: 'agreement_modals', category: 'agreement', severity: 'critical', pattern: /\bi['’]?m\s+am\b/gi, suggestion: 'I am', explanation: 'Avoid doubling "am" after "I\'m".', refId: 'typos-547' },
  { id: 'ag-double-aux-id-would', packId: 'agreement_modals', category: 'agreement', severity: 'critical', pattern: /\bi['’]?d\s+would\b/gi, suggestion: 'I would', explanation: 'Avoid doubling "would" after "I\'d".', refId: 'typos-88' },
  { id: 'ag-double-aux-its-has', packId: 'agreement_modals', category: 'agreement', severity: 'critical', pattern: /\bit['’]s\s+has\b/gi, suggestion: 'it has', explanation: 'Avoid doubling "has" after "it\'s".', refId: 'typos-89' },
  { id: 'ag-much-worst', packId: 'agreement_modals', category: 'agreement', severity: 'critical', pattern: /\bmuch\s+worst\b/gi, suggestion: 'much worse', explanation: 'Use the comparative "worse" after "much".' },
  { id: 'ag-the-a', packId: 'agreement_modals', category: 'agreement', severity: 'critical', pattern: /\b(the|a|an)\s+(the|a|an)\b/gi, suggestion: '$1', explanation: 'Remove consecutive article.' },

  // --- 7. Punctuation & Apostrophes ---
  { id: 'pu-dont', packId: 'punctuation_apostrophes', category: 'punctuation', severity: 'critical', pattern: /\bdont\b/gi, suggestion: "don't", explanation: 'Add missing apostrophe in contraction.' },
  { id: 'pu-cant', packId: 'punctuation_apostrophes', category: 'punctuation', severity: 'critical', pattern: /\bcant\b/gi, suggestion: "can't", explanation: 'Add missing apostrophe in contraction.' },
  { id: 'pu-wont', packId: 'punctuation_apostrophes', category: 'punctuation', severity: 'critical', pattern: /\bwont\b/gi, suggestion: "won't", explanation: 'Add missing apostrophe in contraction (unless meaning "accustomed").' },
  { id: 'pu-didnt', packId: 'punctuation_apostrophes', category: 'punctuation', severity: 'critical', pattern: /\bdidnt\b/gi, suggestion: "didn't", explanation: 'Add missing apostrophe in contraction.' },
  { id: 'pu-doesnt', packId: 'punctuation_apostrophes', category: 'punctuation', severity: 'critical', pattern: /\bdoesnt\b/gi, suggestion: "doesn't", explanation: 'Add missing apostrophe in contraction.' },
  { id: 'pu-isnt', packId: 'punctuation_apostrophes', category: 'punctuation', severity: 'critical', pattern: /\bisnt\b/gi, suggestion: "isn't", explanation: 'Add missing apostrophe in contraction.' },
  { id: 'pu-wasnt', packId: 'punctuation_apostrophes', category: 'punctuation', severity: 'critical', pattern: /\bwasnt\b/gi, suggestion: "wasn't", explanation: 'Add missing apostrophe in contraction.' },
  { id: 'pu-werent', packId: 'punctuation_apostrophes', category: 'punctuation', severity: 'critical', pattern: /\bwerent\b/gi, suggestion: "weren't", explanation: 'Add missing apostrophe in contraction.' },
  { id: 'pu-arent', packId: 'punctuation_apostrophes', category: 'punctuation', severity: 'critical', pattern: /\barent\b/gi, suggestion: "aren't", explanation: 'Add missing apostrophe in contraction.' },
  { id: 'pu-hasnt', packId: 'punctuation_apostrophes', category: 'punctuation', severity: 'critical', pattern: /\bhasnt\b/gi, suggestion: "hasn't", explanation: 'Add missing apostrophe in contraction.' },
  { id: 'pu-havent', packId: 'punctuation_apostrophes', category: 'punctuation', severity: 'critical', pattern: /\bhavent\b/gi, suggestion: "haven't", explanation: 'Add missing apostrophe in contraction.' },
  { id: 'pu-hadnt', packId: 'punctuation_apostrophes', category: 'punctuation', severity: 'critical', pattern: /\bhadnt\b/gi, suggestion: "hadn't", explanation: 'Add missing apostrophe in contraction.' },
  { id: 'pu-couldnt', packId: 'punctuation_apostrophes', category: 'punctuation', severity: 'critical', pattern: /\bcouldnt\b/gi, suggestion: "couldn't", explanation: 'Add missing apostrophe in contraction.' },
  { id: 'pu-shouldnt', packId: 'punctuation_apostrophes', category: 'punctuation', severity: 'critical', pattern: /\bshouldnt\b/gi, suggestion: "shouldn't", explanation: 'Add missing apostrophe in contraction.' },
  { id: 'pu-wouldnt', packId: 'punctuation_apostrophes', category: 'punctuation', severity: 'critical', pattern: /\bwouldnt\b/gi, suggestion: "wouldn't", explanation: 'Add missing apostrophe in contraction.' },
  { id: 'pu-youre', packId: 'punctuation_apostrophes', category: 'punctuation', severity: 'critical', pattern: /\byoure\b/gi, suggestion: "you're", explanation: 'Add missing apostrophe in contraction.' },
  { id: 'pu-theyre', packId: 'punctuation_apostrophes', category: 'punctuation', severity: 'critical', pattern: /\btheyre\b/gi, suggestion: "they're", explanation: 'Add missing apostrophe in contraction.' },
  { id: 'pu-ly-hyphen', packId: 'punctuation_apostrophes', category: 'punctuation', severity: 'suggestion', pattern: /\b(highly|really|clearly|closely|widely|deeply|fully|newly|poorly|badly|easily|quickly|slowly|carefully|strictly|greatly)-([a-z]{3,})\b/gi, suggestion: '$1 $2', explanation: 'Do not hyphenate "-ly" adverbs modifying adjectives.' },
  { id: 'pu-double-punct', packId: 'punctuation_apostrophes', category: 'punctuation', severity: 'critical', pattern: /([,;:])\1+/g, suggestion: '$1', explanation: 'Remove duplicate punctuation mark.' },

  // --- 8. Compounding & Hyphenation ---
  { id: 'cp-check-box', packId: 'compounding_hyphenation', category: 'compounding', severity: 'suggestion', pattern: /\bcheck box\b/gi, suggestion: 'checkbox', explanation: 'One word when naming the UI control.', refId: 'compounding-91' },
  { id: 'cp-note-taking', packId: 'compounding_hyphenation', category: 'compounding', severity: 'suggestion', pattern: /\bnote taking\b/gi, suggestion: 'note-taking', explanation: 'Hyphenate the compound modifier/noun.', refId: 'compounding-96' },
  { id: 'cp-hand-full', packId: 'compounding_hyphenation', category: 'compounding', severity: 'critical', pattern: /\bhand full\b/gi, suggestion: 'handful', explanation: 'Closed compound "handful" when meaning a small amount.', refId: 'compounding-97' },
  { id: 'cp-decision-making', packId: 'compounding_hyphenation', category: 'compounding', severity: 'suggestion', pattern: /\bdecision making\b/gi, suggestion: 'decision-making', explanation: 'Hyphenate "decision-making" as a compound term.', refId: 'compounding-129' },
  { id: 'cp-heart-broken', packId: 'compounding_hyphenation', category: 'compounding', severity: 'critical', pattern: /\bheart broken\b/gi, suggestion: 'heartbroken', explanation: 'Written as one word.', refId: 'compounding-137' },
  { id: 'cp-day-time', packId: 'compounding_hyphenation', category: 'compounding', severity: 'suggestion', pattern: /\bday time\b/gi, suggestion: 'daytime', explanation: 'Written as one word.', refId: 'compounding-604' },
  { id: 'cp-after-noon', packId: 'compounding_hyphenation', category: 'compounding', severity: 'critical', pattern: /\bafter noon\b/gi, suggestion: 'afternoon', explanation: 'Written as one word.' },
  { id: 'cp-week-end', packId: 'compounding_hyphenation', category: 'compounding', severity: 'critical', pattern: /\bweek end\b/gi, suggestion: 'weekend', explanation: 'Written as one word.' },
  { id: 'cp-every-body', packId: 'compounding_hyphenation', category: 'compounding', severity: 'critical', pattern: /\bevery body\b/gi, suggestion: 'everybody', explanation: 'One word when meaning everyone.', refId: 'compounding-113' },
  { id: 'cp-some-times', packId: 'compounding_hyphenation', category: 'compounding', severity: 'suggestion', pattern: /\bsome times\b/gi, suggestion: 'sometimes', explanation: 'One word when meaning occasionally.', refId: 'compounding-112' },
  { id: 'cp-off-hand', packId: 'compounding_hyphenation', category: 'compounding', severity: 'suggestion', pattern: /\boff hand\b/gi, suggestion: 'offhand', explanation: 'Standard closed compound.', refId: 'compounding-122' },
  { id: 'cp-one-handed', packId: 'compounding_hyphenation', category: 'compounding', severity: 'suggestion', pattern: /\bone handed\b/gi, suggestion: 'one-handed', explanation: 'Hyphenate compound modifier.', refId: 'compounding-123' },
  { id: 'cp-water-resistant', packId: 'compounding_hyphenation', category: 'compounding', severity: 'suggestion', pattern: /\bwater resistant\b/gi, suggestion: 'water-resistant', explanation: 'Hyphenate compound adjective before a noun.', refId: 'compounding-131' },
  { id: 'cp-downpayment', packId: 'compounding_hyphenation', category: 'compounding', severity: 'suggestion', pattern: /\bdownpayment\b/gi, suggestion: 'down payment', explanation: 'Written as two words.', refId: 'typos-71' },
  { id: 'cp-ever-day', packId: 'compounding_hyphenation', category: 'compounding', severity: 'critical', pattern: /\bever day\b/gi, suggestion: 'every day', explanation: 'Missing "y" in "every day".' },
  { id: 'cp-score-card', packId: 'compounding_hyphenation', category: 'compounding', severity: 'suggestion', pattern: /\bscore card\b/gi, suggestion: 'scorecard', explanation: 'Modern usage closes this compound.', refId: 'compounding-106' },
  { id: 'cp-video-tape', packId: 'compounding_hyphenation', category: 'compounding', severity: 'suggestion', pattern: /\bvideo tape\b/gi, suggestion: 'videotape', explanation: 'Written as one word.', refId: 'compounding-104' },

  // --- 9. Casing & Proper Nouns ---
  { id: 'cs-christmas', packId: 'casing_proper', category: 'casing', severity: 'critical', pattern: /\bchristmas\b/g, suggestion: 'Christmas', explanation: 'Capitalize holiday names.', preserveCase: false },
  { id: 'cs-halloween', packId: 'casing_proper', category: 'casing', severity: 'critical', pattern: /\bhalloween\b/g, suggestion: 'Halloween', explanation: 'Capitalize holiday names.', preserveCase: false },
  { id: 'cs-thanksgiving', packId: 'casing_proper', category: 'casing', severity: 'critical', pattern: /\bthanks giving\b/gi, suggestion: 'Thanksgiving', explanation: 'One capitalized word.', preserveCase: false },
  { id: 'cs-parmesan', packId: 'casing_proper', category: 'casing', severity: 'suggestion', pattern: /\bparmesan\b/g, suggestion: 'Parmesan', explanation: 'Capitalize proper regional adjective.', preserveCase: false },
  { id: 'cs-frisbee', packId: 'casing_proper', category: 'casing', severity: 'suggestion', pattern: /\bfrisbee\b/g, suggestion: 'Frisbee', explanation: 'Proper trademarked name is capitalized.', preserveCase: false },
  { id: 'cs-the-french', packId: 'casing_proper', category: 'casing', severity: 'critical', pattern: /\bthe french\b/g, suggestion: 'the French', explanation: 'Capitalize nationalities.', preserveCase: false, refId: 'casing-35' },
  { id: 'cs-the-dutch', packId: 'casing_proper', category: 'casing', severity: 'critical', pattern: /\bthe dutch\b/g, suggestion: 'the Dutch', explanation: 'Capitalize nationalities.', preserveCase: false, refId: 'casing-10' },
  { id: 'cs-black-sea', packId: 'casing_proper', category: 'casing', severity: 'critical', pattern: /\bblack sea\b/g, suggestion: 'Black Sea', explanation: 'Capitalize named geographic bodies.', preserveCase: false },
  { id: 'cs-in-the-us', packId: 'casing_proper', category: 'casing', severity: 'critical', pattern: /\bin the us\b/g, suggestion: 'in the US', explanation: 'Capitalize country abbreviation "US".', preserveCase: false },
  { id: 'cs-wordpress', packId: 'casing_proper', category: 'casing', severity: 'suggestion', pattern: /\b(?:wordpress|Wordpress)\b/g, suggestion: 'WordPress', explanation: 'Official brand casing is "WordPress".', preserveCase: false },
  { id: 'cs-github', packId: 'casing_proper', category: 'casing', severity: 'suggestion', pattern: /\b(?:github|Github)\b/g, suggestion: 'GitHub', explanation: 'Official brand casing is "GitHub".', preserveCase: false },
  { id: 'cs-linkedin', packId: 'casing_proper', category: 'casing', severity: 'suggestion', pattern: /\b(?:linkedin|Linkedin)\b/g, suggestion: 'LinkedIn', explanation: 'Official brand casing is "LinkedIn".', preserveCase: false },
  { id: 'cs-youtube', packId: 'casing_proper', category: 'casing', severity: 'suggestion', pattern: /\b(?:youtube|Youtube)\b/g, suggestion: 'YouTube', explanation: 'Official brand casing is "YouTube".', preserveCase: false },

  // --- 10. Redundancy & Conciseness ---
  { id: 'rd-in-order-to', packId: 'redundancy_conciseness', category: 'redundancy', severity: 'suggestion', pattern: /\bin order to\b/gi, suggestion: 'to', explanation: 'Wordy connector — trim to "to".', refId: 'redundancy-364' },
  { id: 'rd-due-to-fact', packId: 'redundancy_conciseness', category: 'redundancy', severity: 'suggestion', pattern: /\bdue to the fact that\b/gi, suggestion: 'because', explanation: 'Wordy connector — replace with "because".' },
  { id: 'rd-repeat-again', packId: 'redundancy_conciseness', category: 'redundancy', severity: 'critical', pattern: /\brepeat(?:ed|s|ing)?\s+again\b/gi, suggestion: 'repeat', explanation: '"Repeat" already means to do again.', refId: 'redundancy-372' },
  { id: 'rd-return-back', packId: 'redundancy_conciseness', category: 'redundancy', severity: 'critical', pattern: /\breturn(?:ed|s|ing)?\s+back\b/gi, suggestion: 'return', explanation: '"Return" already implies back.', refId: 'redundancy-373' },
  { id: 'rd-revert-back', packId: 'redundancy_conciseness', category: 'redundancy', severity: 'critical', pattern: /\brevert(?:ed|s|ing)?\s+back\b/gi, suggestion: 'revert', explanation: '"Revert" already means go back.' },
  { id: 'rd-combine-together', packId: 'redundancy_conciseness', category: 'redundancy', severity: 'suggestion', pattern: /\bcombine(?:d|s|ing)?\s+together\b/gi, suggestion: 'combine', explanation: 'Redundant modifier "together".' },
  { id: 'rd-merge-together', packId: 'redundancy_conciseness', category: 'redundancy', severity: 'suggestion', pattern: /\bmerge(?:d|s|ing)?\s+together\b/gi, suggestion: 'merge', explanation: 'Redundant modifier "together".' },
  { id: 'rd-free-gift', packId: 'redundancy_conciseness', category: 'redundancy', severity: 'suggestion', pattern: /\bfree gift\b/gi, suggestion: 'gift', explanation: 'A gift is already free.' },
  { id: 'rd-past-history', packId: 'redundancy_conciseness', category: 'redundancy', severity: 'suggestion', pattern: /\bpast history\b/gi, suggestion: 'history', explanation: 'History is already in the past.' },
  { id: 'rd-future-plans', packId: 'redundancy_conciseness', category: 'redundancy', severity: 'suggestion', pattern: /\bfuture plans\b/gi, suggestion: 'plans', explanation: 'Plans are inherently for the future.' },
  { id: 'rd-unexpected-surprise', packId: 'redundancy_conciseness', category: 'redundancy', severity: 'suggestion', pattern: /\bunexpected surprise\b/gi, suggestion: 'surprise', explanation: 'A surprise is by definition unexpected.' },
  { id: 'rd-exact-same', packId: 'redundancy_conciseness', category: 'redundancy', severity: 'suggestion', pattern: /\bexact same\b/gi, suggestion: 'same', explanation: 'Redundant intensifier "exact".' },
  { id: 'rd-final-outcome', packId: 'redundancy_conciseness', category: 'redundancy', severity: 'suggestion', pattern: /\bfinal outcome\b/gi, suggestion: 'outcome', explanation: 'An outcome is already final.' },
  { id: 'rd-end-result', packId: 'redundancy_conciseness', category: 'redundancy', severity: 'suggestion', pattern: /\bend result\b/gi, suggestion: 'result', explanation: 'Redundant modifier "end".' },
  { id: 'rd-added-bonus', packId: 'redundancy_conciseness', category: 'redundancy', severity: 'suggestion', pattern: /\badded bonus\b/gi, suggestion: 'bonus', explanation: 'A bonus is already an addition.' },
  { id: 'rd-very-unique', packId: 'redundancy_conciseness', category: 'redundancy', severity: 'suggestion', pattern: /\bvery unique\b/gi, suggestion: 'unique', explanation: '"Unique" is absolute — drop "very".', refId: 'redundancy-355' },
  { id: 'rd-so-therefore', packId: 'redundancy_conciseness', category: 'redundancy', severity: 'critical', pattern: /\bso therefore\b/gi, suggestion: 'therefore', explanation: 'Do not stack two causal connectors.', refId: 'redundancy-358' },
  { id: 'rd-reason-why', packId: 'redundancy_conciseness', category: 'redundancy', severity: 'suggestion', pattern: /\breason why\b/gi, suggestion: 'reason', explanation: '"Why" is redundant after "reason".', refId: 'redundancy-359' },
  { id: 'rd-reason-because', packId: 'redundancy_conciseness', category: 'redundancy', severity: 'suggestion', pattern: /\breason is because\b/gi, suggestion: 'reason is that', explanation: 'Use "reason is that" instead of repeating causality.' },
  { id: 'rd-might-perhaps', packId: 'redundancy_conciseness', category: 'redundancy', severity: 'suggestion', pattern: /\bmight perhaps\b/gi, suggestion: 'might', explanation: 'Stacked uncertainty hedge.', refId: 'redundancy-372' },
  { id: 'rd-atm-machine', packId: 'redundancy_conciseness', category: 'redundancy', severity: 'suggestion', pattern: /\bATM machine\b/g, suggestion: 'ATM', explanation: 'Redundant ("M" stands for Machine).', preserveCase: false },
  { id: 'rd-pin-number', packId: 'redundancy_conciseness', category: 'redundancy', severity: 'suggestion', pattern: /\bPIN number\b/g, suggestion: 'PIN', explanation: 'Redundant ("N" stands for Number).', preserveCase: false },
  { id: 'rd-famous-celebrity', packId: 'redundancy_conciseness', category: 'redundancy', severity: 'suggestion', pattern: /\bfamous celebrity\b/gi, suggestion: 'celebrity', explanation: 'Celebrities are already famous.', refId: 'redundancy-378' },
  { id: 'rd-foreign-import', packId: 'redundancy_conciseness', category: 'redundancy', severity: 'suggestion', pattern: /\bforeign import\b/gi, suggestion: 'import', explanation: 'Imports are foreign by definition.', refId: 'redundancy-366' },
  { id: 'rd-irregardless', packId: 'redundancy_conciseness', category: 'redundancy', severity: 'critical', pattern: /\birregardless\b/gi, suggestion: 'regardless', explanation: 'Nonstandard double negative — use "regardless".' },
  { id: 'rd-try-and', packId: 'redundancy_conciseness', category: 'redundancy', severity: 'suggestion', pattern: /\btry and\b/gi, suggestion: 'try to', explanation: 'Prefer "try to" before an infinitive verb.', refId: 'redundancy-389' },
  { id: 'rd-help-to-find', packId: 'redundancy_conciseness', category: 'redundancy', severity: 'suggestion', pattern: /\bhelp to find\b/gi, suggestion: 'help find', explanation: 'Tighter without "to" in most prose.', refId: 'redundancy-346' },

  // --- 11. Plain English Simplifier (Advisory) ---
  { id: 'pe-at-this-point', packId: 'plain_english_clarity', category: 'clarity', severity: 'suggestion', pattern: /\bat this point in time\b/gi, suggestion: 'now', explanation: 'Bureaucratic filler — replace with "now".', advisoryOnly: true },
  { id: 'pe-at-present-time', packId: 'plain_english_clarity', category: 'clarity', severity: 'suggestion', pattern: /\bat the present time\b/gi, suggestion: 'now', explanation: 'Simpler wording: "now" or "currently".', advisoryOnly: true },
  { id: 'pe-until-such-time', packId: 'plain_english_clarity', category: 'clarity', severity: 'suggestion', pattern: /\buntil such time as\b/gi, suggestion: 'until', explanation: 'Plain English replacement: "until".', advisoryOnly: true, refId: 'plain-english-467' },
  { id: 'pe-at-all-times', packId: 'plain_english_clarity', category: 'clarity', severity: 'suggestion', pattern: /\bat all times\b/gi, suggestion: 'always', explanation: 'Plain English replacement: "always".', advisoryOnly: true, refId: 'plain-english-801' },
  { id: 'pe-each-and-every', packId: 'plain_english_clarity', category: 'clarity', severity: 'suggestion', pattern: /\beach and every\b/gi, suggestion: 'every', explanation: 'Plain English replacement: "every" or "each".', advisoryOnly: true, refId: 'plain-english-508' },
  { id: 'pe-earliest-convenience', packId: 'plain_english_clarity', category: 'clarity', severity: 'suggestion', pattern: /\bat your earliest convenience\b/gi, suggestion: 'as soon as you can', explanation: 'Direct phrasing reads warmer and clearer.', advisoryOnly: true, refId: 'plain-english-800' },
  { id: 'pe-exception-of', packId: 'plain_english_clarity', category: 'clarity', severity: 'suggestion', pattern: /\bwith the exception of\b/gi, suggestion: 'except', explanation: 'Tighten to "except" or "except for".', advisoryOnly: true, refId: 'redundancy-382' },
  { id: 'pe-subsequent-to', packId: 'plain_english_clarity', category: 'clarity', severity: 'suggestion', pattern: /\bsubsequent to\b/gi, suggestion: 'after', explanation: 'Plain English replacement: "after".', advisoryOnly: true, refId: 'redundancy-383' },

  // --- 12. Style, Clichés & Intensifiers (Advisory) ---
  { id: 'st-generally-speaking', packId: 'style_cliches', category: 'clarity', severity: 'suggestion', pattern: /\bgenerally speaking,?\s*/gi, suggestion: '', explanation: 'Softening filler — cutting it strengthens voice.', advisoryOnly: true },
  { id: 'st-basically', packId: 'style_cliches', category: 'tone', severity: 'suggestion', pattern: /\bbasically,?\s*/gi, suggestion: '', explanation: 'Hedge word that dilutes authority.', advisoryOnly: true },
  { id: 'st-actually', packId: 'style_cliches', category: 'tone', severity: 'suggestion', pattern: /\bactually,?\s*/gi, suggestion: '', explanation: 'Often unnecessary hedge word.', advisoryOnly: true },
  { id: 'st-very-good', packId: 'style_cliches', category: 'style', severity: 'suggestion', pattern: /\bvery\s+good\b/gi, suggestion: 'compelling', explanation: 'Replace weak intensifier with a sharper adjective.', advisoryOnly: true },
  { id: 'st-very-bad', packId: 'style_cliches', category: 'style', severity: 'suggestion', pattern: /\bvery\s+bad\b/gi, suggestion: 'severe', explanation: 'Replace weak intensifier with a sharper adjective.', advisoryOnly: true },
  { id: 'st-very-big', packId: 'style_cliches', category: 'style', severity: 'suggestion', pattern: /\bvery\s+big\b/gi, suggestion: 'vast', explanation: 'Replace weak intensifier with a sharper adjective.', advisoryOnly: true },
  { id: 'st-very-small', packId: 'style_cliches', category: 'style', severity: 'suggestion', pattern: /\bvery\s+small\b/gi, suggestion: 'tiny', explanation: 'Replace weak intensifier with a sharper adjective.', advisoryOnly: true },
  { id: 'st-very-tired', packId: 'style_cliches', category: 'style', severity: 'suggestion', pattern: /\bvery\s+tired\b/gi, suggestion: 'exhausted', explanation: 'Choose one vivid adjective instead of "very + adj".', advisoryOnly: true },
  { id: 'st-very-happy', packId: 'style_cliches', category: 'style', severity: 'suggestion', pattern: /\bvery\s+happy\b/gi, suggestion: 'delighted', explanation: 'Choose one vivid adjective instead of "very + adj".', advisoryOnly: true },
  { id: 'st-very-sad', packId: 'style_cliches', category: 'style', severity: 'suggestion', pattern: /\bvery\s+sad\b/gi, suggestion: 'heartbroken', explanation: 'Choose one vivid adjective instead of "very + adj".', advisoryOnly: true },
  { id: 'st-very-important', packId: 'style_cliches', category: 'style', severity: 'suggestion', pattern: /\bvery\s+important\b/gi, suggestion: 'essential', explanation: 'Choose a stronger single adjective.', advisoryOnly: true },
  { id: 'st-kind-of', packId: 'style_cliches', category: 'tone', severity: 'suggestion', pattern: /\bkind of\b/gi, suggestion: 'somewhat', explanation: 'Casual hedge — refine or cut for stronger prose.', advisoryOnly: true },
  { id: 'st-sort-of', packId: 'style_cliches', category: 'tone', severity: 'suggestion', pattern: /\bsort of\b/gi, suggestion: 'somewhat', explanation: 'Casual hedge — refine or cut for stronger prose.', advisoryOnly: true },
  { id: 'st-end-of-day', packId: 'style_cliches', category: 'style', severity: 'suggestion', pattern: /\bat the end of the day\b/gi, suggestion: 'ultimately', explanation: 'Overused cliché — state the point directly.', advisoryOnly: true },
  { id: 'st-needless-to-say', packId: 'style_cliches', category: 'style', severity: 'suggestion', pattern: /\bneedless to say,?\s*/gi, suggestion: '', explanation: 'Cliché filler — if it is needless, omit it.', advisoryOnly: true },
  { id: 'st-outside-the-box', packId: 'style_cliches', category: 'style', severity: 'suggestion', pattern: /\bthink outside the box\b/gi, suggestion: 'think creatively', explanation: 'Worn cliché — replace with fresh phrasing.', advisoryOnly: true },
  { id: 'st-first-foremost', packId: 'style_cliches', category: 'style', severity: 'suggestion', pattern: /\bfirst and foremost\b/gi, suggestion: 'first', explanation: 'Redundant cliché — tighten to "first".', advisoryOnly: true },
  { id: 'st-different-than', packId: 'style_cliches', category: 'style', severity: 'suggestion', pattern: /\bdifferent than\b/gi, suggestion: 'different from', explanation: 'Formal style prefers "different from".', advisoryOnly: true },

  // --- 13. Typography (Default OFF) ---
  { id: 'ty-ellipsis', packId: 'typography', category: 'punctuation', severity: 'suggestion', pattern: /\.{3}/g, suggestion: '…', explanation: 'Replace three periods with a true typographic ellipsis.', advisoryOnly: true, preserveCase: false },
  { id: 'ty-emdash', packId: 'typography', category: 'punctuation', severity: 'suggestion', pattern: /(?<=[^\s-])--(?=[^\s-])/g, suggestion: '—', explanation: 'Replace double hyphen with an em dash.', advisoryOnly: true, preserveCase: false },

  // --- 14. Formal / Encyclopedia Mode (Default OFF) ---
  { id: 'fm-currently', packId: 'formal_encyclopedia', category: 'tone', severity: 'suggestion', pattern: /\bcurrently\b/gi, suggestion: 'as of [date]', explanation: 'In formal reference prose, replace "currently" with a specific date.', advisoryOnly: true },
  { id: 'fm-12am', packId: 'formal_encyclopedia', category: 'clarity', severity: 'suggestion', pattern: /\b12\s*a\.?m\.?\b/gi, suggestion: 'midnight', explanation: 'Prefer "midnight" over "12 am" for clarity.', advisoryOnly: true },
  { id: 'fm-12pm', packId: 'formal_encyclopedia', category: 'clarity', severity: 'suggestion', pattern: /\b12\s*p\.?m\.?\b/gi, suggestion: 'noon', explanation: 'Prefer "noon" over "12 pm" for clarity.', advisoryOnly: true }
];

export const PREPOSITION_REFERENCE_CARDS: PrepositionRefEntry[] = [
  // Verbs
  { id: 'prep-v-depend', cat: 'Prepositions', subGroup: 'Verbs', slug: 'prepositions', packId: 'prepositions_verbs', title: 'depend on (not depend of)', quick: 'Always pair depend, rely, and count with "on" or "upon".', wrong: 'Our schedule depends of the weather.', right: 'Our schedule depends on the weather.' },
  { id: 'prep-v-agree', cat: 'Prepositions', subGroup: 'Verbs', slug: 'prepositions', packId: 'prepositions_verbs', title: 'agree with / on / to', quick: 'Agree WITH a person, ON a plan or topic, and TO a demand or proposal.', wrong: 'We agreed to the same deadline.', right: 'We agreed on the same deadline.', note: 'Meaning shifts with the preposition.' },
  { id: 'prep-v-apologize', cat: 'Prepositions', subGroup: 'Verbs', slug: 'prepositions', packId: 'prepositions_verbs', title: 'apologize to [person] for [thing]', quick: 'Use "to" for the recipient and "for" for the action or mistake.', wrong: 'He apologized me about the delay.', right: 'He apologized to me for the delay.' },
  { id: 'prep-v-arrive', cat: 'Prepositions', subGroup: 'Verbs', slug: 'prepositions', packId: 'prepositions_verbs', title: 'arrive at / in (not arrive to)', quick: 'Use "at" for buildings/stations and "in" for cities or countries.', wrong: 'They arrived to Paris at dawn.', right: 'They arrived in Paris at dawn.' },
  { id: 'prep-v-discuss', cat: 'Prepositions', subGroup: 'Verbs', slug: 'prepositions', packId: 'prepositions_verbs', title: 'discuss (no "about")', quick: 'Discuss takes a direct object — never add "about".', wrong: 'We discussed about the ending.', right: 'We discussed the ending.' },
  { id: 'prep-v-explain', cat: 'Prepositions', subGroup: 'Verbs', slug: 'prepositions', packId: 'prepositions_verbs', title: 'explain [something] to [someone]', quick: 'Always insert "to" before the listener.', wrong: 'Can you explain me this scene?', right: 'Can you explain this scene to me.' },
  { id: 'prep-v-listen', cat: 'Prepositions', subGroup: 'Verbs', slug: 'prepositions', packId: 'prepositions_verbs', title: 'listen to', quick: 'Listen always needs "to" before its object (unlike "hear").', wrong: 'He listened jazz all evening.', right: 'He listened to jazz all evening.' },
  { id: 'prep-v-look-forward', cat: 'Prepositions', subGroup: 'Verbs', slug: 'prepositions', packId: 'prepositions_verbs', title: 'look forward to + gerund (-ing)', quick: 'Here "to" is a preposition, so follow it with a noun or -ing verb.', wrong: 'I look forward to meet you.', right: 'I look forward to meeting you.' },
  { id: 'prep-v-result', cat: 'Prepositions', subGroup: 'Verbs', slug: 'prepositions', packId: 'prepositions_verbs', title: 'result in vs. result from', quick: '"Result in" introduces the outcome; "result from" introduces the cause.', wrong: 'The storm resulted from power outages.', right: 'The storm resulted in power outages.' },
  { id: 'prep-v-suffer', cat: 'Prepositions', subGroup: 'Verbs', slug: 'prepositions', packId: 'prepositions_verbs', title: 'suffer from / recover from / prevent from', quick: 'Use "from" for source/origin with suffer, recover, borrow, escape, and prevent.', wrong: 'She recovered of her fever.', right: 'She recovered from her fever.' },
  { id: 'prep-v-comply', cat: 'Prepositions', subGroup: 'Verbs', slug: 'prepositions', packId: 'prepositions_verbs', title: 'comply with / consist of / believe in', quick: 'Standard dependent pairs: comply with rules, consist of parts, believe in ideas.', wrong: 'The deck consists from twelve chapters.', right: 'The deck consists of twelve chapters.' },
  { id: 'prep-v-insist', cat: 'Prepositions', subGroup: 'Verbs', slug: 'prepositions', packId: 'prepositions_verbs', title: 'insist on / concentrate on / focus on', quick: 'Use "on" after verbs of determination and attention.', wrong: 'She insisted about paying.', right: 'She insisted on paying.' },

  // Adjectives
  { id: 'prep-a-interested', cat: 'Prepositions', subGroup: 'Adjectives', slug: 'prepositions', packId: 'prepositions_adjectives', title: 'interested in (not on)', quick: 'Pair interested, involved, skilled, and fluent with "in".', wrong: 'He is interested on astronomy.', right: 'He is interested in astronomy.' },
  { id: 'prep-a-afraid', cat: 'Prepositions', subGroup: 'Adjectives', slug: 'prepositions', packId: 'prepositions_adjectives', title: 'afraid of / proud of / capable of', quick: 'Many emotion and ability adjectives take "of" (fond of, aware of, guilty of, tired of, scared of, jealous of).', wrong: 'I am afraid from deep water.', right: 'I am afraid of deep water.' },
  { id: 'prep-a-good-at', cat: 'Prepositions', subGroup: 'Adjectives', slug: 'prepositions', packId: 'prepositions_adjectives', title: 'good / bad / clever at', quick: 'Use "at" for skills and activities, not "in".', wrong: 'She is very good in chess.', right: 'She is very good at chess.' },
  { id: 'prep-a-different', cat: 'Prepositions', subGroup: 'Adjectives', slug: 'prepositions', packId: 'prepositions_adjectives', title: 'different from (vs. similar to)', quick: 'Prefer "different from" in formal prose; "similar to" and "opposed to" take "to".', wrong: 'Her style is different of mine.', right: 'Her style is different from mine.' },
  { id: 'prep-a-married', cat: 'Prepositions', subGroup: 'Adjectives', slug: 'prepositions', packId: 'prepositions_adjectives', title: 'married to / kind to / polite to', quick: 'Use "to" for relationship and attitude adjectives (allergic to, addicted to, sensitive to).', wrong: 'He is married with a pianist.', right: 'He is married to a pianist.' },
  { id: 'prep-a-responsible', cat: 'Prepositions', subGroup: 'Adjectives', slug: 'prepositions', packId: 'prepositions_adjectives', title: 'responsible for / famous for / qualified for', quick: 'Use "for" for duties, reputation, and suitability.', wrong: 'She is responsible of the launch.', right: 'She is responsible for the launch.' },
  { id: 'prep-a-grateful', cat: 'Prepositions', subGroup: 'Adjectives', slug: 'prepositions', packId: 'prepositions_adjectives', title: 'grateful to [person] for [help]', quick: '"To" names the person; "for" names what they gave or did.', wrong: 'I am grateful for you to your help.', right: 'I am grateful to you for your help.' },
  { id: 'prep-a-satisfied', cat: 'Prepositions', subGroup: 'Adjectives', slug: 'prepositions', packId: 'prepositions_adjectives', title: 'satisfied with / familiar with / bored with', quick: 'Pair with "with" for things you engage with or evaluate.', wrong: 'We are familiar on the draft.', right: 'We are familiar with the draft.' },

  // Nouns & Fixed Phrases
  { id: 'prep-n-on-in-time', cat: 'Prepositions', subGroup: 'Nouns & Phrases', slug: 'prepositions', packId: 'prepositions_nouns', title: 'on time vs. in time', quick: '"On time" = punctual/at the scheduled hour. "In time" = early enough before it is too late.', wrong: 'We arrived on time to catch the last ferry.', right: 'We arrived in time to catch the last ferry.', note: 'Use "on time" for trains, meetings, and deadlines.' },
  { id: 'prep-n-mistake', cat: 'Prepositions', subGroup: 'Nouns & Phrases', slug: 'prepositions', packId: 'prepositions_nouns', title: 'by mistake / by accident / by chance', quick: 'Unintentional acts take "by" (never "for mistake" or "with mistake").', wrong: 'I sent the draft for mistake.', right: 'I sent the draft by mistake.' },
  { id: 'prep-n-purpose', cat: 'Prepositions', subGroup: 'Nouns & Phrases', slug: 'prepositions', packId: 'prepositions_nouns', title: 'on purpose / on foot / on average', quick: 'Intentional acts use "on purpose"; walking uses "on foot" (while vehicles use "by car/train").', wrong: 'She left the door open by purpose.', right: 'She left the door open on purpose.' },
  { id: 'prep-n-time-in-on-at', cat: 'Prepositions', subGroup: 'Nouns & Phrases', slug: 'prepositions', packId: 'prepositions_nouns', title: 'in (months/parts of day) · on (days) · at (exact time)', quick: 'In May / in the morning; on Monday / on May 4; at 5 pm / at night.', wrong: 'We meet on the morning at Monday.', right: 'We meet in the morning on Monday.' },
  { id: 'prep-n-in-phrases', cat: 'Prepositions', subGroup: 'Nouns & Phrases', slug: 'prepositions', packId: 'prepositions_nouns', title: 'in advance · in charge of · in detail · in person', quick: 'High-frequency fixed "in" idioms; also "in favor of", "in terms of", "in common", and "in general".', wrong: 'Please confirm with advance.', right: 'Please confirm in advance.' },
  { id: 'prep-n-out-under', cat: 'Prepositions', subGroup: 'Nouns & Phrases', slug: 'prepositions', packId: 'prepositions_nouns', title: 'at risk · out of order · under pressure', quick: 'Standard state/condition expressions — keep the exact preposition.', wrong: 'The team worked on pressure.', right: 'The team worked under pressure.' }
];
