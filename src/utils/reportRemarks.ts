import { getNextClassName, isGraduatingClass } from './grading';

export type RemarkBand = 'A' | 'B' | 'C' | 'D' | 'F';

interface RemarkBandRule {
  band: RemarkBand;
  minAverage: number;
}

// Applies to every class, regardless of the grade letters that class's scale displays.
export const REMARK_BANDS: readonly RemarkBandRule[] = [
  { band: 'A', minAverage: 70 },
  { band: 'B', minAverage: 60 },
  { band: 'C', minAverage: 50 },
  { band: 'D', minAverage: 45 },
  { band: 'F', minAverage: -Infinity }
];

type RemarkVariants = readonly [string, string];

export const REMARK_BANK: {
  teacher: Record<RemarkBand, RemarkVariants>;
  principal: Record<RemarkBand, RemarkVariants>;
} = {
  teacher: {
    A: [
      'An excellent result! You have shown great diligence, good conduct and a love for learning. Keep up the good work.',
      'Excellent work this term. You are attentive, disciplined and eager to learn. Maintain this standard.'
    ],
    B: [
      'A very good performance. You are hardworking and consistent. A little more effort will take you to the top.',
      'A very good result. You are doing well and can reach the top with a little more effort and focus.'
    ],
    C: [
      'A fair result, but you can do better. Pay closer attention in class, do your assignments promptly and revise at home.',
      'A satisfactory result, but there is room for improvement. Be more attentive in class and revise your work regularly at home.'
    ],
    D: [
      'A weak pass. You must work harder, ask questions when you do not understand, and give more time to your studies.',
      'You are only just passing. Give more time to your books, complete all assignments and seek help in your weak subjects.'
    ],
    F: [
      'This result is not good enough. You must sit up, attend school regularly and take your studies seriously. Extra lessons and close supervision at home are advised.',
      'A poor result. You must be serious from now on, attend classes regularly and do your homework. Parents are advised to supervise closely.'
    ]
  },
  principal: {
    A: [
      'An outstanding performance. The school is proud of you. Keep it up.',
      'Excellent result. We are proud of your achievement. Keep up the good work.'
    ],
    B: [
      'A commendable result. Keep working hard and aim for the top next term.',
      'A good result. Keep working hard to reach the top.'
    ],
    C: [
      'An average result that shows potential. A stronger effort is expected next term.',
      'A fair result. We expect better in the coming term.'
    ],
    D: [
      'A below-average result. Serious improvement is required. Parents are advised to monitor homework and study time.',
      'A weak result. Serious effort is needed. Parents should help monitor study at home.'
    ],
    F: [
      'An unsatisfactory result. Immediate and serious improvement is required. Parents are advised to meet the class teacher.',
      'A poor result. Urgent improvement is needed. Parents are advised to see the class teacher.'
    ]
  }
};

// Fallback strings older saves may contain. They were never typed by a person.
export const LEGACY_FALLBACKS: readonly string[] = [
  'Good effort.',
  'Good performance. Keep putting in your best.',
  'Approved.',
  'A very impressive result. Approved for commendation.',
  'An exceptionally brilliant and commendable academic performance. Excellent!',
  'A very good and admirable academic performance. Keep it up!',
  'A good effort with commendable consistency. Strive for higher laurels.',
  'A satisfactory result with great room for improvement.',
  'Below expected benchmark. Needs intensive academic coaching and focused study.'
];

export interface AutoRemarkContext {
  average: number | null | undefined;
  studentId: string;
  session: string;
  term: string;
}

export interface AutoPrincipalRemarkContext extends AutoRemarkContext {
  promotionDecision?: string | null;
  className?: string | null;
}

function normalizeText(value: string | null | undefined): string {
  return String(value ?? '').trim().toLowerCase();
}

function hashSeed(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return hash;
}

function pickVariant(variants: RemarkVariants, context: AutoRemarkContext): string {
  const seed = [context.studentId, context.session, context.term].map(normalizeText).join('|');
  return variants[hashSeed(seed) % variants.length];
}

function isThirdTerm(term: string): boolean {
  return normalizeText(term).includes('third');
}

function getPromotionSentence(decision: string, className: string): string {
  const normalized = normalizeText(decision);
  if (!normalized) return '';
  if (normalized.includes('repeat')) return 'You are advised to repeat the class.';
  if (normalized.includes('trial')) return 'Promoted on trial. Improvement is expected in the new class.';
  if (normalized.includes('graduat') || (className && isGraduatingClass(className))) {
    return 'Congratulations on your graduation.';
  }
  if (normalized.includes('promot')) {
    const nextClass = className ? getNextClassName(className) : '';
    if (nextClass && nextClass !== 'Next Class' && nextClass !== 'Graduated (Alumni)') {
      return `Promoted to ${nextClass}.`;
    }
    return 'Promoted to the next class.';
  }
  return '';
}

export function getRemarkBand(average: number | null | undefined): RemarkBand | null {
  if (typeof average !== 'number' || !Number.isFinite(average)) return null;
  const rounded = Math.round(average * 10) / 10;
  return REMARK_BANDS.find((rule) => rounded >= rule.minAverage)?.band ?? 'F';
}

export function getAutoTeacherRemark(context: AutoRemarkContext): string {
  const band = getRemarkBand(context.average);
  return band ? pickVariant(REMARK_BANK.teacher[band], context) : '';
}

export function getAutoPrincipalRemark(context: AutoPrincipalRemarkContext): string {
  const band = getRemarkBand(context.average);
  if (!band) return '';

  const baseRemark = pickVariant(REMARK_BANK.principal[band], context);
  if (!isThirdTerm(context.term)) return baseRemark;

  const promotionSentence = getPromotionSentence(context.promotionDecision ?? '', context.className ?? '');
  return promotionSentence ? `${baseRemark} ${promotionSentence}` : baseRemark;
}

export function isLegacyAutoRemark(text: string | null | undefined): boolean {
  const normalized = normalizeText(text);
  return normalized !== '' && LEGACY_FALLBACKS.some((legacy) => legacy.toLowerCase() === normalized);
}

export function resolveRemark(saved: string | null | undefined, autoRemark: string): string {
  const typed = (saved ?? '').trim();
  if (!typed || isLegacyAutoRemark(typed)) return autoRemark;
  return typed;
}
