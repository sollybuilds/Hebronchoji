import {
  ClassRankingItem,
  EducationLevel,
  GradingScaleItem,
  ScoringConfig,
  Student,
  StudentSummary,
  SubjectRule,
  SubjectScore,
  SubjectStats,
  TermType,
} from '../types';
import { getActiveSchoolConfig } from '../config/schoolConfig';
import { safeStorage } from './safeStorage';

export const DEFAULT_SCORING_CONFIG: ScoringConfig = {
  maxCA1: 20,
  maxCA2: 20,
  maxExam: 60,
  maxTotal: 100,
};

// In-memory scoring config cache keyed by session_term (e.g., "2026/2027_First Term")
const inMemoryScoringConfigs: Record<string, ScoringConfig> = {};

export const DEFAULT_CURRENT_SESSION = '2026/2027';
export const DEFAULT_CURRENT_TERM: TermType = 'First Term';
export const SESSIONS_LIST = ['2026/2027', '2027/2028', '2025/2026', '2024/2025', '2023/2024'];
export const TERMS_LIST: TermType[] = ['First Term', 'Second Term', 'Third Term'];

/**
 * Normalizes academic session and term to ensure consistent keys across components and storage
 */
export function normalizeSessionAndTerm(
  session?: string,
  term?: string | TermType
): { session: string; term: TermType } {
  const normSession = (session || DEFAULT_CURRENT_SESSION).trim().replace(/\s+/g, '');
  const cleanTerm = (term || DEFAULT_CURRENT_TERM).trim().replace(/\s+/g, ' ').toLowerCase();
  let normTerm: TermType = 'First Term';
  if (cleanTerm.includes('second') || cleanTerm === '2' || cleanTerm.includes('2nd')) {
    normTerm = 'Second Term';
  } else if (cleanTerm.includes('third') || cleanTerm === '3' || cleanTerm.includes('3rd')) {
    normTerm = 'Third Term';
  }
  return { session: normSession, term: normTerm };
}

export function getScoringConfigKey(session?: string, term?: string | TermType): string {
  const { session: s, term: t } = normalizeSessionAndTerm(session, term);
  return `${s}_${t}`;
}

/**
 * Returns the configured score limits for the specified session and term.
 * If no configuration exists for this term, falls back to DEFAULT_SCORING_CONFIG (CA1: 20, CA2: 20, Exam: 60).
 * This ensures historical terms retain the limits with which they were graded.
 */
export function getScoringConfig(
  session?: string,
  term?: string | TermType
): ScoringConfig {
  const { session: s, term: t } = normalizeSessionAndTerm(session, term);
  const key = `${s}_${t}`;
  const altKey = `${s.replace(/\//g, '_')}_${t.replace(/\s+/g, '_')}`;

  // 1. Check in-memory store
  if (inMemoryScoringConfigs[key]) {
    return inMemoryScoringConfigs[key];
  }
  if (inMemoryScoringConfigs[altKey]) {
    return inMemoryScoringConfigs[altKey];
  }

  // 2. Hydrate from safeStorage if available
  try {
    const raw = safeStorage.getItem('school_portal_scoring_configs');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        Object.assign(inMemoryScoringConfigs, parsed);
        if (inMemoryScoringConfigs[key]) return inMemoryScoringConfigs[key];
        if (inMemoryScoringConfigs[altKey]) return inMemoryScoringConfigs[altKey];
      }
    }
  } catch {}

  // 3. Fallback to default limits
  return { ...DEFAULT_SCORING_CONFIG };
}

/**
 * Updates cache for a specific session and term in memory and safeStorage
 */
export function setCachedScoringConfig(
  session: string,
  term: string | TermType,
  config: ScoringConfig
): void {
  const { session: s, term: t } = normalizeSessionAndTerm(session, term);
  const key = `${s}_${t}`;
  const validConfig: ScoringConfig = {
    maxCA1: Number(config.maxCA1),
    maxCA2: Number(config.maxCA2),
    maxExam: Number(config.maxExam),
    maxTotal: Number(config.maxCA1) + Number(config.maxCA2) + Number(config.maxExam)
  };
  inMemoryScoringConfigs[key] = validConfig;
  try {
    safeStorage.setItem('school_portal_scoring_configs', JSON.stringify(inMemoryScoringConfigs));
  } catch {}
}

/**
 * Hydrates all cached scoring configs
 */
export function setAllCachedScoringConfigs(configs: Record<string, ScoringConfig>): void {
  if (!configs || typeof configs !== 'object') return;
  Object.entries(configs).forEach(([key, cfg]) => {
    if (cfg && typeof cfg === 'object') {
      inMemoryScoringConfigs[key] = {
        maxCA1: Number(cfg.maxCA1 ?? 20),
        maxCA2: Number(cfg.maxCA2 ?? 20),
        maxExam: Number(cfg.maxExam ?? 60),
        maxTotal: Number(cfg.maxTotal ?? 100)
      };
    }
  });
  try {
    safeStorage.setItem('school_portal_scoring_configs', JSON.stringify(inMemoryScoringConfigs));
  } catch {}
}

// Standard School Affective Domain (Character & Behavior Traits)
export const AFFECTIVE_TRAITS = [
  { key: 'punctuality', label: 'Punctuality', description: 'Regularity and arriving on time' },
  { key: 'neatness', label: 'Neatness & Cleanliness', description: 'Personal hygiene and uniform care' },
  { key: 'politeness', label: 'Politeness & Courtesy', description: 'Respect towards teachers and peers' },
  { key: 'honesty', label: 'Honesty & Integrity', description: 'Truthfulness in words and conduct' },
  { key: 'selfControl', label: 'Self Control & Discipline', description: 'Emotional maturity and obedience' },
  { key: 'relationshipWithPeers', label: 'Relationship with Peers', description: 'Friendliness, teamwork and empathy' },
  { key: 'attentiveness', label: 'Attentiveness in Class', description: 'Focus and active class participation' },
  { key: 'leadership', label: 'Leadership & Initiative', description: 'Responsibility and positive influence' }
] as const;

// Standard School Psychomotor Domain (Skills & Physical Development)
export const PSYCHOMOTOR_SKILLS = [
  { key: 'handwriting', label: 'Handwriting & Legibility', description: 'Neat, clear and fluent writing' },
  { key: 'sports', label: 'Sports & Games', description: 'Physical agility, sportsmanship and athletics' },
  { key: 'drawingCrafts', label: 'Drawing & Crafts', description: 'Artistic creativity and handcrafting' },
  { key: 'musicalSkills', label: 'Musical & Performing Skills', description: 'Singing, rhythm and drama' },
  { key: 'practicalSkills', label: 'Practical & Lab Work', description: 'Hands-on scientific & technical skills' },
  { key: 'fluencySpeaking', label: 'Fluency & Public Speaking', description: 'Clarity in speech and presentation' }
] as const;

// 1. General Standard School Scale
export const DEFAULT_GENERAL_GRADING_SCALE: GradingScaleItem[] = [
  { id: 'scale_gen_a', minScore: 70, maxScore: 100, grade: 'A', remark: 'Excellent', gpaPoint: 5.0, section: 'All', description: 'Distinction / Outstanding mastery' },
  { id: 'scale_gen_b', minScore: 60, maxScore: 69.9, grade: 'B', remark: 'Very Good', gpaPoint: 4.0, section: 'All', description: 'Commendable understanding' },
  { id: 'scale_gen_c', minScore: 50, maxScore: 59.9, grade: 'C', remark: 'Good / Credit', gpaPoint: 3.0, section: 'All', description: 'Satisfactory understanding' },
  { id: 'scale_gen_d', minScore: 45, maxScore: 49.9, grade: 'D', remark: 'Pass', gpaPoint: 2.0, section: 'All', description: 'Fair / Borderline pass' },
  { id: 'scale_gen_f', minScore: 0, maxScore: 44.9, grade: 'F', remark: 'Fail', gpaPoint: 0.0, section: 'All', description: 'Unsatisfactory / Needs improvement' }
];

// 2. Secondary Section (WAEC / NECO Standard 9-Point Scale)
export const DEFAULT_SECONDARY_WAEC_SCALE: GradingScaleItem[] = [
  { id: 'scale_sec_a1', minScore: 75, maxScore: 100, grade: 'A1', remark: 'Excellent', gpaPoint: 5.0, section: 'Secondary', description: 'Distinction' },
  { id: 'scale_sec_b2', minScore: 70, maxScore: 74.9, grade: 'B2', remark: 'Very Good', gpaPoint: 4.5, section: 'Secondary', description: 'Very Good' },
  { id: 'scale_sec_b3', minScore: 65, maxScore: 69.9, grade: 'B3', remark: 'Good', gpaPoint: 4.0, section: 'Secondary', description: 'Good' },
  { id: 'scale_sec_c4', minScore: 60, maxScore: 64.9, grade: 'C4', remark: 'Credit', gpaPoint: 3.5, section: 'Secondary', description: 'Credit' },
  { id: 'scale_sec_c5', minScore: 55, maxScore: 59.9, grade: 'C5', remark: 'Credit', gpaPoint: 3.0, section: 'Secondary', description: 'Credit' },
  { id: 'scale_sec_c6', minScore: 50, maxScore: 54.9, grade: 'C6', remark: 'Credit', gpaPoint: 2.5, section: 'Secondary', description: 'Credit' },
  { id: 'scale_sec_d7', minScore: 45, maxScore: 49.9, grade: 'D7', remark: 'Pass', gpaPoint: 2.0, section: 'Secondary', description: 'Pass' },
  { id: 'scale_sec_e8', minScore: 40, maxScore: 44.9, grade: 'E8', remark: 'Pass', gpaPoint: 1.0, section: 'Secondary', description: 'Pass' },
  { id: 'scale_sec_f9', minScore: 0, maxScore: 39.9, grade: 'F9', remark: 'Fail', gpaPoint: 0.0, section: 'Secondary', description: 'Fail' }
];

// 3. Early Years & Nursery Section Scale
export const DEFAULT_EARLY_YEARS_SCALE: GradingScaleItem[] = [
  { id: 'scale_ey_star', minScore: 80, maxScore: 100, grade: 'A*', remark: 'Distinction', gpaPoint: 5.0, section: 'EarlyYears', description: 'Exceeding developmental goals' },
  { id: 'scale_ey_a', minScore: 70, maxScore: 79.9, grade: 'A', remark: 'Excellent', gpaPoint: 4.0, section: 'EarlyYears', description: 'Mastering learning goals' },
  { id: 'scale_ey_b', minScore: 60, maxScore: 69.9, grade: 'B', remark: 'Good Progress', gpaPoint: 3.0, section: 'EarlyYears', description: 'Meeting learning goals' },
  { id: 'scale_ey_c', minScore: 50, maxScore: 59.9, grade: 'C', remark: 'Developing', gpaPoint: 2.0, section: 'EarlyYears', description: 'Emerging skills with guidance' },
  { id: 'scale_ey_d', minScore: 0, maxScore: 49.9, grade: 'D', remark: 'Needs Support', gpaPoint: 1.0, section: 'EarlyYears', description: 'Requires extra guidance' }
];

// Mutable in-memory active grading scale items
let activeCustomGradingScales: GradingScaleItem[] = [...DEFAULT_GENERAL_GRADING_SCALE];

export function getActiveGradingScales(): GradingScaleItem[] {
  return activeCustomGradingScales;
}

export function setActiveGradingScales(scales: GradingScaleItem[]) {
  if (scales && scales.length > 0) {
    activeCustomGradingScales = [...scales];
  }
}

// 1. Kindergarten / Early Years (KG 1, KG 2)
export const DEFAULT_KG_SUBJECTS = [
  'Letter Work / Phonics',
  'Number Work / Numeracy',
  'Rhymes & Songs',
  'Social Habits',
  'Health & Hygiene',
  'Basic Science / Nature',
  'Creative Arts & Colouring',
  'Handwriting & Tracing',
];

// 2. Nursery (Nursery 1, Nursery 2, Nursery 3)
export const DEFAULT_NURSERY_SUBJECTS = [
  'Literacy / Letter Work',
  'Numeracy / Number Work',
  'Elementary Science',
  'Social Habits & Civics',
  'Health Habits',
  'Rhymes & Poems',
  'Cultural & Creative Arts (CCA)',
  'Handwriting & Motor Skills',
  'Religious Studies',
];

// 3. Lower Primary (Primary 1 - 3 / Basic 1 - 3)
export const DEFAULT_LOWER_PRIMARY_SUBJECTS = [
  'English Language',
  'Mathematics',
  'Basic Science & Technology',
  'Social & Citizenship Studies',
  'Civic Education',
  'Cultural & Creative Arts (CCA)',
  'Physical & Health Education (PHE)',
  'Religious Studies',
  'Basic Digital Literacy / ICT',
  'Verbal Reasoning',
  'Quantitative Reasoning',
  'Handwriting',
];

// 4. Upper Primary (Primary 4 - 6 / Basic 4 - 6)
export const DEFAULT_UPPER_PRIMARY_SUBJECTS = [
  'English Language',
  'Mathematics',
  'Basic Science & Technology',
  'Pre-Vocational Studies (Agric & Home Econs)',
  'Social Studies',
  'Civic Education',
  'Nigerian History',
  'Cultural & Creative Arts (CCA)',
  'Physical & Health Education (PHE)',
  'Religious Studies',
  'French Language',
  'Basic Digital Literacy / ICT',
  'Verbal Reasoning',
  'Quantitative Reasoning',
];

// Legacy alias for full primary suite
export const DEFAULT_PRIMARY_SUBJECTS = DEFAULT_UPPER_PRIMARY_SUBJECTS;

// 5. Junior Secondary School (JSS 1 - 3 / Basic 7 - 9)
export const DEFAULT_JSS_CORE_SUBJECTS = [
  'English Studies',
  'Mathematics',
  'Basic Science',
  'Basic Technology',
  'Information & Communication Tech (ICT)',
  'Business Studies',
  'Social Studies',
  'Civic Education',
  'Agricultural Science',
  'Home Economics',
  'Physical & Health Education (PHE)',
];

export const DEFAULT_JSS_SUBJECTS = [
  ...DEFAULT_JSS_CORE_SUBJECTS,
  'Religious Studies',
];

export const JSS_RELIGIOUS_STUDIES_OPTIONS = ['Religious Studies'];

export function getReligiousSubjectOptionsForClass(
  className: string,
  subjectsList: SubjectRule[] = [],
  scores: SubjectScore[] = []
): string[] {
  const configured = getAuthoritativeSubjectsForClass(className, subjectsList);
  const options: string[] = [];
  const seen = new Set<string>();

  for (const subj of configured) {
    if (getReligiousSubjectKind(subj) || isGenericReligiousStudiesLabel(subj)) {
      const k = cleanSubjectText(subj);
      if (k && !seen.has(k)) {
        seen.add(k);
        options.push(subj);
      }
    }
  }

  for (const sc of scores || []) {
    if (!sc || !sc.Subject || !hasRecordedScoreValue(sc)) continue;
    const subj = String(sc.Subject).trim();
    if (getReligiousSubjectKind(subj) || isGenericReligiousStudiesLabel(subj)) {
      const k = cleanSubjectText(subj);
      if (k && !seen.has(k) && options.length === 0) {
        seen.add(k);
        options.push(subj);
      }
    }
  }

  return options.length > 0 ? options : [...JSS_RELIGIOUS_STUDIES_OPTIONS];
}

export function getStudentReligiousStudiesChoice(
  studentId: string,
  scores: SubjectScore[] = [],
  summaries: StudentSummary[] = [],
  className?: string,
  subjectsList: SubjectRule[] = [],
  term?: TermType,
  session?: string
): string {
  const availableOptions = className
    ? getReligiousSubjectOptionsForClass(className, subjectsList, scores)
    : [...JSS_RELIGIOUS_STUDIES_OPTIONS];

  const studentScores = scores.filter((score) => isMatchingStudentId(score.StudentID, studentId));
  const studentSummaries = summaries.filter((summary) => isMatchingStudentId(summary.StudentID, studentId));

  const termFilteredScores =
    term || session
      ? studentScores.filter(
          (score) =>
            (!term || isMatchingTerm(score.Term, term)) &&
            (!session || isMatchingSession(score.Session, session))
        )
      : studentScores;
  const termFilteredSummaries =
    term || session
      ? studentSummaries.filter(
          (summary) =>
            (!term || isMatchingTerm(summary.Term, term)) &&
            (!session || isMatchingSession(summary.Session, session))
        )
      : studentSummaries;

  const activeScores = termFilteredScores.length > 0 ? termFilteredScores : studentScores;
  const activeSummaries = termFilteredSummaries.length > 0 ? termFilteredSummaries : studentSummaries;

  const resolveRecognized = (
    rawList: Array<{ subject: string; updatedAt: string; hasScoreValue: boolean; hasAnyValue: boolean; isCurrentPeriod: boolean }>
  ) =>
    rawList
      .map(({ subject, updatedAt, hasScoreValue, hasAnyValue, isCurrentPeriod }) => {
        if (!subject) return null;
        const isRel = Boolean(getReligiousSubjectKind(subject) || isGenericReligiousStudiesLabel(subject));
        if (!isRel) return null;

        // Map to a matching configured option if multiple specific options exist (e.g. CRS vs IRS),
        // or combine Christian / generic religious choices under a configured combined option (e.g. CRK/IRK).
        const subjKind = getReligiousSubjectKind(subject);
        const matchedOption =
          availableOptions.find((opt) => isSubjectNormalizedMatch(opt, subject)) ||
          availableOptions.find((opt) => {
            const optKind = getReligiousSubjectKind(opt);
            return !isGenericReligiousStudiesLabel(opt) && !isGenericReligiousStudiesLabel(subject) && optKind && optKind === subjKind;
          }) ||
          (subjKind === 'christian' || isGenericReligiousStudiesLabel(subject)
            ? availableOptions.find((opt) => isCombinedReligiousLabel(opt))
            : undefined);

        return {
          choice: matchedOption || (availableOptions.length === 1 ? availableOptions[0] : subject),
          updatedAt,
          hasScoreValue,
          hasAnyValue,
          isCurrentPeriod
        };
      })
      .filter(
        (item): item is { choice: string; updatedAt: string; hasScoreValue: boolean; hasAnyValue: boolean; isCurrentPeriod: boolean } =>
          item !== null
      )
      .sort((a, b) => {
        if (a.isCurrentPeriod !== b.isCurrentPeriod) return a.isCurrentPeriod ? -1 : 1;
        // Actual recorded numeric scores always outrank stale/defaulted summary ReligiousStudiesSubject strings
        if (a.hasScoreValue !== b.hasScoreValue) return a.hasScoreValue ? -1 : 1;
        if (a.hasAnyValue !== b.hasAnyValue) return a.hasAnyValue ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });

  const combinedEntries = [
    ...activeScores.map((score) => ({
      subject: String(score.Subject || '').trim(),
      updatedAt: score.UpdatedAt || '',
      hasScoreValue: hasRecordedScoreValue(score),
      hasAnyValue: hasRecordedScoreValue(score),
      isCurrentPeriod:
        (!term || isMatchingTerm(score.Term, term)) &&
        (!session || isMatchingSession(score.Session, session))
    })),
    ...activeSummaries.map((summary) => ({
      subject: String(summary.ReligiousStudiesSubject || '').trim(),
      updatedAt: summary.UpdatedAt || '',
      hasScoreValue: false,
      hasAnyValue: Boolean(String(summary.ReligiousStudiesSubject || '').trim()),
      isCurrentPeriod:
        (!term || isMatchingTerm(summary.Term, term)) &&
        (!session || isMatchingSession(summary.Session, session))
    }))
  ];

  const recognized = resolveRecognized(combinedEntries);
  return recognized[0]?.choice || availableOptions[0] || '';
}

// 6. Senior Secondary School (SS 1 - 3)
export const DEFAULT_SS_CORE_SUBJECTS = [
  'English Language',
  'General Mathematics',
  'Civic Education',
];

export const DEFAULT_SS_MIN_SUBJECTS_FOR_RANKING = 7;

export const DEFAULT_SS_SUBJECTS = [
  'English Language',
  'General Mathematics',
  'Civic Education',
  'Biology',
  'Chemistry',
  'Physics',
  'Agricultural Science',
  'Economics',
  'Financial Accounting / Commerce',
  'Literature in English',
  'Government',
  'Further Mathematics',
  'Computer Studies / Data Processing',
  'Religious Studies',
];

/**
 * Get the official School ID prefix dynamically from active school config
 */
export function getSchoolIdPrefix(className?: string): string {
  try {
    const active = getActiveSchoolConfig();
    if (className) {
      const c = className.trim().toUpperCase();
      if (
        c.startsWith('JSS') ||
        c.startsWith('J.S.S') ||
        c.includes('JUNIOR') ||
        c.startsWith('JS ') ||
        c.startsWith('BASIC 7') ||
        c.startsWith('BASIC 8') ||
        c.startsWith('BASIC 9') ||
        c.startsWith('BASIC7') ||
        c.startsWith('BASIC8') ||
        c.startsWith('BASIC9') ||
        c.startsWith('SS') ||
        c.startsWith('S.S') ||
        c.startsWith('SSS') ||
        c.includes('SENIOR')
      ) {
        const secPrefix = (active.studentIdPrefixSecondary || 'HCCS').toUpperCase().replace(/[^A-Z0-9]/g, '');
        return secPrefix || 'HCCS';
      }
    }
    const configuredPrimary = (active.studentIdPrefixPrimary || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (configuredPrimary) return configuredPrimary;
    const prefix = (active.acronym || active.shortName || 'HCCS').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (prefix && prefix !== 'DGS' && prefix !== 'SCH') return prefix;
  } catch {}
  return 'HCCS';
}

/**
 * Normalize and match class names flexibly (e.g., 'KG 1', 'Nursery 2', 'P1', 'Primary 1', 'JSS 2', 'SS 3')
 */
export function normalizeClassIdentifier(str: string): string {
  if (!str) return '';
  const s = String(str).toLowerCase().replace(/[\s._-]/g, '');
  if (s === 'kg1' || s === 'kindergarten1') return 'kg1';
  if (s === 'kg2' || s === 'kindergarten2') return 'kg2';
  if (s === 'nursery1' || s === 'nur1') return 'nursery1';
  if (s === 'nursery2' || s === 'nur2') return 'nursery2';
  if (s === 'nursery3' || s === 'nur3') return 'nursery3';
  if (/^p(ri|rimary|)?1$/.test(s) || s === 'basic1') return 'primary1';
  if (/^p(ri|rimary|)?2$/.test(s) || s === 'basic2') return 'primary2';
  if (/^p(ri|rimary|)?3$/.test(s) || s === 'basic3') return 'primary3';
  if (/^p(ri|rimary|)?4$/.test(s) || s === 'basic4') return 'primary4';
  if (/^p(ri|rimary|)?5$/.test(s) || s === 'basic5') return 'primary5';
  if (/^p(ri|rimary|)?6$/.test(s) || s === 'basic6') return 'primary6';
  if (/^jss1$|^junior1$|^js1$|^basic7$/.test(s)) return 'jss1';
  if (/^jss2$|^junior2$|^js2$|^basic8$/.test(s)) return 'jss2';
  if (/^jss3$|^junior3$|^js3$|^basic9$/.test(s)) return 'jss3';
  if (/^ss1$|^sss1$|^senior1$/.test(s)) return 'ss1';
  if (/^ss2$|^sss2$|^senior2$/.test(s)) return 'ss2';
  if (/^ss3$|^sss3$|^senior3$/.test(s)) return 'ss3';
  if (s.includes('nur')) return 'nursery';
  if (s.includes('kg')) return 'kg';
  return s;
}

export function isMatchingClass(classA: string, classB: string): boolean {
  if (!classA || !classB) return false;
  classA = String(classA);
  classB = String(classB);
  if (classA.trim().toLowerCase() === classB.trim().toLowerCase()) return true;
  return normalizeClassIdentifier(classA) === normalizeClassIdentifier(classB);
}

/**
 * Flexible match for Student IDs (handles variations like CNS/0001, DSS/0001, DOM/PRI/001, etc.)
 */
export function isMatchingStudentId(idA?: string | null, idB?: string | null): boolean {
  if (!idA || !idB) return false;
  const cleanA = String(idA).trim().toLowerCase().replace(/[\s._\/-]/g, '');
  const cleanB = String(idB).trim().toLowerCase().replace(/[\s._\/-]/g, '');
  return cleanA === cleanB;
}

export function normalizeTermName(term?: string | null): string {
  const clean = String(term || '').trim().replace(/\s+/g, ' ').toLowerCase();
  if (!clean) return '';
  if (clean.includes('second') || clean === '2' || clean.includes('2nd')) return 'second term';
  if (clean.includes('third') || clean === '3' || clean.includes('3rd')) return 'third term';
  if (clean.includes('first') || clean === '1' || clean.includes('1st')) return 'first term';
  return clean;
}

export function isMatchingTerm(termA?: string | null, termB?: string | null): boolean {
  const a = normalizeTermName(termA);
  const b = normalizeTermName(termB);
  if (!a || !b) return false;
  return a === b;
}

export function normalizeSessionName(session?: string | null): string {
  return String(session || '')
    .toLowerCase()
    .replace(/academic\s*session/g, '')
    .replace(/session/g, '')
    .replace(/[-_]/g, '/')
    .replace(/\s+/g, '')
    .trim();
}

export function isMatchingSession(
  recordSession?: string | null,
  targetSession?: string | null,
  allowEmptyRecordSession = true
): boolean {
  const rec = normalizeSessionName(recordSession);
  const target = normalizeSessionName(targetSession);
  if (!rec) return allowEmptyRecordSession || !target;
  if (!target) return true;
  return rec === target || rec.includes(target) || target.includes(rec);
}

/**
 * Determine if a class is Kindergarten, Nursery, LowerPrimary, UpperPrimary, JuniorSecondary, or SeniorSecondary
 */
export function determineClassLevel(className: string): EducationLevel {
  const norm = (className || '').toLowerCase().trim();
  const clean = norm.replace(/[\s._-]/g, '');

  // Junior Secondary (checked BEFORE Senior Secondary so no JSS variant can match SS checks)
  if (
    clean === 'jss1' ||
    clean === 'jss2' ||
    clean === 'jss3' ||
    clean === 'js1' ||
    clean === 'js2' ||
    clean === 'js3' ||
    clean.startsWith('jss') ||
    /^js\d/.test(clean) ||
    norm.includes('jss') ||
    norm.includes('junior') ||
    norm.includes('basic 7') ||
    norm.includes('basic 8') ||
    norm.includes('basic 9')
  ) {
    return 'JuniorSecondary';
  }

  // Senior Secondary
  if (
    clean === 'ss1' ||
    clean === 'ss2' ||
    clean === 'ss3' ||
    clean === 'sss1' ||
    clean === 'sss2' ||
    clean === 'sss3' ||
    clean.startsWith('sss') ||
    /^ss\d/.test(clean) ||
    (norm.includes('ss 1') && !norm.includes('jss')) ||
    (norm.includes('ss 2') && !norm.includes('jss')) ||
    (norm.includes('ss 3') && !norm.includes('jss')) ||
    norm.includes('senior')
  ) {
    return 'SeniorSecondary';
  }

  // Kindergarten
  if (
    clean === 'kg1' ||
    clean === 'kg2' ||
    clean === 'kg' ||
    norm.includes('kg 1') ||
    norm.includes('kg 2') ||
    norm.includes('kindergarten') ||
    norm.includes('creche') ||
    norm.includes('reception') ||
    norm.includes('playgroup')
  ) {
    return 'Kindergarten';
  }

  // Nursery
  if (
    clean === 'nursery1' ||
    clean === 'nursery2' ||
    clean === 'nursery3' ||
    clean === 'nur1' ||
    clean === 'nur2' ||
    clean === 'nur3' ||
    clean === 'nursery' ||
    norm.includes('nursery 1') ||
    norm.includes('nursery 2') ||
    norm.includes('nursery 3') ||
    norm.includes('nursery') ||
    norm.includes('transition')
  ) {
    return 'Nursery';
  }

  // Lower Primary (Primary 1, 2, 3 / Basic 1, 2, 3)
  if (
    clean === 'primary1' ||
    clean === 'primary2' ||
    clean === 'primary3' ||
    clean === 'p1' ||
    clean === 'p2' ||
    clean === 'p3' ||
    clean === 'basic1' ||
    clean === 'basic2' ||
    clean === 'basic3' ||
    norm.includes('primary 1') ||
    norm.includes('primary 2') ||
    norm.includes('primary 3') ||
    norm.includes('lower')
  ) {
    return 'LowerPrimary';
  }

  // Upper Primary (Primary 4, 5, 6 / Basic 4, 5, 6)
  if (
    clean === 'primary4' ||
    clean === 'primary5' ||
    clean === 'primary6' ||
    clean === 'p4' ||
    clean === 'p5' ||
    clean === 'p6' ||
    clean === 'basic4' ||
    clean === 'basic5' ||
    clean === 'basic6' ||
    norm.includes('primary 4') ||
    norm.includes('primary 5') ||
    norm.includes('primary 6') ||
    norm.includes('upper')
  ) {
    return 'UpperPrimary';
  }

  return 'LowerPrimary';
}

type ReligiousKind = 'islamic' | 'christian' | null;

function toFiniteScoreNumber(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'string' && val.trim() === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function getNormalizedDotlessText(subject?: string | null): string {
  return String(subject || '')
    .toLowerCase()
    .replace(/\./g, '')
    .replace(/&/g, ' and ')
    .replace(/[,/\\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isCombinedReligiousLabel(subject: string): boolean {
  const s = cleanSubjectText(subject);
  const dotless = getNormalizedDotlessText(subject);
  const compact = dotless.replace(/\s+/g, '');
  const hasChristian =
    /\b(?:christian|crs|crk)\b/.test(dotless) ||
    /\b(?:christian|crs|crk)\b/.test(s) ||
    /crs|crk/.test(compact);
  const hasIslamic =
    /\b(?:islamic|islamiyya|irs|irk)\b/.test(dotless) ||
    /\b(?:islamic|islamiyya|irs|irk)\b/.test(s) ||
    /irs|irk/.test(compact);
  return hasChristian && hasIslamic;
}

function isGenericReligiousStudiesLabel(subject: string): boolean {
  if (!subject) return false;
  if (isCombinedReligiousLabel(subject)) return true;
  const s = cleanSubjectText(subject);
  const dotless = getNormalizedDotlessText(subject);
  if (
    s === 'religious studies' ||
    s === 'religion' ||
    s === 'religious knowledge' ||
    s === 'religious and moral education' ||
    s === 'religious moral education' ||
    dotless === 'rk' ||
    dotless === 'rme'
  ) {
    return true;
  }
  return false;
}

/** Classifies a subject name as Islamic (IRS/IRK), Christian (CRS/CRK) or neither. */
export function getReligiousSubjectKind(subject: string): ReligiousKind {
  const raw = String(subject || '').trim().toLowerCase();
  const s = cleanSubjectText(subject);
  const dotless = getNormalizedDotlessText(subject);
  const compact = dotless.replace(/\s+/g, '');
  const islamic =
    /\b(?:islamic|islamiyya|irs|irk)\b/.test(dotless) ||
    /\b(?:islamic|islamiyya|irs|irk)\b/.test(s) ||
    /^i\.?r\.?[sk]\.?$/.test(raw) ||
    compact === 'irs' ||
    compact === 'irk';
  const christian =
    /\b(?:christian|crs|crk)\b/.test(dotless) ||
    /\b(?:christian|crs|crk)\b/.test(s) ||
    /^c\.?r\.?[sk]\.?$/.test(raw) ||
    compact === 'crs' ||
    compact === 'crk';
  if (islamic && !christian) return 'islamic';
  if (christian) return 'christian';
  return null;
}

function cleanSubjectText(name?: string | null): string {
  return String(name || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[._,/\\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractParenTokens(name?: string | null): string[] {
  const matches = String(name || '').match(/\(([^)]+)\)/g) || [];
  return matches.map((m) => cleanSubjectText(m.slice(1, -1))).filter(Boolean);
}

function stripSubjectParens(name?: string | null): string {
  return cleanSubjectText(String(name || '').replace(/\([^)]*\)/g, ' '));
}

function getKnownSubjectAliasKey(name?: string | null): string | null {
  const str = String(name || '');
  if (isGenericReligiousStudiesLabel(str)) return 'alias:religious_generic';
  const kind = getReligiousSubjectKind(str);
  if (kind === 'christian') return 'alias:crs';
  if (kind === 'islamic') return 'alias:irs';
  const full = cleanSubjectText(str);
  const base = stripSubjectParens(str);
  const compact = getNormalizedDotlessText(str).replace(/\s+/g, '');

  if (
    full === 'english' ||
    full === 'english language' ||
    full === 'english studies' ||
    base === 'english language' ||
    base === 'english studies'
  ) {
    return 'alias:english';
  }
  if (
    full === 'math' ||
    full === 'maths' ||
    full === 'mathematics' ||
    full === 'general mathematics' ||
    base === 'mathematics' ||
    base === 'general mathematics'
  ) {
    return 'alias:mathematics';
  }
  if (
    full === 'phe' ||
    compact === 'phe' ||
    base === 'phe' ||
    base === 'physical and health education' ||
    base === 'physical health education'
  ) {
    return 'alias:phe';
  }
  if (
    full === 'ict' ||
    compact === 'ict' ||
    base === 'ict' ||
    base === 'information and communication tech' ||
    base === 'information and communication technology' ||
    base === 'information communication technology' ||
    base === 'computer studies' ||
    base === 'computer science' ||
    base === 'computer studies data processing' ||
    base === 'computer studies and data processing' ||
    base === 'computer studies ict' ||
    base === 'computer and ict' ||
    base === 'ict computer studies' ||
    base === 'data processing' ||
    base === 'basic digital literacy ict' ||
    base === 'basic digital literacy' ||
    base === 'digital technology' ||
    base === 'digital technologies'
  ) {
    return 'alias:ict';
  }
  if (
    full === 'cca' ||
    compact === 'cca' ||
    base === 'cca' ||
    base === 'cultural and creative arts' ||
    base === 'cultural and creative art' ||
    base === 'creative arts'
  ) {
    return 'alias:cca';
  }
  if (
    full === 'social studies' ||
    full === 'social and citizenship studies' ||
    base === 'social studies' ||
    base === 'social and citizenship studies'
  ) {
    return 'alias:social_studies';
  }
  if (
    full === 'agric' ||
    full === 'agric science' ||
    full === 'agriculture' ||
    base === 'agricultural science' ||
    base === 'agric science'
  ) {
    return 'alias:agric';
  }
  return null;
}

function isSubjectNormalizedMatch(subjectA?: string | null, subjectB?: string | null): boolean {
  const rawA = String(subjectA || '').trim().toLowerCase();
  const rawB = String(subjectB || '').trim().toLowerCase();
  if (!rawA || !rawB) return false;
  if (rawA === rawB) return true;

  const cleanA = cleanSubjectText(rawA);
  const cleanB = cleanSubjectText(rawB);
  if (cleanA && cleanA === cleanB) return true;

  const dotlessA = getNormalizedDotlessText(rawA);
  const dotlessB = getNormalizedDotlessText(rawB);
  if (dotlessA && dotlessB && dotlessA === dotlessB) return true;

  const baseA = stripSubjectParens(rawA);
  const baseB = stripSubjectParens(rawB);
  if (baseA && baseB && baseA === baseB) {
    const parensA = extractParenTokens(rawA);
    const parensB = extractParenTokens(rawB);
    if (parensA.length === 0 || parensB.length === 0 || parensA.some((p) => parensB.includes(p))) {
      return true;
    }
  }

  return false;
}

function areCompatibleAliases(aliasA: string | null, aliasB: string | null): boolean {
  if (!aliasA || !aliasB) return false;
  if (aliasA === aliasB) return true;
  if (
    aliasA === 'alias:religious_generic' &&
    (aliasB === 'alias:crs' || aliasB === 'alias:irs')
  ) {
    return true;
  }
  if (
    aliasB === 'alias:religious_generic' &&
    (aliasA === 'alias:crs' || aliasA === 'alias:irs')
  ) {
    return true;
  }
  return false;
}

export function isMatchingSubject(
  subjectA?: string | null,
  subjectB?: string | null,
  allTargetSubjects: string[] = []
): boolean {
  if (isSubjectNormalizedMatch(subjectA, subjectB)) return true;

  const rawA = String(subjectA || '').trim().toLowerCase();
  const rawB = String(subjectB || '').trim().toLowerCase();
  if (!rawA || !rawB) return false;

  const aliasA = getKnownSubjectAliasKey(rawA);
  const aliasB = getKnownSubjectAliasKey(rawB);
  if (areCompatibleAliases(aliasA, aliasB)) {
    if (allTargetSubjects.length > 0) {
      const targetAliases = allTargetSubjects.map((subj) => getKnownSubjectAliasKey(subj));
      const sameAliasCount = targetAliases.filter((a) => areCompatibleAliases(a, aliasA) && areCompatibleAliases(a, aliasB)).length;
      if (sameAliasCount > 1) {
        return false;
      }
      const matchesDifferentConfigured = (candidate: string) =>
        allTargetSubjects.some(
          (other) =>
            !isSubjectNormalizedMatch(other, rawA) &&
            !isSubjectNormalizedMatch(other, rawB) &&
            isSubjectNormalizedMatch(other, candidate)
        );
      if (matchesDifferentConfigured(rawA) || matchesDifferentConfigured(rawB)) {
        return false;
      }
    }
    return true;
  }

  return false;
}

function hasRecordedScoreValue(score?: SubjectScore | null): boolean {
  if (!score) return false;
  const ca1 = toFiniteScoreNumber(score.CA1);
  const ca2 = toFiniteScoreNumber(score.CA2);
  const exam = toFiniteScoreNumber(score.Exam);
  const total = toFiniteScoreNumber(score.Total);
  if (ca1 !== null || ca2 !== null || exam !== null) return true;
  // Total: 0 when all CA/Exam components are null is an unentered zero placeholder
  return total !== null && total > 0;
}

function hasPositiveScoreValue(score?: SubjectScore | null): boolean {
  if (!score) return false;
  const ca1 = toFiniteScoreNumber(score.CA1);
  const ca2 = toFiniteScoreNumber(score.CA2);
  const exam = toFiniteScoreNumber(score.Exam);
  const total = toFiniteScoreNumber(score.Total);
  return (ca1 !== null && ca1 > 0) || (ca2 !== null && ca2 > 0) || (exam !== null && exam > 0) || (total !== null && total > 0);
}

function getScoreCompletenessWeight(score: SubjectScore): number {
  let count = 0;
  if (toFiniteScoreNumber(score.CA1) !== null) count++;
  if (toFiniteScoreNumber(score.CA2) !== null) count++;
  if (toFiniteScoreNumber(score.Exam) !== null) count++;
  if (toFiniteScoreNumber(score.Total) !== null) count++;
  return count;
}

function pickBestScoreRecord(candidates: SubjectScore[]): SubjectScore | undefined {
  if (!candidates || candidates.length === 0) return undefined;
  const scored = candidates.filter(hasRecordedScoreValue);
  if (scored.length === 0) return candidates[0];
  if (scored.length === 1) return scored[0];

  return [...scored].sort((a, b) => {
    const posA = hasPositiveScoreValue(a) ? 1 : 0;
    const posB = hasPositiveScoreValue(b) ? 1 : 0;
    if (posB !== posA) return posB - posA;
    const compA = getScoreCompletenessWeight(a);
    const compB = getScoreCompletenessWeight(b);
    const timeA = a.UpdatedAt ? Date.parse(a.UpdatedAt) : 0;
    const timeB = b.UpdatedAt ? Date.parse(b.UpdatedAt) : 0;
    const validTimeA = !isNaN(timeA) ? timeA : 0;
    const validTimeB = !isNaN(timeB) ? timeB : 0;
    if (validTimeB !== validTimeA) return validTimeB - validTimeA;
    return compB - compA;
  })[0];
}

export function findScoreForSubject(
  scores: SubjectScore[],
  targetSubject: string,
  allTargetSubjects: string[] = []
): SubjectScore | undefined {
  if (!Array.isArray(scores) || scores.length === 0 || !targetSubject) return undefined;
  const targetLower = String(targetSubject).trim().toLowerCase();
  const targetClean = cleanSubjectText(targetSubject);
  const targetDotless = getNormalizedDotlessText(targetSubject);
  const targetBase = stripSubjectParens(targetSubject);
  const targetParens = extractParenTokens(targetSubject);

  // 1. Exact trimmed lowercase match (prefer most recent/complete scored record)
  const exactMatches = scores.filter(
    (s) => s && s.Subject && String(s.Subject).trim().toLowerCase() === targetLower
  );
  const scoredExact = exactMatches.filter(hasRecordedScoreValue);
  const bestExact = pickBestScoreRecord(scoredExact);
  if (bestExact && hasPositiveScoreValue(bestExact)) return bestExact;

  // 2. Punctuation / whitespace / parenthetical acronym match (prefer most recent/complete scored record)
  const normalizedMatches = scores.filter((s) => {
    if (!s || !s.Subject) return false;
    const scClean = cleanSubjectText(s.Subject);
    if (scClean === targetClean) return true;
    const scDotless = getNormalizedDotlessText(s.Subject);
    if (scDotless && targetDotless && scDotless === targetDotless) return true;
    const scBase = stripSubjectParens(s.Subject);
    if (scBase && targetBase && scBase === targetBase) {
      const scParens = extractParenTokens(s.Subject);
      return scParens.length === 0 || targetParens.length === 0 || scParens.some((p) => targetParens.includes(p));
    }
    return false;
  });
  const scoredNormalized = normalizedMatches.filter(hasRecordedScoreValue);
  const bestNormalized = pickBestScoreRecord(scoredNormalized);
  if (bestNormalized && hasPositiveScoreValue(bestNormalized)) return bestNormalized;

  // 3. Canonical curriculum alias match (only as unambiguous fallback when no positive exact/normalized match exists)
  const fallbackZeroRecord = bestExact || bestNormalized;
  const targetAlias = getKnownSubjectAliasKey(targetSubject);
  if (!targetAlias) {
    return fallbackZeroRecord || exactMatches[0] || normalizedMatches[0];
  }

  const isReligiousAlias =
    targetAlias === 'alias:crs' ||
    targetAlias === 'alias:irs' ||
    targetAlias === 'alias:religious_generic';

  if (allTargetSubjects.length > 0) {
    if (!isReligiousAlias) {
      const aliasCount = allTargetSubjects.filter(
        (subj) => getKnownSubjectAliasKey(subj) === targetAlias
      ).length;
      if (aliasCount > 1) {
        return fallbackZeroRecord || exactMatches[0] || normalizedMatches[0];
      }
    } else {
      const hasBothSpecificReligious =
        allTargetSubjects.some((subj) => getKnownSubjectAliasKey(subj) === 'alias:crs') &&
        allTargetSubjects.some((subj) => getKnownSubjectAliasKey(subj) === 'alias:irs');
      // If both CRS and IRS are separately configured, never steal a generic Religious Studies / CRS/IRK score into both rows
      if (hasBothSpecificReligious && targetAlias !== 'alias:religious_generic') {
        const specificOnlyCandidates = scores.filter((s) => {
          if (!s || !s.Subject) return false;
          if (getKnownSubjectAliasKey(s.Subject) !== targetAlias) return false;
          return !allTargetSubjects.some(
            (other) => !isSubjectNormalizedMatch(other, targetSubject) && isSubjectNormalizedMatch(other, s.Subject)
          );
        });
        const bestSpecific = pickBestScoreRecord(specificOnlyCandidates.filter(hasRecordedScoreValue));
        return bestSpecific || fallbackZeroRecord || exactMatches[0] || normalizedMatches[0] || specificOnlyCandidates[0];
      }
    }
  }

  const aliasCandidates = scores.filter((s) => {
    if (!s || !s.Subject) return false;
    const scoreAlias = getKnownSubjectAliasKey(s.Subject);
    if (!areCompatibleAliases(scoreAlias, targetAlias)) return false;
    // Do not steal a score that directly matches another subject in allTargetSubjects
    if (allTargetSubjects.length > 0) {
      const matchesOther = allTargetSubjects.some(
        (other) =>
          !isSubjectNormalizedMatch(other, targetSubject) &&
          isSubjectNormalizedMatch(other, s.Subject)
      );
      if (matchesOther) return false;
    }
    return true;
  });

  if (aliasCandidates.length === 0) {
    return fallbackZeroRecord || exactMatches[0] || normalizedMatches[0];
  }

  const scoredCandidates = aliasCandidates.filter(hasRecordedScoreValue);

  if (scoredCandidates.length === 0) {
    return fallbackZeroRecord || exactMatches[0] || normalizedMatches[0] || aliasCandidates[0];
  }

  // If exact/normalized was an explicit zero (e.g. 0/0/0) while only a zero alias exists, keep the exact/normalized zero
  const positiveAliasCandidates = scoredCandidates.filter(hasPositiveScoreValue);
  if (fallbackZeroRecord && positiveAliasCandidates.length === 0) {
    return fallbackZeroRecord;
  }

  if (scoredCandidates.length === 1) {
    return scoredCandidates[0];
  }

  // For religious subjects after a rename (e.g. "Religious Studies" / "CRS/IRK" -> "CRS"),
  // prefer specific non-zero / recent scored records instead of dropping the student's score.
  if (isReligiousAlias) {
    const ranked = [...scoredCandidates].sort((a, b) => {
      const posA = hasPositiveScoreValue(a) ? 1 : 0;
      const posB = hasPositiveScoreValue(b) ? 1 : 0;
      if (posB !== posA) return posB - posA;
      const aGeneric = isGenericReligiousStudiesLabel(a.Subject);
      const bGeneric = isGenericReligiousStudiesLabel(b.Subject);
      if (aGeneric !== bGeneric) return aGeneric ? 1 : -1;
      const timeA = a.UpdatedAt ? Date.parse(a.UpdatedAt) : 0;
      const timeB = b.UpdatedAt ? Date.parse(b.UpdatedAt) : 0;
      const validA = !isNaN(timeA) ? timeA : 0;
      const validB = !isNaN(timeB) ? timeB : 0;
      if (validB !== validA) return validB - validA;
      return getScoreCompletenessWeight(b) - getScoreCompletenessWeight(a);
    });
    return ranked[0];
  }

  // For non-religious subjects (e.g. both "ICT" and "Computer Studies"), do not guess across multiple distinct scored rows.
  const distinctCandidateKeys = new Set(
    scoredCandidates.map((c) => cleanSubjectText(c.Subject)).filter(Boolean)
  );
  if (distinctCandidateKeys.size > 1) {
    return fallbackZeroRecord || exactMatches[0] || normalizedMatches[0];
  }

  return pickBestScoreRecord(scoredCandidates);
}

function getReligiousVariantBucket(subject: string): string | null {
  if (isCombinedReligiousLabel(subject)) return 'combined';
  if (isGenericReligiousStudiesLabel(subject)) return 'religious_generic';
  const kind = getReligiousSubjectKind(subject);
  if (kind === 'islamic') return 'islamic';
  if (kind === 'christian') return 'christian';
  return null;
}

/**
 * Deduplicate configured religious subject variants while respecting the configured subjects list
 * as the source of truth (never inventing or appending 'Religious Studies' when none is configured).
 * When a combined label (e.g. CRK/IRK, CRS/IRK) is configured, CRS / Christian Religious Studies
 * and generic Religious Studies variants are combined under it.
 */
function constrainReligiousSubjects(
  _className: string,
  subjects: string[],
  religiousSubjectChoice?: string
): string[] {
  const deduped: string[] = [];
  const seenNormalized = new Set<string>();
  const seenSpecificBuckets = new Set<string>();

  for (const rawSubject of subjects) {
    const subject = String(rawSubject || '').trim();
    if (!subject) continue;

    const normKey = cleanSubjectText(subject);
    if (!normKey || seenNormalized.has(normKey)) continue;

    const bucket = getReligiousVariantBucket(subject);
    if (bucket === 'combined' || bucket === 'christian' || bucket === 'islamic') {
      if (seenSpecificBuckets.has(bucket)) continue;
      seenSpecificBuckets.add(bucket);
    }

    seenNormalized.add(normKey);
    deduped.push(subject);
  }

  const hasCombinedReligious = seenSpecificBuckets.has('combined');
  const hasSpecificReligious = seenSpecificBuckets.has('christian') || seenSpecificBuckets.has('islamic');
  let seenGeneric = false;
  let result = deduped.filter((subject) => {
    const bucket = getReligiousVariantBucket(subject);
    // When a combined label (e.g. CRK/IRK) is configured, combine CRS / Christian Religious Studies and generic labels under it
    if (hasCombinedReligious) {
      if (bucket === 'christian' || bucket === 'religious_generic') return false;
      return true;
    }
    if (bucket !== 'religious_generic') return true;
    // If specific CRS or IRS subjects are configured, supersede generic/combined placeholder
    if (hasSpecificReligious) return false;
    if (seenGeneric) return false;
    seenGeneric = true;
    return true;
  });

  // If multiple religious subjects remain (e.g. both CRS & IRS, or CRK/IRK & IRS) and a specific choice was selected for this student,
  // narrow to that specific choice while keeping all non-religious subjects intact.
  const choice = String(religiousSubjectChoice || '').trim();
  const hasIslamicSplit =
    seenSpecificBuckets.has('islamic') && (seenSpecificBuckets.has('christian') || hasCombinedReligious);
  if (choice && hasIslamicSplit && (!isGenericReligiousStudiesLabel(choice) || isCombinedReligiousLabel(choice))) {
    const choiceBucket = getReligiousVariantBucket(choice);
    const matchesChoiceBucket = (subj: string) => {
      if (isSubjectNormalizedMatch(subj, choice)) return true;
      const subjBucket = getReligiousVariantBucket(subj);
      if (choiceBucket === 'islamic') return subjBucket === 'islamic';
      if (choiceBucket === 'christian' || choiceBucket === 'combined') {
        return subjBucket === 'christian' || subjBucket === 'combined';
      }
      return false;
    };
    const hasMatchingChoiceInList = result.some(matchesChoiceBucket);
    if (hasMatchingChoiceInList) {
      result = result.filter((subj) => {
        const subjBucket = getReligiousVariantBucket(subj);
        if (!subjBucket) return true;
        return matchesChoiceBucket(subj);
      });
    }
  }

  return result;
}

function isTierLevelMatch(ruleLevel: string | undefined, targetLevel: EducationLevel): boolean {
  const sLevel = (ruleLevel || '').toLowerCase().replace(/[\s._-]/g, '');
  if (targetLevel === 'Kindergarten') {
    return sLevel === 'kindergarten' || sLevel === 'kg' || sLevel === 'earlyyears';
  }
  if (targetLevel === 'Nursery') {
    return sLevel === 'nursery' || sLevel === 'nur';
  }
  if (targetLevel === 'LowerPrimary') {
    return sLevel === 'lowerprimary' || sLevel === 'lower' || sLevel === 'primary13';
  }
  if (targetLevel === 'UpperPrimary') {
    return sLevel === 'upperprimary' || sLevel === 'upper' || sLevel === 'primary46';
  }
  if (targetLevel === 'JuniorSecondary') {
    return sLevel === 'juniorsecondary' || sLevel === 'jss' || sLevel === 'junior';
  }
  if (targetLevel === 'SeniorSecondary') {
    return sLevel === 'seniorsecondary' || sLevel === 'ss' || sLevel === 'sss' || sLevel === 'senior' || sLevel === 'secondary';
  }
  return false;
}

function getDefaultSubjectsForLevel(level: EducationLevel): string[] {
  switch (level) {
    case 'Kindergarten':
      return [...DEFAULT_KG_SUBJECTS];
    case 'Nursery':
      return [...DEFAULT_NURSERY_SUBJECTS];
    case 'LowerPrimary':
      return [...DEFAULT_LOWER_PRIMARY_SUBJECTS];
    case 'UpperPrimary':
      return [...DEFAULT_UPPER_PRIMARY_SUBJECTS];
    case 'JuniorSecondary':
      return [...DEFAULT_JSS_SUBJECTS];
    case 'SeniorSecondary':
      return [...DEFAULT_SS_SUBJECTS];
    default:
      return [...DEFAULT_LOWER_PRIMARY_SUBJECTS];
  }
}

/**
 * Returns the exact list of subjects assigned to a given class using an additive merge model:
 * tier-level subjects (or tier defaults if unconfigured) + class-specific additions - class-specific exclusions.
 */
export function getAuthoritativeSubjectsForClass(
  className: string,
  subjectsList: SubjectRule[] = [],
  religiousSubjectChoice?: string
): string[] {
  const level = determineClassLevel(className);
  const rules = Array.isArray(subjectsList) ? subjectsList : [];

  // 1. Gather class-specific rules (where Class matches className, or legacy Level === className)
  const specificClassRules = rules.filter((s) => {
    if (!s) return false;
    if (s.Class && isMatchingClass(s.Class, className)) return true;
    if (!s.Class && s.Level && isMatchingClass(s.Level, className)) return true;
    return false;
  });

  const excludedKeys = new Set<string>(
    specificClassRules
      .filter((s) => Boolean(s.isExcluded))
      .map((s) => cleanSubjectText(s.SubjectName))
      .filter(Boolean)
  );

  const classAdditions = specificClassRules
    .filter((s) => !s.isExcluded)
    .map((s) => String(s.SubjectName ?? '').trim())
    .filter(Boolean);

  // 2. Gather tier-level rules (where !Class and Level matches this class's education tier)
  const tierRules = rules.filter((s) => {
    if (!s || s.isExcluded) return false;
    if (s.Class && String(s.Class).trim() !== '') return false;
    if (s.Level && isMatchingClass(s.Level, className)) return false;
    return isTierLevelMatch(s.Level, level);
  });

  const baseTierSubjects =
    tierRules.length > 0
      ? tierRules.map((s) => String(s.SubjectName ?? '').trim()).filter(Boolean)
      : getDefaultSubjectsForLevel(level);

  const classReligiousBuckets = new Set(
    classAdditions.map((s) => getReligiousVariantBucket(s)).filter(Boolean)
  );

  // 3. Additive merge: tier subjects + class-specific additions, applying exclusions and deduplication
  // If the class explicitly added specific religious subjects, let them supersede generic/colliding tier religious rules.
  const merged: string[] = [];
  const seen = new Set<string>();

  for (const subj of baseTierSubjects) {
    const clean = subj.trim();
    const normKey = cleanSubjectText(clean);
    if (!normKey || excludedKeys.has(normKey) || seen.has(normKey)) continue;
    const tierBucket = getReligiousVariantBucket(clean);
    if (
      classReligiousBuckets.size > 0 &&
      tierBucket &&
      (tierBucket === 'religious_generic' ||
        classReligiousBuckets.has(tierBucket) ||
        (classReligiousBuckets.has('combined') && tierBucket === 'christian'))
    ) {
      continue;
    }
    seen.add(normKey);
    merged.push(clean);
  }

  for (const subj of classAdditions) {
    const clean = subj.trim();
    const normKey = cleanSubjectText(clean);
    if (!normKey || excludedKeys.has(normKey) || seen.has(normKey)) continue;
    seen.add(normKey);
    merged.push(clean);
  }

  return constrainReligiousSubjects(className, merged, religiousSubjectChoice);
}

/**
 * Returns the deduplicated authoritative subjects for a student without injecting
 * unconfigured, removed, or cross-tier (e.g. Senior Secondary) subjects from historical scores.
 * Alias scores (e.g. CRS -> CRK/IRK, General Mathematics -> Mathematics) resolve cleanly via findScoreForSubject.
 */
export function getEffectiveSubjectsForStudent(
  authoritativeSubjects: string[] = [],
  studentScores: SubjectScore[] = []
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of authoritativeSubjects || []) {
    const subj = String(raw || '').trim();
    if (!subj) continue;
    const normKey = cleanSubjectText(subj) || subj.toLowerCase();
    if (seen.has(normKey)) continue;
    seen.add(normKey);
    result.push(subj);
  }

  // Only fall back to scored subjects when no authoritative curriculum exists for the class
  if (result.length === 0 && Array.isArray(studentScores)) {
    for (const sc of studentScores) {
      if (!sc || !sc.Subject || !hasRecordedScoreValue(sc)) continue;
      const rawSubj = String(sc.Subject).trim();
      if (!rawSubj) continue;
      const normKey = cleanSubjectText(rawSubj) || rawSubj.toLowerCase();
      if (seen.has(normKey)) continue;
      seen.add(normKey);
      result.push(rawSubj);
    }
  }

  return result;
}

/**
 * Returns the deduplicated authoritative subjects for a class without injecting
 * unconfigured, removed, or cross-tier subjects from historical scores.
 */
export function getEffectiveSubjectsForClass(
  authoritativeSubjects: string[] = [],
  classStudentIds: Set<string>,
  scores: SubjectScore[] = [],
  term?: TermType,
  session?: string
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of authoritativeSubjects || []) {
    const subj = String(raw || '').trim();
    if (!subj) continue;
    const normKey = cleanSubjectText(subj) || subj.toLowerCase();
    if (seen.has(normKey)) continue;
    seen.add(normKey);
    result.push(subj);
  }

  if (result.length === 0 && Array.isArray(scores) && classStudentIds && classStudentIds.size > 0) {
    const idList = Array.from(classStudentIds);
    for (const sc of scores) {
      if (!sc || !sc.Subject || !hasRecordedScoreValue(sc)) continue;
      if (term && !isMatchingTerm(sc.Term, term)) continue;
      if (session && !isMatchingSession(sc.Session, session)) continue;
      const belongsToClass =
        classStudentIds.has(sc.StudentID) || idList.some((id) => isMatchingStudentId(id, sc.StudentID));
      if (!belongsToClass) continue;

      const rawSubj = String(sc.Subject).trim();
      if (!rawSubj) continue;
      const normKey = cleanSubjectText(rawSubj) || rawSubj.toLowerCase();
      if (seen.has(normKey)) continue;
      seen.add(normKey);
      result.push(rawSubj);
    }
  }

  return result;
}

/**
 * Helper to assign color styling for grades
 */
export function getColorAndBadgeForGrade(grade: string, remark = ''): {
  color: string;
  badgeBg: string;
  badgeColor: string;
} {
  const g = (grade || '').toUpperCase().trim();
  const r = (remark || '').toLowerCase();

  if (g.startsWith('A') || r.includes('distinction') || r.includes('excellent')) {
    return {
      color: 'text-emerald-700 font-bold',
      badgeBg: 'bg-emerald-50 text-emerald-800 border border-emerald-300',
      badgeColor: 'bg-emerald-100 text-emerald-900 border border-emerald-300 font-bold'
    };
  }
  if (g.startsWith('B') || r.includes('very good') || r.includes('good progress')) {
    return {
      color: 'text-blue-700 font-bold',
      badgeBg: 'bg-blue-50 text-blue-800 border border-blue-300',
      badgeColor: 'bg-blue-100 text-blue-900 border border-blue-300 font-bold'
    };
  }
  if (g.startsWith('C') || r.includes('credit') || r.includes('good') || r.includes('developing')) {
    return {
      color: 'text-sky-700 font-medium',
      badgeBg: 'bg-sky-50 text-sky-800 border border-sky-300',
      badgeColor: 'bg-sky-100 text-sky-900 border border-sky-300 font-medium'
    };
  }
  if (g.startsWith('D') || g.startsWith('E') || r.includes('pass') || r.includes('needs support')) {
    return {
      color: 'text-pink-700 font-medium',
      badgeBg: 'bg-pink-50 text-pink-800 border border-pink-300',
      badgeColor: 'bg-pink-100 text-pink-900 border border-pink-300 font-medium'
    };
  }
  return {
    color: 'text-rose-700 font-bold',
    badgeBg: 'bg-rose-50 text-rose-800 border border-rose-300',
    badgeColor: 'bg-rose-100 text-rose-900 border border-rose-300 font-bold'
  };
}

/**
 * Official School Dynamic Grading System:
 * Evaluates against configurable grading scales or default section scales
 */
export function getGradeAndRemark(
  score: number | null | undefined,
  customScales?: GradingScaleItem[],
  classLevelOrName?: string
): {
  grade: string;
  remark: string;
  color: string;
  badgeBg: string;
  badgeColor: string;
  gpaPoint?: number;
} {
  if (score === null || score === undefined || isNaN(score)) {
    return {
      grade: '—',
      remark: 'No score entered',
      color: 'text-slate-400',
      badgeBg: 'bg-slate-100 text-slate-500 border border-slate-200',
      badgeColor: 'bg-slate-100 text-slate-500 border border-slate-200',
      gpaPoint: 0
    };
  }

  const rounded = Math.round(score * 10) / 10;
  const scalesToUse = customScales && customScales.length > 0 ? customScales : activeCustomGradingScales;

  // 1. Filter applicable scale items if classLevelOrName provided
  let filteredScales = scalesToUse;
  if (classLevelOrName) {
    const level = determineClassLevel(classLevelOrName);
    const specific = scalesToUse.filter(
      (s) => !s.section || s.section === 'All' || s.section === level || s.section.toLowerCase() === level.toLowerCase()
    );
    if (specific.length > 0) {
      filteredScales = specific;
    }
  }

  // Sort descending by minScore
  const sorted = [...filteredScales].sort((a, b) => b.minScore - a.minScore);

  for (const item of sorted) {
    if (rounded >= item.minScore && (item.maxScore === undefined || rounded <= item.maxScore + 0.05)) {
      const styles = getColorAndBadgeForGrade(item.grade, item.remark);
      return {
        grade: item.grade,
        remark: item.remark,
        color: styles.color,
        badgeBg: styles.badgeBg,
        badgeColor: styles.badgeColor,
        gpaPoint: item.gpaPoint ?? 0
      };
    }
  }

  // Fallback defaults
  if (rounded >= 70) {
    return {
      grade: 'A',
      remark: 'Excellent',
      color: 'text-emerald-700 font-bold',
      badgeBg: 'bg-emerald-100 text-emerald-900 border border-emerald-300',
      badgeColor: 'bg-emerald-100 text-emerald-900 border border-emerald-300 font-bold',
      gpaPoint: 5.0
    };
  }
  if (rounded >= 60) {
    return {
      grade: 'B',
      remark: 'Very Good',
      color: 'text-blue-700 font-bold',
      badgeBg: 'bg-blue-100 text-blue-900 border border-blue-300',
      badgeColor: 'bg-blue-100 text-blue-900 border border-blue-300 font-bold',
      gpaPoint: 4.0
    };
  }
  if (rounded >= 50) {
    return {
      grade: 'C',
      remark: 'Good / Credit',
      color: 'text-sky-700 font-medium',
      badgeBg: 'bg-sky-100 text-sky-900 border border-sky-300',
      badgeColor: 'bg-sky-100 text-sky-900 border border-sky-300 font-medium',
      gpaPoint: 3.0
    };
  }
  if (rounded >= 45) {
    return {
      grade: 'D',
      remark: 'Pass',
      color: 'text-pink-700 font-medium',
      badgeBg: 'bg-pink-100 text-pink-900 border border-pink-300',
      badgeColor: 'bg-pink-100 text-pink-900 border border-pink-300 font-medium',
      gpaPoint: 2.0
    };
  }
  return {
    grade: 'F',
    remark: 'Fail',
    color: 'text-rose-700 font-bold',
    badgeBg: 'bg-rose-100 text-rose-900 border border-rose-300',
    badgeColor: 'bg-rose-100 text-rose-900 border border-rose-300 font-bold',
    gpaPoint: 0.0
  };
}

export const getGradeDetails = getGradeAndRemark;

/**
 * Format standard ordinal ranking (1st, 2nd, 3rd, 4th, ...)
 */
export function formatOrdinalPosition(n: number): string {
  if (n <= 0) return '—';
  const j = n % 10;
  const k = n % 100;
  if (j === 1 && k !== 11) return `${n}st`;
  if (j === 2 && k !== 12) return `${n}nd`;
  if (j === 3 && k !== 13) return `${n}rd`;
  return `${n}th`;
}

/**
 * Check if a subject has all three components entered
 */
export function isSubjectFullyCompleted(
  ca1: number | null | undefined,
  ca2: number | null | undefined,
  exam: number | null | undefined
): boolean {
  return (
    toFiniteScoreNumber(ca1) !== null &&
    toFiniteScoreNumber(ca2) !== null &&
    toFiniteScoreNumber(exam) !== null
  );
}

/**
 * Calculate dynamic subject total from CA1 + CA2 + Exam
 */
export function calculateSubjectTotal(
  ca1: number | null | undefined,
  ca2: number | null | undefined,
  exam: number | null | undefined
): number | null {
  const n1 = toFiniteScoreNumber(ca1);
  const n2 = toFiniteScoreNumber(ca2);
  const n3 = toFiniteScoreNumber(exam);

  if (n1 === null && n2 === null && n3 === null) return null;

  const sum = (n1 ?? 0) + (n2 ?? 0) + (n3 ?? 0);
  return Math.round(sum * 10) / 10;
}

/** Use components as the source of truth; allow Total-only records from legacy imports. */
export function getSubjectScoreTotal(
  score: Pick<SubjectScore, 'CA1' | 'CA2' | 'Exam' | 'Total'> | null | undefined
): number | null {
  if (!score) return null;

  const ca1 = toFiniteScoreNumber(score.CA1);
  const ca2 = toFiniteScoreNumber(score.CA2);
  const exam = toFiniteScoreNumber(score.Exam);
  const hasComponents = ca1 !== null || ca2 !== null || exam !== null;

  if (hasComponents) {
    if (ca1 === null || ca2 === null || exam === null) return null;
    return calculateSubjectTotal(ca1, ca2, exam);
  }

  return toFiniteScoreNumber(score.Total);
}

/**
 * Calculate student overall average for a term.
 * If a CA or Exam field is left blank, that subject's Total is EXCLUDED from average, not counted as zero.
 */
export function calculateStudentOverallAverage(
  subjectScores: Array<{ subject: string; total: number | null }>
): {
  completedCount: number;
  totalMarks: number;
  average: number | null;
} {
  let completedCount = 0;
  let totalMarks = 0;

  for (const s of subjectScores) {
    const numTotal = toFiniteScoreNumber(s.total);
    if (numTotal !== null) {
      totalMarks += numTotal;
      completedCount += 1;
    }
  }

  if (completedCount === 0) {
    return { completedCount: 0, totalMarks: 0, average: null };
  }

  const average = Math.round((totalMarks / completedCount) * 100) / 100;
  return { completedCount, totalMarks, average };
}

function getApplicableSubjectRulesForClass(
  className: string,
  subjectRules?: SubjectRule[]
): SubjectRule[] {
  if (!Array.isArray(subjectRules) || subjectRules.length === 0) return [];
  const level = determineClassLevel(className);
  return subjectRules.filter((r) => {
    if (!r || r.isExcluded) return false;
    if (r.Class && isMatchingClass(r.Class, className)) return true;
    if (!r.Class && r.Level && isMatchingClass(r.Level, className)) return true;
    if ((!r.Class || String(r.Class).trim() === '') && isTierLevelMatch(r.Level, level)) return true;
    return false;
  });
}

function isDefaultSeniorSecondaryCoreSubject(subjectName: string): boolean {
  const norm = cleanSubjectText(subjectName);
  if (!norm) return false;
  if (DEFAULT_SS_CORE_SUBJECTS.some((core) => isSubjectNormalizedMatch(core, subjectName))) {
    return true;
  }
  const alias = getKnownSubjectAliasKey(subjectName);
  return alias === 'alias:english' || alias === 'alias:mathematics' || norm === 'civic education';
}

function isSubjectCoreForClass(
  subjectName: string,
  className: string,
  subjectRules?: SubjectRule[],
  hasExplicitCoreConfig?: boolean
): boolean {
  const level = determineClassLevel(className);
  const normTarget = cleanSubjectText(subjectName);
  if (!normTarget) return true;

  if (Array.isArray(subjectRules) && subjectRules.length > 0) {
    // Class-specific rule takes precedence if present
    const classRule = subjectRules.find(
      (r) =>
        r &&
        !r.isExcluded &&
        ((r.Class && isMatchingClass(r.Class, className)) ||
          (!r.Class && r.Level && isMatchingClass(r.Level, className))) &&
        cleanSubjectText(r.SubjectName) === normTarget
    );
    if (classRule && typeof classRule.isCore === 'boolean') {
      return classRule.isCore;
    }

    // Otherwise check tier-level rule
    const tierRule = subjectRules.find(
      (r) =>
        r &&
        !r.isExcluded &&
        (!r.Class || String(r.Class).trim() === '') &&
        isTierLevelMatch(r.Level, level) &&
        cleanSubjectText(r.SubjectName) === normTarget
    );
    if (tierRule && typeof tierRule.isCore === 'boolean') {
      return tierRule.isCore;
    }
  }

  // If Senior Secondary rules exist without any explicit isCore flags (legacy DB / unseeded),
  // treat universal SS core subjects as required and department subjects as electives.
  if (level === 'SeniorSecondary' && !hasExplicitCoreConfig) {
    return isDefaultSeniorSecondaryCoreSubject(subjectName);
  }

  return true;
}

/**
 * Calculate positions and rankings across a class with ties handled gracefully.
 * Supports elective/optional subjects (`isCore === false` on SubjectRule): students become
 * eligible for ranking once all required/core subjects and the minimum subject threshold are graded.
 */
export function computeClassRankings(
  classStudents: Student[] = [],
  allScores: SubjectScore[] = [],
  session: string,
  term: TermType,
  authoritativeSubjects: string[] = [],
  subjectRules?: SubjectRule[],
  options?: { minRequiredSubjects?: number }
): ClassRankingItem[] {
  const validStudents = (classStudents || []).filter((s) => s && s.StudentID);
  const totalSubjectsAvailable = authoritativeSubjects?.length || 0;

  const rawList = validStudents.map((student) => {
    const studentClass = student.Class || '';
    const level = determineClassLevel(studentClass);
    const applicableRules = getApplicableSubjectRulesForClass(studentClass, subjectRules);
    const hasExplicitCoreConfig = applicableRules.some((r) => typeof r.isCore === 'boolean');
    const ruleMinSubjects = applicableRules.reduce<number | undefined>((maxVal, r) => {
      if (typeof r.minSubjectsForRanking === 'number' && r.minSubjectsForRanking > 0) {
        const floored = Math.floor(r.minSubjectsForRanking);
        return maxVal === undefined ? floored : Math.max(maxVal, floored);
      }
      return maxVal;
    }, undefined);

    const studentScores = (allScores || []).filter(
      (s) =>
        s &&
        isMatchingStudentId(s.StudentID, student.StudentID) &&
        isMatchingTerm(s.Term, term) &&
        isMatchingSession(s.Session, session)
    );

    const selectedReligiousScore = studentScores
      .filter((score) => hasRecordedScoreValue(score) && Boolean(getReligiousSubjectKind(String(score.Subject || '')) || isGenericReligiousStudiesLabel(String(score.Subject || ''))))
      .sort((a, b) => {
        const posDiff = (hasPositiveScoreValue(b) ? 1 : 0) - (hasPositiveScoreValue(a) ? 1 : 0);
        if (posDiff !== 0) return posDiff;
        return String(b.UpdatedAt || '').localeCompare(String(a.UpdatedAt || ''));
      })[0];
    const selectedReligiousSubject = selectedReligiousScore?.Subject?.trim();
    const studentSubjects =
      authoritativeSubjects.length > 0
        ? constrainReligiousSubjects(studentClass, authoritativeSubjects, selectedReligiousSubject)
        : [];
    const effectiveStudentSubjects =
      studentSubjects.length > 0
        ? getEffectiveSubjectsForStudent(studentSubjects, studentScores)
        : [];
    const studentSubjectCount = studentSubjects.length || totalSubjectsAvailable;
    let completedSubjectsCount = 0;
    let completedAuthoritativeCount = 0;
    let completedCoreCount = 0;
    let coreSubjectsCount = 0;
    let totalScore = 0;

    if (studentSubjects.length > 0) {
      const authSet = new Set(studentSubjects);
      for (const subj of effectiveStudentSubjects) {
        const isAuthoritative = authSet.has(subj);
        const isCore = isAuthoritative && isSubjectCoreForClass(subj, studentClass, subjectRules, hasExplicitCoreConfig);
        if (isCore) coreSubjectsCount += 1;

        const matched = findScoreForSubject(studentScores, subj, effectiveStudentSubjects);
        if (!matched) continue;
        const scoreTotal = getSubjectScoreTotal(matched);
        if (scoreTotal !== null && !isNaN(scoreTotal)) {
          totalScore += scoreTotal;
          completedSubjectsCount += 1;
          if (isAuthoritative) completedAuthoritativeCount += 1;
          if (isCore) completedCoreCount += 1;
        }
      }
    } else {
      const countedSubjects = new Set<string>();
      for (const score of studentScores) {
        const subjectName = String(score?.Subject ?? '').trim().toLowerCase();
        if (!subjectName || countedSubjects.has(subjectName)) {
          continue;
        }
        const scoreTotal = getSubjectScoreTotal(score);
        if (scoreTotal !== null && !isNaN(scoreTotal)) {
          countedSubjects.add(subjectName);
          totalScore += scoreTotal;
          completedSubjectsCount += 1;
        }
      }
    }

    const hasCompleted = completedSubjectsCount > 0;
    const averageScore = hasCompleted
      ? Number((totalScore / completedSubjectsCount).toFixed(1))
      : 0;

    const explicitMinThreshold = options?.minRequiredSubjects ?? ruleMinSubjects;
    let isComplete: boolean;

    if (studentSubjects.length === 0) {
      isComplete =
        hasCompleted &&
        (explicitMinThreshold === undefined || completedSubjectsCount >= explicitMinThreshold);
    } else if (coreSubjectsCount === studentSubjects.length && explicitMinThreshold === undefined) {
      // Standard class (all subjects required, e.g. KG/Nursery/Primary/JSS without electives):
      // every expected subject must be scored.
      isComplete = completedAuthoritativeCount === studentSubjectCount;
    } else {
      // Elective-enabled class (e.g. Senior Secondary or class with optional subjects):
      // require all core subjects + minimum subject count threshold capped by available subjects.
      const defaultMinForElectiveClass =
        level === 'SeniorSecondary'
          ? Math.min(Math.max(coreSubjectsCount, DEFAULT_SS_MIN_SUBJECTS_FOR_RANKING), studentSubjectCount)
          : Math.min(Math.max(coreSubjectsCount, 1), studentSubjectCount);

      const minRequiredCount =
        explicitMinThreshold !== undefined
          ? Math.min(explicitMinThreshold, studentSubjectCount)
          : defaultMinForElectiveClass;

      isComplete =
        hasCompleted &&
        completedCoreCount === coreSubjectsCount &&
        completedSubjectsCount >= minRequiredCount;
    }

    const grade = getGradeAndRemark(hasCompleted ? averageScore : null);
    const effectiveTotalAvailable = Math.max(studentSubjectCount, effectiveStudentSubjects.length);

    return {
      student,
      completedSubjectsCount,
      totalSubjectsAvailable: effectiveTotalAvailable,
      totalScore,
      averageScore,
      positionNumber: 0,
      positionLabel: '—',
      isComplete,
      gradeLabel: grade.grade,
    };
  });

  // Sort descending by average score, then alphabetically
  const sorted = [...rawList].sort((a, b) => {
    const nameA = a.student?.FullName || '';
    const nameB = b.student?.FullName || '';
    if (!a.isComplete && !b.isComplete) {
      return nameA.localeCompare(nameB);
    }
    if (!a.isComplete) return 1;
    if (!b.isComplete) return -1;
    if (b.averageScore !== a.averageScore) {
      return b.averageScore - a.averageScore;
    }
    return nameA.localeCompare(nameB);
  });

  // Rank with ties handled (1st, 2nd, 2nd [Joint], 4th...)
  let currentPosition = 1;
  for (let i = 0; i < sorted.length; i++) {
    if (!sorted[i].isComplete) {
      sorted[i].positionNumber = 0;
      sorted[i].positionLabel = '—';
      continue;
    }

    if (
      i > 0 &&
      sorted[i - 1].isComplete &&
      sorted[i].averageScore === sorted[i - 1].averageScore
    ) {
      sorted[i].positionNumber = sorted[i - 1].positionNumber;
      sorted[i].positionLabel = sorted[i - 1].positionLabel;
    } else {
      sorted[i].positionNumber = currentPosition;
      sorted[i].positionLabel = formatOrdinalPosition(currentPosition);
    }
    currentPosition++;
  }

  return sorted;
}

export const calculateClassPositions = computeClassRankings;

/**
 * Compute Subject-level class statistics (Average, Highest, Lowest)
 */
export function computeSubjectStatistics(
  subjects: string[],
  scores: SubjectScore[],
  term: TermType,
  session: string,
  classStudentIds: Set<string>
): SubjectStats[] {
  const idList = Array.from(classStudentIds);
  return subjects.map((subject) => {
    const relevantScores: number[] = [];
    for (const studentId of idList) {
      const studentTermScores = scores.filter(
        (s) =>
          s &&
          isMatchingStudentId(studentId, s.StudentID) &&
          isMatchingTerm(s.Term, term) &&
          isMatchingSession(s.Session, session)
      );
      const matched = findScoreForSubject(studentTermScores, subject, subjects);
      if (!matched) continue;
      const val = getSubjectScoreTotal(matched);
      if (val !== null && !isNaN(val)) {
        relevantScores.push(val);
      }
    }

    if (relevantScores.length === 0) {
      return {
        subject,
        average: 0,
        highest: 0,
        lowest: 0,
        enrolledCount: classStudentIds.size,
        gradedCount: 0,
      };
    }

    const sum = relevantScores.reduce((a, b) => a + b, 0);
    const avg = Number((sum / relevantScores.length).toFixed(1));
    const max = Math.max(...relevantScores);
    const min = Math.min(...relevantScores);

    return {
      subject,
      average: avg,
      highest: max,
      lowest: min,
      enrolledCount: classStudentIds.size,
      gradedCount: relevantScores.length,
    };
  });
}

export function calculateSubjectClassStats(
  subjects: string[],
  scores: SubjectScore[],
  session: string,
  term: TermType,
  classStudentIds: Set<string>
): Array<{
  subjectName: string;
  totalRecorded: number;
  totalClassStudents: number;
  averageScore: number;
  highestScore: number;
  lowestScore: number;
}> {
  const idList = Array.from(classStudentIds);
  return subjects.map((subject) => {
    const relevantScores: number[] = [];
    for (const studentId of idList) {
      const studentTermScores = scores.filter(
        (s) =>
          s &&
          isMatchingStudentId(studentId, s.StudentID) &&
          isMatchingTerm(s.Term, term) &&
          isMatchingSession(s.Session, session)
      );
      const matched = findScoreForSubject(studentTermScores, subject, subjects);
      if (!matched) continue;
      const val = getSubjectScoreTotal(matched);
      if (val !== null && !isNaN(val)) {
        relevantScores.push(val);
      }
    }

    if (relevantScores.length === 0) {
      return {
        subjectName: subject,
        totalRecorded: 0,
        totalClassStudents: classStudentIds.size,
        averageScore: 0,
        highestScore: 0,
        lowestScore: 0,
      };
    }

    const sum = relevantScores.reduce((a, b) => a + b, 0);
    const avg = Number((sum / relevantScores.length).toFixed(1));
    const max = Math.max(...relevantScores);
    const min = Math.min(...relevantScores);

    return {
      subjectName: subject,
      totalRecorded: relevantScores.length,
      totalClassStudents: classStudentIds.size,
      averageScore: avg,
      highestScore: max,
      lowestScore: min,
    };
  });
}

/**
 * Compute the student's class position for each individual subject (e.g. 1st in Mathematics, 2nd in English)
 * Returns a map of normalized subject name -> position label (e.g. "1st", "2nd", "3rd", "—")
 */
export function computeSubjectPositionsForStudent(
  student?: Student | null,
  classStudents: Student[] = [],
  allScores: SubjectScore[] = [],
  session: string = '',
  term: TermType = 'First Term',
  authoritativeSubjects: string[] = []
): Record<string, string> {
  const result: Record<string, string> = {};
  if (!student || !student.StudentID || !classStudents || classStudents.length === 0) return result;

  // Filter classmates in same class
  const peers = classStudents.filter((s) => s && isMatchingClass(s.Class, student.Class));
  const peerIds = peers.map((p) => p.StudentID);

  const peerTermScores: Array<{ score: SubjectScore; total: number }> = [];
  for (const s of (allScores || [])) {
    if (!s || !s.Subject) continue;
    const computedTotal = getSubjectScoreTotal(s);
    if (
      isMatchingTerm(s.Term, term) &&
      isMatchingSession(s.Session, session) &&
      computedTotal !== null &&
      !isNaN(computedTotal) &&
      peerIds.some((pId) => isMatchingStudentId(pId, s.StudentID))
    ) {
      peerTermScores.push({ score: s, total: computedTotal });
    }
  }

  const hasCombinedInAuth = (authoritativeSubjects || []).some((subj) => isCombinedReligiousLabel(subj));
  const hasCombinedInScores = peerTermScores.some(({ score }) => isCombinedReligiousLabel(String(score.Subject || '')));
  const combineChristianUnderGeneric = hasCombinedInAuth || hasCombinedInScores;

  // Group all scores in this class for the term & session by canonical subject key
  const subjectScoresMap: Record<
    string,
    Array<{ studentId: string; total: number; rawKeys: Set<string>; authKeys: Set<string> }>
  > = {};

  for (const { score: s, total: computedTotal } of peerTermScores) {
    const rawKey = String(s.Subject).trim().toLowerCase();
    const matchedAuth =
      authoritativeSubjects.length > 0
        ? authoritativeSubjects.find((a) => isSubjectNormalizedMatch(a, s.Subject)) ||
          authoritativeSubjects.find((a) => isMatchingSubject(a, s.Subject, authoritativeSubjects))
        : undefined;

    let subjKey: string;
    if (matchedAuth) {
      subjKey = cleanSubjectText(matchedAuth) || matchedAuth.trim().toLowerCase();
    } else {
      const relAlias = getKnownSubjectAliasKey(s.Subject);
      if (relAlias === 'alias:crs' && combineChristianUnderGeneric) {
        subjKey = 'alias:religious_generic';
      } else if (relAlias === 'alias:crs' || relAlias === 'alias:irs' || relAlias === 'alias:religious_generic') {
        subjKey = relAlias;
      } else {
        subjKey = cleanSubjectText(s.Subject) || rawKey;
      }
    }

    if (!subjectScoresMap[subjKey]) {
      subjectScoresMap[subjKey] = [];
    }

    const authKey = matchedAuth ? matchedAuth.trim().toLowerCase() : null;
    // Avoid double-counting the same student if they have duplicate alias rows in one term
    const existingIdx = subjectScoresMap[subjKey].findIndex((e) =>
      isMatchingStudentId(e.studentId, s.StudentID)
    );
    if (existingIdx >= 0) {
      const entry = subjectScoresMap[subjKey][existingIdx];
      entry.total = Math.max(entry.total, computedTotal);
      entry.rawKeys.add(rawKey);
      if (authKey) entry.authKeys.add(authKey);
    } else {
      subjectScoresMap[subjKey].push({
        studentId: s.StudentID,
        total: computedTotal,
        rawKeys: new Set<string>([rawKey]),
        authKeys: new Set<string>(authKey ? [authKey] : [])
      });
    }
  }

  // Calculate ranks per subject
  for (const [subjKey, scoreList] of Object.entries(subjectScoresMap)) {
    // Sort descending by total score
    scoreList.sort((a, b) => b.total - a.total);

    let currentRank = 1;
    for (let i = 0; i < scoreList.length; i++) {
      let rankLabel = '—';
      if (i > 0 && scoreList[i].total === scoreList[i - 1].total) {
        // Tied with previous
        const prevStudentId = scoreList[i - 1].studentId;
        const prevKey = `${subjKey}__${prevStudentId}`;
        rankLabel = result[prevKey] || formatOrdinalPosition(currentRank - 1);
      } else {
        rankLabel = formatOrdinalPosition(currentRank);
      }

      const entryKey = `${subjKey}__${scoreList[i].studentId}`;
      result[entryKey] = rankLabel;
      for (const rk of scoreList[i].rawKeys) {
        result[`${rk}__${scoreList[i].studentId}`] = rankLabel;
      }
      for (const ak of scoreList[i].authKeys) {
        result[`${ak}__${scoreList[i].studentId}`] = rankLabel;
      }

      // If this entry belongs to target student
      if (isMatchingStudentId(scoreList[i].studentId, student.StudentID)) {
        result[subjKey] = rankLabel;
        for (const rk of scoreList[i].rawKeys) {
          result[rk] = rankLabel;
        }
        for (const ak of scoreList[i].authKeys) {
          result[ak] = rankLabel;
        }
      }

      currentRank++;
    }
  }

  return result;
}

/**
 * Determine next class for promotional progression
 * Supports standard Nigerian designations:
 * - Basic 1 → Basic 2, Basic 2 → Basic 3 ... Basic 6 → JSS 1
 * - Primary 1 → Primary 2 ... Primary 6 → JSS 1
 * - JSS 1 → JSS 2, JSS 2 → JSS 3, JSS 3 (Basic 9) → SSS 1
 * - SSS 1 (SS 1) → SSS 2 (SS 2), SSS 2 → SSS 3
 * - SSS 3 (SS 3) → Graduated (Alumni)
 * - KG 1 → KG 2, KG 2 → Nursery 1
 * - Nursery 1 → Nursery 2, Nursery 2 → Nursery 3, Nursery 3 → Primary 1
 */
export function getNextClassName(currentClass: string): string {
  const norm = (currentClass || '').trim().toLowerCase();
  const clean = norm.replace(/[\s._-]/g, '');

  // Early Years
  if (clean === 'creche' || clean === 'playgroup' || clean === 'reception') return 'KG 1';
  if (clean === 'kg1' || clean === 'kindergarten1' || norm.includes('kg 1')) return 'KG 2';
  if (clean === 'kg2' || clean === 'kindergarten2' || norm.includes('kg 2')) return 'Nursery 1';
  if (clean === 'nursery1' || clean === 'nur1' || (norm.includes('nur') && norm.includes('1'))) return 'Nursery 2';
  if (clean === 'nursery2' || clean === 'nur2' || (norm.includes('nur') && norm.includes('2'))) return 'Nursery 3';
  if (clean === 'nursery3' || clean === 'nur3' || (norm.includes('nur') && norm.includes('3'))) return 'Primary 1';
  if (clean === 'kg' || clean === 'kindergarten') return 'Primary 1';

  // Basic / Primary Series (Basic 1 → Basic 2 ... Basic 6 → JSS 1)
  if (clean === 'basic1' || norm.includes('basic 1')) return 'Basic 2';
  if (clean === 'basic2' || norm.includes('basic 2')) return 'Basic 3';
  if (clean === 'basic3' || norm.includes('basic 3')) return 'Basic 4';
  if (clean === 'basic4' || norm.includes('basic 4')) return 'Basic 5';
  if (clean === 'basic5' || norm.includes('basic 5')) return 'Basic 6';
  if (clean === 'basic6' || norm.includes('basic 6')) return 'JSS 1';

  if (clean === 'primary1' || clean === 'p1' || norm.includes('primary 1') || norm.includes('pri 1')) return 'Primary 2';
  if (clean === 'primary2' || clean === 'p2' || norm.includes('primary 2') || norm.includes('pri 2')) return 'Primary 3';
  if (clean === 'primary3' || clean === 'p3' || norm.includes('primary 3') || norm.includes('pri 3')) return 'Primary 4';
  if (clean === 'primary4' || clean === 'p4' || norm.includes('primary 4') || norm.includes('pri 4')) return 'Primary 5';
  if (clean === 'primary5' || clean === 'p5' || norm.includes('primary 5') || norm.includes('pri 5')) return 'Primary 6';
  if (clean === 'primary6' || clean === 'p6' || norm.includes('primary 6') || norm.includes('pri 6')) return 'JSS 1';

  // Junior Secondary (JSS 1 → JSS 2 → JSS 3 → SSS 1)
  if (clean === 'jss1' || clean === 'js1' || clean === 'basic7' || norm.includes('jss 1') || norm.includes('basic 7')) return 'JSS 2';
  if (clean === 'jss2' || clean === 'js2' || clean === 'basic8' || norm.includes('jss 2') || norm.includes('basic 8')) return 'JSS 3';
  if (clean === 'jss3' || clean === 'js3' || clean === 'basic9' || norm.includes('jss 3') || norm.includes('basic 9')) return 'SSS 1';

  // Senior Secondary (SSS 1 → SSS 2 → SSS 3 → Graduated)
  if (clean === 'sss1' || clean === 'ss1' || norm.includes('sss 1') || norm.includes('ss 1') || norm.includes('senior 1')) return 'SSS 2';
  if (clean === 'sss2' || clean === 'ss2' || norm.includes('sss 2') || norm.includes('ss 2') || norm.includes('senior 2')) return 'SSS 3';
  if (clean === 'sss3' || clean === 'ss3' || norm.includes('sss 3') || norm.includes('ss 3') || norm.includes('senior 3')) return 'Graduated (Alumni)';

  return 'Next Class';
}

/**
 * Check if a class is the final graduating tier in senior secondary (e.g. SSS 3 / SS 3)
 */
export function isGraduatingClass(className: string): boolean {
  const norm = (className || '').toLowerCase().trim();
  const clean = norm.replace(/[\s._-]/g, '');
  return (
    clean === 'sss3' ||
    clean === 'ss3' ||
    clean === 'senior3' ||
    norm.includes('sss 3') ||
    norm.includes('ss 3') ||
    norm.includes('graduating') ||
    norm.includes('alumni')
  );
}

/**
 * Compute recommended next session (e.g. "2026/2027" -> "2027/2028")
 */
export function getNextSession(currentSession: string): string {
  const match = (currentSession || '').match(/^(\d{4})\/(\d{4})$/);
  if (match) {
    const y1 = parseInt(match[1], 10) + 1;
    const y2 = parseInt(match[2], 10) + 1;
    return `${y1}/${y2}`;
  }
  return '2027/2028';
}

export interface AnnualSubjectCumulative {
  subject: string;
  firstTermTotal: number | null;
  secondTermTotal: number | null;
  thirdTermTotal: number | null;
  cumulativeTotal: number | null;
  cumulativeAverage: number | null;
  grade: string;
  remark: string;
}

export interface AnnualStudentCumulativeSummary {
  firstTermAverage: number | null;
  secondTermAverage: number | null;
  thirdTermAverage: number | null;
  annualCumulativeAverage: number | null;
  annualGrade: string;
  annualRemark: string;
  promotionStatus: string;
  promotedToClass: string;
  subjectBreakdown: AnnualSubjectCumulative[];
  hasFirstTermData: boolean;
  hasSecondTermData: boolean;
  hasThirdTermData: boolean;
}

/**
 * Compute the complete 3-term Annual Cumulative Summary for a student
 */
export function computeAnnualCumulativeForStudent(
  studentId: string,
  session: string = '',
  allScores: SubjectScore[] = [],
  authoritativeSubjects: string[] = [],
  currentClass: string = ''
): AnnualStudentCumulativeSummary {
  const cleanId = String(studentId || '').trim().toLowerCase();
  const safeSubjects = (authoritativeSubjects || []).filter(Boolean);

  // Helper to calculate a term's average for this student
  const getTermSubjectScores = (term: TermType) => {
    return (allScores || []).filter(
      (s) =>
        s &&
        isMatchingStudentId(s.StudentID, cleanId) &&
        isMatchingTerm(s.Term, term) &&
        isMatchingSession(s.Session, session)
    );
  };

  const firstTermScores = getTermSubjectScores('First Term');
  const secondTermScores = getTermSubjectScores('Second Term');
  const thirdTermScores = getTermSubjectScores('Third Term');

  const effectiveSubjects = getEffectiveSubjectsForStudent(safeSubjects, [
    ...firstTermScores,
    ...secondTermScores,
    ...thirdTermScores
  ]);

  const calcTermAvg = (scores: SubjectScore[]) => {
    const valid = effectiveSubjects
      .map((subj) => {
        const match = findScoreForSubject(scores, subj, effectiveSubjects);
        if (!match) return null;
        return getSubjectScoreTotal(match);
      })
      .filter((val): val is number => val !== null && !isNaN(val));
    if (valid.length === 0) return null;
    const sum = valid.reduce((acc, cur) => acc + cur, 0);
    return Math.round((sum / valid.length) * 10) / 10;
  };

  const firstTermAvg = calcTermAvg(firstTermScores);
  const secondTermAvg = calcTermAvg(secondTermScores);
  const thirdTermAvg = calcTermAvg(thirdTermScores);

  const subjectBreakdown: AnnualSubjectCumulative[] = effectiveSubjects.map((subj) => {
    const findScore = (scores: SubjectScore[]) => {
      const match = findScoreForSubject(scores, subj, effectiveSubjects);
      if (!match) return null;
      return getSubjectScoreTotal(match);
    };

    const t1 = findScore(firstTermScores);
    const t2 = findScore(secondTermScores);
    const t3 = findScore(thirdTermScores);

    const availableTerms = [t1, t2, t3].filter((val): val is number => val !== null);
    const cumTotal = availableTerms.length > 0 ? availableTerms.reduce((a, b) => a + b, 0) : null;
    const cumAvg = availableTerms.length > 0 ? Math.round((cumTotal! / availableTerms.length) * 10) / 10 : null;
    const gradeInfo = getGradeAndRemark(cumAvg);

    return {
      subject: subj,
      firstTermTotal: t1,
      secondTermTotal: t2,
      thirdTermTotal: t3,
      cumulativeTotal: cumTotal,
      cumulativeAverage: cumAvg,
      grade: gradeInfo.grade,
      remark: gradeInfo.remark,
    };
  });

  // Calculate annual cumulative average from graded subjects
  const gradedSubjects = subjectBreakdown.filter((s) => s.cumulativeAverage !== null);
  let annualCumulativeAverage: number | null = null;
  if (gradedSubjects.length > 0) {
    const totalAvgSum = gradedSubjects.reduce((acc, cur) => acc + (cur.cumulativeAverage || 0), 0);
    annualCumulativeAverage = Math.round((totalAvgSum / gradedSubjects.length) * 10) / 10;
  }

  const annualGradeInfo = getGradeAndRemark(annualCumulativeAverage);
  const nextClass = getNextClassName(currentClass);
  const isPassed = annualCumulativeAverage !== null && annualCumulativeAverage >= 50;
  const promotionStatus =
    annualCumulativeAverage === null
      ? 'Awaiting Full Assessment'
      : isPassed
      ? `Promoted to ${nextClass}`
      : `Advised to Repeat ${currentClass || 'Current Class'}`;

  return {
    firstTermAverage: firstTermAvg,
    secondTermAverage: secondTermAvg,
    thirdTermAverage: thirdTermAvg,
    annualCumulativeAverage,
    annualGrade: annualGradeInfo.grade,
    annualRemark: annualGradeInfo.remark,
    promotionStatus,
    promotedToClass: nextClass,
    subjectBreakdown,
    hasFirstTermData: firstTermScores.length > 0,
    hasSecondTermData: secondTermScores.length > 0,
    hasThirdTermData: thirdTermScores.length > 0,
  };
}

/**
 * Generate automatic official remarks based on student's average score:
 * - A (70-100%): Happy, celebratory, praised for excellence & brilliance
 * - B (60-69%): Happy, commendable achievement, encouraged to keep flying high
 * - C (50-59%): Clear feedback that they have potential but must work harder
 * - D (45-49%): Borderline pass, firm encouragement that serious hard work is required
 * - F (0-44%): Failed, firm directive that they must sit up immediately and get serious
 */
export function getAutoReportRemark(
  average: number | null | undefined,
  isThirdTerm: boolean = false,
  isPromoted: boolean = true
): string {
  if (average === null || average === undefined || isNaN(average)) {
    return 'Academic assessment in progress. Attend all classes regularly and participate actively.';
  }

  const score = Math.round(average * 10) / 10;

  if (isThirdTerm) {
    if (score >= 70) {
      return `Outstanding academic performance! Hearty congratulations on this sterling annual result. Promoted with distinction to the next class. Keep shining and aiming higher!`;
    }
    if (score >= 60) {
      return `A very good and commendable academic year! You have worked consistently well and earned your promotion. Maintain this enthusiasm and aim for top honors in the new class!`;
    }
    if (score >= 50) {
      return `Promoted to the next class. While this is a credit pass, you have the potential for higher grades. You must work much harder and take your studies more seriously in the new class.`;
    }
    if (score >= 45) {
      return `Borderline pass. Advised to put in intensive study hours during the holidays to prepare adequately for the higher academic demands ahead.`;
    }
    return `An unsatisfactory annual performance. Advised to repeat the class to build a solid academic foundation. You must sit up immediately, eliminate distractions, and work diligently.`;
  }

  // First & Second Terms
  if (score >= 70) {
    return 'An outstanding, brilliant performance! Hearty congratulations on this sterling achievement. You have demonstrated exceptional diligence and intellectual brilliance. Keep flying high!';
  }
  if (score >= 60) {
    return 'A commendable and very good academic performance! You have shown remarkable dedication, consistency, and good character. Keep up this momentum and strive for the top grade next term!';
  }
  if (score >= 50) {
    return 'A fair effort with a credit pass, but you are capable of doing much better. You have good potential, but you must work harder, pay closer attention in class, and dedicate more time to personal study.';
  }
  if (score >= 45) {
    return 'A borderline pass. You need to work much harder and take your academic work more seriously. Put in extra study hours across all weak subjects and avoid all distractions.';
  }
  return 'An unsatisfactory performance. You must sit up immediately and get serious with your education. Immediate improvement, consistent attendance, and rigorous home revision are strongly required.';
}

/**
 * Compute the average of an array of subject scores
 */
export function computeOverallStudentAverage(scores: SubjectScore[]): number {
  if (!scores || scores.length === 0) return 0;
  const valid = scores.filter((s) => s && typeof s.Total === 'number' && !isNaN(s.Total));
  if (valid.length === 0) return 0;
  const sum = valid.reduce((acc, curr) => acc + curr.Total, 0);
  return Math.round((sum / valid.length) * 10) / 10;
}

/**
 * Calculate standard promotion status based on student annual performance
 */
export function calculateAnnualPromotionStatus(
  annualAverage: number,
  currentClass: string
): {
  decision: 'Promote' | 'Repeat' | 'Promote on Trial' | 'Graduate';
  nextClass: string;
  reason: string;
} {
  const graduating = isGraduatingClass(currentClass);
  const next = getNextClassName(currentClass);

  if (graduating) {
    return {
      decision: 'Graduate',
      nextClass: 'Alumni / Graduated',
      reason:
        annualAverage >= 50
          ? 'Completed final academic level requirements successfully'
          : 'Completed final academic term'
    };
  }

  if (annualAverage >= 50) {
    return {
      decision: 'Promote',
      nextClass: next,
      reason: `Passed with annual average of ${annualAverage.toFixed(1)}% (Pass mark: 50%)`
    };
  } else if (annualAverage >= 45) {
    return {
      decision: 'Promote on Trial',
      nextClass: next,
      reason: `Borderline pass with annual average of ${annualAverage.toFixed(1)}% (Trial promotion)`
    };
  } else {
    return {
      decision: 'Repeat',
      nextClass: currentClass,
      reason: `Failed to meet 50% pass mark (Annual average: ${annualAverage.toFixed(1)}%)`
    };
  }
}

