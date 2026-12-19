/**
 * Firebase Firestore Service
 * School Management Portal
 * Direct Real-Time Communication with Firebase Firestore
 */

import {
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  deleteDoc,
  writeBatch,
  query,
  where,
  onSnapshot,
  Timestamp,
  serverTimestamp,
  runTransaction,
  getDocsFromServer,
  isConfigured,
  getLastSupabaseIssue
} from './supabaseFirestore';
import { db, handleSupabaseError, OperationType } from './firebase';
import {
  refreshAuthModeStatus,
  isHardenedAuthActive,
  verifyPortalLoginRpc,
  verifyPortalSessionRpc,
  logoutPortalSessionRpc,
  adminSetPortalCredentialRpc,
  adminBatchSetPortalCredentialsRpc,
  adminRenameCredentialAccountRpc,
  changeOwnPortalPasswordRpc,
  stripClientCredentials
} from './portalAuth';
import { safeStorage, safeSessionStorage } from '../utils/safeStorage';
import {
  enqueueOfflineOperation,
  getOfflineQueueItems,
  removeOfflineQueueItem,
  updateOfflineQueueItem,
  subscribeToOfflineQueue,
  setOfflineSyncingState,
  OfflineQueueItem
} from '../utils/offlineQueue';

export const STUDENT_ID_PREFIX = 'CNS';
export const SECONDARY_STUDENT_ID_PREFIX = 'DSS';

export function isSecondaryClass(className?: string): boolean {
  if (!className) return false;
  const c = className.trim().toUpperCase();
  if (
    c.startsWith('JSS') ||
    c.startsWith('J.S.S') ||
    c.includes('JUNIOR') ||
    /^JS[\s\-_0-9]/i.test(c) ||
    c === 'JS1' || c === 'JS2' || c === 'JS3' ||
    c.startsWith('BASIC 7') ||
    c.startsWith('BASIC 8') ||
    c.startsWith('BASIC 9') ||
    c.startsWith('BASIC7') ||
    c.startsWith('BASIC8') ||
    c.startsWith('BASIC9')
  ) {
    return true;
  }
  if (
    c.startsWith('SSS') ||
    c.startsWith('S.S.S') ||
    c.startsWith('SS') ||
    c.startsWith('S.S') ||
    c.includes('SENIOR')
  ) {
    return true;
  }
  const cat = detectClassCategory(className);
  return cat === 'Junior Secondary' || cat === 'Senior Secondary';
}
import {
  Student,
  SubjectRule,
  SubjectScore,
  StudentSummary,
  Teacher,
  TermType,
  PublishedRecord,
  ClassRecord,
  ClassCategory,
  GradingScaleItem,
  AffectiveRatings,
  PsychomotorRatings,
  DailyAttendanceRecord,
  AttendanceEntry,
  StudentAttendanceTally,
  RolloverStudentDecision,
  RolloverHistoryRecord,
  WebsiteConfig,
  FacilityItem,
  ScoringConfig
} from '../types';
import { DEFAULT_WEBSITE_CONFIG } from '../data/websiteDefaults';
import {
  saveSchoolBrandingLocally,
  getActiveSchoolConfig,
  applySchoolThemeToDocument
} from '../config/schoolConfig';
import {
  DEFAULT_KG_SUBJECTS,
  DEFAULT_NURSERY_SUBJECTS,
  DEFAULT_LOWER_PRIMARY_SUBJECTS,
  DEFAULT_UPPER_PRIMARY_SUBJECTS,
  DEFAULT_JSS_SUBJECTS,
  DEFAULT_SS_SUBJECTS,
  DEFAULT_SS_CORE_SUBJECTS,
  DEFAULT_CURRENT_SESSION,
  DEFAULT_CURRENT_TERM,
  DEFAULT_GENERAL_GRADING_SCALE,
  DEFAULT_SECONDARY_WAEC_SCALE,
  DEFAULT_EARLY_YEARS_SCALE,
  DEFAULT_SCORING_CONFIG,
  setActiveGradingScales,
  getActiveGradingScales,
  getScoringConfig,
  setCachedScoringConfig,
  setAllCachedScoringConfigs,
  normalizeSessionAndTerm,
  getScoringConfigKey,
  isMatchingClass,
  isMatchingStudentId,
  isMatchingTerm,
  isMatchingSession,
  normalizeClassIdentifier,
  determineClassLevel,
  findScoreForSubject
} from '../utils/grading';

function toNullableFiniteNumber(val: unknown): number | null {
  if (val === undefined || val === null) return null;
  if (typeof val === 'string' && val.trim() === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function isSameNormalizedTierLevel(levelA?: string, levelB?: string): boolean {
  const norm = (v?: string) => String(v || '').toLowerCase().replace(/[\s._-]/g, '');
  const a = norm(levelA);
  const b = norm(levelB);
  if (!a || !b) return false;
  if (a === b) return true;
  const jssSet = new Set(['juniorsecondary', 'jss', 'junior']);
  if (jssSet.has(a) && jssSet.has(b)) return true;
  const ssSet = new Set(['seniorsecondary', 'ss', 'sss', 'senior', 'secondary']);
  if (ssSet.has(a) && ssSet.has(b)) return true;
  const kgSet = new Set(['kindergarten', 'kg', 'earlyyears']);
  if (kgSet.has(a) && kgSet.has(b)) return true;
  const nurSet = new Set(['nursery', 'nur']);
  if (nurSet.has(a) && nurSet.has(b)) return true;
  const lpSet = new Set(['lowerprimary', 'lower', 'primary13']);
  if (lpSet.has(a) && lpSet.has(b)) return true;
  const upSet = new Set(['upperprimary', 'upper', 'primary46']);
  if (upSet.has(a) && upSet.has(b)) return true;
  return false;
}

const LIVE_DATA_CACHE_KEY = 'school_portal_firebase_cache';
const WEBSITE_CACHE_KEY = 'school_portal_website_cache';

export function detectClassCategory(className: string): ClassCategory {
  const c = String(className ?? '').trim().toUpperCase();
  if (c.startsWith('KG') || c.includes('KINDERGARTEN') || c.includes('PLAYGROUP') || c.includes('CRECHE')) return 'KG';
  if (c.startsWith('NURSERY') || c.startsWith('NUR')) return 'Nursery';
  if (c.startsWith('BASIC')) {
    if (c.includes('7') || c.includes('8') || c.includes('9')) return 'Junior Secondary';
    return 'Primary';
  }
  if (c.startsWith('PRIMARY') || c.startsWith('GRADE')) return 'Primary';
  if (c.startsWith('JSS') || c.startsWith('J.S.S') || c.includes('JUNIOR') || /^JS[\s\-_0-9]/i.test(c)) return 'Junior Secondary';
  if (c.startsWith('SSS') || c.startsWith('S.S.S') || c.startsWith('SS') || c.startsWith('S.S') || c.includes('SENIOR')) return 'Senior Secondary';
  return 'Other';
}

export const INITIAL_DEFAULT_CLASSES: ClassRecord[] = [
  { id: 'class_kg_1', name: 'KG 1', category: 'KG', order: 1 },
  { id: 'class_kg_2', name: 'KG 2', category: 'KG', order: 2 },
  { id: 'class_nursery_1', name: 'Nursery 1', category: 'Nursery', order: 3 },
  { id: 'class_nursery_2', name: 'Nursery 2', category: 'Nursery', order: 4 },
  { id: 'class_primary_1', name: 'Primary 1', category: 'Primary', order: 5 },
  { id: 'class_primary_2', name: 'Primary 2', category: 'Primary', order: 6 },
  { id: 'class_primary_3', name: 'Primary 3', category: 'Primary', order: 7 },
  { id: 'class_primary_4', name: 'Primary 4', category: 'Primary', order: 8 },
  { id: 'class_primary_5', name: 'Primary 5', category: 'Primary', order: 9 },
  { id: 'class_primary_6', name: 'Primary 6', category: 'Primary', order: 10 },
  { id: 'class_jss_1', name: 'JSS 1', category: 'Junior Secondary', order: 11 },
  { id: 'class_jss_2', name: 'JSS 2', category: 'Junior Secondary', order: 12 },
  { id: 'class_jss_3', name: 'JSS 3', category: 'Junior Secondary', order: 13 },
  { id: 'class_ss_1', name: 'SS 1', category: 'Senior Secondary', order: 14 },
  { id: 'class_ss_2', name: 'SS 2', category: 'Senior Secondary', order: 15 },
  { id: 'class_ss_3', name: 'SS 3', category: 'Senior Secondary', order: 16 }
];

// Mutable exported array synchronized with Firestore
export let ALL_SCHOOL_CLASSES: string[] = INITIAL_DEFAULT_CLASSES.map((c) => c.name);

export function getSchoolClasses(): string[] {
  return ALL_SCHOOL_CLASSES;
}


export const INITIAL_DEFAULT_TEACHERS: Teacher[] = [
  {
    Username: 'admin',
    Password: 'admin',
    ClassAssigned: 'Admin',
    FullName: 'Portal Administrator',
    Role: 'admin'
  },
  {
    Username: 'teacher_kg1',
    Password: 'password123',
    ClassAssigned: 'KG 1',
    FullName: 'Mrs. Joy Ali',
    Role: 'teacher'
  },
  {
    Username: 'teacher_kg2',
    Password: 'password123',
    ClassAssigned: 'KG 2',
    FullName: 'Mrs. Deborah Attah',
    Role: 'teacher'
  },
  {
    Username: 'teacher_nur1',
    Password: 'password123',
    ClassAssigned: 'Nursery 1',
    FullName: 'Mrs. Grace Adebayo',
    Role: 'teacher'
  },
  {
    Username: 'teacher_nur2',
    Password: 'password123',
    ClassAssigned: 'Nursery 2',
    FullName: 'Mrs. Comfort Daniel',
    Role: 'teacher'
  },
  {
    Username: 'teacher_p1',
    Password: 'password123',
    ClassAssigned: 'Primary 1',
    FullName: 'Mr. Paul Ibrahim',
    Role: 'teacher'
  },
  {
    Username: 'teacher_p2',
    Password: 'password123',
    ClassAssigned: 'Primary 2',
    FullName: 'Mrs. Mary Oche',
    Role: 'teacher'
  },
  {
    Username: 'teacher_p3',
    Password: 'password123',
    ClassAssigned: 'Primary 3',
    FullName: 'Mr. David Okolo',
    Role: 'teacher'
  },
  {
    Username: 'teacher_p4',
    Password: 'password123',
    ClassAssigned: 'Primary 4',
    FullName: 'Mr. Emmanuel Solomon',
    Role: 'teacher'
  },
  {
    Username: 'teacher_p5',
    Password: 'password123',
    ClassAssigned: 'Primary 5',
    FullName: 'Mrs. Esther Audu',
    Role: 'teacher'
  },
  {
    Username: 'teacher_p6',
    Password: 'password123',
    ClassAssigned: 'Primary 6',
    FullName: 'Mr. Samuel Ochigbo',
    Role: 'teacher'
  },
  {
    Username: 'teacher_jss1',
    Password: 'password123',
    ClassAssigned: 'JSS 1',
    FullName: 'Mr. Gabriel Musa',
    Role: 'teacher'
  },
  {
    Username: 'teacher_jss2',
    Password: 'password123',
    ClassAssigned: 'JSS 2',
    FullName: 'Mrs. Ruth Sunday',
    Role: 'teacher'
  },
  {
    Username: 'teacher_jss3',
    Password: 'password123',
    ClassAssigned: 'JSS 3',
    FullName: 'Mr. Timothy Usman',
    Role: 'teacher'
  },
  {
    Username: 'teacher_ss1',
    Password: 'password123',
    ClassAssigned: 'SS 1',
    FullName: 'Mr. Philip Abah',
    Role: 'teacher'
  },
  {
    Username: 'teacher_ss2',
    Password: 'password123',
    ClassAssigned: 'SS 2',
    FullName: 'Mrs. Martha Daniel',
    Role: 'teacher'
  },
  {
    Username: 'teacher_ss3',
    Password: 'password123',
    ClassAssigned: 'SS 3',
    FullName: 'Mr. Joseph Onoja',
    Role: 'teacher'
  }
];

export const INITIAL_DEFAULT_SUBJECTS: SubjectRule[] = [
  ...DEFAULT_KG_SUBJECTS.map((name) => ({ Level: 'Kindergarten' as const, SubjectName: name })),
  ...DEFAULT_NURSERY_SUBJECTS.map((name) => ({ Level: 'Nursery' as const, SubjectName: name })),
  ...DEFAULT_LOWER_PRIMARY_SUBJECTS.map((name) => ({ Level: 'LowerPrimary' as const, SubjectName: name })),
  ...DEFAULT_UPPER_PRIMARY_SUBJECTS.map((name) => ({ Level: 'UpperPrimary' as const, SubjectName: name })),
  ...DEFAULT_JSS_SUBJECTS.map((name) => ({ Level: 'JuniorSecondary' as const, SubjectName: name })),
  ...DEFAULT_SS_SUBJECTS.map((name) => ({
    Level: 'SeniorSecondary' as const,
    SubjectName: name,
    isCore: DEFAULT_SS_CORE_SUBJECTS.includes(name)
  }))
];

export const INITIAL_DEFAULT_STUDENTS: Student[] = [];

export const INITIAL_DEFAULT_SCORES: SubjectScore[] = [];

export const INITIAL_DEFAULT_SUMMARIES: StudentSummary[] = [];

export const INITIAL_DEFAULT_PUBLISHED: PublishedRecord[] = [];

export interface CachedSchoolData {
  teachers: Teacher[];
  students: Student[];
  subjects: SubjectRule[];
  scores: SubjectScore[];
  summaries: StudentSummary[];
  published: PublishedRecord[];
  classes?: ClassRecord[];
  classNames?: string[];
  gradingScales?: GradingScaleItem[];
  scoringConfigs?: Record<string, ScoringConfig>;
  timestamp: number;
}

const asText = (v: any): string => (v === undefined || v === null ? '' : String(v));
const asArray = <T,>(v: any): T[] => (Array.isArray(v) ? v : []);

/**
 * Repairs malformed records (missing or non text fields) so one bad row in the
 * database or in the browser cache can never crash the dashboards.
 */
export function sanitizeSchoolData<T extends {
  teachers?: any[];
  students?: any[];
  subjects?: any[];
  scores?: any[];
  summaries?: any[];
  published?: any[];
  classes?: any[];
  classNames?: any[];
}>(data: T): T {
  const teachers = asArray<any>(data.teachers)
    .filter((t) => t && typeof t === 'object')
    .map((t) => ({
      ...t,
      Username: asText(t.Username),
      Password: asText(t.Password),
      ClassAssigned: asText(t.ClassAssigned),
      FullName: asText(t.FullName) || undefined,
      PhotoURL: typeof t.PhotoURL === 'string' ? t.PhotoURL : ''
    }));
  const students = asArray<any>(data.students)
    .filter((s) => s && typeof s === 'object' && asText(s.StudentID).trim() !== '')
    .map((s) => ({
      ...s,
      StudentID: asText(s.StudentID),
      FullName: asText(s.FullName),
      Class: asText(s.Class),
      Password: asText(s.Password) || 'password'
    }));
  const toNullableNum = (v: any): number | null => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const subjects = asArray<any>(data.subjects)
    .filter((s) => s && typeof s === 'object' && asText(s.SubjectName ?? s.subjectName ?? s.subject ?? s.name).trim() !== '')
    .map((s) => {
      const rawClass = s.Class ?? s.class;
      const cleanClass = rawClass === undefined || rawClass === null ? undefined : asText(rawClass).trim() || undefined;
      return {
        ...s,
        SubjectName: asText(s.SubjectName ?? s.subjectName ?? s.subject ?? s.name).trim(),
        Level: asText(s.Level ?? s.level),
        ...(cleanClass ? { Class: cleanClass } : { Class: undefined }),
        ...(typeof s.isCore === 'boolean' ? { isCore: s.isCore } : {}),
        ...(typeof s.isExcluded === 'boolean' ? { isExcluded: s.isExcluded } : {}),
        ...(typeof s.minSubjectsForRanking === 'number' ? { minSubjectsForRanking: s.minSubjectsForRanking } : {})
      };
    });
  const scores = asArray<any>(data.scores)
    .filter((s) => {
      if (!s || typeof s !== 'object') return false;
      const sid = asText(s.StudentID ?? s.studentId ?? s.student_id).trim();
      const subj = asText(s.Subject ?? s.subject ?? s.SubjectName ?? s.subjectName).trim();
      return sid !== '' && subj !== '';
    })
    .map((s) => ({
      ...s,
      StudentID: asText(s.StudentID ?? s.studentId ?? s.student_id).trim(),
      Subject: asText(s.Subject ?? s.subject ?? s.SubjectName ?? s.subjectName).trim(),
      Session: asText(s.Session ?? s.session).trim(),
      Term: asText(s.Term ?? s.term).trim(),
      CA1: toNullableNum(s.CA1 ?? s.ca1),
      CA2: toNullableNum(s.CA2 ?? s.ca2),
      Exam: toNullableNum(s.Exam ?? s.exam),
      Total: toNullableNum(s.Total ?? s.total),
      UpdatedAt: asText(s.UpdatedAt ?? s.updatedAt ?? s.updated_at) || undefined
    }));
  const summaries = asArray<any>(data.summaries)
    .filter((s) => s && typeof s === 'object' && asText(s.StudentID ?? s.studentId ?? s.student_id).trim() !== '')
    .map((s) => ({
      ...s,
      StudentID: asText(s.StudentID ?? s.studentId ?? s.student_id).trim(),
      Session: asText(s.Session ?? s.session).trim(),
      Term: asText(s.Term ?? s.term).trim(),
      UpdatedAt: asText(s.UpdatedAt ?? s.updatedAt ?? s.updated_at) || undefined
    }));
  const published = asArray<any>(data.published)
    .filter((r) => r && typeof r === 'object')
    .map((r) => ({
      ...r,
      className: asText(r.className),
      term: asText(r.term),
      session: asText(r.session)
    }));
  const classes = asArray<any>(data.classes)
    .filter((c) => c && typeof c === 'object' && asText(c.name).trim() !== '')
    .map((c) => ({ ...c, name: asText(c.name) }));
  const classNames = asArray<any>(data.classNames)
    .map((n) => asText(n).trim())
    .filter((n) => n !== '');

  return { ...data, teachers, students, subjects, scores, summaries, published, classes, classNames } as T;
}

export function getCachedSchoolData(): CachedSchoolData | null {
  try {
    const raw = safeStorage.getItem(LIVE_DATA_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return sanitizeSchoolData(parsed) as CachedSchoolData;
  } catch {
    return null;
  }
}

export function setCachedSchoolData(data: Omit<CachedSchoolData, 'timestamp'>): void {
  try {
    safeStorage.setItem(
      LIVE_DATA_CACHE_KEY,
      JSON.stringify({
        ...data,
        timestamp: Date.now()
      })
    );
  } catch {}
}

// In-memory published cache
let inMemoryPublished: PublishedRecord[] = [];

export function getPublishedRecords(): PublishedRecord[] {
  return inMemoryPublished;
}

export function isClassResultPublished(className: string, term: TermType, session: string): boolean {
  if (!className) return false;
  const cleanTargetClass = normalizeClassIdentifier(className);
  const cleanTargetTerm = (term || '').trim().toLowerCase();
  const cleanTargetSession = (session || '').trim().toLowerCase().replace(/academic\s*session/g, '').replace(/session/g, '').trim();

  // Search in reverse order (newest records first)
  for (let i = inMemoryPublished.length - 1; i >= 0; i--) {
    const r = inMemoryPublished[i];
    const rClass = normalizeClassIdentifier(r.className);
    const rTerm = (r.term || '').trim().toLowerCase();
    const rSession = (r.session || '').trim().toLowerCase().replace(/academic\s*session/g, '').replace(/session/g, '').trim();

    const classMatches = rClass === cleanTargetClass || isMatchingClass(r.className, className);
    const termMatches =
      !rTerm ||
      !cleanTargetTerm ||
      rTerm === cleanTargetTerm ||
      rTerm.includes(cleanTargetTerm) ||
      cleanTargetTerm.includes(rTerm);
    const sessionMatches =
      !rSession ||
      !cleanTargetSession ||
      rSession === cleanTargetSession ||
      rSession.includes(cleanTargetSession) ||
      cleanTargetSession.includes(rSession);

    if (classMatches && termMatches && sessionMatches) {
      return Boolean(r.isPublished);
    }
  }
  return false;
}

/**
 * Real-time listener for Published records changes in Firestore
 */
export function subscribeToPublishedRecords(
  callback: (records: PublishedRecord[]) => void
): () => void {
  try {
    const pubCol = collection(db, 'published');
    const unsubscribe = onSnapshot(
      pubCol,
      (snapshot) => {
        const records: PublishedRecord[] = [];
        snapshot.forEach((d) => {
          records.push(d.data() as PublishedRecord);
        });
        if (records.length > 0) {
          inMemoryPublished = records;
          try {
            const currentCache = getCachedSchoolData();
            if (currentCache) {
              setCachedSchoolData({
                ...currentCache,
                published: records
              });
            }
          } catch {}
          callback(records);
        }
      },
      (err) => {
        console.warn('Real-time published listener notice:', err);
      }
    );
    return unsubscribe;
  } catch (err) {
    console.warn('Failed to subscribe to published records:', err);
    return () => {};
  }
}

/**
 * Generate sanitized deterministic Firestore document IDs
 */
function getClassDocId(className: string): string {
  return 'class_' + className.trim().replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
}

function getScoreDocId(studentId: string, session: string, term: string, subject: string): string {
  const cleanStudent = studentId.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
  const cleanSession = session.replace(/[^a-zA-Z0-9]/g, '_');
  const cleanTerm = term.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
  const cleanSubject = subject.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
  return `${cleanStudent}_${cleanSession}_${cleanTerm}_${cleanSubject}`;
}

function getSummaryDocId(studentId: string, session: string, term: string): string {
  const cleanStudent = studentId.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
  const cleanSession = session.replace(/[^a-zA-Z0-9]/g, '_');
  const cleanTerm = term.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
  return `${cleanStudent}_${cleanSession}_${cleanTerm}`;
}

function getStudentDocId(studentId: string): string {
  return studentId.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
}

/**
 * Pure helper for previewing the next available Student ID.
 * - For Secondary classes (JSS 1-3, SSS 1-3, etc.):
 *   Recommends starting from DSS/001 and automatically increments to the next highest value in sequence (3-digit padding).
 * - For Primary / Nursery / KG:
 *   Recommends starting from CNS/0001 (or next highest CNS/XXXX, 4-digit padding).
 */
export function getNextStudentIdPreview(students: { StudentID?: string }[], className?: string): string {
  const activeCfg = getActiveSchoolConfig();
  const primaryPrefix =
    (activeCfg.studentIdPrefixPrimary || STUDENT_ID_PREFIX).toUpperCase().replace(/[^A-Z0-9]/g, '') ||
    STUDENT_ID_PREFIX;
  const secondaryPrefix =
    (activeCfg.studentIdPrefixSecondary || SECONDARY_STUDENT_ID_PREFIX).toUpperCase().replace(/[^A-Z0-9]/g, '') ||
    SECONDARY_STUDENT_ID_PREFIX;
  const isSecondary = isSecondaryClass(className);
  const prefix = isSecondary ? secondaryPrefix : primaryPrefix;
  const padLength = isSecondary ? 3 : 4;
  const regex = new RegExp(`^${prefix}[\\/\\-_\\s]+(\\d+)`, 'i');

  let max = 0;
  if (Array.isArray(students)) {
    for (const s of students) {
      if (!s || !s.StudentID) continue;
      const clean = s.StudentID.trim();
      const match = clean.match(regex);
      if (match) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > max) {
          max = num;
        }
      }
    }
  }
  return `${prefix}/${String(max + 1).padStart(padLength, '0')}`;
}

class StudentIdCollisionError extends Error {
  nextAttempted: number;
  constructor(next: number) {
    super(`COLLISION:${next}`);
    this.name = 'StudentIdCollisionError';
    this.nextAttempted = next;
  }
}

/**
 * Race-safe school-wide Student ID assignment and pupil enrollment.
 * Uses a transactional counter in Firestore and server-fetched student list.
 * Supports DSS/001 for secondary and CNS/0001 for primary with collision-proof transactions.
 * If a custom/modified studentId is provided in the input, validates uniqueness and uses it.
 */
export async function createStudentWithNextId(input: {
  fullName: string;
  className: string;
  studentId?: string;
  gender?: string;
  dob?: string;
  parentName?: string;
  parentPhone?: string;
  address?: string;
  password?: string;
}): Promise<{ success: boolean; message: string; student?: Student }> {
  // 1. Trim name and class. If either is empty, return failure and write nothing.
  const trimmedName = (input.fullName || '').trim();
  const trimmedClass = (input.className || '').trim();
  if (!trimmedName || !trimmedClass) {
    return {
      success: false,
      message: 'Student Full Name and Class are required.'
    };
  }

  const activeCfg = getActiveSchoolConfig();
  const primaryPrefix =
    (activeCfg.studentIdPrefixPrimary || STUDENT_ID_PREFIX).toUpperCase().replace(/[^A-Z0-9]/g, '') ||
    STUDENT_ID_PREFIX;
  const secondaryPrefix =
    (activeCfg.studentIdPrefixSecondary || SECONDARY_STUDENT_ID_PREFIX).toUpperCase().replace(/[^A-Z0-9]/g, '') ||
    SECONDARY_STUDENT_ID_PREFIX;
  const isSecondary = isSecondaryClass(trimmedClass);
  const prefix = isSecondary ? secondaryPrefix : primaryPrefix;
  const padLength = isSecondary ? 3 : 4;
  const regex = new RegExp(`^${prefix}[\\/\\-_\\s]+(\\d+)`, 'i');

  let customId = (input.studentId || '').trim().toUpperCase();

  // If registering a secondary student (JSS/SSS) and a stale primary default ID was passed,
  // or registering a primary student and a stale secondary default ID was passed, auto-assign the proper prefix sequence
  if (isSecondary && (new RegExp(`^${primaryPrefix}[\\/\\-_\\s]+\\d+$`, 'i').test(customId) || /^CNS[\/\-_\s]+\d+$/i.test(customId))) {
    customId = '';
  } else if (!isSecondary && (new RegExp(`^${secondaryPrefix}[\\/\\-_\\s]+\\d+$`, 'i').test(customId) || /^DSS[\/\-_\s]+\d+$/i.test(customId))) {
    customId = '';
  }

  // If user provided or modified the Student ID:
  if (customId) {
    const studentDocId = getStudentDocId(customId);
    const studentRef = doc(db, 'students', studentDocId);

    // Collision check
    try {
      const existingSnap = await getDoc(studentRef);
      if (existingSnap.exists() && String(existingSnap.data()?.StudentID ?? '').trim() !== '') {
        return {
          success: false,
          message: `Student ID "${customId}" is already assigned to another student in the system. Please choose a different ID.`
        };
      }
    } catch {
      return {
        success: false,
        message: 'Could not reach the school database to verify Student ID. Please check your internet connection.'
      };
    }

    const now = new Date().toISOString();
    const record: Student = {
      StudentID: customId,
      FullName: trimmedName,
      Class: trimmedClass,
      Gender: input.gender && input.gender.trim() ? input.gender.trim() : 'Male',
      DOB: input.dob && input.dob.trim() ? input.dob.trim() : '',
      ParentName: input.parentName && input.parentName.trim() ? input.parentName.trim() : '',
      ParentPhone: input.parentPhone && input.parentPhone.trim() ? input.parentPhone.trim() : '',
      Address: input.address && input.address.trim() ? input.address.trim() : '',
      GuardianEmail: '',
      Password: input.password && input.password.trim() ? input.password.trim() : 'password',
      PhotoURL: '',
      PassportUrl: '',
      CreatedAt: now,
      UpdatedAt: now
    };

    try {
      await setDoc(studentRef, record);
    } catch (writeErr: any) {
      return {
        success: false,
        message: writeErr?.message ? `Failed to register student: ${writeErr.message}` : 'Failed to save student record.'
      };
    }

    // Keep sequence counter synchronized if custom ID matches sequence
    const seqMatch = customId.match(regex);
    if (seqMatch) {
      const num = parseInt(seqMatch[1], 10);
      if (!isNaN(num)) {
        const counterDocId = isSecondary ? 'student_id_counter_dss' : 'student_id_counter';
        const counterRef = doc(db, 'settings', counterDocId);
        try {
          const counterSnap = await getDoc(counterRef);
          const currentLast = counterSnap.exists() ? Number(counterSnap.data()?.lastNumber) || 0 : 0;
          if (num > currentLast) {
            await setDoc(counterRef, { prefix, lastNumber: num, updatedAt: now }, { merge: true });
          }
        } catch {}
      }
    }

    // Update local cache
    const cached = getCachedSchoolData();
    if (cached && cached.students) {
      const updatedStudents = cached.students.filter(
        (s) => s.StudentID.toUpperCase().trim() !== record.StudentID
      );
      updatedStudents.push(record);
      setCachedSchoolData({ ...cached, students: updatedStudents });
    }

    return {
      success: true,
      message: `Pupil ${trimmedName} registered with ID ${record.StudentID}.`,
      student: record
    };
  }

  // 2. Otherwise auto-assign next ID from counter
  // Counter document ref: separate counters for secondary and primary
  const counterDocId = isSecondary ? 'student_id_counter_dss' : 'student_id_counter';
  const counterRef = doc(db, 'settings', counterDocId);

  // 3. Fetch ALL students with getDocsFromServer, not cache.
  let maxExisting = 0;
  try {
    const studentsSnap = await getDocsFromServer(collection(db, 'students'));
    studentsSnap.forEach((docSnap) => {
      const data = docSnap.data();
      const sid = (data?.StudentID || '').trim();
      const match = sid.match(regex);
      if (match) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > maxExisting) {
          maxExisting = num;
        }
      }
    });
  } catch {
    return {
      success: false,
      message: 'Could not reach the school database. Nothing was saved. Check your internet and try again.'
    };
  }

  // 4. Loop up to 5 attempts with transactional counter read & write
  let savedRecord: Student | null = null;

  for (let attempt = 0; attempt < 5; attempt++) {
    let attemptedNext = 0;
    try {
      savedRecord = await runTransaction(db, async (tx) => {
        const counterSnap = await tx.get(counterRef);
        const counterData = counterSnap.exists() ? (counterSnap.data() as any) : null;
        const last = counterData ? Number(counterData.lastNumber) || 0 : 0;
        const next = Math.max(last, maxExisting) + 1;
        attemptedNext = next;
        const id = `${prefix}/${String(next).padStart(padLength, '0')}`;
        const studentRef = doc(db, 'students', getStudentDocId(id));

        const studentSnap = await tx.get(studentRef);
        if (studentSnap.exists()) {
          throw new StudentIdCollisionError(next);
        }

        const now = new Date().toISOString();
        const record: Student = {
          StudentID: id,
          FullName: trimmedName,
          Class: trimmedClass,
          Gender: input.gender && input.gender.trim() ? input.gender.trim() : 'Male',
          DOB: input.dob && input.dob.trim() ? input.dob.trim() : '',
          ParentName: input.parentName && input.parentName.trim() ? input.parentName.trim() : '',
          ParentPhone: input.parentPhone && input.parentPhone.trim() ? input.parentPhone.trim() : '',
          Address: input.address && input.address.trim() ? input.address.trim() : '',
          GuardianEmail: '',
          Password: input.password && input.password.trim() ? input.password.trim() : 'password',
          PhotoURL: '',
          PassportUrl: '',
          CreatedAt: now,
          UpdatedAt: now
        };

        tx.set(
          counterRef,
          {
            prefix,
            lastNumber: next,
            updatedAt: new Date().toISOString()
          },
          { merge: true }
        );

        tx.set(studentRef, record);

        return record;
      });

      if (savedRecord) {
        break;
      }
    } catch (err: any) {
      if (err instanceof StudentIdCollisionError || (err && (err as any).name === 'StudentIdCollisionError')) {
        const colNext = (err as any).nextAttempted || attemptedNext;
        maxExisting = Math.max(maxExisting, colNext);
        continue;
      }
      return {
        success: false,
        message: err?.message ? `Failed to save pupil: ${err.message}` : 'Database transaction error.'
      };
    }
  }

  // 6. On failure after all attempts
  if (!savedRecord) {
    return {
      success: false,
      message: 'Could not assign a Student ID. Nothing was saved. Please try again.'
    };
  }

  // 5. On success, update local cache
  const cached = getCachedSchoolData();
  if (cached && cached.students) {
    const updatedStudents = cached.students.map((s) =>
      s.StudentID.toUpperCase().trim() === savedRecord!.StudentID ? { ...s, ...savedRecord! } : s
    );
    if (!updatedStudents.some((s) => s.StudentID.toUpperCase().trim() === savedRecord!.StudentID)) {
      updatedStudents.push(savedRecord);
    }
    setCachedSchoolData({ ...cached, students: updatedStudents });
  }

  return {
    success: true,
    message: `Pupil ${trimmedName} registered with ID ${savedRecord.StudentID}.`,
    student: savedRecord
  };
}

function getTeacherDocId(username: string): string {
  return username.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
}

function getPublishDocId(className: string, session: string, term: string): string {
  const cleanClass = normalizeClassIdentifier(className).replace(/[^a-zA-Z0-9]/g, '_');
  const cleanSession = (session || '').toLowerCase().replace(/academic\s*session/g, '').replace(/session/g, '').trim().replace(/[^a-zA-Z0-9]/g, '_');
  const cleanTerm = (term || '').toLowerCase().trim().replace(/[^a-zA-Z0-9]/g, '_');
  return `pub_${cleanClass}_${cleanTerm}_${cleanSession}`;
}

const CATEGORY_WEIGHTS: Record<ClassCategory, number> = {
  'KG': 1,
  'Nursery': 2,
  'Primary': 3,
  'Junior Secondary': 4,
  'Senior Secondary': 5,
  'Other': 6
};

export function sortSchoolClasses(classes: ClassRecord[]): ClassRecord[] {
  return [...classes].sort((a, b) => {
    const catA = a.category || detectClassCategory(a.name);
    const catB = b.category || detectClassCategory(b.name);
    const weightA = CATEGORY_WEIGHTS[catA] || 99;
    const weightB = CATEGORY_WEIGHTS[catB] || 99;
    if (weightA !== weightB) return weightA - weightB;

    if (a.order !== undefined && b.order !== undefined && a.order !== b.order) {
      return a.order - b.order;
    }

    // Extract numerical digits if any
    const numA = parseInt((String(a.name ?? '').match(/\d+/) || ['0'])[0], 10);
    const numB = parseInt((String(b.name ?? '').match(/\d+/) || ['0'])[0], 10);
    if (numA !== numB) return numA - numB;

    return String(a.name ?? '').localeCompare(String(b.name ?? ''), undefined, { numeric: true, sensitivity: 'base' });
  });
}

export function sortClassNames(classNames: string[]): string[] {
  const records = classNames.map((name) => ({
    name,
    category: detectClassCategory(name)
  }));
  return sortSchoolClasses(records).map((r) => r.name);
}

/**
 * Seed initial school data if Firestore collections are empty
 */
export async function seedInitialDatabase(force = false): Promise<{ success: boolean; message: string }> {
  try {
    const teachersSnapshot = await getDocs(collection(db, 'teachers'));
    if (!force && !teachersSnapshot.empty) {
      return { success: true, message: 'Database already has data.' };
    }

    const batch = writeBatch(db);

    // 1. Seed Classes
    INITIAL_DEFAULT_CLASSES.forEach((cls) => {
      const docRef = doc(db, 'classes', getClassDocId(cls.name));
      batch.set(docRef, {
        ...cls,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }, { merge: true });
    });

    // 2. Seed Teachers
    INITIAL_DEFAULT_TEACHERS.forEach((teacher) => {
      const docRef = doc(db, 'teachers', getTeacherDocId(teacher.Username));
      batch.set(docRef, teacher, { merge: true });
    });

    // 3. Seed Subjects (Curriculum rules)
    INITIAL_DEFAULT_SUBJECTS.forEach((subj) => {
      const id = `${subj.Level}_${subj.SubjectName.replace(/[^a-zA-Z0-9]/g, '_')}`;
      const docRef = doc(db, 'subjects', id);
      batch.set(docRef, subj, { merge: true });
    });

    await batch.commit();
    return { success: true, message: 'School classes, staff roster, and academic curriculum initialized in Supabase.' };
  } catch (err: any) {
    console.warn('Database seed notice:', err?.message || err);
    const code = err?.code ? String(err.code) : '';
    if (code === '42501' || String(err?.message || '').toLowerCase().includes('permission denied')) {
      return {
        success: false,
        message: 'Supabase write permission denied (42501) on public.school_portal_records. Run the SQL grant/policy script in Supabase SQL Editor.'
      };
    }
    return { success: false, message: `Seeding error: ${err?.message || 'Supabase permission error'}` };
  }
}

/**
 * Helper: Overlay any pending IndexedDB offline queue items onto scores and summaries arrays
 * Guarantees that a background refresh never overwrites unsynced offline edits
 */
async function overlayPendingOfflineQueueOnData(
  baseScores: SubjectScore[],
  baseSummaries: StudentSummary[]
): Promise<{ scores: SubjectScore[]; summaries: StudentSummary[] }> {
  try {
    const queueItems = await getOfflineQueueItems();
    if (!queueItems || queueItems.length === 0) {
      return { scores: baseScores, summaries: baseSummaries };
    }

    const scoreMap = new Map<string, SubjectScore>();
    baseScores.forEach((s) => {
      const k = `${s.StudentID}_${s.Session}_${s.Term}_${s.Subject}`.toLowerCase();
      scoreMap.set(k, s);
    });

    const summaryMap = new Map<string, StudentSummary>();
    baseSummaries.forEach((sm) => {
      const k = `${sm.StudentID}_${sm.Session}_${sm.Term}`.toLowerCase();
      summaryMap.set(k, sm);
    });

    for (const item of queueItems) {
      if (item.type === 'SAVE_REPORT_CARD' && item.payload) {
        const p = item.payload;
        for (const sc of p.scores || []) {
          const subj = String(sc.Subject || '').trim();
          if (!subj) continue;
          const k = `${p.studentId}_${p.session}_${p.term}_${subj}`.toLowerCase();
          const prev = scoreMap.get(k);
          const ca1 = sc.CA1 !== null && sc.CA1 !== undefined ? Number(sc.CA1) : sc.clearCA1 ? null : (prev?.CA1 ?? null);
          const ca2 = sc.CA2 !== null && sc.CA2 !== undefined ? Number(sc.CA2) : sc.clearCA2 ? null : (prev?.CA2 ?? null);
          const exam = sc.Exam !== null && sc.Exam !== undefined ? Number(sc.Exam) : sc.clearExam ? null : (prev?.Exam ?? null);
          if (ca1 === null && ca2 === null && exam === null && !prev) continue;
          const total =
            ca1 !== null || ca2 !== null || exam !== null
              ? (ca1 || 0) + (ca2 || 0) + (exam || 0)
              : null;
          scoreMap.set(k, {
            StudentID: p.studentId,
            Session: p.session,
            Term: p.term,
            Subject: subj,
            CA1: ca1,
            CA2: ca2,
            Exam: exam,
            Total: total
          });
        }
        if (p.summary) {
          const summKey = `${p.studentId}_${p.session}_${p.term}`.toLowerCase();
          const prevSum = summaryMap.get(summKey);
          summaryMap.set(summKey, {
            StudentID: p.studentId,
            Session: p.session,
            Term: p.term,
            DaysPresent: p.summary.DaysPresent ?? prevSum?.DaysPresent ?? null,
            DaysOpened: p.summary.DaysOpened ?? prevSum?.DaysOpened ?? null,
            TeacherComment: p.summary.TeacherComment || prevSum?.TeacherComment || '',
            PrincipalComment: p.summary.PrincipalComment || prevSum?.PrincipalComment || '',
            AffectiveRatings: p.summary.AffectiveRatings || p.affectiveRatings || prevSum?.AffectiveRatings,
            PsychomotorRatings: p.summary.PsychomotorRatings || p.psychomotorRatings || prevSum?.PsychomotorRatings,
            PromotionDecision: p.summary.PromotionDecision || p.promotionDecision || prevSum?.PromotionDecision
          });
        }
      } else if (item.type === 'SAVE_BATCH_SCORES' && item.payload) {
        const p = item.payload;
        for (const sc of p.scores || []) {
          const subj = String(sc.subject || '').trim();
          const studentId = String(sc.studentId || '').trim();
          if (!subj || !studentId) continue;
          const k = `${studentId}_${p.session}_${p.term}_${subj}`.toLowerCase();
          const prev = scoreMap.get(k);
          const ca1 = sc.ca1 !== null && sc.ca1 !== undefined ? Number(sc.ca1) : sc.clearCA1 ? null : (prev?.CA1 ?? null);
          const ca2 = sc.ca2 !== null && sc.ca2 !== undefined ? Number(sc.ca2) : sc.clearCA2 ? null : (prev?.CA2 ?? null);
          const exam = sc.exam !== null && sc.exam !== undefined ? Number(sc.exam) : sc.clearExam ? null : (prev?.Exam ?? null);
          if (ca1 === null && ca2 === null && exam === null && !prev) continue;
          const total =
            ca1 !== null || ca2 !== null || exam !== null
              ? (ca1 || 0) + (ca2 || 0) + (exam || 0)
              : null;
          scoreMap.set(k, {
            StudentID: studentId,
            Session: p.session,
            Term: p.term,
            Subject: subj,
            CA1: ca1,
            CA2: ca2,
            Exam: exam,
            Total: total
          });
        }
      }
    }

    return {
      scores: Array.from(scoreMap.values()),
      summaries: Array.from(summaryMap.values())
    };
  } catch {
    return { scores: baseScores, summaries: baseSummaries };
  }
}

/**
 * Fetch all data from Firebase Firestore in Real Time
 */
async function loadAllDataUnsafe(forceFresh = false): Promise<{
  teachers: Teacher[];
  students: Student[];
  subjects: SubjectRule[];
  scores: SubjectScore[];
  summaries: StudentSummary[];
  published: PublishedRecord[];
  classes: ClassRecord[];
  classNames: string[];
  gradingScales: GradingScaleItem[];
  isLive: boolean;
  scoresLoaded?: boolean;
  summariesLoaded?: boolean;
  error?: string;
}> {
  try {
    // Flush any queued offline score/attendance writes before reading from Firestore
    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      try {
        await processOfflineSyncQueue();
      } catch {}
    }

    // Probe whether server-side pgcrypto auth RPCs are active in Supabase
    const hardenedAuth = await refreshAuthModeStatus();

    const cached = getCachedSchoolData();

    // Fetch all primary collections in parallel with a timeout guard
    const fetchCollections = Promise.allSettled([
      getDocs(collection(db, 'classes')),
      getDocs(collection(db, 'teachers')),
      getDocs(collection(db, 'students')),
      getDocs(collection(db, 'subjects')),
      getDocs(collection(db, 'scores')),
      getDocs(collection(db, 'summaries')),
      getDocs(collection(db, 'published')),
      getDoc(doc(db, 'settings', 'academic_grading')),
      getDoc(doc(db, 'settings', 'scoring_configs'))
    ]);

    let timerId: any;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timerId = setTimeout(() => reject(new Error('Firestore backend response timed out.')), 35000);
      if (typeof timerId === 'object' && timerId && typeof timerId.unref === 'function') {
        timerId.unref();
      }
    });

    let raceResult;
    try {
      raceResult = await Promise.race([fetchCollections, timeoutPromise]);
    } finally {
      if (timerId) clearTimeout(timerId);
    }
    const [
      clsRes,
      tRes,
      stRes,
      subRes,
      scRes,
      sumRes,
      pubRes,
      gradingRes,
      scoringRes
    ] = raceResult;

    const isConnected =
      clsRes.status === 'fulfilled' ||
      tRes.status === 'fulfilled' ||
      stRes.status === 'fulfilled' ||
      subRes.status === 'fulfilled' ||
      scRes.status === 'fulfilled';

    if (!isConnected) {
      throw new Error('Firestore connection unavailable.');
    }

    let clsSnap = clsRes.status === 'fulfilled' ? clsRes.value : null;
    let tSnap = tRes.status === 'fulfilled' ? tRes.value : null;
    let stSnap = stRes.status === 'fulfilled' ? stRes.value : null;
    const subSnap = subRes.status === 'fulfilled' ? subRes.value : null;
    let scSnap = scRes.status === 'fulfilled' ? scRes.value : null;
    let sumSnap = sumRes.status === 'fulfilled' ? sumRes.value : null;
    const pubSnap = pubRes.status === 'fulfilled' ? pubRes.value : null;
    const gradingSnap = gradingRes.status === 'fulfilled' ? gradingRes.value : null;
    const scoringSnap = scoringRes.status === 'fulfilled' ? scoringRes.value : null;

    // Sequentially retry critical large collections if parallel fetch rejected
    if (!stSnap && isConfigured) {
      try {
        stSnap = await getDocs(collection(db, 'students'));
      } catch (retryErr) {
        console.warn('Retry fetching students failed:', retryErr);
      }
    }
    if (!scSnap && isConfigured) {
      for (let attempt = 0; attempt < 2 && !scSnap; attempt++) {
        try {
          scSnap = await getDocs(collection(db, 'scores'));
        } catch (retryErr) {
          console.warn(`Retry ${attempt + 1} fetching scores failed:`, retryErr);
        }
      }
    }
    if (!sumSnap && isConfigured) {
      try {
        sumSnap = await getDocs(collection(db, 'summaries'));
      } catch (retryErr) {
        console.warn('Retry fetching summaries failed:', retryErr);
      }
    }

    const scoresLoaded = Boolean(scSnap);
    const summariesLoaded = Boolean(sumSnap);

    // If classes and teachers are completely empty in a newly provisioned project, initialize foundation
    let startupDbError: string | undefined;
    if (clsSnap && tSnap && clsSnap.empty && tSnap.empty) {
      const seedRes = await seedInitialDatabase(false);
      if (seedRes.success) {
        try {
          const [refreshedClasses, refreshedTeachers] = await Promise.all([
            getDocs(collection(db, 'classes')),
            getDocs(collection(db, 'teachers'))
          ]);
          clsSnap = refreshedClasses;
          tSnap = refreshedTeachers;
        } catch {}
      } else {
        startupDbError = seedRes.message;
      }
    }

    let gradingScales: GradingScaleItem[] = cached?.gradingScales || [...DEFAULT_GENERAL_GRADING_SCALE];
    if (gradingSnap && gradingSnap.exists() && gradingSnap.data()?.scales) {
      gradingScales = gradingSnap.data()?.scales as GradingScaleItem[];
    }
    setActiveGradingScales(gradingScales);

    // Hydrate scoring configs
    let activeScoringConfigs: Record<string, ScoringConfig> = cached?.scoringConfigs || {};
    if (scoringSnap && scoringSnap.exists()) {
      const scoringData = scoringSnap.data();
      if (scoringData) {
        const parsedConfigs = (scoringData.configs || scoringData) as Record<string, ScoringConfig>;
        activeScoringConfigs = { ...activeScoringConfigs, ...parsedConfigs };
        setAllCachedScoringConfigs(activeScoringConfigs);
      }
    } else if (cached?.scoringConfigs) {
      setAllCachedScoringConfigs(cached.scoringConfigs);
    }

    const fetchedClasses: ClassRecord[] = [];
    if (clsSnap) {
      clsSnap.forEach((d) => {
        const data = d.data() as ClassRecord;
        fetchedClasses.push({
          ...data,
          id: d.id,
          category: data.category || detectClassCategory(data.name)
        });
      });
    } else if (cached?.classes) {
      fetchedClasses.push(...cached.classes);
    }

    const teachers: Teacher[] = [];
    if (tSnap) {
      tSnap.forEach((d) => {
        const data = d.data() as Partial<Teacher>;
        const username = String(data.Username || d.id || '').trim();
        const cleanUser = username.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
        const fallbackPhoto = safeStorage.getItem(`staff_photo_${cleanUser}`) || '';
        const photo = (typeof data.PhotoURL === 'string' && data.PhotoURL.trim()) || (data as any)?.photoUrl || fallbackPhoto;
        if (photo) {
          try {
            safeStorage.setItem(`staff_photo_${cleanUser}`, photo);
          } catch {}
        }
        const defaultTeacherMatch = INITIAL_DEFAULT_TEACHERS.find(
          (dt) => dt.Username.toLowerCase() === username.toLowerCase()
        );
        teachers.push({
          ...data,
          PhotoURL: photo,
          Username: username,
          Password: hardenedAuth
            ? ''
            : (data.Password && String(data.Password).trim()) ||
              defaultTeacherMatch?.Password ||
              (username.toLowerCase() === 'admin' ? 'admin' : ''),
          Role: data.Role || (username.toLowerCase() === 'admin' ? 'admin' : 'teacher'),
          ClassAssigned: data.ClassAssigned || 'Admin'
        });
      });
    } else if (cached?.teachers) {
      teachers.push(
        ...cached.teachers.map((t) => {
          const cleanUser = (t.Username || '').replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
          const fallbackPhoto = safeStorage.getItem(`staff_photo_${cleanUser}`) || '';
          const photo = (t.PhotoURL && t.PhotoURL.trim()) || fallbackPhoto;
          return { ...t, PhotoURL: photo };
        })
      );
    }

    // Ensure primary administrator account is present
    let adminAccount = teachers.find(
      (t) => String(t.Username || '').toLowerCase() === 'admin' || t.Role === 'admin'
    );
    if (!adminAccount) {
      adminAccount = {
        Username: 'admin',
        Password: hardenedAuth ? '' : 'admin',
        ClassAssigned: 'Admin',
        FullName: 'Portal Administrator',
        Role: 'admin'
      };
      teachers.unshift(adminAccount);
      if (!startupDbError) {
        try {
          const payload = hardenedAuth ? stripClientCredentials(adminAccount) : adminAccount;
          await setDoc(doc(db, 'teachers', getTeacherDocId('admin')), payload, { merge: true });
        } catch {}
      }
    } else {
      let needsSync = false;
      if (!adminAccount.Username) {
        adminAccount.Username = 'admin';
        needsSync = true;
      }
      if (!hardenedAuth && !adminAccount.Password) {
        adminAccount.Password = 'admin';
        needsSync = true;
      }
      if (adminAccount.Role !== 'admin') {
        adminAccount.Role = 'admin';
        needsSync = true;
      }
      if (needsSync) {
        try {
          const syncPayload: any = {
            Username: adminAccount.Username || 'admin',
            Role: 'admin',
            ClassAssigned: 'Admin',
            FullName: adminAccount.FullName || 'Portal Administrator'
          };
          if (!hardenedAuth) {
            syncPayload.Password = adminAccount.Password || 'admin';
          }
          await setDoc(doc(db, 'teachers', getTeacherDocId(adminAccount.Username || 'admin')), syncPayload, { merge: true });
        } catch {}
      }
    }

    const students: Student[] = [];
    if (stSnap) {
      stSnap.forEach((d) => {
        const data = d.data() as Student;
        const cleanId = (data.StudentID || d.id).replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
        const fallbackPhoto = safeStorage.getItem(`student_photo_${cleanId}`) || '';
        const photo =
          (data.PhotoURL && data.PhotoURL.trim()) ||
          (data.PassportUrl && data.PassportUrl.trim()) ||
          (data as any)?.photoUrl ||
          fallbackPhoto;
        if (photo) {
          try {
            safeStorage.setItem(`student_photo_${cleanId}`, photo);
          } catch {}
        }
        students.push({
          ...data,
          PhotoURL: photo,
          PassportUrl: photo,
          Password: hardenedAuth ? '' : data.Password || 'password'
        });
      });
    } else if (cached?.students) {
      students.push(
        ...cached.students.map((s) => {
          const cleanId = (s.StudentID || '').replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
          const fallbackPhoto = safeStorage.getItem(`student_photo_${cleanId}`) || '';
          const photo =
            (s.PhotoURL && s.PhotoURL.trim()) ||
            (s.PassportUrl && s.PassportUrl.trim()) ||
            (s as any)?.photoUrl ||
            fallbackPhoto;
          return { ...s, PhotoURL: photo, PassportUrl: photo };
        })
      );
    }

    const subjects: SubjectRule[] = [];
    if (subSnap) {
      subSnap.forEach((d) => subjects.push({ id: d.id, ...(d.data() as SubjectRule) }));
      if (subjects.length > 0) {
        const hasJssTierDocs = subjects.some((s) => {
          const hasClass = Boolean(s.Class && String(s.Class).trim());
          const lvl = String(s.Level || '').toLowerCase().replace(/[\s._-]/g, '');
          return !hasClass && (lvl === 'juniorsecondary' || lvl === 'jss' || lvl === 'junior');
        });
        if (!hasJssTierDocs) {
          try {
            const materializedJss = await materializeTierDefaultsIfUnseeded('JuniorSecondary');
            if (materializedJss.length > 0) {
              subjects.push(...materializedJss);
            }
          } catch {}
        }
      }
    } else if (cached?.subjects) {
      subjects.push(...cached.subjects);
    }

    const scores: SubjectScore[] = [];
    if (scSnap) {
      scSnap.forEach((d) => scores.push(d.data() as SubjectScore));
    } else if (cached?.scores) {
      scores.push(...cached.scores);
    }

    const summaries: StudentSummary[] = [];
    if (sumSnap) {
      sumSnap.forEach((d) => summaries.push(d.data() as StudentSummary));
    } else if (cached?.summaries) {
      summaries.push(...cached.summaries);
    }

    const published: PublishedRecord[] = [];
    if (pubSnap) {
      pubSnap.forEach((d) => published.push(d.data() as PublishedRecord));
    } else if (cached?.published) {
      published.push(...cached.published);
    }

    // Consolidate Classes
    let baseClasses = fetchedClasses.length > 0 ? fetchedClasses : INITIAL_DEFAULT_CLASSES;
    
    // Auto-discover any class from students or teachers not in classes collection
    const knownClassNames = new Set(baseClasses.map((c) => c.name.trim().toLowerCase()));
    students.forEach((st) => {
      const cName = (st.Class || '').trim();
      if (cName && !knownClassNames.has(cName.toLowerCase())) {
        knownClassNames.add(cName.toLowerCase());
        baseClasses.push({
          id: getClassDocId(cName),
          name: cName,
          category: detectClassCategory(cName),
          createdAt: new Date().toISOString()
        });
      }
    });

    teachers.forEach((t) => {
      const cName = (t.ClassAssigned || '').trim();
      if (cName && cName.toLowerCase() !== 'admin' && !knownClassNames.has(cName.toLowerCase())) {
        knownClassNames.add(cName.toLowerCase());
        baseClasses.push({
          id: getClassDocId(cName),
          name: cName,
          category: detectClassCategory(cName),
          createdAt: new Date().toISOString()
        });
      }
    });

    const sortedClasses = sortSchoolClasses(baseClasses);
    const sortedClassNames = sortedClasses.map((c) => c.name);

    // Synchronize mutable export ALL_SCHOOL_CLASSES
    ALL_SCHOOL_CLASSES.length = 0;
    ALL_SCHOOL_CLASSES.push(...sortedClassNames);

    const rawTeachers = teachers.length > 0 ? teachers : INITIAL_DEFAULT_TEACHERS;
    let finalTeachers = rawTeachers.map((t) => {
      const isAdmin =
        t.Role === 'admin' ||
        t.Username.toLowerCase() === 'admin';
      return {
        ...t,
        ClassAssigned: isAdmin ? 'Admin' : t.ClassAssigned,
        Password: t.Password || '',
        Role: (isAdmin ? 'admin' : 'teacher') as 'admin' | 'teacher',
        FullName:
          t.FullName ||
          (isAdmin
            ? 'Portal Administrator'
            : `Class Teacher (${t.ClassAssigned})`)
      };
    });

    // Ensure every class in the school has an assigned teacher in finalTeachers
    sortedClassNames.forEach((cls) => {
      const exists = finalTeachers.some(
        (t) => isMatchingClass(t.ClassAssigned, cls) && t.Role !== 'admin'
      );
      if (!exists) {
        const defaultMatch = INITIAL_DEFAULT_TEACHERS.find(
          (dt) => isMatchingClass(dt.ClassAssigned, cls) && dt.Role !== 'admin'
        );
        if (defaultMatch) {
          finalTeachers.push({
            ...defaultMatch,
            Role: (defaultMatch.Role || 'teacher') as 'admin' | 'teacher',
            FullName: defaultMatch.FullName || `Class Teacher (${cls})`
          });
        } else {
          finalTeachers.push({
            Username: `teacher_${cls.toLowerCase().replace(/[\s._-]/g, '')}`,
            Password: 'password123',
            ClassAssigned: cls,
            FullName: `Class Teacher (${cls})`,
            Role: 'teacher'
          });
        }
      }
    });

    const rawStudents = students;
    const finalStudents = rawStudents.map(s => ({
      ...s,
      Password: s.Password || 'password'
    }));

    const finalSubjects = subjects.length > 0 ? subjects : INITIAL_DEFAULT_SUBJECTS;

    // Intelligently merge remote published with in-memory and cached published records
    // so recently approved results in current session are never overwritten by an empty query
    const cachedBefore = getCachedSchoolData();
    const mergedPublishedMap = new Map<string, PublishedRecord>();

    (cachedBefore?.published || []).forEach((r) => {
      const k = `${normalizeClassIdentifier(r.className)}_${(r.term || '').trim().toLowerCase()}_${(r.session || '').trim().toLowerCase().replace(/session/g, '').trim()}`;
      mergedPublishedMap.set(k, r);
    });
    inMemoryPublished.forEach((r) => {
      const k = `${normalizeClassIdentifier(r.className)}_${(r.term || '').trim().toLowerCase()}_${(r.session || '').trim().toLowerCase().replace(/session/g, '').trim()}`;
      mergedPublishedMap.set(k, r);
    });
    published.forEach((r) => {
      const k = `${normalizeClassIdentifier(r.className)}_${(r.term || '').trim().toLowerCase()}_${(r.session || '').trim().toLowerCase().replace(/session/g, '').trim()}`;
      mergedPublishedMap.set(k, r);
    });

    const finalPublished = Array.from(mergedPublishedMap.values());

    inMemoryPublished = finalPublished;

    // Overlay any remaining queued offline items so unsynced local edits are never lost
    const overlaid = await overlayPendingOfflineQueueOnData(scores, summaries);
    const finalScores = overlaid.scores;
    const finalSummaries = overlaid.summaries;

    setCachedSchoolData({
      teachers: finalTeachers,
      students: finalStudents,
      subjects: finalSubjects,
      scores: scoresLoaded || finalScores.length > 0 ? finalScores : (cached?.scores || []),
      summaries: summariesLoaded || finalSummaries.length > 0 ? finalSummaries : (cached?.summaries || []),
      published: finalPublished,
      classes: sortedClasses,
      classNames: sortedClassNames,
      gradingScales,
      scoringConfigs: activeScoringConfigs
    });

    const activeIssue = getLastSupabaseIssue();
    const effectiveError =
      startupDbError ||
      (activeIssue?.kind === 'permission'
        ? 'Supabase read succeeded, but write access is denied (42501) on public.school_portal_records. Grant anon/authenticated privileges in Supabase SQL Editor.'
        : activeIssue?.kind === 'missing_table'
          ? 'Supabase connected, but table public.school_portal_records does not exist yet. Run the SQL setup script in Supabase SQL Editor.'
          : undefined);

    return {
      teachers: finalTeachers,
      students: finalStudents,
      subjects: finalSubjects,
      scores: finalScores,
      summaries: finalSummaries,
      published: finalPublished,
      classes: sortedClasses,
      classNames: sortedClassNames,
      gradingScales,
      isLive: isConfigured,
      scoresLoaded,
      summariesLoaded,
      error: effectiveError
    };
  } catch (err: any) {
    console.warn('Firebase connection notice:', err);
    const cached = getCachedSchoolData();
    if (cached) {
      const cls = cached.classes || INITIAL_DEFAULT_CLASSES;
      const names = cached.classNames || cls.map(c => c.name);
      const scales = cached.gradingScales || DEFAULT_GENERAL_GRADING_SCALE;
      ALL_SCHOOL_CLASSES.length = 0;
      ALL_SCHOOL_CLASSES.push(...names);
      setActiveGradingScales(scales);

      const overlaidCached = await overlayPendingOfflineQueueOnData(
        cached.scores || [],
        cached.summaries || []
      );

      return {
        teachers: cached.teachers || INITIAL_DEFAULT_TEACHERS,
        students: cached.students || [],
        subjects: cached.subjects || INITIAL_DEFAULT_SUBJECTS,
        scores: overlaidCached.scores,
        summaries: overlaidCached.summaries,
        published: cached.published || [],
        classes: cls,
        classNames: names,
        gradingScales: scales,
        isLive: false,
        scoresLoaded: false,
        summariesLoaded: false,
        error: undefined
      };
    }

    return {
      teachers: INITIAL_DEFAULT_TEACHERS,
      students: [],
      subjects: INITIAL_DEFAULT_SUBJECTS,
      scores: [],
      summaries: [],
      published: [],
      classes: INITIAL_DEFAULT_CLASSES,
      classNames: INITIAL_DEFAULT_CLASSES.map(c => c.name),
      gradingScales: DEFAULT_GENERAL_GRADING_SCALE,
      isLive: false,
      error: 'Offline: Unable to connect to Firebase. Please check your internet connection.'
    };
  }
}

export async function loadAllData(forceFresh = false): ReturnType<typeof loadAllDataUnsafe> {
  const result = await loadAllDataUnsafe(forceFresh);
  const clean = sanitizeSchoolData(result);
  if (clean.classNames.length === 0) {
    clean.classNames = INITIAL_DEFAULT_CLASSES.map((c) => c.name);
    clean.classes = INITIAL_DEFAULT_CLASSES;
  }
  return clean;
}

/**
 * Fetch FRESH single student report data directly from Firebase Firestore in Real Time
 */
export async function fetchFreshStudentData(
  studentId: string,
  session: string,
  term: TermType,
  className?: string
): Promise<{
  scores: SubjectScore[];
  summary: StudentSummary | null;
  isLive: boolean;
}> {
  try {
    const scoreDocMap = new Map<string, SubjectScore>();
    const addScoreDoc = (id: string, data: SubjectScore) => {
      if (!data) return;
      if (
        !isMatchingStudentId(data.StudentID, studentId) ||
        !isMatchingTerm(data.Term, term) ||
        !isMatchingSession(data.Session, session)
      ) {
        return;
      }
      if (!scoreDocMap.has(id)) {
        scoreDocMap.set(id, data);
      }
    };

    const candidateIds = Array.from(
      new Set([studentId, studentId.trim().toUpperCase(), studentId.trim().toLowerCase()].filter(Boolean))
    );

    const strictScoresQuery = query(
      collection(db, 'scores'),
      where('StudentID', '==', studentId),
      where('Term', '==', term),
      where('Session', '==', session)
    );
    const strictSnap = await getDocs(strictScoresQuery);
    strictSnap.forEach((d) => addScoreDoc(d.id, d.data() as SubjectScore));

    // Always gather across StudentID casing variants and flexible Term/Session matching
    // so partial strict matches don't hide remaining subjects stored under variant casing/sessions.
    const candidateSnaps = await Promise.all(
      candidateIds.map((candidateId) =>
        getDocs(query(collection(db, 'scores'), where('StudentID', '==', candidateId)))
      )
    );
    candidateSnaps.forEach((snap) => {
      snap.forEach((d) => addScoreDoc(d.id, d.data() as SubjectScore));
    });

    const scores = Array.from(scoreDocMap.values());
    const sanitizedScores = sanitizeSchoolData({ scores }).scores;

    const summaryDocRef = doc(db, 'summaries', getSummaryDocId(studentId, session, term));
    const summarySnap = await getDoc(summaryDocRef);
    let summary: StudentSummary | null = null;
    if (summarySnap.exists()) {
      summary = summarySnap.data() as StudentSummary;
    } else {
      const sumRows: StudentSummary[] = [];
      const sumSnaps = await Promise.all(
        candidateIds.map((candidateId) =>
          getDocs(query(collection(db, 'summaries'), where('StudentID', '==', candidateId)))
        )
      );
      sumSnaps.forEach((snap) => {
        snap.forEach((d) => sumRows.push(d.data() as StudentSummary));
      });
      summary =
        sumRows.find(
          (sm) =>
            isMatchingStudentId(sm.StudentID, studentId) &&
            isMatchingTerm(sm.Term, term) &&
            isMatchingSession(sm.Session, session)
        ) || null;
    }

    return {
      scores: sanitizedScores,
      summary,
      isLive: true
    };
  } catch (err: any) {
    console.warn('Fresh fetch from Firebase failed:', err);
    // Robust fallback to cached scores/summary if available
    const cached = getCachedSchoolData();
    const cachedScores = (cached?.scores || []).filter(
      (s) =>
        isMatchingStudentId(s.StudentID, studentId) &&
        isMatchingTerm(s.Term, term) &&
        isMatchingSession(s.Session, session)
    );
    const cachedSummary = (cached?.summaries || []).find(
      (s) =>
        isMatchingStudentId(s.StudentID, studentId) &&
        isMatchingTerm(s.Term, term) &&
        isMatchingSession(s.Session, session)
    ) || null;

    return { scores: cachedScores, summary: cachedSummary, isLive: false };
  }
}

/**
 * Helper: Update local school cache optimistically for a student's report card
 */
function updateLocalCacheForReportCard(
  studentId: string,
  session: string,
  term: TermType,
  mergedScores: Array<{
    Subject: string;
    CA1: number | null;
    CA2: number | null;
    Exam: number | null;
    Total: number | null;
    UpdatedAt?: string;
  }>,
  summaryPayload: {
    DaysPresent: number | null;
    DaysOpened: number | null;
    TeacherComment: string;
    PrincipalComment: string;
    AffectiveRatings?: AffectiveRatings;
    PsychomotorRatings?: PsychomotorRatings;
    PromotionDecision?: string;
    ReligiousStudiesSubject?: string;
    NextTermBegins?: string;
    VerificationToken?: string;
    VerificationName?: string;
  }
) {
  try {
    const currentCache = getCachedSchoolData();
    if (!currentCache) return;

    const existingScores = currentCache.scores || [];
    const scoreMap = new Map<string, SubjectScore>();
    existingScores.forEach((s) => {
      const k = `${s.StudentID}_${s.Session}_${s.Term}_${s.Subject}`.toLowerCase();
      scoreMap.set(k, s);
    });

    for (const sc of mergedScores) {
      const subj = String(sc.Subject || '').trim();
      if (!subj) continue;
      const k = `${studentId}_${session}_${term}_${subj}`.toLowerCase();
      const prev = scoreMap.get(k);

      const ca1 = sc.CA1 !== undefined && sc.CA1 !== null ? Number(sc.CA1) : null;
      const ca2 = sc.CA2 !== undefined && sc.CA2 !== null ? Number(sc.CA2) : null;
      const exam = sc.Exam !== undefined && sc.Exam !== null ? Number(sc.Exam) : null;

      // Skip overwriting existing cached score if incoming row is completely blank and had no prior edit
      if (ca1 === null && ca2 === null && exam === null && !prev) {
        continue;
      }

      let total = sc.Total !== undefined && sc.Total !== null ? Number(sc.Total) : null;
      if (total === null && (ca1 !== null || ca2 !== null || exam !== null)) {
        total = (ca1 || 0) + (ca2 || 0) + (exam || 0);
      }

      scoreMap.set(k, {
        StudentID: studentId,
        Session: session,
        Term: term,
        Subject: subj,
        CA1: ca1,
        CA2: ca2,
        Exam: exam,
        Total: total,
        UpdatedAt: sc.UpdatedAt || new Date().toISOString()
      });
    }

    const existingSummaries = currentCache.summaries || [];
    const summaryMap = new Map<string, StudentSummary>();
    existingSummaries.forEach((sm) => {
      const k = `${sm.StudentID}_${sm.Session}_${sm.Term}`.toLowerCase();
      summaryMap.set(k, sm);
    });

    const summKey = `${studentId}_${session}_${term}`.toLowerCase();
    const prevSummary = summaryMap.get(summKey);

    summaryMap.set(summKey, {
      StudentID: studentId,
      Session: session,
      Term: term,
      DaysPresent:
        summaryPayload.DaysPresent !== null && summaryPayload.DaysPresent !== undefined
          ? summaryPayload.DaysPresent
          : (prevSummary?.DaysPresent ?? null),
      DaysOpened:
        summaryPayload.DaysOpened !== null && summaryPayload.DaysOpened !== undefined
          ? summaryPayload.DaysOpened
          : (prevSummary?.DaysOpened ?? null),
      TeacherComment: summaryPayload.TeacherComment || prevSummary?.TeacherComment || '',
      PrincipalComment: summaryPayload.PrincipalComment || prevSummary?.PrincipalComment || '',
      AffectiveRatings: summaryPayload.AffectiveRatings || prevSummary?.AffectiveRatings,
      PsychomotorRatings: summaryPayload.PsychomotorRatings || prevSummary?.PsychomotorRatings,
      PromotionDecision: summaryPayload.PromotionDecision || prevSummary?.PromotionDecision,
      ReligiousStudiesSubject: summaryPayload.ReligiousStudiesSubject || prevSummary?.ReligiousStudiesSubject,
      NextTermBegins: summaryPayload.NextTermBegins ?? prevSummary?.NextTermBegins,
      VerificationToken: summaryPayload.VerificationToken ?? prevSummary?.VerificationToken,
      VerificationName: summaryPayload.VerificationName ?? prevSummary?.VerificationName
    });

    setCachedSchoolData({
      ...currentCache,
      scores: Array.from(scoreMap.values()),
      summaries: Array.from(summaryMap.values())
    });
  } catch (cacheErr) {
    console.warn('Failed to sync cache in updateLocalCacheForReportCard:', cacheErr);
  }
}

export async function ensureReportCardVerificationToken(
  studentId: string,
  session: string,
  term: TermType,
  studentName: string
): Promise<string | null> {
  const summaryRef = doc(db, 'summaries', getSummaryDocId(studentId, session, term));
  const currentSnapshot = await getDoc(summaryRef);
  const currentSummary = currentSnapshot.data() as StudentSummary | undefined;
  if (currentSummary?.VerificationToken) return currentSummary.VerificationToken;

  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  await setDoc(
    summaryRef,
    {
      StudentID: studentId,
      Session: session,
      Term: term,
      VerificationToken: token,
      VerificationName: currentSummary?.VerificationName || studentName,
      UpdatedAt: new Date().toISOString()
    },
    { merge: true }
  );

  const savedSnapshot = await getDoc(summaryRef);
  const savedSummary = savedSnapshot.data() as StudentSummary | undefined;
  const savedToken = savedSummary?.VerificationToken || null;
  if (savedToken) {
    updateLocalCacheForReportCard(studentId, session, term, [], {
      DaysPresent: null,
      DaysOpened: null,
      TeacherComment: '',
      PrincipalComment: '',
      VerificationToken: savedToken,
      VerificationName: savedSummary?.VerificationName || studentName
    });
  }
  return savedToken;
}

/**
 * Save report card scores & summary directly to Firebase Firestore in Real Time
 * Includes server-side field-level merging to prevent concurrent device overwrites
 * and an IndexedDB offline queue fallback for intermittent network connections.
 */
export async function saveStudentReportCard(
  payload: {
    studentId: string;
    className?: string;
    session: string;
    term: TermType;
    scores: Array<{
      Subject: string;
      CA1: number | null;
      CA2: number | null;
      Exam: number | null;
      Total: number | null;
      explicitlyCleared?: boolean;
      clearCA1?: boolean;
      clearCA2?: boolean;
      clearExam?: boolean;
      checkUpdatedAt?: boolean;
      expectedUpdatedAt?: string | null;
    }>;
    summary: {
      DaysPresent: number | null;
      DaysOpened: number | null;
      TeacherComment: string;
      PrincipalComment: string;
      AffectiveRatings?: AffectiveRatings;
      PsychomotorRatings?: PsychomotorRatings;
      PromotionDecision?: string;
      ReligiousStudiesSubject?: string;
      NextTermBegins?: string;
      VerificationToken?: string;
      VerificationName?: string;
    };
    affectiveRatings?: AffectiveRatings;
    psychomotorRatings?: PsychomotorRatings;
    promotionDecision?: string;
  },
  options?: { fromOfflineQueue?: boolean; preserveNulls?: boolean }
): Promise<{ success: boolean; message: string; queuedOffline?: boolean }> {
  // Capture baseline cached scores BEFORE updating cache so we can distinguish
  // "field was already null when user opened screen" vs "user intentionally cleared a number"
  const priorCache = getCachedSchoolData();
  const priorStudentScoreMap = new Map<string, SubjectScore>();
  (priorCache?.scores || []).forEach((s) => {
    if (
      s.StudentID.toLowerCase() === payload.studentId.toLowerCase() &&
      s.Session === payload.session &&
      s.Term === payload.term
    ) {
      priorStudentScoreMap.set(s.Subject.trim().toLowerCase(), s);
    }
  });

  // Stamp explicit field-clear flags at save time so offline replays preserve exact intent
  const annotatedScores = payload.scores.map((sc) => {
    const subjKey = String(sc.Subject || '').trim().toLowerCase();
    const priorLocal = priorStudentScoreMap.get(subjKey);
    const incomingCA1 = toNullableFiniteNumber(sc.CA1);
    const incomingCA2 = toNullableFiniteNumber(sc.CA2);
    const incomingExam = toNullableFiniteNumber(sc.Exam);

    return {
      ...sc,
      CA1: incomingCA1,
      CA2: incomingCA2,
      Exam: incomingExam,
      clearCA1: Boolean(
        sc.clearCA1 ||
          sc.explicitlyCleared ||
          (!options?.fromOfflineQueue && !options?.preserveNulls &&
            incomingCA1 === null &&
            priorLocal?.CA1 !== null &&
            priorLocal?.CA1 !== undefined)
      ),
      clearCA2: Boolean(
        sc.clearCA2 ||
          sc.explicitlyCleared ||
          (!options?.fromOfflineQueue && !options?.preserveNulls &&
            incomingCA2 === null &&
            priorLocal?.CA2 !== null &&
            priorLocal?.CA2 !== undefined)
      ),
      clearExam: Boolean(
        sc.clearExam ||
          sc.explicitlyCleared ||
          (!options?.fromOfflineQueue && !options?.preserveNulls &&
            incomingExam === null &&
            priorLocal?.Exam !== null &&
            priorLocal?.Exam !== undefined)
      )
    };
  });

  const enrichedPayload = {
    ...payload,
    scores: annotatedScores
  };

  const normalizedSummary = {
    DaysPresent: payload.summary.DaysPresent,
    DaysOpened: payload.summary.DaysOpened,
    TeacherComment: payload.summary.TeacherComment || '',
    PrincipalComment: payload.summary.PrincipalComment || '',
    AffectiveRatings: payload.summary.AffectiveRatings || payload.affectiveRatings,
    PsychomotorRatings: payload.summary.PsychomotorRatings || payload.psychomotorRatings,
    PromotionDecision: payload.summary.PromotionDecision || payload.promotionDecision,
    ReligiousStudiesSubject: payload.summary.ReligiousStudiesSubject || '',
    NextTermBegins: payload.summary.NextTermBegins,
    VerificationToken: payload.summary.VerificationToken || '',
    VerificationName: payload.summary.VerificationName || ''
  };

  // Version-checked spreadsheet imports must never enter an offline queue because their
  // expected server state can become stale before the queued write replays.
  if (
    typeof navigator !== 'undefined' && navigator.onLine === false &&
    annotatedScores.some((score) => score.checkUpdatedAt)
  ) {
    return { success: false, message: 'Cannot safely import scores while offline. Reconnect and retry.' };
  }

  // If browser is offline, immediately persist to local cache + IndexedDB Offline Queue
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    updateLocalCacheForReportCard(
      payload.studentId,
      payload.session,
      payload.term,
      annotatedScores,
      normalizedSummary
    );
    if (!options?.fromOfflineQueue) {
      const dedupeKey = `SAVE_REPORT_CARD__${getScoreDocId(payload.studentId, payload.session, payload.term, 'ALL')}`;
      await enqueueOfflineOperation(
        'SAVE_REPORT_CARD',
        enrichedPayload,
        `Report card for ${payload.studentId} (${payload.term}, ${payload.session})`,
        dedupeKey
      );
    }
    return {
      success: true,
      queuedOffline: true,
      message: 'Offline mode: Scores saved to local device queue and will auto-sync when internet returns!'
    };
  }

  try {
    // 1. Fetch latest server state for this student's scores & summary (with short timeout guard)
    // so concurrent edits from another teacher/admin device are merged at the field level
    const serverScoreMap = new Map<string, SubjectScore>();
    const serverScoreList: SubjectScore[] = [];
    let hasDuplicateServerSubjects = false;
    let serverSummary: StudentSummary | null = null;

    try {
      const scoresQuery = query(
        collection(db, 'scores'),
        where('StudentID', '==', payload.studentId),
        where('Term', '==', payload.term),
        where('Session', '==', payload.session)
      );
      const summaryRefForRead = doc(
        db,
        'summaries',
        getSummaryDocId(payload.studentId, payload.session, payload.term)
      );

      const [scoresSnap, summarySnap] = await Promise.race([
        Promise.all([getDocs(scoresQuery), getDoc(summaryRefForRead)]),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Server read timeout')), 6000)
        )
      ]);

      const seenServerDocIds = new Set<string>();
      const recordServerScore = (docId: string, data: SubjectScore) => {
        if (!data || seenServerDocIds.has(docId)) return;
        if (
          !isMatchingStudentId(data.StudentID, payload.studentId) ||
          !isMatchingTerm(data.Term, payload.term) ||
          !isMatchingSession(data.Session, payload.session)
        ) {
          return;
        }
        seenServerDocIds.add(docId);
        serverScoreList.push(data);
        if (data.Subject) {
          const subjectKey = data.Subject.trim().toLowerCase();
          if (serverScoreMap.has(subjectKey)) hasDuplicateServerSubjects = true;
          serverScoreMap.set(subjectKey, data);
        }
      };

      scoresSnap.forEach((d) => recordServerScore(d.id, d.data() as SubjectScore));

      // Always check StudentID casing variants & flexible Term/Session matching so partial strict matches
      // never miss pre-existing alias or legacy session score docs during field-level merge.
      const candidateIds = Array.from(
        new Set([payload.studentId, payload.studentId.trim().toUpperCase(), payload.studentId.trim().toLowerCase()].filter(Boolean))
      );
      const fallbackSnaps = await Promise.all(
        candidateIds.map((candidateId) =>
          getDocs(query(collection(db, 'scores'), where('StudentID', '==', candidateId)))
        )
      );
      fallbackSnaps.forEach((snap) => {
        snap.forEach((d) => recordServerScore(d.id, d.data() as SubjectScore));
      });

      if (summarySnap.exists()) {
        serverSummary = summarySnap.data() as StudentSummary;
      }
    } catch {
      // A spreadsheet import needs a successful read to verify its score versions.
      if (annotatedScores.some((score) => score.checkUpdatedAt)) {
        return { success: false, message: 'Could not verify the live scores. Refresh the portal before importing.' };
      }
      // Proceed with field-level merge using available state if pre-read times out
    }

    const checkedImportScores = annotatedScores.filter((score) => score.checkUpdatedAt);
    if (checkedImportScores.length && hasDuplicateServerSubjects) {
      return { success: false, message: 'Duplicate live score records were found. Resolve them before importing this report card.' };
    }
    for (const score of checkedImportScores) {
      const existing = serverScoreMap.get(String(score.Subject || '').trim().toLowerCase());
      if ((existing?.UpdatedAt || null) !== (score.expectedUpdatedAt || null)) {
        return { success: false, message: `The live score for ${score.Subject} changed after review. Refresh and review the spreadsheet again.` };
      }
    }

    const batch = writeBatch(db);
    const mergedScoresForCache: Array<{
      Subject: string;
      CA1: number | null;
      CA2: number | null;
      Exam: number | null;
      Total: number | null;
      UpdatedAt: string;
    }> = [];

    // 2. Save individual subject score docs using field-level merging
    for (const sc of annotatedScores) {
      const subj = String(sc.Subject || '').trim();
      if (!subj) continue;
      const subjKey = subj.toLowerCase();

      const incomingCA1 = sc.CA1;
      const incomingCA2 = sc.CA2;
      const incomingExam = sc.Exam;

      const targetSubjectList = annotatedScores.map((s) => String(s.Subject || '').trim()).filter(Boolean);
      const serverExisting =
        serverScoreMap.get(subjKey) ||
        findScoreForSubject(serverScoreList, subj, targetSubjectList);

      const mergedCA1 =
        incomingCA1 !== null
          ? incomingCA1
          : sc.clearCA1
          ? null
          : (serverExisting?.CA1 ?? null);
      const mergedCA2 =
        incomingCA2 !== null
          ? incomingCA2
          : sc.clearCA2
          ? null
          : (serverExisting?.CA2 ?? null);
      const mergedExam =
        incomingExam !== null
          ? incomingExam
          : sc.clearExam
          ? null
          : (serverExisting?.Exam ?? null);

      // If all fields are null and nothing existed on the server or was cleared, skip writing empty doc
      if (
        mergedCA1 === null &&
        mergedCA2 === null &&
        mergedExam === null &&
        !serverExisting &&
        !sc.explicitlyCleared &&
        !sc.clearCA1 &&
        !sc.clearCA2 &&
        !sc.clearExam
      ) {
        continue;
      }

      const mergedTotal =
        mergedCA1 !== null || mergedCA2 !== null || mergedExam !== null
          ? (mergedCA1 || 0) + (mergedCA2 || 0) + (mergedExam || 0)
          : null;
      const scoreUpdatedAt = new Date().toISOString();

      mergedScoresForCache.push({
        Subject: subj,
        CA1: mergedCA1,
        CA2: mergedCA2,
        Exam: mergedExam,
        Total: mergedTotal,
        UpdatedAt: scoreUpdatedAt
      });

      const scoreDocId = getScoreDocId(payload.studentId, payload.session, payload.term, subj);
      const scoreRef = doc(db, 'scores', scoreDocId);

      batch.set(
        scoreRef,
        {
          StudentID: payload.studentId,
          Session: payload.session,
          Term: payload.term,
          Subject: subj,
          CA1: mergedCA1,
          CA2: mergedCA2,
          Exam: mergedExam,
          Total: mergedTotal,
          UpdatedAt: scoreUpdatedAt
        },
        { merge: true }
      );
    }

    // 3. Save summary doc with field-level merging so concurrent attendance/principal remarks aren't wiped
    const summaryDocId = getSummaryDocId(payload.studentId, payload.session, payload.term);
    const summaryRef = doc(db, 'summaries', summaryDocId);

    const mergedDaysPresent =
      payload.summary.DaysPresent !== null && payload.summary.DaysPresent !== undefined
        ? payload.summary.DaysPresent
        : (serverSummary?.DaysPresent ?? null);
    const mergedDaysOpened =
      payload.summary.DaysOpened !== null && payload.summary.DaysOpened !== undefined
        ? payload.summary.DaysOpened
        : (serverSummary?.DaysOpened ?? null);
    const mergedTeacherComment =
      (payload.summary.TeacherComment && payload.summary.TeacherComment.trim()) ||
      serverSummary?.TeacherComment ||
      '';
    const mergedPrincipalComment =
      (payload.summary.PrincipalComment && payload.summary.PrincipalComment.trim()) ||
      serverSummary?.PrincipalComment ||
      '';

    const summaryDataToSave: Record<string, any> = {
      StudentID: payload.studentId,
      Session: payload.session,
      Term: payload.term,
      DaysPresent: mergedDaysPresent,
      DaysOpened: mergedDaysOpened,
      TeacherComment: mergedTeacherComment,
      PrincipalComment: mergedPrincipalComment,
      ReligiousStudiesSubject:
        normalizedSummary.ReligiousStudiesSubject || serverSummary?.ReligiousStudiesSubject || '',
      NextTermBegins: normalizedSummary.NextTermBegins ?? serverSummary?.NextTermBegins ?? '',
      VerificationToken: normalizedSummary.VerificationToken || serverSummary?.VerificationToken || '',
      VerificationName: normalizedSummary.VerificationName || serverSummary?.VerificationName || '',
      UpdatedAt: new Date().toISOString()
    };

    if (normalizedSummary.AffectiveRatings || serverSummary?.AffectiveRatings) {
      summaryDataToSave.AffectiveRatings = {
        ...(serverSummary?.AffectiveRatings || {}),
        ...(normalizedSummary.AffectiveRatings || {})
      };
    }
    if (normalizedSummary.PsychomotorRatings || serverSummary?.PsychomotorRatings) {
      summaryDataToSave.PsychomotorRatings = {
        ...(serverSummary?.PsychomotorRatings || {}),
        ...(normalizedSummary.PsychomotorRatings || {})
      };
    }
    if (normalizedSummary.PromotionDecision || serverSummary?.PromotionDecision) {
      summaryDataToSave.PromotionDecision =
        normalizedSummary.PromotionDecision || serverSummary?.PromotionDecision;
    }

    batch.set(summaryRef, summaryDataToSave, { merge: true });

    // Commit with timeout guard so poor connectivity falls back to offline queue instead of hanging
    await Promise.race([
      batch.commit(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Network write timed out')), 12000)
      )
    ]);

    updateLocalCacheForReportCard(
      payload.studentId,
      payload.session,
      payload.term,
      mergedScoresForCache.length > 0 ? mergedScoresForCache : payload.scores,
      {
        DaysPresent: mergedDaysPresent,
        DaysOpened: mergedDaysOpened,
        TeacherComment: mergedTeacherComment,
        PrincipalComment: mergedPrincipalComment,
        AffectiveRatings: summaryDataToSave.AffectiveRatings,
        PsychomotorRatings: summaryDataToSave.PsychomotorRatings,
        PromotionDecision: summaryDataToSave.PromotionDecision,
        ReligiousStudiesSubject: summaryDataToSave.ReligiousStudiesSubject,
        NextTermBegins: summaryDataToSave.NextTermBegins,
        VerificationToken: summaryDataToSave.VerificationToken,
        VerificationName: summaryDataToSave.VerificationName
      }
    );

    return {
      success: true,
      message: 'Scores and remarks merged and saved to Firebase Firestore in real time!'
    };
  } catch (err: any) {
    console.warn('Firestore write interrupted, queueing report card to IndexedDB offline queue:', err);

    if (annotatedScores.some((score) => score.checkUpdatedAt)) {
      return {
        success: false,
        message: 'The score import could not be confirmed. Refresh the portal and review the pre-import backup before retrying.'
      };
    }

    // Optimistically update local cache and enqueue in IndexedDB so teacher never loses data
    updateLocalCacheForReportCard(
      payload.studentId,
      payload.session,
      payload.term,
      payload.scores,
      normalizedSummary
    );

    if (!options?.fromOfflineQueue) {
      const dedupeKey = `SAVE_REPORT_CARD__${getScoreDocId(payload.studentId, payload.session, payload.term, 'ALL')}`;
      await enqueueOfflineOperation(
        'SAVE_REPORT_CARD',
        enrichedPayload,
        `Report card for ${payload.studentId} (${payload.term}, ${payload.session})`,
        dedupeKey
      );
      return {
        success: true,
        queuedOffline: true,
        message: 'Network unstable: Scores saved to local Offline Queue and will auto-sync when connection stabilizes!'
      };
    }

    return {
      success: false,
      message: `Failed to save to Firebase: ${err.message || 'Database write error'}`
    };
  }
}

/**
 * Delete a student's report card (scores + summary) for a specific Term & Session
 */
export async function deleteStudentReportCard(payload: {
  studentId: string;
  className?: string;
  session: string;
  term: TermType;
}): Promise<{ success: boolean; message: string }> {
  try {
    const scoresQuery = query(
      collection(db, 'scores'),
      where('StudentID', '==', payload.studentId),
      where('Term', '==', payload.term),
      where('Session', '==', payload.session)
    );
    const scoresSnap = await getDocs(scoresQuery);

    const batch = writeBatch(db);
    scoresSnap.forEach((d) => {
      batch.delete(d.ref);
    });

    const summaryDocId = getSummaryDocId(payload.studentId, payload.session, payload.term);
    batch.delete(doc(db, 'summaries', summaryDocId));

    await batch.commit();

    return {
      success: true,
      message: 'Report card scores and remarks successfully deleted from Firebase.'
    };
  } catch (err: any) {
    console.error('Failed to delete report card from Firebase:', err);
    return {
      success: false,
      message: `Failed to delete from Firebase: ${err.message || 'Network error'}`
    };
  }
}

/**
 * Add or update a student with comprehensive profile fields in Firebase Firestore
 */
export async function saveStudent(student: {
  StudentID: string;
  FullName: string;
  Class: string;
  Gender?: 'Male' | 'Female' | string;
  DOB?: string;
  ParentName?: string;
  ParentPhone?: string;
  Address?: string;
  GuardianEmail?: string;
  Password?: string;
  PhotoURL?: string;
  PassportUrl?: string;
}): Promise<{ success: boolean; message: string; student: Student }> {
  try {
    const studentDocId = getStudentDocId(student.StudentID);
    const docRef = doc(db, 'students', studentDocId);

    const existingSnap = await getDoc(docRef);
    const existing = existingSnap.exists() ? (existingSnap.data() as Student) : null;

    const photo =
      (student.PhotoURL && student.PhotoURL.trim()) ||
      (student.PassportUrl && student.PassportUrl.trim()) ||
      (student as any)?.photoUrl ||
      existing?.PhotoURL ||
      existing?.PassportUrl ||
      (existing as any)?.photoUrl ||
      safeStorage.getItem(`student_photo_${studentDocId}`) ||
      '';

    if (photo) {
      try {
        safeStorage.setItem(`student_photo_${studentDocId}`, photo);
      } catch {}
    }

    const explicitPassword =
      student.Password !== undefined && student.Password.trim() ? student.Password.trim() : '';
    const hardened = await refreshAuthModeStatus();

    const studentRecord: Student = {
      StudentID: student.StudentID.trim().toUpperCase(),
      FullName: student.FullName.trim(),
      Class: student.Class.trim(),
      Gender: student.Gender || existing?.Gender || 'Male',
      DOB: student.DOB !== undefined ? student.DOB.trim() : existing?.DOB || '',
      ParentName: student.ParentName !== undefined ? student.ParentName.trim() : existing?.ParentName || '',
      ParentPhone: student.ParentPhone !== undefined ? student.ParentPhone.trim() : existing?.ParentPhone || '',
      Address: student.Address !== undefined ? student.Address.trim() : existing?.Address || '',
      GuardianEmail: student.GuardianEmail !== undefined ? student.GuardianEmail.trim() : existing?.GuardianEmail || '',
      Password: hardened ? '' : explicitPassword || existing?.Password || 'password',
      PhotoURL: photo,
      PassportUrl: photo,
      UpdatedAt: new Date().toISOString(),
      CreatedAt: existing?.CreatedAt || new Date().toISOString()
    };

    const payloadToWrite = hardened ? stripClientCredentials(studentRecord) : studentRecord;
    await setDoc(docRef, payloadToWrite, { merge: true });

    if (hardened && (explicitPassword || !existing)) {
      const credRes = await adminSetPortalCredentialRpc(
        'student',
        studentDocId,
        explicitPassword || 'password'
      );
      if (credRes.supported && !credRes.ok && credRes.message) {
        return {
          success: false,
          message: credRes.message,
          student: studentRecord
        };
      }
    }

    // Update active student session if this student is currently logged in
    try {
      const activeStudentAuth = safeSessionStorage.getItem('school_portal_student_auth');
      if (activeStudentAuth) {
        const parsed = JSON.parse(activeStudentAuth);
        if (parsed && (parsed.StudentID || '').toUpperCase().trim() === studentRecord.StudentID) {
          safeSessionStorage.setItem(
            'school_portal_student_auth',
            JSON.stringify({ ...parsed, ...studentRecord })
          );
        }
      }
    } catch {}

    // Synchronize local cached school data
    const cached = getCachedSchoolData();
    if (cached && cached.students) {
      const updatedStudents = cached.students.map((s) =>
        s.StudentID.toUpperCase().trim() === studentRecord.StudentID ? { ...s, ...studentRecord } : s
      );
      if (!updatedStudents.some((s) => s.StudentID.toUpperCase().trim() === studentRecord.StudentID)) {
        updatedStudents.push(studentRecord);
      }
      setCachedSchoolData({ ...cached, students: updatedStudents });
    }

    return {
      success: true,
      message: `Student ${studentRecord.FullName} (${studentRecord.StudentID}) profile saved successfully in Firebase!`,
      student: studentRecord
    };
  } catch (err: any) {
    console.error('Failed to save student in Firebase:', err);
    return {
      success: false,
      message: `Failed to save student: ${err.message || 'Firebase error'}`,
      student: {
        StudentID: student.StudentID,
        FullName: student.FullName,
        Class: student.Class
      }
    };
  }
}

/**
 * Update student profile and handle StudentID / Username changes with full migration of scores and summaries
 */
export async function updateStudentProfileAndIdentifier(
  originalStudentId: string,
  updatedData: {
    StudentID: string;
    FullName: string;
    Class: string;
    Gender?: 'Male' | 'Female' | string;
    DOB?: string;
    ParentName?: string;
    ParentPhone?: string;
    Address?: string;
    GuardianEmail?: string;
    Password?: string;
    PhotoURL?: string;
    PassportUrl?: string;
  }
): Promise<{ success: boolean; message: string; student: Student; migratedScoresCount?: number }> {
  try {
    const oldId = originalStudentId.trim().toUpperCase();
    const newId = updatedData.StudentID.trim().toUpperCase();

    if (!oldId || !newId) {
      return {
        success: false,
        message: 'Original Student ID and New Student ID are required.',
        student: {
          StudentID: newId || oldId,
          FullName: updatedData.FullName,
          Class: updatedData.Class
        }
      };
    }

    // If ID hasn't changed, simple save
    if (oldId === newId) {
      const res = await saveStudent(updatedData);
      return {
        success: res.success,
        message: res.message,
        student: res.student,
        migratedScoresCount: 0
      };
    }

    // If ID is changing, check if new ID already exists
    const newDocRef = doc(db, 'students', getStudentDocId(newId));
    const newSnap = await getDoc(newDocRef);
    if (newSnap.exists() && String(newSnap.data()?.StudentID ?? '').trim() !== '') {
      return {
        success: false,
        message: `Student ID "${newId}" is already assigned to another student in the system.`,
        student: {
          StudentID: oldId,
          FullName: updatedData.FullName,
          Class: updatedData.Class
        }
      };
    }

    // Fetch old student doc
    const oldDocRef = doc(db, 'students', getStudentDocId(oldId));
    const oldSnap = await getDoc(oldDocRef);
    const existingOldData = oldSnap.exists() ? (oldSnap.data() as Student) : null;

    const oldStudentDocId = getStudentDocId(oldId);
    const newStudentDocId = getStudentDocId(newId);
    const photo =
      (updatedData.PhotoURL && updatedData.PhotoURL.trim()) ||
      (updatedData.PassportUrl && updatedData.PassportUrl.trim()) ||
      (updatedData as any)?.photoUrl ||
      existingOldData?.PhotoURL ||
      existingOldData?.PassportUrl ||
      (existingOldData as any)?.photoUrl ||
      safeStorage.getItem(`student_photo_${oldStudentDocId}`) ||
      '';

    if (photo) {
      try {
        safeStorage.setItem(`student_photo_${newStudentDocId}`, photo);
        if (oldStudentDocId !== newStudentDocId) {
          safeStorage.removeItem(`student_photo_${oldStudentDocId}`);
        }
      } catch {}
    }

    const hardened = await refreshAuthModeStatus();
    const explicitPassword =
      updatedData.Password !== undefined && updatedData.Password.trim()
        ? updatedData.Password.trim()
        : '';

    const newStudentRecord: Student = {
      StudentID: newId,
      FullName: updatedData.FullName.trim(),
      Class: updatedData.Class.trim(),
      Gender: updatedData.Gender || existingOldData?.Gender || 'Male',
      DOB: updatedData.DOB !== undefined ? updatedData.DOB.trim() : existingOldData?.DOB || '',
      ParentName: updatedData.ParentName !== undefined ? updatedData.ParentName.trim() : existingOldData?.ParentName || '',
      ParentPhone: updatedData.ParentPhone !== undefined ? updatedData.ParentPhone.trim() : existingOldData?.ParentPhone || '',
      Address: updatedData.Address !== undefined ? updatedData.Address.trim() : existingOldData?.Address || '',
      GuardianEmail: updatedData.GuardianEmail !== undefined ? updatedData.GuardianEmail.trim() : existingOldData?.GuardianEmail || '',
      Password: hardened ? '' : explicitPassword || existingOldData?.Password || 'password',
      PhotoURL: photo,
      PassportUrl: photo,
      UpdatedAt: new Date().toISOString(),
      CreatedAt: existingOldData?.CreatedAt || new Date().toISOString()
    };

    // Query all scores for old StudentID
    const scoresQuery = query(collection(db, 'scores'), where('StudentID', '==', oldId));
    const scoresSnap = await getDocs(scoresQuery);

    // Query all summaries for old StudentID
    const summariesQuery = query(collection(db, 'summaries'), where('StudentID', '==', oldId));
    const summariesSnap = await getDocs(summariesQuery);

    const batch = writeBatch(db);

    // 1. Set new student doc
    batch.set(newDocRef, hardened ? stripClientCredentials(newStudentRecord) : newStudentRecord);

    // 2. Delete old student doc
    if (oldSnap.exists()) {
      batch.delete(oldDocRef);
    }

    // 3. Migrate scores
    let migratedScores = 0;
    scoresSnap.forEach((scoreDoc) => {
      const sc = scoreDoc.data() as SubjectScore;
      const newScoreDocId = getScoreDocId(newId, sc.Session, sc.Term, sc.Subject);
      const newScoreRef = doc(db, 'scores', newScoreDocId);
      batch.set(newScoreRef, {
        ...sc,
        StudentID: newId,
        UpdatedAt: new Date().toISOString()
      });
      batch.delete(scoreDoc.ref);
      migratedScores++;
    });

    // 4. Migrate summaries
    let migratedSummaries = 0;
    summariesSnap.forEach((sumDoc) => {
      const sum = sumDoc.data() as StudentSummary;
      const newSummaryDocId = getSummaryDocId(newId, sum.Session, sum.Term);
      const newSummaryRef = doc(db, 'summaries', newSummaryDocId);
      batch.set(newSummaryRef, {
        ...sum,
        StudentID: newId,
        UpdatedAt: new Date().toISOString()
      });
      batch.delete(sumDoc.ref);
      migratedSummaries++;
    });

    await batch.commit();

    if (hardened) {
      await adminRenameCredentialAccountRpc('student', oldStudentDocId, newStudentDocId);
      if (explicitPassword) {
        await adminSetPortalCredentialRpc('student', newStudentDocId, explicitPassword);
      }
    }

    return {
      success: true,
      message: `Pupil ID changed from "${oldId}" to "${newId}". Successfully migrated ${migratedScores} assessment score records and ${migratedSummaries} term summaries!`,
      student: newStudentRecord,
      migratedScoresCount: migratedScores
    };
  } catch (err: any) {
    console.error('Failed to update student profile and identifier:', err);
    return {
      success: false,
      message: `Failed to update pupil identifier: ${err.message || 'Firebase error'}`,
      student: {
        StudentID: updatedData.StudentID,
        FullName: updatedData.FullName,
        Class: updatedData.Class
      }
    };
  }
}

/**
 * Promote or Transfer a batch of students from one class to another
 */
export async function promoteClassStudents(
  sourceClass: string,
  targetClass: string,
  selectedStudentIds?: string[]
): Promise<{ success: boolean; message: string; count: number }> {
  try {
    const stSnap = await getDocs(collection(db, 'students'));
    const batch = writeBatch(db);
    let count = 0;

    stSnap.forEach((docSnap) => {
      const data = docSnap.data() as Student;
      const matchesClass = isMatchingClass(data.Class, sourceClass);
      const isSelected = !selectedStudentIds || selectedStudentIds.length === 0 || selectedStudentIds.includes(data.StudentID);

      if (matchesClass && isSelected) {
        batch.update(docSnap.ref, {
          Class: targetClass,
          UpdatedAt: new Date().toISOString()
        });
        count++;
      }
    });

    if (count > 0) {
      await batch.commit();
    }

    return {
      success: true,
      message: `Successfully moved/promoted ${count} pupil(s) from ${sourceClass} to ${targetClass}!`,
      count
    };
  } catch (err: any) {
    console.error('Failed to promote students:', err);
    return {
      success: false,
      message: `Class promotion error: ${err.message || 'Firebase error'}`,
      count: 0
    };
  }
}

/**
 * Reset all staff/teacher passwords in one click
 */
export async function resetAllStaffPasswords(
  newPassword = 'password123'
): Promise<{ success: boolean; message: string; count: number }> {
  try {
    const hardened = await refreshAuthModeStatus();
    const tSnap = await getDocs(collection(db, 'teachers'));
    const batch = writeBatch(db);
    const matchedIds: string[] = [];
    let count = 0;

    tSnap.forEach((docSnap) => {
      const data = docSnap.data() as Teacher;
      if (data.Role !== 'admin') {
        matchedIds.push(docSnap.id);
        if (!hardened) {
          batch.update(docSnap.ref, { Password: newPassword });
        }
        count++;
      }
    });

    if (hardened && matchedIds.length > 0) {
      const rpcRes = await adminBatchSetPortalCredentialsRpc('staff', matchedIds, newPassword);
      if (rpcRes.supported && !rpcRes.ok) {
        return {
          success: false,
          message: rpcRes.message || 'Active administrator session required to reset staff passwords.',
          count: 0
        };
      }
    } else if (count > 0) {
      await batch.commit();
    }

    return {
      success: true,
      message: `Reset passwords for ${count} staff teachers to "${newPassword}".`,
      count
    };
  } catch (err: any) {
    console.error('Failed to reset staff passwords:', err);
    return {
      success: false,
      message: `Staff password reset error: ${err.message || 'Firebase error'}`,
      count: 0
    };
  }
}

/**
 * Add a new student to Firebase Firestore (legacy wrapper)
 */
export async function addStudent(student: {
  studentId?: string;
  StudentID?: string;
  fullName?: string;
  FullName?: string;
  className?: string;
  Class?: string;
  gender?: 'Male' | 'Female' | string;
  Gender?: 'Male' | 'Female' | string;
  dob?: string;
  DOB?: string;
  parentName?: string;
  ParentName?: string;
  parentPhone?: string;
  ParentPhone?: string;
  address?: string;
  Address?: string;
  password?: string;
  Password?: string;
  photoUrl?: string;
  PhotoURL?: string;
  passportUrl?: string;
  PassportUrl?: string;
}): Promise<{ success: boolean; message: string }> {
  const sId = student.StudentID || student.studentId || '';
  const sName = student.FullName || student.fullName || '';
  const sClass = student.Class || student.className || 'Primary 1';
  const sGender = student.Gender || student.gender || 'Male';
  const sPhoto = student.PhotoURL || student.photoUrl || student.PassportUrl || student.passportUrl || '';

  const res = await saveStudent({
    StudentID: sId,
    FullName: sName,
    Class: sClass,
    Gender: sGender,
    DOB: student.DOB || student.dob,
    ParentName: student.ParentName || student.parentName,
    ParentPhone: student.ParentPhone || student.parentPhone,
    Address: student.Address || student.address,
    Password: student.Password || student.password,
    PhotoURL: sPhoto,
    PassportUrl: sPhoto
  });

  return { success: res.success, message: res.message };
}

/**
 * Bulk upload students from Sheet / CSV into Firebase Firestore
 */
export async function bulkUploadStudents(
  students: Student[]
): Promise<{ success: boolean; count: number; message: string; errors?: string[] }> {
  try {
    if (!students || students.length === 0) {
      return { success: false, count: 0, message: 'No student records provided for upload.' };
    }

    const hardened = await refreshAuthModeStatus();
    // Firestore batch limit is 500 writes
    const CHUNK_SIZE = 400;
    let totalImported = 0;
    const credGroups = new Map<string, string[]>();

    for (let i = 0; i < students.length; i += CHUNK_SIZE) {
      const chunk = students.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);

      for (const st of chunk) {
        const cleanId = String(st.StudentID || '').trim().toUpperCase();
        const cleanName = String(st.FullName || '').trim();
        const cleanClass = String(st.Class || '').trim();

        if (!cleanId || !cleanName || !cleanClass) continue;

        const docId = getStudentDocId(cleanId);
        const docRef = doc(db, 'students', docId);
        const stPwd = String(st.Password || 'password').trim() || 'password';

        const record: Student = {
          StudentID: cleanId,
          FullName: cleanName,
          Class: cleanClass,
          Gender: st.Gender || 'Male',
          DOB: st.DOB || '',
          ParentName: st.ParentName || '',
          ParentPhone: st.ParentPhone || '',
          Address: st.Address || '',
          GuardianEmail: st.GuardianEmail || '',
          Password: hardened ? '' : stPwd,
          UpdatedAt: new Date().toISOString(),
          CreatedAt: st.CreatedAt || new Date().toISOString()
        };

        batch.set(docRef, hardened ? stripClientCredentials(record) : record, { merge: true });
        if (hardened) {
          const list = credGroups.get(stPwd) || [];
          list.push(docId);
          credGroups.set(stPwd, list);
        }
        totalImported++;
      }

      await batch.commit();
    }

    if (hardened && credGroups.size > 0) {
      for (const [pwd, ids] of credGroups.entries()) {
        for (let i = 0; i < ids.length; i += 200) {
          await adminBatchSetPortalCredentialsRpc('student', ids.slice(i, i + 200), pwd);
        }
      }
    }

    return {
      success: true,
      count: totalImported,
      message: `Successfully uploaded and synced ${totalImported} students to Firebase Firestore!`
    };
  } catch (err: any) {
    console.error('Failed to bulk upload students to Firebase:', err);
    return {
      success: false,
      count: 0,
      message: `Bulk upload error: ${err.message || 'Database write error'}`
    };
  }
}

/**
 * Create a complete, comprehensive backup of the entire school portal:
 * - Admin account (Username, Password, FullName, Role, PhotoURL)
 * - Staff accounts (Usernames, Passwords, FullNames, Roles, ClassAssigned, Photos)
 * - Classes (ClassRecord[] and classNames)
 * - Subjects added to classes (SubjectRule[] with SubjectName, Level, Class assignment)
 * - Students (StudentID, FullName, Class, Gender, Password, PassportUrl/PhotoURL)
 * - Subject Scores (all continuous assessments, exams, totals, sessions, terms)
 * - Student Summaries (attendance tallies, comments, affective & psychomotor ratings, promotion decisions)
 * - Custom Score Settings (scoring_configs / score limits for CA1, CA2, Exam)
 * - Custom Academic Grading Scales (GradingScaleItem[])
 * - Published Records (approval and publication statuses)
 * - Daily Attendance Records
 * - Website & School CMS Configuration
 */
function decodeLegacyPortalCred(token: unknown): string {
  if (typeof token !== 'string' || !token.startsWith('v1:')) return '';
  try {
    const bin = atob(token.slice(3));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i) ^ 0x5a;
    }
    return new TextDecoder().decode(bytes);
  } catch {
    return '';
  }
}

export async function createSchoolBackup(fallbackData?: {
  teachers?: Teacher[];
  students?: Student[];
  subjects?: SubjectRule[];
  scores?: SubjectScore[];
  summaries?: StudentSummary[];
  published?: PublishedRecord[];
  classes?: ClassRecord[];
  websiteConfig?: WebsiteConfig;
}): Promise<{
  school: string;
  exportedAt: string;
  version: string;
  passwordMode?: 'included' | 'hardened_omitted';
  admin: {
    Username: string;
    Password: string;
    FullName: string;
    Role: 'admin';
    PhotoURL?: string;
  };
  teachers: Teacher[];
  classes: ClassRecord[];
  classNames: string[];
  subjects: SubjectRule[];
  students: Student[];
  scores: SubjectScore[];
  summaries: StudentSummary[];
  scoreSettings: Record<string, ScoringConfig>;
  gradingScales: GradingScaleItem[];
  published: PublishedRecord[];
  attendance: DailyAttendanceRecord[];
  rolloverHistory?: RolloverHistoryRecord[];
  websiteConfig: WebsiteConfig;
}> {
  const isHardened = await refreshAuthModeStatus();

  // 1. Fetch Website Configuration & School Branding
  let websiteConfig: WebsiteConfig = DEFAULT_WEBSITE_CONFIG;
  try {
    const fetchedWebsite = await fetchWebsiteConfig();
    if (fetchedWebsite && fetchedWebsite.schoolName) {
      websiteConfig = fetchedWebsite;
    } else if (fallbackData?.websiteConfig) {
      websiteConfig = fallbackData.websiteConfig;
    }
  } catch {
    if (fallbackData?.websiteConfig) {
      websiteConfig = fallbackData.websiteConfig;
    }
  }
  const schoolName = websiteConfig.schoolName || 'School Management Portal';

  // 2. Fetch Teachers & Admin Account
  const teachersMap = new Map<string, Teacher>();

  // Seed with fallback data first
  (fallbackData?.teachers || []).forEach((t) => {
    if (t.Username) {
      teachersMap.set(t.Username.toLowerCase().trim(), { ...t });
    }
  });

  // Query live database for teachers to guarantee raw passwords are captured when unhardened
  try {
    const tSnap = await getDocs(collection(db, 'teachers'));
    tSnap.forEach((d) => {
      const data = d.data() as Partial<Teacher>;
      const username = String(data.Username || d.id || '').trim();
      if (!username) return;
      const cleanUser = username.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
      const fallbackPhoto = safeStorage.getItem(`staff_photo_${cleanUser}`) || '';
      const photo =
        (typeof data.PhotoURL === 'string' && data.PhotoURL.trim()) ||
        (data as any)?.photoUrl ||
        fallbackPhoto;
      const isAdmin = data.Role === 'admin' || username.toLowerCase() === 'admin';
      const existing = teachersMap.get(username.toLowerCase());
      const resolvedPwd =
        (typeof data.Password === 'string' && data.Password.trim()) ||
        (typeof existing?.Password === 'string' && existing.Password.trim()) ||
        (isHardened ? '' : isAdmin ? 'admin' : 'password123');

      const fullTeacher: Teacher = {
        ...existing,
        ...data,
        Username: username,
        Password: resolvedPwd,
        FullName:
          data.FullName ||
          existing?.FullName ||
          (isAdmin ? 'Portal Administrator' : `Class Teacher (${data.ClassAssigned || ''})`),
        Role: (isAdmin ? 'admin' : 'teacher') as 'admin' | 'teacher',
        ClassAssigned: isAdmin ? 'Admin' : (data.ClassAssigned || existing?.ClassAssigned || ''),
        PhotoURL: photo || existing?.PhotoURL || undefined
      };
      teachersMap.set(username.toLowerCase(), fullTeacher);
    });
  } catch (err) {
    console.warn('Failed to query teachers from database during backup:', err);
  }

  // Ensure Administrator account is present
  const allTeachers = Array.from(teachersMap.values());
  let adminAccount = allTeachers.find(
    (t) => t.Role === 'admin' || t.Username?.toLowerCase() === 'admin'
  );
  if (!adminAccount) {
    adminAccount = {
      Username: 'admin',
      Password: isHardened ? '' : 'admin',
      FullName: 'Portal Administrator',
      Role: 'admin',
      ClassAssigned: 'Admin'
    };
    allTeachers.unshift(adminAccount);
  } else {
    adminAccount.Username = adminAccount.Username || 'admin';
    adminAccount.Password = adminAccount.Password || (isHardened ? '' : 'admin');
    adminAccount.Role = 'admin';
    adminAccount.FullName = adminAccount.FullName || 'Portal Administrator';
    adminAccount.ClassAssigned = 'Admin';
  }

  const dedicatedAdminObj = {
    Username: adminAccount.Username,
    Password: adminAccount.Password,
    FullName: adminAccount.FullName || 'Portal Administrator',
    Role: 'admin' as const,
    PhotoURL: adminAccount.PhotoURL || ''
  };

  // 3. Fetch Classes
  let finalClasses: ClassRecord[] = [];
  try {
    const fetchedCls = await fetchClasses();
    if (fetchedCls && fetchedCls.length > 0) {
      finalClasses = fetchedCls;
    } else if (fallbackData?.classes && fallbackData.classes.length > 0) {
      finalClasses = fallbackData.classes;
    } else {
      finalClasses = INITIAL_DEFAULT_CLASSES;
    }
  } catch {
    finalClasses = fallbackData?.classes || INITIAL_DEFAULT_CLASSES;
  }
  const classNames = finalClasses.map((c) => c.name);

  // 4. Fetch Subjects (including subjects added to specific classes)
  let finalSubjects: SubjectRule[] = [];
  try {
    const subSnap = await getDocs(collection(db, 'subjects'));
    if (!subSnap.empty) {
      subSnap.forEach((d) => {
        const subData = d.data() as SubjectRule;
        finalSubjects.push({
          id: d.id,
          SubjectName: subData.SubjectName,
          Level: subData.Level,
          ...(subData.Class ? { Class: subData.Class } : {}),
          ...(typeof subData.isCore === 'boolean' ? { isCore: subData.isCore } : {}),
          ...(typeof subData.isExcluded === 'boolean' ? { isExcluded: subData.isExcluded } : {}),
          ...(typeof subData.minSubjectsForRanking === 'number'
            ? { minSubjectsForRanking: subData.minSubjectsForRanking }
            : {})
        });
      });
    } else if (fallbackData?.subjects && fallbackData.subjects.length > 0) {
      finalSubjects = fallbackData.subjects;
    } else {
      finalSubjects = INITIAL_DEFAULT_SUBJECTS;
    }
  } catch {
    finalSubjects = fallbackData?.subjects || INITIAL_DEFAULT_SUBJECTS;
  }

  // 5. Fetch Students
  let finalStudents: Student[] = [];
  try {
    const stSnap = await getDocs(collection(db, 'students'));
    if (!stSnap.empty) {
      stSnap.forEach((d) => {
        const data = d.data() as Student;
        const cleanId = (data.StudentID || d.id).replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
        const fallbackPhoto = safeStorage.getItem(`student_photo_${cleanId}`) || '';
        const photo =
          (data.PhotoURL && data.PhotoURL.trim()) ||
          (data.PassportUrl && data.PassportUrl.trim()) ||
          (data as any)?.photoUrl ||
          fallbackPhoto;
        finalStudents.push({
          ...data,
          StudentID: data.StudentID || d.id,
          Password: (typeof data.Password === 'string' && data.Password.trim()) || (isHardened ? '' : 'password'),
          PhotoURL: photo,
          PassportUrl: photo
        });
      });
    } else if (fallbackData?.students) {
      finalStudents = fallbackData.students;
    }
  } catch {
    finalStudents = fallbackData?.students || [];
  }

  // 6. Fetch Subject Scores
  let finalScores: SubjectScore[] = [];
  try {
    const scSnap = await getDocs(collection(db, 'scores'));
    if (!scSnap.empty) {
      scSnap.forEach((d) => finalScores.push(d.data() as SubjectScore));
    } else if (fallbackData?.scores) {
      finalScores = fallbackData.scores;
    }
  } catch {
    finalScores = fallbackData?.scores || [];
  }

  // 7. Fetch Student Summaries
  let finalSummaries: StudentSummary[] = [];
  try {
    const sumSnap = await getDocs(collection(db, 'summaries'));
    if (!sumSnap.empty) {
      sumSnap.forEach((d) => finalSummaries.push(d.data() as StudentSummary));
    } else if (fallbackData?.summaries) {
      finalSummaries = fallbackData.summaries;
    }
  } catch {
    finalSummaries = fallbackData?.summaries || [];
  }

  // 8. Fetch Custom Score Settings (scoring limits)
  let finalScoringConfigs: Record<string, ScoringConfig> = {};
  try {
    const configs = await fetchAllScoringConfigs();
    if (configs && Object.keys(configs).length > 0) {
      finalScoringConfigs = configs;
    } else {
      const cached = getCachedSchoolData();
      if (cached?.scoringConfigs) {
        finalScoringConfigs = cached.scoringConfigs;
      }
    }
  } catch {
    const cached = getCachedSchoolData();
    if (cached?.scoringConfigs) {
      finalScoringConfigs = cached.scoringConfigs;
    }
  }

  // 9. Fetch Custom Academic Grading Scales
  let finalGradingScales: GradingScaleItem[] = [];
  try {
    const scales = await fetchGradingScales();
    if (scales && scales.length > 0) {
      finalGradingScales = scales;
    } else {
      finalGradingScales = [...DEFAULT_GENERAL_GRADING_SCALE];
    }
  } catch {
    finalGradingScales = [...DEFAULT_GENERAL_GRADING_SCALE];
  }

  // 10. Fetch Published Records
  let finalPublished: PublishedRecord[] = [];
  try {
    const pubSnap = await getDocs(collection(db, 'published'));
    if (!pubSnap.empty) {
      pubSnap.forEach((d) => finalPublished.push(d.data() as PublishedRecord));
    } else if (fallbackData?.published) {
      finalPublished = fallbackData.published;
    } else {
      finalPublished = getPublishedRecords();
    }
  } catch {
    finalPublished = fallbackData?.published || getPublishedRecords();
  }

  // 11. Fetch Daily Attendance Records
  let finalAttendance: DailyAttendanceRecord[] = [];
  try {
    const attSnap = await getDocs(collection(db, 'attendance'));
    if (!attSnap.empty) {
      attSnap.forEach((d) => finalAttendance.push(d.data() as DailyAttendanceRecord));
    } else {
      finalAttendance = getCachedAttendanceRecords();
    }
  } catch {
    finalAttendance = getCachedAttendanceRecords();
  }

  // 12. Fetch Session Rollover History
  let finalRolloverHistory: RolloverHistoryRecord[] = [];
  try {
    finalRolloverHistory = await fetchRolloverHistory();
  } catch {
    finalRolloverHistory = [];
  }

  return {
    school: schoolName,
    exportedAt: new Date().toISOString(),
    version: '3.0',
    passwordMode: isHardened ? 'hardened_omitted' : 'included',
    admin: dedicatedAdminObj,
    teachers: allTeachers,
    classes: finalClasses,
    classNames,
    subjects: finalSubjects,
    students: finalStudents,
    scores: finalScores,
    summaries: finalSummaries,
    scoreSettings: finalScoringConfigs,
    gradingScales: finalGradingScales,
    published: finalPublished,
    attendance: finalAttendance,
    ...(finalRolloverHistory.length > 0 ? { rolloverHistory: finalRolloverHistory } : {}),
    websiteConfig
  };
}

/**
 * Restore complete school database from a JSON backup file.
 * CLEAN SLATE GUARANTEE:
 * 1. Purges ALL old data across all collections (scores, summaries, students, subjects, classes, teachers, published, attendance, score settings).
 * 2. Wipes all corresponding local caches and safely stored records.
 * 3. Populates with the new restored dataset from the backup file.
 */
export async function restoreSchoolBackup(backupData: {
  school?: string;
  exportedAt?: string;
  version?: string;
  admin?: {
    Username?: string;
    Password?: string;
    FullName?: string;
    Role?: string;
    PhotoURL?: string;
  };
  teachers?: Teacher[];
  students?: Student[];
  subjects?: SubjectRule[];
  scores?: SubjectScore[];
  summaries?: StudentSummary[];
  published?: PublishedRecord[];
  classes?: ClassRecord[];
  classNames?: string[];
  scoreSettings?: Record<string, ScoringConfig>;
  scoringConfigs?: Record<string, ScoringConfig>;
  gradingScales?: GradingScaleItem[];
  attendance?: DailyAttendanceRecord[];
  websiteConfig?: WebsiteConfig;
  [key: string]: any;
}): Promise<{
  success: boolean;
  message: string;
  stats: Record<string, number>;
  adminAccount?: Teacher;
}> {
  try {
    const isHardened = await refreshAuthModeStatus();
    const backupOmittedPasswords = backupData.passwordMode === 'hardened_omitted';

    const recoverPassword = (obj: any, fallback: string): string => {
      const direct = String(obj?.Password ?? obj?.password ?? '').trim();
      if (direct) return direct;
      const decoded = decodeLegacyPortalCred(obj?.PortalCredential).trim();
      if (decoded) return decoded;
      return backupOmittedPasswords ? '' : fallback;
    };

    const stats: Record<string, number> = {
      teachers: 0,
      students: 0,
      subjects: 0,
      scores: 0,
      summaries: 0,
      classes: 0,
      published: 0,
      scoreSettings: 0,
      attendance: 0
    };

    // -------------------------------------------------------------------------
    // STEP 1: NORMALIZE RESTORE PAYLOAD
    // -------------------------------------------------------------------------
    let rawTeachers: Teacher[] = [
      ...(backupData.teachers || (backupData as any).teachersList || (backupData as any).staff || [])
    ];
    const rawAdmin = backupData.admin;
    const rawStudents: Student[] =
      backupData.students || (backupData as any).studentsList || (backupData as any).pupils || [];
    const rawSubjects: SubjectRule[] =
      backupData.subjects || (backupData as any).subjectsList || [];
    const rawScores: SubjectScore[] =
      backupData.scores || (backupData as any).allScores || (backupData as any).scoresList || [];
    const rawSummaries: StudentSummary[] =
      backupData.summaries || (backupData as any).allSummaries || (backupData as any).summariesList || [];
    const rawClasses: ClassRecord[] =
      backupData.classes || (backupData as any).classRecords || [];
    const rawClassNames: string[] = backupData.classNames || [];
    const rawScoreSettings: Record<string, ScoringConfig> =
      backupData.scoreSettings || backupData.scoringConfigs || (backupData as any).scoring_configs || {};
    const rawGradingScales: GradingScaleItem[] =
      backupData.gradingScales || (backupData as any).grading_scales || (backupData as any).academic_grading || [];
    const rawPublished: PublishedRecord[] =
      backupData.published || (backupData as any).publishedRecords || [];
    const rawAttendance: DailyAttendanceRecord[] =
      backupData.attendance || (backupData as any).attendanceRecords || [];
    const rawRolloverHistory: RolloverHistoryRecord[] =
      backupData.rolloverHistory || (backupData as any).rollover_history || [];
    const rawWebsiteConfig: WebsiteConfig | undefined =
      backupData.websiteConfig || (backupData as any).schoolConfig;

    // Harmonize Admin and Teachers: ensure admin credentials are fully preserved
    if (rawAdmin && rawAdmin.Username) {
      const existingAdminIdx = rawTeachers.findIndex(
        (t) =>
          String(t.Username || '').toLowerCase() === String(rawAdmin.Username).toLowerCase() ||
          t.Role === 'admin'
      );
      const existingAdminRow = existingAdminIdx >= 0 ? rawTeachers[existingAdminIdx] : undefined;
      const recoveredAdminPwd =
        recoverPassword(rawAdmin, '') ||
        recoverPassword(existingAdminRow, '') ||
        (backupOmittedPasswords ? '' : 'admin');
      const adminTeacher: Teacher = {
        Username: String(rawAdmin.Username).trim(),
        Password: recoveredAdminPwd,
        FullName: String(rawAdmin.FullName || existingAdminRow?.FullName || 'Portal Administrator').trim(),
        Role: 'admin',
        ClassAssigned: 'Admin',
        PhotoURL: rawAdmin.PhotoURL || existingAdminRow?.PhotoURL || undefined
      };
      if (existingAdminIdx >= 0) {
        rawTeachers[existingAdminIdx] = {
          ...existingAdminRow,
          ...adminTeacher
        };
      } else {
        rawTeachers.unshift(adminTeacher);
      }
    }

    // Guarantee that at least one admin account is present in rawTeachers
    let adminAccount = rawTeachers.find(
      (t) => t.Role === 'admin' || String(t.Username || '').toLowerCase() === 'admin'
    );
    if (!adminAccount) {
      adminAccount = {
        Username: 'admin',
        Password: backupOmittedPasswords ? '' : 'admin',
        FullName: 'Portal Administrator',
        Role: 'admin',
        ClassAssigned: 'Admin'
      };
      rawTeachers.unshift(adminAccount);
    } else {
      adminAccount.Username = adminAccount.Username || 'admin';
      adminAccount.Password = recoverPassword(adminAccount, backupOmittedPasswords ? '' : 'admin');
      adminAccount.Role = 'admin';
      adminAccount.FullName = adminAccount.FullName || 'Portal Administrator';
      adminAccount.ClassAssigned = 'Admin';
    }

    // -------------------------------------------------------------------------
    // STEP 2: CLEAN SLATE — PURGE ALL OLD DATA FROM DATABASE & LOCAL STORAGE
    // -------------------------------------------------------------------------
    // A. Direct Supabase bulk wipe if client is connected (note: never touches portal_security)
    if (isConfigured && db.client) {
      try {
        const { error: wipeErr } = await db.client
          .from('school_portal_records')
          .delete()
          .in('collection', [
            'students',
            'scores',
            'summaries',
            'subjects',
            'classes',
            'teachers',
            'published',
            'attendance',
            'settings'
          ]);
        if (wipeErr) {
          console.warn('Direct bulk database wipe notice:', wipeErr.message);
        }
      } catch (err) {
        console.warn('Direct bulk database wipe notice:', err);
      }
    }

    // B. Universal collection document wipe (handles large collections + settings cleanup)
    const collectionsToPurge = [
      'students',
      'scores',
      'summaries',
      'subjects',
      'classes',
      'teachers',
      'published',
      'attendance',
      'settings'
    ];

    for (const collName of collectionsToPurge) {
      try {
        const snap = await getDocs(collection(db, collName));
        if (snap && snap.docs && snap.docs.length > 0) {
          const CHUNK = 300;
          for (let i = 0; i < snap.docs.length; i += CHUNK) {
            const batch = writeBatch(db);
            snap.docs.slice(i, i + CHUNK).forEach((d) => batch.delete(d.ref));
            await batch.commit();
          }
        }
      } catch (err) {
        console.warn(`Collection wipe warning for ${collName}:`, err);
      }
    }

    // C. Wipe ALL local storage and safeStorage caches
    const collKeys = [
      'students',
      'scores',
      'summaries',
      'subjects',
      'classes',
      'teachers',
      'published',
      'attendance',
      'settings'
    ];
    collKeys.forEach((c) => {
      safeStorage.removeItem(`school_coll_${c}`);
    });
    safeStorage.removeItem(LIVE_DATA_CACHE_KEY);
    safeStorage.removeItem('school_cache_data_v2');
    safeStorage.removeItem('school_active_grading_scales');
    safeStorage.removeItem('school_scoring_configs');
    safeStorage.removeItem('school_attendance_records');
    safeStorage.removeItem('school_offline_queue');

    // Remove old student and staff photos from local storage
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const keysToRemove: string[] = [];
        for (let i = 0; i < window.localStorage.length; i++) {
          const key = window.localStorage.key(i);
          if (key && (key.startsWith('student_photo_') || key.startsWith('staff_photo_'))) {
            keysToRemove.push(key);
          }
        }
        keysToRemove.forEach((k) => safeStorage.removeItem(k));
      } catch {}
    }

    // -------------------------------------------------------------------------
    // STEP 3: RESTORE NEW DATA (REPLACE WITH NEW ONES)
    // -------------------------------------------------------------------------
    const staffPasswordGroups = new Map<string, string[]>();
    const studentPasswordGroups = new Map<string, string[]>();

    // A. Restore Teachers & Admin Account (in chunks of 300)
    if (rawTeachers && rawTeachers.length > 0) {
      const CHUNK = 300;
      for (let i = 0; i < rawTeachers.length; i += CHUNK) {
        const chunk = rawTeachers.slice(i, i + CHUNK);
        const batch = writeBatch(db);
        for (const t of chunk) {
          const rawUsername = String(t?.Username || '').trim();
          if (!rawUsername) continue;
          const cleanUser = rawUsername.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
          const isAdmin = t.Role === 'admin' || rawUsername.toLowerCase() === 'admin';
          const docId = getTeacherDocId(rawUsername);
          const docRef = doc(db, 'teachers', docId);
          const recoveredPwd = recoverPassword(t, isAdmin ? 'admin' : 'password123');
          if (isHardened && recoveredPwd) {
            const list = staffPasswordGroups.get(recoveredPwd) || [];
            list.push(docId);
            staffPasswordGroups.set(recoveredPwd, list);
          }

          const payload: Record<string, any> = {
            Username: rawUsername,
            ...(isHardened ? {} : { Password: recoveredPwd || (isAdmin ? 'admin' : 'password123') }),
            FullName:
              String(t.FullName || '').trim() ||
              (isAdmin ? 'Portal Administrator' : `Class Teacher (${t.ClassAssigned || ''})`),
            Role: isAdmin ? 'admin' : 'teacher',
            ClassAssigned: isAdmin ? 'Admin' : String(t.ClassAssigned || '').trim()
          };
          if (t.Phone && String(t.Phone).trim()) {
            payload.Phone = String(t.Phone).trim();
          }
          if (t.PhotoURL && String(t.PhotoURL).trim()) {
            payload.PhotoURL = String(t.PhotoURL).trim();
            try {
              safeStorage.setItem(`staff_photo_${cleanUser}`, String(t.PhotoURL).trim());
            } catch {}
          }
          if (t.PreviousUsernames && Array.isArray(t.PreviousUsernames)) {
            payload.PreviousUsernames = t.PreviousUsernames;
          }
          batch.set(
            docRef,
            cleanFirestorePayload(isHardened ? stripClientCredentials(payload as any) : payload),
            { merge: false }
          );
          stats.teachers++;
        }
        await batch.commit();
      }
    }

    // B. Restore Classes
    let finalClasses: ClassRecord[] = [];
    if (rawClasses && rawClasses.length > 0) {
      finalClasses = rawClasses;
    } else if (rawClassNames && rawClassNames.length > 0) {
      finalClasses = rawClassNames
        .filter((name) => Boolean(name && String(name).trim()))
        .map((name) => ({
          id: getClassDocId(name),
          name: String(name).trim(),
          category: detectClassCategory(name),
          createdAt: new Date().toISOString()
        }));
    } else {
      // Auto-discover unique classes from students, teachers and subjects
      const discovered = new Set<string>();
      rawStudents.forEach((s) => {
        if (s?.Class && String(s.Class).trim()) discovered.add(String(s.Class).trim());
      });
      rawTeachers.forEach((t) => {
        if (t?.ClassAssigned && String(t.ClassAssigned).trim() && t.Role !== 'admin') {
          discovered.add(String(t.ClassAssigned).trim());
        }
      });
      rawSubjects.forEach((sub) => {
        if (sub?.Class && String(sub.Class).trim()) discovered.add(String(sub.Class).trim());
      });
      if (discovered.size > 0) {
        finalClasses = Array.from(discovered).map((name) => ({
          id: getClassDocId(name),
          name,
          category: detectClassCategory(name),
          createdAt: new Date().toISOString()
        }));
      } else {
        finalClasses = INITIAL_DEFAULT_CLASSES;
      }
    }

    if (finalClasses.length > 0) {
      const CHUNK = 300;
      for (let i = 0; i < finalClasses.length; i += CHUNK) {
        const chunk = finalClasses.slice(i, i + CHUNK);
        const batch = writeBatch(db);
        for (const cls of chunk) {
          if (!cls?.name || !String(cls.name).trim()) continue;
          const cleanClassName = String(cls.name).trim();
          const docId = cls.id || getClassDocId(cleanClassName);
          const docRef = doc(db, 'classes', docId);
          batch.set(
            docRef,
            cleanFirestorePayload({
              id: docId,
              name: cleanClassName,
              category: cls.category || detectClassCategory(cleanClassName),
              createdAt: cls.createdAt || new Date().toISOString()
            }),
            { merge: false }
          );
          stats.classes++;
        }
        await batch.commit();
      }
    }

    // C. Restore Subjects (in chunks of 300)
    if (rawSubjects && rawSubjects.length > 0) {
      const CHUNK = 300;
      for (let i = 0; i < rawSubjects.length; i += CHUNK) {
        const chunk = rawSubjects.slice(i, i + CHUNK);
        const batch = writeBatch(db);
        for (const sub of chunk) {
          if (!sub?.SubjectName || !sub?.Level) continue;
          const cleanName = String(sub.SubjectName).trim();
          const cleanLevel = String(sub.Level).trim();
          const cleanClass = sub.Class && String(sub.Class).trim() ? String(sub.Class).trim() : undefined;
          const docId =
            sub.id ||
            `${cleanLevel}_${cleanClass ? cleanClass + '_' : ''}${cleanName.replace(/[^a-zA-Z0-9]/g, '_')}`;
          const docRef = doc(db, 'subjects', docId);
          const subData: Record<string, any> = {
            id: docId,
            SubjectName: cleanName,
            Level: cleanLevel
          };
          if (cleanClass) subData.Class = cleanClass;
          if (typeof sub.isCore === 'boolean') subData.isCore = sub.isCore;
          if (typeof sub.isExcluded === 'boolean') subData.isExcluded = sub.isExcluded;
          if (typeof sub.minSubjectsForRanking === 'number') {
            subData.minSubjectsForRanking = sub.minSubjectsForRanking;
          }
          batch.set(docRef, cleanFirestorePayload(subData), { merge: false });
          stats.subjects++;
        }
        await batch.commit();
      }
    }

    // D. Restore Students (in chunks of 300)
    if (rawStudents && rawStudents.length > 0) {
      const CHUNK = 300;
      for (let i = 0; i < rawStudents.length; i += CHUNK) {
        const chunk = rawStudents.slice(i, i + CHUNK);
        const batch = writeBatch(db);
        for (const st of chunk) {
          const rawId = String(st?.StudentID || '').trim();
          if (!rawId) continue;
          const cleanId = rawId.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
          const docId = getStudentDocId(rawId);
          const docRef = doc(db, 'students', docId);
          const photo = st.PhotoURL || st.PassportUrl || (st as any)?.photoUrl;
          if (photo) {
            try {
              safeStorage.setItem(`student_photo_${cleanId}`, photo);
            } catch {}
          }
          const recoveredPwd = recoverPassword(st, 'password');
          if (isHardened && recoveredPwd) {
            const list = studentPasswordGroups.get(recoveredPwd) || [];
            list.push(docId);
            studentPasswordGroups.set(recoveredPwd, list);
          }

          const studentPayload: Record<string, any> = {
            ...st,
            StudentID: rawId,
            FullName: String(st.FullName || rawId).trim(),
            Class: String(st.Class || 'Primary 1').trim(),
            ...(isHardened ? {} : { Password: recoveredPwd || 'password' }),
            PhotoURL: photo,
            PassportUrl: photo
          };
          batch.set(
            docRef,
            cleanFirestorePayload(
              isHardened ? stripClientCredentials(studentPayload as any) : studentPayload
            ),
            { merge: false }
          );
          stats.students++;
        }
        await batch.commit();
      }
    }

    // Sync restored staff & student passwords into Postgres credential hashes when hardened auth is active
    if (isHardened) {
      const credentialErrors: string[] = [];
      for (const [pwd, ids] of staffPasswordGroups.entries()) {
        for (let i = 0; i < ids.length; i += 200) {
          const rpcRes = await adminBatchSetPortalCredentialsRpc('staff', ids.slice(i, i + 200), pwd);
          if (rpcRes.supported && !rpcRes.ok) {
            credentialErrors.push(rpcRes.message || 'Staff password hash sync failed.');
            break;
          }
        }
      }
      for (const [pwd, ids] of studentPasswordGroups.entries()) {
        for (let i = 0; i < ids.length; i += 200) {
          const rpcRes = await adminBatchSetPortalCredentialsRpc('student', ids.slice(i, i + 200), pwd);
          if (rpcRes.supported && !rpcRes.ok) {
            credentialErrors.push(rpcRes.message || 'Student password hash sync failed.');
            break;
          }
        }
      }
      if (credentialErrors.length > 0) {
        return {
          success: false,
          message: `Data records were restored, but password hash sync could not complete: ${credentialErrors[0]} Sign out, sign back in as administrator, and run Restore again.`,
          stats
        };
      }
    }

    // E. Restore Scores (in chunks of 300)
    if (rawScores && rawScores.length > 0) {
      const CHUNK = 300;
      for (let i = 0; i < rawScores.length; i += CHUNK) {
        const chunk = rawScores.slice(i, i + CHUNK);
        const batch = writeBatch(db);
        for (const sc of chunk) {
          if (!sc?.StudentID || !sc?.Subject || !sc?.Term || !sc?.Session) continue;
          const docId = getScoreDocId(sc.StudentID, sc.Session, sc.Term, sc.Subject);
          const docRef = doc(db, 'scores', docId);
          batch.set(docRef, cleanFirestorePayload(sc), { merge: false });
          stats.scores++;
        }
        await batch.commit();
      }
    }

    // F. Restore Summaries (in chunks of 300)
    if (rawSummaries && rawSummaries.length > 0) {
      const CHUNK = 300;
      for (let i = 0; i < rawSummaries.length; i += CHUNK) {
        const chunk = rawSummaries.slice(i, i + CHUNK);
        const batch = writeBatch(db);
        for (const sum of chunk) {
          if (!sum?.StudentID || !sum?.Term || !sum?.Session) continue;
          const docId = getSummaryDocId(sum.StudentID, sum.Session, sum.Term);
          const docRef = doc(db, 'summaries', docId);
          batch.set(docRef, cleanFirestorePayload(sum), { merge: false });
          stats.summaries++;
        }
        await batch.commit();
      }
    }

    // G. Restore Custom Score Settings (scoring limits for CA1, CA2, Exam)
    if (rawScoreSettings && typeof rawScoreSettings === 'object' && Object.keys(rawScoreSettings).length > 0) {
      try {
        await setDoc(
          doc(db, 'settings', 'scoring_configs'),
          cleanFirestorePayload({ configs: rawScoreSettings, ...rawScoreSettings }),
          { merge: false }
        );
        for (const [key, config] of Object.entries(rawScoreSettings)) {
          const safeKey = key.replace(/[\/\s]/g, '_');
          await setDoc(
            doc(db, 'settings', `scoring_${safeKey}`),
            cleanFirestorePayload({
              ...config,
              key,
              safeKey,
              updatedAt: new Date().toISOString()
            }),
            { merge: false }
          );
          stats.scoreSettings++;
        }
        setAllCachedScoringConfigs(rawScoreSettings);
      } catch (err) {
        console.warn('Failed to restore score settings in database:', err);
      }
    }

    // H. Restore Custom Academic Grading Scales
    if (rawGradingScales && rawGradingScales.length > 0) {
      try {
        await setDoc(
          doc(db, 'settings', 'academic_grading'),
          cleanFirestorePayload({ scales: rawGradingScales, updatedAt: new Date().toISOString() }),
          { merge: false }
        );
        setActiveGradingScales(rawGradingScales);
      } catch (err) {
        console.warn('Failed to restore grading scales in database:', err);
      }
    }

    // I. Restore Published Records (in chunks of 300)
    if (rawPublished && rawPublished.length > 0) {
      const CHUNK = 300;
      for (let i = 0; i < rawPublished.length; i += CHUNK) {
        const chunk = rawPublished.slice(i, i + CHUNK);
        const batch = writeBatch(db);
        for (const pub of chunk) {
          if (!pub?.className || !pub?.term || !pub?.session) continue;
          const docId = getPublishDocId(pub.className, pub.session, pub.term);
          const docRef = doc(db, 'published', docId);
          batch.set(docRef, cleanFirestorePayload(pub), { merge: false });
          stats.published++;
        }
        await batch.commit();
      }
    }

    // J. Restore Attendance (in chunks of 300)
    if (rawAttendance && rawAttendance.length > 0) {
      const CHUNK = 300;
      for (let i = 0; i < rawAttendance.length; i += CHUNK) {
        const chunk = rawAttendance.slice(i, i + CHUNK);
        const batch = writeBatch(db);
        for (const att of chunk) {
          if (!att?.className || !att?.date) continue;
          const docId = att.id || `${att.className.replace(/[^a-zA-Z0-9]/g, '_')}_${att.date}`;
          const docRef = doc(db, 'attendance', docId);
          batch.set(docRef, cleanFirestorePayload(att), { merge: false });
          stats.attendance++;
        }
        await batch.commit();
      }
    }

    // J2. Restore Rollover History if present
    if (rawRolloverHistory && rawRolloverHistory.length > 0) {
      try {
        await setDoc(
          doc(db, 'settings', 'rollover_history'),
          cleanFirestorePayload({
            logs: rawRolloverHistory,
            lastRollover: rawRolloverHistory[0],
            updatedAt: new Date().toISOString()
          }),
          { merge: false }
        );
      } catch (err) {
        console.warn('Failed to restore rollover history:', err);
      }
    }

    // K. Restore Website CMS Config
    if (rawWebsiteConfig && typeof rawWebsiteConfig === 'object') {
      try {
        await saveWebsiteConfig(rawWebsiteConfig);
      } catch (err) {
        console.warn('Failed to restore website config in database:', err);
      }
    }

    // -------------------------------------------------------------------------
    // STEP 4: SYNCHRONIZE LOCAL SAFE STORAGE CACHE
    // -------------------------------------------------------------------------
    const finalSortedClasses = sortSchoolClasses(finalClasses);
    const finalSortedClassNames = finalSortedClasses.map((c) => c.name);
    const safeTeachersForCache = isHardened ? rawTeachers.map((t) => stripClientCredentials(t)) : rawTeachers;
    const safeStudentsForCache = isHardened ? rawStudents.map((s) => stripClientCredentials(s)) : rawStudents;
    const safeAdminForReturn = isHardened ? stripClientCredentials(adminAccount) : adminAccount;

    setCachedSchoolData({
      teachers: safeTeachersForCache,
      students: safeStudentsForCache,
      subjects: rawSubjects,
      scores: rawScores,
      summaries: rawSummaries,
      published: rawPublished,
      classes: finalSortedClasses,
      classNames: finalSortedClassNames,
      gradingScales: rawGradingScales.length > 0 ? rawGradingScales : [...DEFAULT_GENERAL_GRADING_SCALE],
      scoringConfigs: rawScoreSettings
    });

    inMemoryPublished = rawPublished;

    return {
      success: true,
      message: `Database completely restored! All previous data was removed and replaced with: ${stats.students} students, ${stats.scores} scores, ${stats.summaries} summaries, ${stats.teachers} staff & admin accounts, ${stats.subjects} subjects, ${stats.classes} classes, ${stats.published} published flags, and ${stats.attendance} attendance logs.`,
      stats,
      adminAccount: safeAdminForReturn
    };
  } catch (err: any) {
    console.error('Complete restore error:', err);
    return {
      success: false,
      message: `Database restore failed: ${err.message || 'Database write error'}`,
      stats: {}
    };
  }
}

/**
 * Delete a student from Firebase Firestore
 */
export async function deleteStudent(studentId: string): Promise<{ success: boolean; message: string }> {
  try {
    const studentDocId = getStudentDocId(studentId);
    await deleteDoc(doc(db, 'students', studentDocId));

    // Also delete any associated scores and summaries
    const scoresQuery = query(collection(db, 'scores'), where('StudentID', '==', studentId));
    const scoresSnap = await getDocs(scoresQuery);

    const batch = writeBatch(db);
    scoresSnap.forEach((d) => batch.delete(d.ref));

    const summariesQuery = query(collection(db, 'summaries'), where('StudentID', '==', studentId));
    const summariesSnap = await getDocs(summariesQuery);
    summariesSnap.forEach((d) => batch.delete(d.ref));

    await batch.commit();

    return {
      success: true,
      message: `Student ${studentId} and all associated records deleted from Firebase.`
    };
  } catch (err: any) {
    console.error('Failed to delete student from Firebase:', err);
    return {
      success: false,
      message: `Failed to delete student: ${err.message || 'Firebase error'}`
    };
  }
}

/**
 * Publish / Unpublish a class result in Real-Time to Firebase Firestore
 */
export async function setClassPublishStatus(
  className: string,
  term: TermType,
  session: string,
  isPublished: boolean,
  publishedBy: string = 'Staff',
  options?: {
    status?: 'draft' | 'pending_approval' | 'approved';
    teacherSubmitted?: boolean;
    teacherSubmittedBy?: string;
    adminApproved?: boolean;
    adminApprovedBy?: string;
  }
): Promise<{ success: boolean; isPublished: boolean; message: string; record?: PublishedRecord }> {
  const publishDocId = getPublishDocId(className, session, term);
  const docRef = doc(db, 'published', publishDocId);

  const status = options?.status || (isPublished ? 'approved' : 'draft');
  const now = new Date().toISOString();

  // Firestore-safe clean payload (strip all undefined fields so Firestore setDoc never rejects)
  const firestoreRecord: Record<string, any> = {
    classKey: `${className}_${term}_${session}`,
    className,
    term,
    session,
    isPublished: Boolean(isPublished),
    publishedBy,
    status,
    teacherSubmitted: options?.teacherSubmitted !== undefined ? Boolean(options.teacherSubmitted) : Boolean(isPublished),
    adminApproved: options?.adminApproved !== undefined ? Boolean(options.adminApproved) : Boolean(isPublished),
    updatedAt: now
  };

  if (isPublished) {
    firestoreRecord.publishedAt = now;
    firestoreRecord.teacherSubmittedAt = now;
    firestoreRecord.teacherSubmittedBy = options?.teacherSubmittedBy || publishedBy;
    firestoreRecord.adminApprovedAt = now;
    firestoreRecord.adminApprovedBy = options?.adminApprovedBy || publishedBy;
  } else {
    firestoreRecord.unpublishedAt = now;
    firestoreRecord.unpublishedBy = publishedBy;
  }

  if (options?.teacherSubmittedBy) {
    firestoreRecord.teacherSubmittedBy = options.teacherSubmittedBy;
  }
  if (options?.adminApprovedBy) {
    firestoreRecord.adminApprovedBy = options.adminApprovedBy;
  }

  const record: PublishedRecord = {
    classKey: `${className}_${term}_${session}`,
    className,
    term,
    session,
    isPublished: Boolean(isPublished),
    publishedAt: isPublished ? now : undefined,
    publishedBy,
    status,
    teacherSubmitted: options?.teacherSubmitted !== undefined ? options.teacherSubmitted : isPublished,
    teacherSubmittedAt: options?.teacherSubmitted ? now : (isPublished ? now : undefined),
    teacherSubmittedBy: options?.teacherSubmittedBy || publishedBy,
    adminApproved: options?.adminApproved !== undefined ? options.adminApproved : isPublished,
    adminApprovedAt: isPublished || options?.adminApproved ? now : undefined,
    adminApprovedBy: options?.adminApprovedBy || (isPublished ? publishedBy : undefined)
  };

  // Update in-memory state immediately
  const cleanTargetClass = normalizeClassIdentifier(className);
  const cleanTargetTerm = (term || '').trim().toLowerCase();
  const cleanTargetSession = (session || '').trim().toLowerCase().replace(/academic\s*session/g, '').replace(/session/g, '').trim();

  const filtered = inMemoryPublished.filter((r) => {
    const rClass = normalizeClassIdentifier(r.className);
    const rTerm = (r.term || '').trim().toLowerCase();
    const rSession = (r.session || '').trim().toLowerCase().replace(/academic\s*session/g, '').replace(/session/g, '').trim();

    const classMatches = rClass === cleanTargetClass || isMatchingClass(r.className, className);
    const termMatches = !rTerm || !cleanTargetTerm || rTerm === cleanTargetTerm;
    const sessionMatches = !rSession || !cleanTargetSession || rSession === cleanTargetSession;

    return !(classMatches && termMatches && sessionMatches);
  });
  filtered.push(record);
  inMemoryPublished = filtered;

  // Persist to local cache immediately so client state is synchronous
  try {
    const currentCache = getCachedSchoolData();
    if (currentCache) {
      setCachedSchoolData({
        ...currentCache,
        published: inMemoryPublished
      });
    }
  } catch (e) {
    console.warn('Failed to update cache in setClassPublishStatus:', e);
  }

  try {
    await setDoc(docRef, firestoreRecord, { merge: false });

    let message = '';
    if (isPublished) {
      message = `Results for ${className} (${term}, ${session}) are PUBLISHED & LIVE for students!`;
    } else {
      message = `Results for ${className} (${term}, ${session}) are UNPUBLISHED (Draft). You can now make score corrections.`;
    }

    return {
      success: true,
      isPublished,
      message,
      record
    };
  } catch (err: any) {
    console.error('Firebase publish error:', err);
    return {
      success: false,
      isPublished: !isPublished,
      message: `Failed to save status to Firebase: ${err.message || 'Firestore error'}`,
      record
    };
  }
}

/**
 * Helper: Update local school cache optimistically for batch subject scores
 */
function updateLocalCacheForBatchScores(
  session: string,
  term: TermType,
  scores: Array<{
    studentId: string;
    subject: string;
    ca1: number | null;
    ca2: number | null;
    exam: number | null;
    total: number | null;
  }>
) {
  try {
    const currentCache = getCachedSchoolData();
    if (!currentCache) return;

    const existingScores = currentCache.scores || [];
    const scoreMap = new Map<string, SubjectScore>();
    existingScores.forEach((s) => {
      const k = `${s.StudentID}_${s.Session}_${s.Term}_${s.Subject}`.toLowerCase();
      scoreMap.set(k, s);
    });

    for (const item of scores) {
      const subj = String(item.subject || '').trim();
      const studentId = String(item.studentId || '').trim();
      if (!subj || !studentId) continue;

      const k = `${studentId}_${session}_${term}_${subj}`.toLowerCase();
      const prev = scoreMap.get(k);

      const ca1 = toNullableFiniteNumber(item.ca1);
      const ca2 = toNullableFiniteNumber(item.ca2);
      const exam = toNullableFiniteNumber(item.exam);

      if (ca1 === null && ca2 === null && exam === null && !prev) {
        continue;
      }

      let total = toNullableFiniteNumber(item.total);
      if (total === null && (ca1 !== null || ca2 !== null || exam !== null)) {
        total = (ca1 || 0) + (ca2 || 0) + (exam || 0);
      }

      scoreMap.set(k, {
        StudentID: studentId,
        Session: session,
        Term: term,
        Subject: subj,
        CA1: ca1,
        CA2: ca2,
        Exam: exam,
        Total: total,
        UpdatedAt: new Date().toISOString()
      });
    }

    setCachedSchoolData({
      ...currentCache,
      scores: Array.from(scoreMap.values())
    });
  } catch (cacheErr) {
    console.warn('Failed to sync cache in updateLocalCacheForBatchScores:', cacheErr);
  }
}

/**
 * Save batch subject scores directly to Firebase Firestore
 * Includes field-level merging to prevent concurrent device overwrites
 * and IndexedDB offline queue fallback.
 */
export async function saveBatchSubjectScores(
  payload: {
    session: string;
    term: TermType;
    scores: Array<{
      studentId: string;
      subject: string;
      ca1: number | null;
      ca2: number | null;
      exam: number | null;
      total: number | null;
      explicitlyCleared?: boolean;
      clearCA1?: boolean;
      clearCA2?: boolean;
      clearExam?: boolean;
    }>;
  },
  options?: { fromOfflineQueue?: boolean }
): Promise<{ success: boolean; message: string; queuedOffline?: boolean }> {
  // Capture baseline cached scores BEFORE updating cache so we know which fields were already null
  const priorCache = getCachedSchoolData();
  const priorScoreMap = new Map<string, SubjectScore>();
  (priorCache?.scores || []).forEach((s) => {
    const k = `${s.StudentID}_${s.Session}_${s.Term}_${s.Subject}`.toLowerCase();
    priorScoreMap.set(k, s);
  });

  const annotatedScores = payload.scores.map((item) => {
    const subj = String(item.subject || '').trim();
    const studentId = String(item.studentId || '').trim();
    const lookupKey = `${studentId}_${payload.session}_${payload.term}_${subj}`.toLowerCase();
    const priorLocal = priorScoreMap.get(lookupKey);

    const incomingCA1 = toNullableFiniteNumber(item.ca1);
    const incomingCA2 = toNullableFiniteNumber(item.ca2);
    const incomingExam = toNullableFiniteNumber(item.exam);

    return {
      ...item,
      ca1: incomingCA1,
      ca2: incomingCA2,
      exam: incomingExam,
      clearCA1: Boolean(
        item.clearCA1 ||
          item.explicitlyCleared ||
          (!options?.fromOfflineQueue &&
            incomingCA1 === null &&
            priorLocal?.CA1 !== null &&
            priorLocal?.CA1 !== undefined)
      ),
      clearCA2: Boolean(
        item.clearCA2 ||
          item.explicitlyCleared ||
          (!options?.fromOfflineQueue &&
            incomingCA2 === null &&
            priorLocal?.CA2 !== null &&
            priorLocal?.CA2 !== undefined)
      ),
      clearExam: Boolean(
        item.clearExam ||
          item.explicitlyCleared ||
          (!options?.fromOfflineQueue &&
            incomingExam === null &&
            priorLocal?.Exam !== null &&
            priorLocal?.Exam !== undefined)
      )
    };
  });

  const enrichedPayload = {
    ...payload,
    scores: annotatedScores
  };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    updateLocalCacheForBatchScores(payload.session, payload.term, annotatedScores);
    if (!options?.fromOfflineQueue) {
      const subjectsSummary = Array.from(new Set(annotatedScores.map((s) => s.subject))).join(', ');
      const dedupeKey = `SAVE_BATCH_SCORES__${payload.session}__${payload.term}`;
      await enqueueOfflineOperation(
        'SAVE_BATCH_SCORES',
        enrichedPayload,
        `Batch scores (${subjectsSummary}) for ${payload.term}, ${payload.session}`,
        dedupeKey
      );
    }
    return {
      success: true,
      queuedOffline: true,
      message: 'Offline mode: Batch scores saved to local device queue and will auto-sync when internet returns!'
    };
  }

  try {
    // Pre-read existing score docs for the target term & session with timeout guard
    const serverScoreMap = new Map<string, SubjectScore>();
    const serverScoresByStudent = new Map<string, SubjectScore[]>();
    try {
      const baseQuery = query(
        collection(db, 'scores'),
        where('Session', '==', payload.session),
        where('Term', '==', payload.term)
      );

      const qSnap = await Promise.race([
        getDocs(baseQuery),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Batch pre-read timeout')), 6000)
        )
      ]);
      const normalizeBatchId = (id: string) =>
        String(id || '')
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '');

      qSnap.forEach((d) => {
        const data = d.data() as SubjectScore;
        const k = `${data.StudentID}_${data.Session}_${data.Term}_${data.Subject}`.toLowerCase();
        serverScoreMap.set(k, data);
        const stKey = normalizeBatchId(data.StudentID);
        if (stKey) {
          const list = serverScoresByStudent.get(stKey) || [];
          list.push(data);
          serverScoresByStudent.set(stKey, list);
        }
      });
    } catch (preReadError) {
      throw new Error(
        `Cannot safely save scores because existing scores could not be loaded: ${
          preReadError instanceof Error ? preReadError.message : 'database read failed'
        }`
      );
    }

    const batch = writeBatch(db);
    const mergedScoresForCache: Array<{
      studentId: string;
      subject: string;
      ca1: number | null;
      ca2: number | null;
      exam: number | null;
      total: number | null;
    }> = [];

    for (const item of annotatedScores) {
      const subj = String(item.subject || '').trim();
      const studentId = String(item.studentId || '').trim();
      if (!subj || !studentId) continue;

      const lookupKey = `${studentId}_${payload.session}_${payload.term}_${subj}`.toLowerCase();
      const normalizedStudentKey = studentId.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
      const studentServerScores = serverScoresByStudent.get(normalizedStudentKey) || [];
      const serverExisting =
        serverScoreMap.get(lookupKey) ||
        findScoreForSubject(studentServerScores, subj);

      const incomingCA1 = item.ca1;
      const incomingCA2 = item.ca2;
      const incomingExam = item.exam;

      const mergedCA1 =
        incomingCA1 !== null
          ? incomingCA1
          : item.clearCA1
          ? null
          : (serverExisting?.CA1 ?? null);
      const mergedCA2 =
        incomingCA2 !== null
          ? incomingCA2
          : item.clearCA2
          ? null
          : (serverExisting?.CA2 ?? null);
      const mergedExam =
        incomingExam !== null
          ? incomingExam
          : item.clearExam
          ? null
          : (serverExisting?.Exam ?? null);

      if (
        mergedCA1 === null &&
        mergedCA2 === null &&
        mergedExam === null &&
        !serverExisting &&
        !item.explicitlyCleared &&
        !item.clearCA1 &&
        !item.clearCA2 &&
        !item.clearExam
      ) {
        continue;
      }

      const mergedTotal =
        mergedCA1 !== null || mergedCA2 !== null || mergedExam !== null
          ? (mergedCA1 || 0) + (mergedCA2 || 0) + (mergedExam || 0)
          : null;

      mergedScoresForCache.push({
        studentId,
        subject: subj,
        ca1: mergedCA1,
        ca2: mergedCA2,
        exam: mergedExam,
        total: mergedTotal
      });

      const scoreDocId = getScoreDocId(studentId, payload.session, payload.term, subj);
      const scoreRef = doc(db, 'scores', scoreDocId);

      batch.set(
        scoreRef,
        {
          StudentID: studentId,
          Session: payload.session,
          Term: payload.term,
          Subject: subj,
          CA1: mergedCA1,
          CA2: mergedCA2,
          Exam: mergedExam,
          Total: mergedTotal,
          UpdatedAt: new Date().toISOString()
        },
        { merge: true }
      );
    }

    await Promise.race([
      batch.commit(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Batch network write timed out')), 12000)
      )
    ]);

    updateLocalCacheForBatchScores(
      payload.session,
      payload.term,
      mergedScoresForCache.length > 0 ? mergedScoresForCache : annotatedScores
    );

    return {
      success: true,
      message: 'Scores merged and updated in Firebase Firestore in real time.'
    };
  } catch (err: any) {
    console.warn('Batch score save interrupted, queueing to IndexedDB offline queue:', err);
    updateLocalCacheForBatchScores(payload.session, payload.term, annotatedScores);

    if (!options?.fromOfflineQueue) {
      const subjectsSummary = Array.from(new Set(annotatedScores.map((s) => s.subject))).join(', ');
      const dedupeKey = `SAVE_BATCH_SCORES__${payload.session}__${payload.term}`;
      await enqueueOfflineOperation(
        'SAVE_BATCH_SCORES',
        enrichedPayload,
        `Batch scores (${subjectsSummary}) for ${payload.term}, ${payload.session}`,
        dedupeKey
      );
      return {
        success: true,
        queuedOffline: true,
        message: 'Network unstable: Batch scores saved to local Offline Queue and will auto-sync when connection returns!'
      };
    }

    return {
      success: false,
      message: `Failed to save scores: ${err.message || 'Database write error'}`
    };
  }
}

function getSubjectDocId(level: string, subjectName: string, className?: string): string {
  const cleanLevel = level.trim();
  const cleanClass = className && className.trim() ? className.trim() : '';
  const cleanSub = subjectName.trim().replace(/[^a-zA-Z0-9]/g, '_');
  return `${cleanLevel}_${cleanClass ? cleanClass + '_' : ''}${cleanSub}`;
}

/**
 * If a tier has not yet been persisted in the `subjects` collection (so the app was
 * showing INITIAL_DEFAULT_SUBJECTS), persist its defaults before mutating that tier so
 * adding/renaming/deleting a single tier subject does not drop the remaining defaults.
 */
async function materializeTierDefaultsIfUnseeded(
  targetLevel: string,
  excludeSubjectNameLower?: string
): Promise<SubjectRule[]> {
  const cleanLevel = targetLevel.trim();
  if (!cleanLevel) return [];

  const subjectsSnap = await getDocs(collection(db, 'subjects'));
  let hasTierDocsForLevel = false;
  subjectsSnap.forEach((d) => {
    const data = d.data() as SubjectRule;
    const hasClass = Boolean(data.Class && String(data.Class).trim());
    if (!hasClass && isSameNormalizedTierLevel(data.Level, cleanLevel)) {
      hasTierDocsForLevel = true;
    }
  });

  if (hasTierDocsForLevel) return [];

  const tierDefaults = INITIAL_DEFAULT_SUBJECTS.filter(
    (s) =>
      s.Level.trim().toLowerCase() === cleanLevel.toLowerCase() &&
      (!excludeSubjectNameLower || s.SubjectName.trim().toLowerCase() !== excludeSubjectNameLower)
  );

  if (tierDefaults.length === 0) return [];

  const batch = writeBatch(db);
  const materialized: SubjectRule[] = [];
  for (const def of tierDefaults) {
    const defId = getSubjectDocId(def.Level, def.SubjectName);
    const rule: SubjectRule = {
      id: defId,
      SubjectName: def.SubjectName,
      Level: def.Level,
      ...(typeof def.isCore === 'boolean' ? { isCore: def.isCore } : {})
    };
    batch.set(doc(db, 'subjects', defId), rule, { merge: true });
    materialized.push(rule);
  }
  await batch.commit();

  // Sync local cache with materialized rules
  try {
    const currentCache = getCachedSchoolData();
    if (currentCache) {
      const existing = currentCache.subjects ? [...currentCache.subjects] : [];
      const existingIds = new Set(existing.map((s) => s.id).filter(Boolean));
      const merged = [...existing];
      for (const m of materialized) {
        if (!existingIds.has(m.id)) {
          merged.push(m);
        }
      }
      setCachedSchoolData({ ...currentCache, subjects: merged });
    }
  } catch (cacheErr) {
    console.warn('Failed to sync cache for materialized tier defaults:', cacheErr);
  }

  return materialized;
}

/**
 * Add a new subject to Firebase Firestore
 */
export async function addSubject(subject: {
  SubjectName: string;
  Level: string;
  Class?: string;
  isCore?: boolean;
  isExcluded?: boolean;
}): Promise<{ success: boolean; message: string; subject?: SubjectRule }> {
  try {
    const cleanName = subject.SubjectName.trim();
    const cleanLevel = subject.Level.trim();
    const cleanClass = subject.Class && subject.Class.trim() ? subject.Class.trim() : undefined;

    if (!cleanName) {
      return { success: false, message: 'Subject name is required.' };
    }

    // Ensure unseeded tier defaults aren't lost when adding a tier-wide subject
    if (!cleanClass) {
      await materializeTierDefaultsIfUnseeded(cleanLevel);
    }

    const docId = getSubjectDocId(cleanLevel, cleanName, cleanClass);
    const docRef = doc(db, 'subjects', docId);

    // Build payload without undefined properties (Firestore setDoc rejects objects with undefined values)
    const firestoreData: Record<string, any> = {
      id: docId,
      SubjectName: cleanName,
      Level: cleanLevel
    };

    if (cleanClass) {
      firestoreData.Class = cleanClass;
    }
    if (typeof subject.isCore === 'boolean') {
      firestoreData.isCore = subject.isCore;
    }
    if (typeof subject.isExcluded === 'boolean') {
      firestoreData.isExcluded = subject.isExcluded;
    }

    await setDoc(docRef, firestoreData, { merge: true });

    const newRule: SubjectRule = {
      id: docId,
      SubjectName: cleanName,
      Level: cleanLevel,
      ...(cleanClass ? { Class: cleanClass } : {}),
      ...(typeof subject.isCore === 'boolean' ? { isCore: subject.isCore } : {}),
      ...(typeof subject.isExcluded === 'boolean' ? { isExcluded: subject.isExcluded } : {})
    };

    // Update in-memory cache if available
    try {
      const currentCache = getCachedSchoolData();
      if (currentCache) {
        const updatedSubjects = currentCache.subjects ? [...currentCache.subjects] : [];
        const existingIdx = updatedSubjects.findIndex((s) => s.id === docId);
        if (existingIdx >= 0) {
          updatedSubjects[existingIdx] = newRule;
        } else {
          updatedSubjects.push(newRule);
        }
        setCachedSchoolData({
          ...currentCache,
          subjects: updatedSubjects
        });
      }
    } catch (cacheErr) {
      console.warn('Failed to sync cache for added subject:', cacheErr);
    }

    return {
      success: true,
      message: `Subject "${cleanName}" added successfully to Firebase!`,
      subject: newRule
    };
  } catch (err: any) {
    console.error('Failed to add subject to Firebase:', err);
    return {
      success: false,
      message: `Failed to add subject: ${err.message || 'Database error'}`
    };
  }
}

/**
 * Delete a subject from Firebase Firestore.
 * Deletes directly by document `id` when provided; otherwise uses strict scoping
 * (class-specific deletions never match tier-wide rules and vice versa).
 */
export async function deleteSubject(
  subjectName: string,
  level?: string,
  className?: string,
  docId?: string
): Promise<{ success: boolean; message: string }> {
  try {
    const cleanName = String(subjectName || '').trim().toLowerCase();
    const cleanLevel = level ? level.trim().toLowerCase() : '';
    const cleanClass = className && className.trim() ? className.trim() : '';
    const cleanDocId = docId && docId.trim() ? docId.trim() : '';

    // 1. Direct deletion by document ID when provided and present
    if (cleanDocId) {
      const targetRef = doc(db, 'subjects', cleanDocId);
      const targetSnap = await getDoc(targetRef);
      if (targetSnap && targetSnap.exists()) {
        await deleteDoc(targetRef);

        try {
          const currentCache = getCachedSchoolData();
          if (currentCache && currentCache.subjects) {
            setCachedSchoolData({
              ...currentCache,
              subjects: currentCache.subjects.filter((s) => s.id !== cleanDocId)
            });
          }
        } catch (cacheErr) {
          console.warn('Failed to sync cache for deleted subject id:', cacheErr);
        }

        return {
          success: true,
          message: `Subject "${subjectName}" removed successfully from Firebase.`
        };
      }
    }

    // 2. If deleting a tier-level default before any tier rules were persisted,
    // materialize the remaining tier defaults so the deletion persists cleanly.
    if (!cleanClass && level) {
      const materialized = await materializeTierDefaultsIfUnseeded(level, cleanName);
      if (materialized.length > 0) {
        try {
          const currentCache = getCachedSchoolData();
          if (currentCache && currentCache.subjects) {
            setCachedSchoolData({
              ...currentCache,
              subjects: currentCache.subjects.filter((s) => {
                const nameMatch = String(s.SubjectName || '').trim().toLowerCase() === cleanName;
                const hasRuleClass = Boolean(s.Class && String(s.Class).trim());
                const levelMatch = String(s.Level || '').trim().toLowerCase() === cleanLevel;
                return !(nameMatch && !hasRuleClass && levelMatch);
              })
            });
          }
        } catch (cacheErr) {
          console.warn('Failed to sync cache after materializing tier deletion:', cacheErr);
        }

        return {
          success: true,
          message: `Subject "${subjectName}" removed from ${level} curriculum.`
        };
      }
    }

    // 3. Strict field-match fallback
    const subjectsSnap = await getDocs(collection(db, 'subjects'));
    const batch = writeBatch(db);
    const deletedIds = new Set<string>();
    let count = 0;

    subjectsSnap.forEach((d) => {
      const data = d.data() as SubjectRule;
      const nameMatch = String(data.SubjectName || '').trim().toLowerCase() === cleanName;
      if (!nameMatch) return;

      const hasRuleClass = Boolean(data.Class && String(data.Class).trim());

      if (cleanClass) {
        // Class-specific target: ONLY delete rules explicitly scoped to this class
        if (!hasRuleClass) return;
        const classMatch = isMatchingClass(data.Class!, cleanClass);
        const levelMatch = !cleanLevel || String(data.Level || '').trim().toLowerCase() === cleanLevel;
        if (classMatch && levelMatch) {
          batch.delete(d.ref);
          deletedIds.add(d.id);
          count++;
        }
      } else {
        // Tier-level target: ONLY delete tier-wide rules (!Class) matching the target level
        if (hasRuleClass) return;
        const levelMatch = !cleanLevel || String(data.Level || '').trim().toLowerCase() === cleanLevel;
        if (levelMatch) {
          batch.delete(d.ref);
          deletedIds.add(d.id);
          count++;
        }
      }
    });

    if (count > 0) {
      await batch.commit();
    }

    // Sync cache using exact deleted IDs + strict predicate
    try {
      const currentCache = getCachedSchoolData();
      if (currentCache && currentCache.subjects) {
        setCachedSchoolData({
          ...currentCache,
          subjects: currentCache.subjects.filter((s) => {
            if (s.id && deletedIds.has(s.id)) return false;
            if (cleanDocId && s.id === cleanDocId) return false;
            const nameMatch = String(s.SubjectName || '').trim().toLowerCase() === cleanName;
            if (!nameMatch) return true;
            const hasRuleClass = Boolean(s.Class && String(s.Class).trim());
            if (cleanClass) {
              if (!hasRuleClass) return true;
              const classMatch = isMatchingClass(s.Class!, cleanClass);
              const levelMatch = !cleanLevel || String(s.Level || '').trim().toLowerCase() === cleanLevel;
              return !(classMatch && levelMatch);
            } else {
              if (hasRuleClass) return true;
              const levelMatch = !cleanLevel || String(s.Level || '').trim().toLowerCase() === cleanLevel;
              return !levelMatch;
            }
          })
        });
      }
    } catch (cacheErr) {
      console.warn('Failed to sync cache for deleted subject:', cacheErr);
    }

    return {
      success: true,
      message:
        count > 0
          ? `Subject "${subjectName}" removed successfully from Firebase (${count} record${count > 1 ? 's' : ''} deleted).`
          : `Subject "${subjectName}" was already absent from Firebase.`
    };
  } catch (err: any) {
    console.error('Failed to remove subject from Firebase:', err);
    return {
      success: false,
      message: `Failed to remove subject: ${err.message || 'Database error'}`
    };
  }
}

/**
 * Rename/update an existing SubjectRule and optionally migrate matching SubjectScore records
 * scoped strictly to the rule's target class or education tier.
 */
export async function renameSubject(params: {
  id?: string;
  oldSubjectName: string;
  newSubjectName: string;
  level: string;
  className?: string;
  isCore?: boolean;
  isExcluded?: boolean;
  migrateScores?: boolean;
}): Promise<{
  success: boolean;
  message: string;
  subject?: SubjectRule;
  migratedScoresCount?: number;
}> {
  try {
    const oldName = String(params.oldSubjectName || '').trim();
    const newName = String(params.newSubjectName || '').trim();
    const cleanLevel = String(params.level || '').trim();
    const cleanClass = params.className && params.className.trim() ? params.className.trim() : undefined;

    if (!oldName || !newName || !cleanLevel) {
      return { success: false, message: 'Original name, new name, and education level are required.' };
    }

    const nameChanged = oldName.toLowerCase() !== newName.toLowerCase();

    // Ensure unseeded tier defaults aren't lost when renaming a tier-wide default subject
    if (!cleanClass) {
      await materializeTierDefaultsIfUnseeded(cleanLevel);
    }

    const subjectsSnap = await getDocs(collection(db, 'subjects'));

    // Check for duplicate in target scope if renaming
    if (nameChanged) {
      let duplicateFound = false;
      subjectsSnap.forEach((d) => {
        const data = d.data() as SubjectRule;
        const sameName = String(data.SubjectName || '').trim().toLowerCase() === newName.toLowerCase();
        if (!sameName) return;
        const hasRuleClass = Boolean(data.Class && String(data.Class).trim());
        if (cleanClass) {
          if (hasRuleClass && isMatchingClass(data.Class!, cleanClass)) {
            duplicateFound = true;
          }
        } else {
          if (!hasRuleClass && String(data.Level || '').trim().toLowerCase() === cleanLevel.toLowerCase()) {
            duplicateFound = true;
          }
        }
      });

      if (duplicateFound) {
        return {
          success: false,
          message: `Subject "${newName}" already exists in ${cleanClass || cleanLevel}.`
        };
      }
    }

    const newDocId = getSubjectDocId(cleanLevel, newName, cleanClass);
    const oldDocIdsToDelete = new Set<string>();

    if (params.id && params.id.trim() && params.id.trim() !== newDocId) {
      const snap = await getDoc(doc(db, 'subjects', params.id.trim()));
      if (snap && snap.exists()) {
        oldDocIdsToDelete.add(params.id.trim());
      }
    }

    subjectsSnap.forEach((d) => {
      if (d.id === newDocId) return;
      const data = d.data() as SubjectRule;
      const matchesOldName = String(data.SubjectName || '').trim().toLowerCase() === oldName.toLowerCase();
      if (!matchesOldName) return;
      const hasRuleClass = Boolean(data.Class && String(data.Class).trim());
      if (cleanClass) {
        if (hasRuleClass && isMatchingClass(data.Class!, cleanClass) && String(data.Level || '').trim().toLowerCase() === cleanLevel.toLowerCase()) {
          oldDocIdsToDelete.add(d.id);
        }
      } else {
        if (!hasRuleClass && String(data.Level || '').trim().toLowerCase() === cleanLevel.toLowerCase()) {
          oldDocIdsToDelete.add(d.id);
        }
      }
    });

    const newRule: SubjectRule = {
      id: newDocId,
      SubjectName: newName,
      Level: cleanLevel,
      ...(cleanClass ? { Class: cleanClass } : {}),
      ...(typeof params.isCore === 'boolean' ? { isCore: params.isCore } : {}),
      ...(typeof params.isExcluded === 'boolean' ? { isExcluded: params.isExcluded } : {}),
      ...(typeof (params as any).minSubjectsForRanking === 'number'
        ? { minSubjectsForRanking: (params as any).minSubjectsForRanking }
        : {})
    };

    const batch = writeBatch(db);
    oldDocIdsToDelete.forEach((idToDel) => {
      batch.delete(doc(db, 'subjects', idToDel));
    });
    batch.set(doc(db, 'subjects', newDocId), newRule, { merge: false });
    await batch.commit();

    // Optionally migrate matching scores scoped to target class or tier
    let migratedScoresCount = 0;
    const updatedScoreEntries: Array<{ oldKey: string; updatedScore: SubjectScore }> = [];

    const normStudentIdKey = (id?: string | null) =>
      String(id || '').trim().toLowerCase().replace(/[\s._\/-]/g, '');
    const normSubjKey = (subj?: string | null) =>
      String(subj || '')
        .toLowerCase()
        .replace(/&/g, ' and ')
        .replace(/[._,/\\-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    if (params.migrateScores && nameChanged) {
      const [studentsSnap, scoresSnap] = await Promise.all([
        getDocs(collection(db, 'students')),
        getDocs(collection(db, 'scores'))
      ]);

      const eligibleStudentIds = new Set<string>();
      studentsSnap.forEach((d) => {
        const st = d.data() as Student;
        const sidKey = normStudentIdKey(st.StudentID);
        const stClass = String(st.Class || '').trim();
        if (!sidKey || !stClass) return;
        if (cleanClass) {
          if (isMatchingClass(stClass, cleanClass)) {
            eligibleStudentIds.add(sidKey);
          }
        } else {
          if (determineClassLevel(stClass).toLowerCase() === cleanLevel.toLowerCase()) {
            eligibleStudentIds.add(sidKey);
          }
        }
      });

      const scoreOps: Array<{
        deleteRef?: any;
        setRef: any;
        payload: SubjectScore;
        oldKey: string;
      }> = [];

      const now = new Date().toISOString();
      const targetOldNorm = normSubjKey(oldName);
      scoresSnap.forEach((d) => {
        const sc = d.data() as SubjectScore;
        if (!sc) return;
        const scSubj = String(sc.Subject || '').trim();
        const scSidKey = normStudentIdKey(sc.StudentID);
        if (scSubj.toLowerCase() !== oldName.toLowerCase() && normSubjKey(scSubj) !== targetOldNorm) {
          return;
        }
        if (eligibleStudentIds.size > 0 && !eligibleStudentIds.has(scSidKey)) return;

        const targetScoreId = getScoreDocId(sc.StudentID, sc.Session, sc.Term, newName);
        const migratedScore: SubjectScore = {
          ...sc,
          Subject: newName,
          UpdatedAt: now
        };
        scoreOps.push({
          deleteRef: d.id !== targetScoreId ? d.ref : undefined,
          setRef: doc(db, 'scores', targetScoreId),
          payload: migratedScore,
          oldKey: `${sc.StudentID}_${sc.Session}_${sc.Term}_${scSubj}`.toLowerCase()
        });
      });

      const CHUNK = 200;
      for (let i = 0; i < scoreOps.length; i += CHUNK) {
        const chunk = scoreOps.slice(i, i + CHUNK);
        const scoreBatch = writeBatch(db);
        for (const op of chunk) {
          if (op.deleteRef) scoreBatch.delete(op.deleteRef);
          scoreBatch.set(op.setRef, op.payload, { merge: true });
          updatedScoreEntries.push({ oldKey: op.oldKey, updatedScore: op.payload });
          migratedScoresCount++;
        }
        await scoreBatch.commit();
      }
    }

    // Sync local cache
    try {
      const currentCache = getCachedSchoolData();
      if (currentCache) {
        let nextSubjects = currentCache.subjects ? [...currentCache.subjects] : [];
        nextSubjects = nextSubjects.filter((s) => {
          if (s.id && oldDocIdsToDelete.has(s.id)) return false;
          if (s.id === newDocId) return false;
          const matchesOld = String(s.SubjectName || '').trim().toLowerCase() === oldName.toLowerCase();
          if (!matchesOld) return true;
          const hasRuleClass = Boolean(s.Class && String(s.Class).trim());
          if (cleanClass) {
            return !(hasRuleClass && isMatchingClass(s.Class!, cleanClass) && String(s.Level || '').trim().toLowerCase() === cleanLevel.toLowerCase());
          }
          return !(!hasRuleClass && String(s.Level || '').trim().toLowerCase() === cleanLevel.toLowerCase());
        });
        nextSubjects.push(newRule);

        let nextScores = currentCache.scores ? [...currentCache.scores] : [];
        if (updatedScoreEntries.length > 0) {
          const replacedMap = new Map(updatedScoreEntries.map((u) => [u.oldKey, u.updatedScore]));
          nextScores = nextScores.map((sc) => {
            const k = `${sc.StudentID}_${sc.Session}_${sc.Term}_${String(sc.Subject || '').trim()}`.toLowerCase();
            return replacedMap.get(k) || sc;
          });
        }

        setCachedSchoolData({
          ...currentCache,
          subjects: nextSubjects,
          scores: nextScores
        });
      }
    } catch (cacheErr) {
      console.warn('Failed to sync cache for renamed subject:', cacheErr);
    }

    const migrationMsg =
      migratedScoresCount > 0 ? ` (${migratedScoresCount} student score record${migratedScoresCount > 1 ? 's' : ''} migrated)` : '';

    return {
      success: true,
      message: nameChanged
        ? `Subject renamed from "${oldName}" to "${newName}"${migrationMsg}.`
        : `Subject "${newName}" updated successfully.`,
      subject: newRule,
      migratedScoresCount
    };
  } catch (err: any) {
    console.error('Failed to rename subject in Firebase:', err);
    return {
      success: false,
      message: `Failed to rename subject: ${err.message || 'Database error'}`
    };
  }
}

/**
 * Exports standard Junior Secondary subjects into the `JuniorSecondary` tier,
 * removes any Senior-Secondary-only rules accidentally attached to JSS 1-3 or `JuniorSecondary`,
 * migrates any legacy `Level: 'Secondary'` rules to `SeniorSecondary`,
 * and maps JSS 1, JSS 2, JSS 3 class records to `Junior Secondary`.
 */
export async function exportJuniorSecondaryCurriculum(): Promise<{
  success: boolean;
  message: string;
  exportedCount: number;
  cleanedCount: number;
}> {
  try {
    const [subjectsSnap, classesSnap] = await Promise.all([
      getDocs(collection(db, 'subjects')),
      getDocs(collection(db, 'classes'))
    ]);

    const jssSet = new Set(DEFAULT_JSS_SUBJECTS.map((s) => s.trim().toLowerCase()));
    const ssOnlySet = new Set(
      DEFAULT_SS_SUBJECTS
        .map((s) => s.trim().toLowerCase())
        .filter((s) => !jssSet.has(s))
    );

    const batch = writeBatch(db);
    let exportedCount = 0;
    let cleanedCount = 0;

    const existingJssTierNames = new Set<string>();
    const existingSsTierNames = new Set<string>();

    subjectsSnap.forEach((d) => {
      const data = d.data() as SubjectRule;
      const subjName = String(data.SubjectName || '').trim();
      const subjLower = subjName.toLowerCase();
      const lvlClean = String(data.Level || '').trim().toLowerCase().replace(/[\s._-]/g, '');
      const cls = String(data.Class || '').trim();
      const isJssClass = cls ? determineClassLevel(cls) === 'JuniorSecondary' : false;
      const isJssLevel = lvlClean === 'juniorsecondary' || lvlClean === 'jss' || lvlClean === 'junior';

      if (lvlClean === 'seniorsecondary' && !cls && subjLower) {
        existingSsTierNames.add(subjLower);
      }

      // Migrate legacy 'Secondary' tier rules to 'SeniorSecondary' so they never collide with JSS
      if (!cls && lvlClean === 'secondary' && subjName) {
        batch.delete(d.ref);
        if (!existingSsTierNames.has(subjLower)) {
          const ssDocId = getSubjectDocId('SeniorSecondary', subjName);
          batch.set(
            doc(db, 'subjects', ssDocId),
            {
              id: ssDocId,
              SubjectName: subjName,
              Level: 'SeniorSecondary',
              ...(typeof data.isCore === 'boolean'
                ? { isCore: data.isCore }
                : { isCore: DEFAULT_SS_CORE_SUBJECTS.includes(subjName) })
            },
            { merge: true }
          );
          existingSsTierNames.add(subjLower);
        }
        cleanedCount++;
        return;
      }

      // Remove SS-only subjects accidentally saved on JuniorSecondary or JSS 1/2/3
      if ((isJssClass || isJssLevel) && ssOnlySet.has(subjLower)) {
        batch.delete(d.ref);
        cleanedCount++;
        return;
      }

      // Fix JSS class-specific rules whose Level was mistakenly saved as SeniorSecondary
      if (isJssClass && !isJssLevel) {
        batch.set(
          d.ref,
          {
            ...data,
            id: d.id,
            Level: 'JuniorSecondary',
            Class: cls
          },
          { merge: true }
        );
        cleanedCount++;
        return;
      }

      if (isJssLevel && !cls && subjLower) {
        existingJssTierNames.add(subjLower);
      }
    });

    // Export all standard Junior Secondary subjects into Level: 'JuniorSecondary'
    for (const subjName of DEFAULT_JSS_SUBJECTS) {
      if (!existingJssTierNames.has(subjName.trim().toLowerCase())) {
        const docId = getSubjectDocId('JuniorSecondary', subjName);
        batch.set(
          doc(db, 'subjects', docId),
          {
            id: docId,
            SubjectName: subjName,
            Level: 'JuniorSecondary',
            isCore: true
          },
          { merge: true }
        );
        exportedCount++;
      }
    }

    // Ensure JSS 1, JSS 2, JSS 3 class records are mapped to 'Junior Secondary'
    classesSnap.forEach((d) => {
      const cData = d.data() as ClassRecord;
      const cName = String(cData?.name || '').trim();
      if (cName && determineClassLevel(cName) === 'JuniorSecondary' && cData.category !== 'Junior Secondary') {
        batch.set(
          d.ref,
          {
            ...cData,
            category: 'Junior Secondary',
            updatedAt: new Date().toISOString()
          },
          { merge: true }
        );
      }
    });

    await batch.commit();

    return {
      success: true,
      message: `Junior Secondary curriculum synced (${exportedCount} JSS subject${exportedCount === 1 ? '' : 's'} exported, ${cleanedCount} misassigned rule${cleanedCount === 1 ? '' : 's'} cleaned). JSS 1–3 now use Junior Secondary subjects.`,
      exportedCount,
      cleanedCount
    };
  } catch (err: any) {
    console.error('Failed to export Junior Secondary curriculum:', err);
    return {
      success: false,
      message: `Failed to sync Junior Secondary curriculum: ${err.message || 'Database error'}`,
      exportedCount: 0,
      cleanedCount: 0
    };
  }
}

/**
 * Update teacher credentials (username, password, full name, class assigned) in Firebase
 */
export async function updateTeacherCredentials(
  currentUsername: string,
  updates: {
    Username?: string;
    Password?: string;
    CurrentPassword?: string;
    FullName?: string;
    ClassAssigned?: string;
    Role?: 'admin' | 'teacher';
    PhotoURL?: string;
    Phone?: string;
  }
): Promise<{ success: boolean; message: string; teacher?: Teacher }> {
  try {
    const cleanCurrentUsername = currentUsername.trim().toLowerCase();
    const oldDocId = getTeacherDocId(cleanCurrentUsername);
    const oldDocRef = doc(db, 'teachers', oldDocId);
    const oldDocSnap = await getDoc(oldDocRef);

    let existingDocId = oldDocId;
    let existingDocRef = oldDocRef;
    let existingData: Teacher | null = null;

    if (oldDocSnap.exists()) {
      existingData = oldDocSnap.data() as Teacher;
    } else {
      // Find document in teachers collection by username or previous usernames or assigned class
      try {
        const allTeachersSnap = await getDocs(collection(db, 'teachers'));
        for (const d of allTeachersSnap.docs) {
          const t = d.data() as Teacher;
          const u = (t.Username || '').trim().toLowerCase();
          const prevU = (t.PreviousUsernames || []).map((x) => x.trim().toLowerCase());
          if (
            u === cleanCurrentUsername ||
            prevU.includes(cleanCurrentUsername) ||
            (updates.ClassAssigned && isMatchingClass(t.ClassAssigned, updates.ClassAssigned) && t.Role !== 'admin')
          ) {
            existingDocId = d.id;
            existingDocRef = d.ref;
            existingData = t;
            break;
          }
        }
      } catch (scanErr) {
        console.warn('Teacher collection scan notice:', scanErr);
      }
    }

    if (!existingData) {
      const cached = getCachedSchoolData();
      existingData =
        cached?.teachers?.find((t) => t.Username.toLowerCase() === cleanCurrentUsername) ||
        INITIAL_DEFAULT_TEACHERS.find((t) => t.Username.toLowerCase() === cleanCurrentUsername) ||
        INITIAL_DEFAULT_TEACHERS.find(
          (t) => updates.ClassAssigned && isMatchingClass(t.ClassAssigned, updates.ClassAssigned) && t.Role !== 'admin'
        ) || {
          Username: cleanCurrentUsername,
          Password: 'password123',
          ClassAssigned: updates.ClassAssigned || 'Primary 1',
          FullName: updates.FullName || 'Staff Teacher',
          Role: updates.Role || 'teacher'
        };
    }

    const cleanUser = (updates.Username?.trim() || existingData.Username || currentUsername).toLowerCase();
    const isMasterAdmin = cleanUser === 'admin' || updates.Role === 'admin' || existingData.Role === 'admin';

    const previousUsernames = Array.from(
      new Set([
        ...(existingData.PreviousUsernames || []),
        (existingData.Username || '').trim().toLowerCase(),
        currentUsername.trim().toLowerCase()
      ])
    ).filter((u) => u && u !== (updates.Username?.trim() || existingData.Username || currentUsername).toLowerCase());

    const cleanStaffUser = (updates.Username?.trim() || existingData.Username || currentUsername).replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
    const fallbackStaffPhoto = safeStorage.getItem(`staff_photo_${cleanStaffUser}`) || '';
    const staffPhoto =
      (updates.PhotoURL && updates.PhotoURL.trim()) ||
      existingData.PhotoURL ||
      (existingData as any)?.photoUrl ||
      fallbackStaffPhoto;

    if (staffPhoto) {
      try {
        safeStorage.setItem(`staff_photo_${cleanStaffUser}`, staffPhoto);
      } catch {}
    }

    const hardened = await refreshAuthModeStatus();
    const explicitPassword =
      updates.Password !== undefined && updates.Password.trim().length > 0
        ? updates.Password.trim()
        : '';

    const newTeacher: Teacher = {
      ...existingData,
      Username: updates.Username?.trim() || existingData.Username || currentUsername,
      Password: hardened
        ? ''
        : updates.Password !== undefined && updates.Password.trim()
          ? updates.Password.trim()
          : (existingData.Password || ''),
      FullName: updates.FullName !== undefined ? updates.FullName.trim() : (existingData.FullName || ''),
      ClassAssigned: updates.ClassAssigned?.trim() || existingData.ClassAssigned || (isMasterAdmin ? 'Admin' : ''),
      Role: updates.Role || (isMasterAdmin ? 'admin' : existingData.Role || 'teacher'),
      PhotoURL: staffPhoto,
      Phone: updates.Phone !== undefined ? updates.Phone.trim() : (existingData.Phone || ''),
      PreviousUsernames: previousUsernames
    };

    // Update active teacher session if currently logged in
    try {
      const activeTeacherAuth = safeSessionStorage.getItem('school_portal_teacher_auth');
      if (activeTeacherAuth) {
        const parsed = JSON.parse(activeTeacherAuth);
        if (parsed && (parsed.Username || '').toLowerCase().trim() === cleanCurrentUsername) {
          safeSessionStorage.setItem(
            'school_portal_teacher_auth',
            JSON.stringify(hardened ? stripClientCredentials({ ...parsed, ...newTeacher }) : { ...parsed, ...newTeacher })
          );
        }
      }
    } catch {}

    const safeTeacherPayload = cleanFirestorePayload(
      hardened ? stripClientCredentials(newTeacher) : newTeacher
    );
    const newDocId = getTeacherDocId(newTeacher.Username);

    if (newDocId !== existingDocId) {
      const batch = writeBatch(db);
      if (oldDocSnap.exists() || existingDocId !== newDocId) {
        batch.delete(existingDocRef);
      }
      batch.set(doc(db, 'teachers', newDocId), safeTeacherPayload, { merge: true });
      // Synchronize class teacher assignment in classes collection
      if (newTeacher.Role !== 'admin' && newTeacher.ClassAssigned && newTeacher.ClassAssigned.toLowerCase() !== 'admin') {
        const clsRef = doc(db, 'classes', getClassDocId(newTeacher.ClassAssigned));
        batch.set(
          clsRef,
          cleanFirestorePayload({
            name: newTeacher.ClassAssigned,
            category: detectClassCategory(newTeacher.ClassAssigned),
            classTeacher: newTeacher.FullName,
            teacherUsername: newTeacher.Username,
            updatedAt: new Date().toISOString()
          }),
          { merge: true }
        );
      }
      await batch.commit();
      if (hardened) {
        await adminRenameCredentialAccountRpc('staff', existingDocId, newDocId);
      }
    } else {
      await setDoc(doc(db, 'teachers', newDocId), safeTeacherPayload, { merge: true });
      if (newTeacher.Role !== 'admin' && newTeacher.ClassAssigned && newTeacher.ClassAssigned.toLowerCase() !== 'admin') {
        const clsRef = doc(db, 'classes', getClassDocId(newTeacher.ClassAssigned));
        await setDoc(
          clsRef,
          cleanFirestorePayload({
            name: newTeacher.ClassAssigned,
            category: detectClassCategory(newTeacher.ClassAssigned),
            classTeacher: newTeacher.FullName,
            teacherUsername: newTeacher.Username,
            updatedAt: new Date().toISOString()
          }),
          { merge: true }
        );
      }
    }

    if (hardened && explicitPassword) {
      let credResult = await adminSetPortalCredentialRpc('staff', newDocId, explicitPassword);
      if (credResult.supported && !credResult.ok && updates.CurrentPassword !== undefined) {
        credResult = await changeOwnPortalPasswordRpc(updates.CurrentPassword, explicitPassword);
      }
      if (credResult.supported && !credResult.ok) {
        return {
          success: false,
          message: credResult.message || 'Could not update password. Please verify your session or current password.'
        };
      }
    }

    // Synchronize local cached school data
    const cached = getCachedSchoolData();
    if (cached) {
      const updatedTeachers = (cached.teachers || []).filter(
        (t) =>
          t.Username.toLowerCase() !== currentUsername.toLowerCase() &&
          t.Username.toLowerCase() !== newTeacher.Username.toLowerCase()
      );
      updatedTeachers.push(newTeacher);
      setCachedSchoolData({
        ...cached,
        teachers: updatedTeachers
      });
    }

    return {
      success: true,
      message: `Teacher credentials for ${newTeacher.ClassAssigned} (${newTeacher.Username}) updated successfully!`,
      teacher: newTeacher
    };
  } catch (err: any) {
    console.error('Failed to update teacher credentials in Firebase:', err);
    return {
      success: false,
      message: `Failed to update credentials: ${err.message || 'Firebase error'}`
    };
  }
}

/**
 * Create a brand new teacher/staff account in Firebase Firestore
 */
export async function createTeacher(
  teacher: Teacher
): Promise<{ success: boolean; message: string; teacher?: Teacher }> {
  try {
    const cleanUsername = teacher.Username.trim().toLowerCase();
    if (!cleanUsername) {
      return { success: false, message: 'Username is required.' };
    }

    const docId = getTeacherDocId(cleanUsername);
    const docRef = doc(db, 'teachers', docId);
    const snap = await getDoc(docRef);

    if (snap.exists()) {
      return {
        success: false,
        message: `An account with username "${cleanUsername}" already exists.`
      };
    }

    const hardened = await refreshAuthModeStatus();
    const isMasterAdmin = cleanUsername === 'admin' || teacher.Role === 'admin';
    const initialPass = teacher.Password ? teacher.Password.trim() : 'password123';

    const newTeacher: Teacher = {
      Username: teacher.Username.trim(),
      Password: hardened ? '' : teacher.Password ? teacher.Password.trim() : '',
      FullName: teacher.FullName?.trim() || `Teacher (${teacher.ClassAssigned})`,
      ClassAssigned: teacher.ClassAssigned ? teacher.ClassAssigned.trim() : 'Primary 1',
      Role: isMasterAdmin ? 'admin' : 'teacher',
      PhotoURL: teacher.PhotoURL?.trim() || '',
      Phone: teacher.Phone?.trim() || '',
      PreviousUsernames: []
    };

    await setDoc(docRef, cleanFirestorePayload(hardened ? stripClientCredentials(newTeacher) : newTeacher));
    if (hardened) {
      const credRes = await adminSetPortalCredentialRpc('staff', docId, initialPass || 'password123');
      if (credRes.supported && !credRes.ok) {
        return {
          success: false,
          message: credRes.message || 'Active administrator session required to set staff password.'
        };
      }
    }

    return {
      success: true,
      message: `Staff account "${newTeacher.FullName}" (${newTeacher.Username}) created successfully!`,
      teacher: newTeacher
    };
  } catch (err: any) {
    console.error('Failed to create teacher in Firebase:', err);
    return {
      success: false,
      message: `Failed to create teacher: ${err.message || 'Firebase error'}`
    };
  }
}

/**
 * Delete a teacher account from Firebase Firestore
 */
export async function deleteTeacher(
  username: string
): Promise<{ success: boolean; message: string }> {
  try {
    const cleanUsername = username.trim().toLowerCase();
    if (cleanUsername === 'admin') {
      return {
        success: false,
        message: 'Cannot delete the primary Administrator account.'
      };
    }
    const docId = getTeacherDocId(cleanUsername);
    await deleteDoc(doc(db, 'teachers', docId));
    return {
      success: true,
      message: `Teacher account "${username}" has been removed.`
    };
  } catch (err: any) {
    console.error('Failed to delete teacher:', err);
    return {
      success: false,
      message: `Failed to delete teacher: ${err.message || 'Firebase error'}`
    };
  }
}

/**
 * Reset all student passwords for an entire class in Firebase
 */
export async function resetClassStudentPasswords(
  className: string,
  newPassword = 'password'
): Promise<{ success: boolean; message: string; count: number }> {
  try {
    const hardened = await refreshAuthModeStatus();
    const batch = writeBatch(db);
    const stSnap = await getDocs(collection(db, 'students'));
    const matchedIds: string[] = [];
    let matchedCount = 0;

    stSnap.forEach((docSnap) => {
      const data = docSnap.data() as Student;
      if (className === 'all' || isMatchingClass(data.Class, className)) {
        matchedIds.push(docSnap.id);
        if (!hardened) {
          batch.update(docSnap.ref, { Password: newPassword });
        }
        matchedCount++;
      }
    });

    if (hardened && matchedIds.length > 0) {
      const rpcRes = await adminBatchSetPortalCredentialsRpc('student', matchedIds, newPassword);
      if (rpcRes.supported && !rpcRes.ok) {
        return {
          success: false,
          message: rpcRes.message || 'Active administrator session required to reset pupil passwords.',
          count: 0
        };
      }
    } else if (matchedCount > 0) {
      await batch.commit();
    }

    return {
      success: true,
      message: `Reset passwords for ${matchedCount} pupil(s) in ${className === 'all' ? 'all classes' : className} to "${newPassword}".`,
      count: matchedCount
    };
  } catch (err: any) {
    console.error('Failed to batch reset student passwords:', err);
    return {
      success: false,
      message: `Failed to reset passwords: ${err.message || 'Firebase error'}`,
      count: 0
    };
  }
}

/**
 * Update student password in Firebase Firestore
 */
export async function updateStudentPassword(
  studentId: string,
  newPassword: string,
  options?: { currentPassword?: string }
): Promise<{ success: boolean; message: string }> {
  try {
    const hardened = await refreshAuthModeStatus();
    const studentDocId = getStudentDocId(studentId);
    const studentDocRef = doc(db, 'students', studentDocId);
    const snap = await getDoc(studentDocRef);

    if (hardened) {
      if (!snap.exists()) {
        const defStudent = INITIAL_DEFAULT_STUDENTS.find((s) => s.StudentID.toLowerCase() === studentId.toLowerCase());
        if (!defStudent) {
          return { success: false, message: 'Student record not found.' };
        }
        await setDoc(studentDocRef, stripClientCredentials(defStudent), { merge: true });
      }

      if (options?.currentPassword !== undefined) {
        const selfRes = await changeOwnPortalPasswordRpc(options.currentPassword, newPassword.trim());
        if (!selfRes.ok) {
          return {
            success: false,
            message: selfRes.message || 'Failed to verify current password.'
          };
        }
        return {
          success: true,
          message: 'Your password has been updated securely.'
        };
      }

      const rpcRes = await adminSetPortalCredentialRpc('student', studentDocId, newPassword.trim());
      if (!rpcRes.ok) {
        return {
          success: false,
          message: rpcRes.message || 'Active administrator session required to reset pupil password.'
        };
      }
      return {
        success: true,
        message: 'Student password updated securely.'
      };
    }

    if (!snap.exists()) {
      // Find in default if not yet created
      const defStudent = INITIAL_DEFAULT_STUDENTS.find((s) => s.StudentID.toLowerCase() === studentId.toLowerCase());
      if (defStudent) {
        await setDoc(studentDocRef, { ...defStudent, Password: newPassword.trim() }, { merge: true });
        const cached = getCachedSchoolData();
        if (cached) {
          const updated = (cached.students || []).map((s) =>
            s.StudentID.toLowerCase() === studentId.toLowerCase() ? { ...s, Password: newPassword.trim() } : s
          );
          setCachedSchoolData({ ...cached, students: updated });
        }
        return {
          success: true,
          message: 'Password created and updated successfully in Firebase.'
        };
      }
      return { success: false, message: 'Student record not found.' };
    }

    await setDoc(studentDocRef, { Password: newPassword.trim() }, { merge: true });

    const cached = getCachedSchoolData();
    if (cached) {
      const updated = (cached.students || []).map((s) =>
        s.StudentID.toLowerCase() === studentId.toLowerCase() ? { ...s, Password: newPassword.trim() } : s
      );
      setCachedSchoolData({ ...cached, students: updated });
    }

    return {
      success: true,
      message: 'Your password has been changed successfully in Firebase Firestore.'
    };
  } catch (err: any) {
    console.error('Failed to update student password in Firebase:', err);
    return {
      success: false,
      message: `Failed to change password: ${err.message || 'Firebase error'}`
    };
  }
}

/**
 * Clear all mock students, score records, and pupil summaries from Firestore database
 * Keeps valid curriculum subjects and authentic staff accounts intact.
 */
export async function clearAllMockData(): Promise<{ success: boolean; message: string; counts: { students: number; scores: number; summaries: number } }> {
  try {
    const [stSnap, scSnap, sumSnap, pubSnap] = await Promise.all([
      getDocs(collection(db, 'students')),
      getDocs(collection(db, 'scores')),
      getDocs(collection(db, 'summaries')),
      getDocs(collection(db, 'published'))
    ]);

    const counts = {
      students: stSnap.size,
      scores: scSnap.size,
      summaries: sumSnap.size
    };

    // Delete in batches
    const deleteBatches = async (docs: any[]) => {
      const CHUNK = 400;
      for (let i = 0; i < docs.length; i += CHUNK) {
        const batch = writeBatch(db);
        docs.slice(i, i + CHUNK).forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    };

    await Promise.all([
      deleteBatches(stSnap.docs),
      deleteBatches(scSnap.docs),
      deleteBatches(sumSnap.docs),
      deleteBatches(pubSnap.docs)
    ]);

    // Clear local storage cache
    inMemoryPublished = [];
    safeStorage.removeItem(LIVE_DATA_CACHE_KEY);

    return {
      success: true,
      message: `Cleaned out mock data: removed ${counts.students} mock student records, ${counts.scores} test scores, and ${counts.summaries} summaries. The system is ready for live student enrollments.`,
      counts
    };
  } catch (err: any) {
    console.error('Failed to clear mock data from Firestore:', err);
    // Even if firestore offline, clear local storage
    safeStorage.removeItem(LIVE_DATA_CACHE_KEY);
    return {
      success: true,
      message: 'Local mock storage purged. App is ready for live student data.',
      counts: { students: 0, scores: 0, summaries: 0 }
    };
  }
}

/**
 * Get quick count of documents across Firestore collections for Admin Center
 */
export async function getDatabaseStats(): Promise<{
  teachersCount: number;
  studentsCount: number;
  subjectsCount: number;
  scoresCount: number;
  summariesCount: number;
  publishedCount: number;
}> {
  try {
    const [t, st, sub, sc, sum, pub] = await Promise.all([
      getDocs(collection(db, 'teachers')),
      getDocs(collection(db, 'students')),
      getDocs(collection(db, 'subjects')),
      getDocs(collection(db, 'scores')),
      getDocs(collection(db, 'summaries')),
      getDocs(collection(db, 'published'))
    ]);

    return {
      teachersCount: t.size,
      studentsCount: st.size,
      subjectsCount: sub.size,
      scoresCount: sc.size,
      summariesCount: sum.size,
      publishedCount: pub.size
    };
  } catch {
    const cached = getCachedSchoolData();
    return {
      teachersCount: cached?.teachers.length || INITIAL_DEFAULT_TEACHERS.length,
      studentsCount: cached?.students.length || INITIAL_DEFAULT_STUDENTS.length,
      subjectsCount: cached?.subjects.length || INITIAL_DEFAULT_SUBJECTS.length,
      scoresCount: cached?.scores.length || INITIAL_DEFAULT_SCORES.length,
      summariesCount: cached?.summaries.length || INITIAL_DEFAULT_SUMMARIES.length,
      publishedCount: cached?.published.length || INITIAL_DEFAULT_PUBLISHED.length
    };
  }
}

/**
 * Fetch all classes from Firestore
 */
export async function fetchClasses(): Promise<ClassRecord[]> {
  try {
    const snap = await getDocs(collection(db, 'classes'));
    const classes: ClassRecord[] = [];
    snap.forEach((d) => {
      const data = d.data() as ClassRecord;
      classes.push({
        ...data,
        id: d.id,
        category: data.category || detectClassCategory(data.name)
      });
    });

    const sorted = sortSchoolClasses(classes.length > 0 ? classes : INITIAL_DEFAULT_CLASSES);
    return sorted;
  } catch (err) {
    console.error('Failed to fetch classes from Firestore:', err);
    const cached = getCachedSchoolData();
    return cached?.classes || INITIAL_DEFAULT_CLASSES;
  }
}

/**
 * Add / Save a Class to Firestore
 */
export async function saveClass(classData: {
  name: string;
  category?: ClassCategory;
  classTeacher?: string;
  order?: number;
  description?: string;
}): Promise<{ success: boolean; message: string; classRecord?: ClassRecord }> {
  try {
    const trimmedName = classData.name.trim();
    if (!trimmedName) {
      return { success: false, message: 'Class name cannot be empty.' };
    }
    if (trimmedName.toLowerCase() === 'admin') {
      return { success: false, message: '"Admin" is a reserved administrative role, not a class name.' };
    }

    const category = classData.category || detectClassCategory(trimmedName);
    const docId = getClassDocId(trimmedName);
    const classDocRef = doc(db, 'classes', docId);

    const record: ClassRecord = {
      id: docId,
      name: trimmedName,
      category,
      order: classData.order || 99,
      classTeacher: classData.classTeacher || '',
      description: classData.description || '',
      updatedAt: new Date().toISOString()
    };

    const existingDoc = await getDoc(classDocRef);
    if (!existingDoc.exists()) {
      record.createdAt = new Date().toISOString();
    }

    await setDoc(classDocRef, record, { merge: true });

    // If a class teacher username was chosen, assign the teacher to this class
    if (classData.classTeacher) {
      const tSnap = await getDocs(collection(db, 'teachers'));
      tSnap.forEach(async (d) => {
        const t = d.data() as Teacher;
        if (t.Username.toLowerCase() === classData.classTeacher?.toLowerCase() && t.Role !== 'admin') {
          await setDoc(doc(db, 'teachers', d.id), { ClassAssigned: trimmedName }, { merge: true });
        }
      });
    }

    // Refresh dynamic in-memory list and cache
    if (!ALL_SCHOOL_CLASSES.some(c => c.toLowerCase() === trimmedName.toLowerCase())) {
      ALL_SCHOOL_CLASSES.push(trimmedName);
      ALL_SCHOOL_CLASSES = sortClassNames(ALL_SCHOOL_CLASSES);
    }

    const cached = getCachedSchoolData();
    if (cached) {
      const existing = (cached.classes || []).filter(c => c.name.toLowerCase() !== trimmedName.toLowerCase());
      existing.push(record);
      const sorted = sortSchoolClasses(existing);
      setCachedSchoolData({
        ...cached,
        classes: sorted,
        classNames: sorted.map(c => c.name)
      });
    }

    return {
      success: true,
      message: `Class "${trimmedName}" (${category}) has been created successfully.`,
      classRecord: record
    };
  } catch (err: any) {
    console.error('Failed to save class to Firestore:', err);
    return {
      success: false,
      message: `Error creating class: ${err.message || 'Firebase error'}`
    };
  }
}

/**
 * Delete a Class from Firestore with student reassignment or purge options
 */
export async function deleteClass(
  className: string,
  options?: {
    reassignStudentsTo?: string;
    deleteStudents?: boolean;
  }
): Promise<{ success: boolean; message: string }> {
  try {
    const trimmedName = className.trim();
    if (!trimmedName) {
      return { success: false, message: 'Class name is required.' };
    }
    if (trimmedName.toLowerCase() === 'admin') {
      return { success: false, message: 'Cannot delete the "Admin" system role.' };
    }

    // Check enrolled students
    const studentsSnap = await getDocs(
      query(collection(db, 'students'), where('Class', '==', trimmedName))
    );

    // If students are enrolled and no action specified
    if (!studentsSnap.empty && !options?.reassignStudentsTo && !options?.deleteStudents) {
      return {
        success: false,
        message: `Class "${trimmedName}" currently has ${studentsSnap.size} enrolled student(s). Please choose a class to reassign them to or confirm pupil deletion.`
      };
    }

    const batch = writeBatch(db);

    // 1. Reassign or delete students
    if (options?.reassignStudentsTo && options.reassignStudentsTo.trim()) {
      const targetClass = options.reassignStudentsTo.trim();
      studentsSnap.forEach((d) => {
        batch.update(d.ref, {
          Class: targetClass,
          UpdatedAt: new Date().toISOString()
        });
      });
    } else if (options?.deleteStudents) {
      // Delete students and their scores/summaries
      studentsSnap.forEach((d) => {
        batch.delete(d.ref);
      });
      for (const d of studentsSnap.docs) {
        const st = d.data() as Student;
        const [scSnap, sumSnap] = await Promise.all([
          getDocs(query(collection(db, 'scores'), where('StudentID', '==', st.StudentID))),
          getDocs(query(collection(db, 'summaries'), where('StudentID', '==', st.StudentID)))
        ]);
        scSnap.forEach(s => batch.delete(s.ref));
        sumSnap.forEach(s => batch.delete(s.ref));
      }
    }

    // 2. Unassign any teachers currently assigned to this class
    const teachersSnap = await getDocs(collection(db, 'teachers'));
    teachersSnap.forEach((d) => {
      const t = d.data() as Teacher;
      if (isMatchingClass(t.ClassAssigned, trimmedName) && t.Role !== 'admin') {
        batch.update(d.ref, { ClassAssigned: 'Unassigned' });
      }
    });

    // 3. Delete published records for this class
    const pubSnap = await getDocs(collection(db, 'published'));
    pubSnap.forEach((d) => {
      const p = d.data() as PublishedRecord;
      if (isMatchingClass(p.className, trimmedName)) {
        batch.delete(d.ref);
      }
    });

    // 4. Delete the class document from `classes`
    const docId = getClassDocId(trimmedName);
    const classDocRef = doc(db, 'classes', docId);
    batch.delete(classDocRef);

    await batch.commit();

    // Update in-memory ALL_SCHOOL_CLASSES
    const remainingNames = ALL_SCHOOL_CLASSES.filter(c => c.toLowerCase() !== trimmedName.toLowerCase());
    ALL_SCHOOL_CLASSES.length = 0;
    ALL_SCHOOL_CLASSES.push(...remainingNames);

    // Update local cache
    const cached = getCachedSchoolData();
    if (cached) {
      const updatedClasses = (cached.classes || []).filter(c => c.name.toLowerCase() !== trimmedName.toLowerCase());
      setCachedSchoolData({
        ...cached,
        classes: updatedClasses,
        classNames: updatedClasses.map(c => c.name)
      });
    }

    return {
      success: true,
      message: `Class "${trimmedName}" has been successfully deleted from the school registry.`
    };
  } catch (err: any) {
    console.error('Failed to delete class from Firestore:', err);
    return {
      success: false,
      message: `Error deleting class: ${err.message || 'Firebase error'}`
    };
  }
}

/**
 * Update / Rename a Class in Firestore and migrate all references
 */
export async function updateClass(
  originalName: string,
  updatedData: {
    name: string;
    category?: ClassCategory;
    classTeacher?: string;
    description?: string;
  }
): Promise<{ success: boolean; message: string; classRecord?: ClassRecord }> {
  try {
    const oldName = originalName.trim();
    const newName = updatedData.name.trim();

    if (!newName) {
      return { success: false, message: 'Class name cannot be empty.' };
    }
    if (newName.toLowerCase() === 'admin') {
      return { success: false, message: '"Admin" is a reserved administrative role, not a class name.' };
    }

    const category = updatedData.category || detectClassCategory(newName);
    const newDocId = getClassDocId(newName);
    const oldDocId = getClassDocId(oldName);

    const record: ClassRecord = {
      id: newDocId,
      name: newName,
      category,
      classTeacher: updatedData.classTeacher || '',
      description: updatedData.description || '',
      updatedAt: new Date().toISOString()
    };

    const batch = writeBatch(db);

    // If name changed, migrate all references
    if (oldName.toLowerCase() !== newName.toLowerCase()) {
      // 1. Delete old class doc
      batch.delete(doc(db, 'classes', oldDocId));

      // 2. Migrate students
      const studentsSnap = await getDocs(
        query(collection(db, 'students'), where('Class', '==', oldName))
      );
      studentsSnap.forEach((d) => {
        batch.update(d.ref, { Class: newName, UpdatedAt: new Date().toISOString() });
      });

      // 3. Migrate teachers
      const teachersSnap = await getDocs(collection(db, 'teachers'));
      teachersSnap.forEach((d) => {
        const t = d.data() as Teacher;
        if (isMatchingClass(t.ClassAssigned, oldName) && t.Role !== 'admin') {
          batch.update(d.ref, { ClassAssigned: newName });
        }
      });

      // 4. Migrate published records
      const pubSnap = await getDocs(collection(db, 'published'));
      pubSnap.forEach((d) => {
        const p = d.data() as PublishedRecord;
        if (isMatchingClass(p.className, oldName)) {
          batch.update(d.ref, { className: newName, classKey: `${newName}_${p.term}_${p.session}` });
        }
      });
    }

    // Set new class doc
    batch.set(doc(db, 'classes', newDocId), record, { merge: true });

    // If a classTeacher is assigned, update that teacher
    if (updatedData.classTeacher) {
      const teachersSnap = await getDocs(collection(db, 'teachers'));
      teachersSnap.forEach((d) => {
        const t = d.data() as Teacher;
        if (t.Username.toLowerCase() === updatedData.classTeacher?.toLowerCase() && t.Role !== 'admin') {
          batch.update(d.ref, { ClassAssigned: newName });
        }
      });
    }

    await batch.commit();

    // Update in-memory ALL_SCHOOL_CLASSES
    const filtered = ALL_SCHOOL_CLASSES.filter(c => c.toLowerCase() !== oldName.toLowerCase());
    filtered.push(newName);
    ALL_SCHOOL_CLASSES.length = 0;
    ALL_SCHOOL_CLASSES.push(...sortClassNames(filtered));

    // Update local cache
    const cached = getCachedSchoolData();
    if (cached) {
      const existing = (cached.classes || []).filter(c => c.name.toLowerCase() !== oldName.toLowerCase());
      existing.push(record);
      const sorted = sortSchoolClasses(existing);
      setCachedSchoolData({
        ...cached,
        classes: sorted,
        classNames: sorted.map(c => c.name)
      });
    }

    return {
      success: true,
      message: `Class updated successfully from "${oldName}" to "${newName}".`,
      classRecord: record
    };
  } catch (err: any) {
    console.error('Failed to update class in Firestore:', err);
    return {
      success: false,
      message: `Error updating class: ${err.message || 'Firebase error'}`
    };
  }
}

/**
 * Fetch Custom Academic Grading Scales from Firestore Settings
 */
export async function fetchGradingScales(): Promise<GradingScaleItem[]> {
  try {
    const docRef = doc(db, 'settings', 'academic_grading');
    const snap = await getDoc(docRef);
    if (snap.exists() && snap.data()?.scales) {
      const scales = snap.data()?.scales as GradingScaleItem[];
      setActiveGradingScales(scales);
      return scales;
    }
    return DEFAULT_GENERAL_GRADING_SCALE;
  } catch (err) {
    console.warn('Failed to fetch grading scales from Firebase:', err);
    return getActiveGradingScales();
  }
}

/**
 * Save / Update Custom Academic Grading Scales to Firestore Settings
 * Accessible by Teachers and School Administrators
 */
export async function saveGradingScales(
  scales: GradingScaleItem[],
  updatedBy?: string
): Promise<{ success: boolean; message: string }> {
  try {
    if (!scales || scales.length === 0) {
      return { success: false, message: 'Grading scale cannot be empty.' };
    }

    // Validate score ranges
    for (const item of scales) {
      if (item.minScore < 0 || item.maxScore > 100 || item.minScore > item.maxScore) {
        return {
          success: false,
          message: `Invalid score range for grade ${item.grade}: ${item.minScore} - ${item.maxScore}.`
        };
      }
      if (!item.grade.trim()) {
        return { success: false, message: 'Grade label is required for all scale tiers.' };
      }
    }

    const docRef = doc(db, 'settings', 'academic_grading');
    await setDoc(
      docRef,
      {
        scales,
        updatedAt: new Date().toISOString(),
        updatedBy: updatedBy || 'Staff / Admin'
      },
      { merge: true }
    );

    setActiveGradingScales(scales);

    // Update cache
    const cached = getCachedSchoolData();
    if (cached) {
      setCachedSchoolData({
        ...cached,
        gradingScales: scales
      });
    }

    return {
      success: true,
      message: `Academic grading scales (${scales.length} tiers) successfully saved to Firebase Firestore!`
    };
  } catch (err: any) {
    console.error('Failed to save grading scales in Firebase:', err);
    return {
      success: false,
      message: `Failed to save grading scales: ${err.message || 'Firebase error'}`
    };
  }
}

/**
 * Fetch Custom Scoring Limits for a specific session and term from Firestore Settings
 */
export async function fetchScoringConfig(
  session?: string,
  term?: string | TermType
): Promise<ScoringConfig> {
  const { session: normSession, term: normTerm } = normalizeSessionAndTerm(session, term);
  const key = `${normSession}_${normTerm}`;
  const safeKey = key.replace(/[\/\s]/g, '_');

  try {
    // 1. Check specific term document first
    const specificDocRef = doc(db, 'settings', `scoring_${safeKey}`);
    const specificSnap = await getDoc(specificDocRef);
    if (specificSnap.exists()) {
      const data = specificSnap.data();
      if (data && typeof data.maxCA1 === 'number' && typeof data.maxExam === 'number') {
        const config: ScoringConfig = {
          maxCA1: Number(data.maxCA1),
          maxCA2: Number(data.maxCA2 ?? 20),
          maxExam: Number(data.maxExam),
          maxTotal: 100
        };
        setCachedScoringConfig(normSession, normTerm, config);
        return config;
      }
    }

    // 2. Check unified scoring_configs registry document
    const registryDocRef = doc(db, 'settings', 'scoring_configs');
    const registrySnap = await getDoc(registryDocRef);
    if (registrySnap.exists()) {
      const data = registrySnap.data();
      const configs = (data?.configs || data) as Record<string, any>;
      const match = configs?.[key] || configs?.[safeKey];
      if (match && typeof match.maxCA1 === 'number' && typeof match.maxExam === 'number') {
        const config: ScoringConfig = {
          maxCA1: Number(match.maxCA1),
          maxCA2: Number(match.maxCA2 ?? 20),
          maxExam: Number(match.maxExam),
          maxTotal: 100
        };
        setCachedScoringConfig(normSession, normTerm, config);
        return config;
      }
    }

    return getScoringConfig(normSession, normTerm);
  } catch (err) {
    console.warn(`Failed to fetch scoring config for ${normSession} ${normTerm}:`, err);
    return getScoringConfig(normSession, normTerm);
  }
}

/**
 * Fetch all Custom Scoring Limits from Firestore Settings
 */
export async function fetchAllScoringConfigs(): Promise<Record<string, ScoringConfig>> {
  try {
    const registryDocRef = doc(db, 'settings', 'scoring_configs');
    const registrySnap = await getDoc(registryDocRef);
    if (registrySnap.exists()) {
      const data = registrySnap.data();
      const configs = (data?.configs || data) as Record<string, ScoringConfig>;
      if (configs && typeof configs === 'object') {
        setAllCachedScoringConfigs(configs);
        return configs;
      }
    }
  } catch (err) {
    console.warn('Failed to fetch all scoring configs from Firebase:', err);
  }
  return {};
}

/**
 * Save / Update Score Limits for a specific session and term in Firestore Settings
 */
export async function saveScoringConfig(
  config: ScoringConfig,
  session: string,
  term: string | TermType,
  updatedBy?: string
): Promise<{ success: boolean; message: string }> {
  try {
    const ca1 = Number(config.maxCA1);
    const ca2 = Number(config.maxCA2);
    const exam = Number(config.maxExam);

    if (!Number.isInteger(ca1) || ca1 < 0 || ca1 > 100) {
      return { success: false, message: 'CA1 limit must be a whole number between 0 and 100.' };
    }
    if (!Number.isInteger(ca2) || ca2 < 0 || ca2 > 100) {
      return { success: false, message: 'CA2 limit must be a whole number between 0 and 100.' };
    }
    if (!Number.isInteger(exam) || exam <= 0 || exam > 100) {
      return { success: false, message: 'Exam limit must be a whole number greater than 0 (up to 100).' };
    }
    if (ca1 + ca2 + exam !== 100) {
      return {
        success: false,
        message: `Total score limits must add up to exactly 100 (current total: ${ca1 + ca2 + exam}).`
      };
    }

    const { session: normSession, term: normTerm } = normalizeSessionAndTerm(session, term);
    const key = `${normSession}_${normTerm}`;
    const safeKey = key.replace(/[\/\s]/g, '_');

    const cleanRecord: Record<string, any> = {
      session: normSession,
      term: normTerm,
      maxCA1: ca1,
      maxCA2: ca2,
      maxExam: exam,
      maxTotal: 100,
      updatedAt: new Date().toISOString(),
      updatedBy: updatedBy || 'Staff / Admin'
    };

    // Strip any accidental undefined fields before setDoc
    Object.keys(cleanRecord).forEach((k) => {
      if (cleanRecord[k] === undefined) delete cleanRecord[k];
    });

    // 1. Save to specific term settings doc
    await setDoc(doc(db, 'settings', `scoring_${safeKey}`), cleanRecord, { merge: true });

    // 2. Also register in the master scoring_configs document
    await setDoc(
      doc(db, 'settings', 'scoring_configs'),
      {
        [key]: cleanRecord,
        [safeKey]: cleanRecord
      },
      { merge: true }
    );

    // 3. Update in-memory & safeStorage cache
    setCachedScoringConfig(normSession, normTerm, {
      maxCA1: ca1,
      maxCA2: ca2,
      maxExam: exam,
      maxTotal: 100
    });

    // 4. Update school data cache
    const cached = getCachedSchoolData();
    if (cached) {
      setCachedSchoolData({
        ...cached,
        scoringConfigs: {
          ...(cached.scoringConfigs || {}),
          [key]: { maxCA1: ca1, maxCA2: ca2, maxExam: exam, maxTotal: 100 }
        }
      });
    }

    return {
      success: true,
      message: `Score limits for ${normTerm} (${normSession}) successfully saved to Firebase Firestore!`
    };
  } catch (err: any) {
    console.error('Failed to save scoring config to Firebase:', err);
    return {
      success: false,
      message: `Failed to save score limits: ${err?.message || 'Firebase error'}`
    };
  }
}

/**
 * Format Attendance Doc ID helper
 */
export function getAttendanceDocId(className: string, session: string, term: TermType, date: string): string {
  const cleanClass = className.replace(/[^a-zA-Z0-9]/g, '_');
  const cleanSession = session.replace(/[^a-zA-Z0-9]/g, '_');
  const cleanTerm = term.replace(/[^a-zA-Z0-9]/g, '_');
  const cleanDate = date.replace(/[^a-zA-Z0-9]/g, '_');
  return `${cleanClass}__${cleanSession}__${cleanTerm}__${cleanDate}`;
}

const LOCAL_ATTENDANCE_CACHE_KEY = 'school_portal_attendance_cache';

function getCachedAttendanceRecords(): DailyAttendanceRecord[] {
  try {
    const raw = safeStorage.getItem(LOCAL_ATTENDANCE_CACHE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveCachedAttendanceRecord(record: DailyAttendanceRecord) {
  try {
    const existing = getCachedAttendanceRecords().filter((r) => r.id !== record.id);
    existing.push(record);
    safeStorage.setItem(LOCAL_ATTENDANCE_CACHE_KEY, JSON.stringify(existing));
  } catch {}
}

/**
 * Save Daily Attendance Record in Firebase Firestore
 * Includes entry-level merging and IndexedDB offline queue fallback
 */
export async function saveDailyAttendance(
  record: DailyAttendanceRecord,
  options?: { fromOfflineQueue?: boolean }
): Promise<{ success: boolean; message: string; record?: DailyAttendanceRecord; queuedOffline?: boolean }> {
  const docId = getAttendanceDocId(record.className, record.session, record.term, record.date);
  const dataToSave: DailyAttendanceRecord = {
    ...record,
    id: docId,
    updatedAt: new Date().toISOString()
  };

  // Always cache locally immediately
  saveCachedAttendanceRecord(dataToSave);

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    if (!options?.fromOfflineQueue) {
      await enqueueOfflineOperation(
        'SAVE_DAILY_ATTENDANCE',
        dataToSave,
        `Attendance for ${record.className} on ${record.date}`,
        `SAVE_DAILY_ATTENDANCE__${docId}`
      );
    }
    return {
      success: true,
      queuedOffline: true,
      message: `Offline mode: Attendance for ${record.className} on ${record.date} saved to local queue and will auto-sync when online!`,
      record: dataToSave
    };
  }

  try {
    const docRef = doc(db, 'attendance', docId);

    // Entry-level merge with any existing record for the same day
    try {
      const existingSnap = await Promise.race([
        getDoc(docRef),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Read timeout')), 5000))
      ]);
      if (existingSnap.exists()) {
        const existingData = existingSnap.data() as DailyAttendanceRecord;
        const entryMap = new Map<string, AttendanceEntry>();
        (existingData.entries || []).forEach((e) => {
          entryMap.set(e.studentId.toUpperCase().trim(), e);
        });
        (record.entries || []).forEach((e) => {
          entryMap.set(e.studentId.toUpperCase().trim(), e);
        });
        const mergedEntries = Array.from(entryMap.values());
        dataToSave.entries = mergedEntries;
        dataToSave.totalPresent = mergedEntries.filter((e) => e.status === 'Present').length;
        dataToSave.totalAbsent = mergedEntries.filter((e) => e.status === 'Absent').length;
        dataToSave.totalLate = mergedEntries.filter((e) => e.status === 'Late').length;
        dataToSave.totalExcused = mergedEntries.filter((e) => e.status === 'Excused').length;
      }
    } catch {}

    await Promise.race([
      setDoc(docRef, dataToSave, { merge: true }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Attendance network write timed out')), 10000)
      )
    ]);

    saveCachedAttendanceRecord(dataToSave);

    return {
      success: true,
      message: `Daily attendance for ${record.className} on ${record.date} saved successfully to Firestore!`,
      record: dataToSave
    };
  } catch (err: any) {
    console.warn('Attendance save interrupted, queueing to IndexedDB offline queue:', err);
    if (!options?.fromOfflineQueue) {
      await enqueueOfflineOperation(
        'SAVE_DAILY_ATTENDANCE',
        dataToSave,
        `Attendance for ${record.className} on ${record.date}`,
        `SAVE_DAILY_ATTENDANCE__${docId}`
      );
      return {
        success: true,
        queuedOffline: true,
        message: `Network unstable: Attendance for ${record.className} on ${record.date} saved to Offline Queue and will auto-sync!`,
        record: dataToSave
      };
    }
    return {
      success: false,
      message: `Failed to save attendance: ${err.message || 'Firebase error'}`
    };
  }
}

/**
 * Fetch Daily Attendance Records for a class, session, and term
 * Merges live Firestore records with any locally cached/queued offline attendance records
 */
export async function fetchAttendanceRecords(
  className: string,
  session: string,
  term: TermType
): Promise<DailyAttendanceRecord[]> {
  const localRecords = getCachedAttendanceRecords().filter(
    (data) =>
      isMatchingClass(data.className, className) &&
      (data.session === session || !data.session) &&
      data.term === term
  );

  try {
    const snap = await Promise.race([
      getDocs(collection(db, 'attendance')),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Attendance fetch timeout')), 10000)
      )
    ]);
    const recordMap = new Map<string, DailyAttendanceRecord>();

    localRecords.forEach((r) => {
      const id = r.id || getAttendanceDocId(r.className, r.session, r.term, r.date);
      recordMap.set(id, { ...r, id });
    });

    snap.forEach((d) => {
      const data = d.data() as DailyAttendanceRecord;
      if (
        isMatchingClass(data.className, className) &&
        (data.session === session || !data.session) &&
        data.term === term
      ) {
        const existingLocal = recordMap.get(d.id);
        if (
          !existingLocal ||
          (data.updatedAt || '') >= (existingLocal.updatedAt || '')
        ) {
          recordMap.set(d.id, {
            ...data,
            id: d.id
          });
        }
      }
    });

    const merged = Array.from(recordMap.values());
    return merged.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  } catch (err) {
    console.warn('Failed to fetch attendance records from Firestore, using local cache:', err);
    return localRecords.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  }
}

/**
 * Delete saved daily attendance records for a class, session and term.
 * Pass a `range` (inclusive YYYY-MM-DD dates) to clear only a day, week or month;
 * omit it to clear the whole term.
 */
export async function deleteAttendanceRecords(
  className: string,
  session: string,
  term: TermType,
  range?: { from: string; to: string }
): Promise<{ success: boolean; message: string; count: number }> {
  try {
    const records = await fetchAttendanceRecords(className, session, term);
    const toDelete = records.filter((r) => {
      if (!range) return true;
      const d = r.date || '';
      return d >= range.from && d <= range.to;
    });

    if (toDelete.length === 0) {
      return { success: true, message: 'No saved attendance found for that period.', count: 0 };
    }

    // Firestore batches are limited to 500 operations; chunk to stay well under.
    const CHUNK = 400;
    for (let i = 0; i < toDelete.length; i += CHUNK) {
      const batch = writeBatch(db);
      toDelete.slice(i, i + CHUNK).forEach((r) => {
        if (r.id) batch.delete(doc(db, 'attendance', r.id));
      });
      await batch.commit();
    }

    return {
      success: true,
      message: `Cleared ${toDelete.length} saved attendance record${toDelete.length === 1 ? '' : 's'}.`,
      count: toDelete.length
    };
  } catch (err: any) {
    console.error('Failed to delete attendance records:', err);
    return {
      success: false,
      message: `Failed to clear attendance: ${err.message || 'Firebase error'}`,
      count: 0
    };
  }
}

/**
 * Blank out Days Present / Days Opened on every pupil's report card for a class, session and term.
 */
export async function resetReportCardAttendance(
  className: string,
  session: string,
  term: TermType
): Promise<{ success: boolean; message: string; count: number }> {
  try {
    const stSnap = await getDocs(collection(db, 'students'));
    const classStudents: Student[] = [];
    stSnap.forEach((d) => {
      const st = d.data() as Student;
      if (isMatchingClass(st.Class, className)) classStudents.push(st);
    });

    if (classStudents.length === 0) {
      return { success: true, message: 'No pupils found in this class.', count: 0 };
    }

    const CHUNK = 400;
    for (let i = 0; i < classStudents.length; i += CHUNK) {
      const batch = writeBatch(db);
      classStudents.slice(i, i + CHUNK).forEach((student) => {
        batch.set(
          doc(db, 'summaries', getSummaryDocId(student.StudentID, session, term)),
          {
            StudentID: student.StudentID,
            Session: session,
            Term: term,
            DaysPresent: null,
            DaysOpened: null,
            UpdatedAt: new Date().toISOString()
          },
          { merge: true }
        );
      });
      await batch.commit();
    }

    return {
      success: true,
      message: `Days Present / Days Opened cleared from ${classStudents.length} report cards.`,
      count: classStudents.length
    };
  } catch (err: any) {
    console.error('Failed to reset report card attendance:', err);
    return {
      success: false,
      message: `Failed to reset report card attendance: ${err.message || 'Firebase error'}`,
      count: 0
    };
  }
}

/**
 * Sync / Tally Attendance directly onto student report cards (StudentSummary)
 * Computes Days Present & Days Opened and saves them to student summaries in Firestore
 */
export async function syncAttendanceToReportCards(
  className: string,
  session: string,
  term: TermType,
  options?: {
    defaultDaysOpened?: number;
    manualTallies?: Record<string, { daysPresent: number; daysOpened: number }>;
    fromOfflineQueue?: boolean;
  }
): Promise<{ success: boolean; message: string; count: number; queuedOffline?: boolean }> {
  try {
    // 1. Fetch students for this class (fallback to cached students if offline)
    let classStudents: Student[] = [];
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const cached = getCachedSchoolData();
      classStudents = (cached?.students || []).filter((st) => isMatchingClass(st.Class, className));
    } else {
      try {
        const stSnap = await Promise.race([
          getDocs(collection(db, 'students')),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Timeout')), 8000))
        ]);
        stSnap.forEach((d) => {
          const st = d.data() as Student;
          if (isMatchingClass(st.Class, className)) {
            classStudents.push(st);
          }
        });
      } catch {
        const cached = getCachedSchoolData();
        classStudents = (cached?.students || []).filter((st) => isMatchingClass(st.Class, className));
      }
    }

    if (classStudents.length === 0) {
      return { success: false, message: `No students found in ${className}.`, count: 0 };
    }

    // 2. Fetch daily attendance records if no manual override provided
    const dailyRecords = await fetchAttendanceRecords(className, session, term);
    const totalDaysRecorded = dailyRecords.length;
    const defaultDaysOpened = options?.defaultDaysOpened || (totalDaysRecorded > 0 ? totalDaysRecorded : 60);

    const batch = writeBatch(db);
    let updatedCount = 0;

    for (const student of classStudents) {
      let daysPresent = 0;
      let daysOpened = defaultDaysOpened;

      if (options?.manualTallies && options.manualTallies[student.StudentID]) {
        daysPresent = options.manualTallies[student.StudentID].daysPresent;
        daysOpened = options.manualTallies[student.StudentID].daysOpened || defaultDaysOpened;
      } else if (dailyRecords.length > 0) {
        // Tally from daily records
        daysPresent = dailyRecords.filter((rec) => {
          const entry = rec.entries?.find(
            (e) => (e.studentId || '').toLowerCase() === student.StudentID.toLowerCase()
          );
          return entry && (entry.status === 'Present' || entry.status === 'Late');
        }).length;
        daysOpened = Math.max(dailyRecords.length, defaultDaysOpened);
      } else {
        daysPresent = 0;
      }

      const summaryDocId = getSummaryDocId(student.StudentID, session, term);
      const summaryDocRef = doc(db, 'summaries', summaryDocId);

      batch.set(
        summaryDocRef,
        {
          StudentID: student.StudentID,
          Session: session,
          Term: term,
          DaysPresent: daysPresent,
          DaysOpened: daysOpened,
          UpdatedAt: new Date().toISOString()
        },
        { merge: true }
      );
      updatedCount++;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new Error('Offline mode');
    }

    if (updatedCount > 0) {
      await Promise.race([
        batch.commit(),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Sync write timeout')), 10000))
      ]);
    }

    return {
      success: true,
      message: `Successfully tallied attendance (Days Present & Days Opened) for ${updatedCount} pupils in ${className} directly onto their report cards!`,
      count: updatedCount
    };
  } catch (err: any) {
    console.warn('Attendance tally sync interrupted, queueing to IndexedDB offline queue:', err);
    if (!options?.fromOfflineQueue) {
      const dedupeKey = `SYNC_ATTENDANCE__${getClassDocId(className)}__${session}__${term}`;
      await enqueueOfflineOperation(
        'SYNC_ATTENDANCE_TO_REPORT_CARDS',
        {
          className,
          session,
          term,
          options: {
            defaultDaysOpened: options?.defaultDaysOpened,
            manualTallies: options?.manualTallies
          }
        },
        `Tally attendance onto report cards for ${className} (${term}, ${session})`,
        dedupeKey
      );
      return {
        success: true,
        queuedOffline: true,
        message: `Offline mode: Attendance tally for ${className} queued locally and will auto-sync to report cards when internet returns!`,
        count: 0
      };
    }
    return {
      success: false,
      message: `Failed to tally attendance: ${err.message || 'Firebase error'}`,
      count: 0
    };
  }
}

let activeOfflineSyncPromise: Promise<{
  syncedCount: number;
  remainingCount: number;
}> | null = null;

/**
 * Replay all pending score & attendance operations from the IndexedDB Offline Queue
 * Uses a singleton mutex lock so concurrent triggers never race or duplicate writes
 */
export async function processOfflineSyncQueue(): Promise<{
  syncedCount: number;
  remainingCount: number;
}> {
  if (activeOfflineSyncPromise) {
    return activeOfflineSyncPromise;
  }

  activeOfflineSyncPromise = (async () => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const pending = await getOfflineQueueItems();
      return { syncedCount: 0, remainingCount: pending.length };
    }

    const items = await getOfflineQueueItems();
    if (items.length === 0) {
      return { syncedCount: 0, remainingCount: 0 };
    }

    setOfflineSyncingState(true);
    let syncedCount = 0;

    try {
      for (const item of items) {
        let success = false;
        try {
          if (item.type === 'SAVE_REPORT_CARD') {
            const res = await saveStudentReportCard(item.payload, { fromOfflineQueue: true });
            success = res.success && !res.queuedOffline;
          } else if (item.type === 'SAVE_BATCH_SCORES') {
            const res = await saveBatchSubjectScores(item.payload, { fromOfflineQueue: true });
            success = res.success && !res.queuedOffline;
          } else if (item.type === 'SAVE_DAILY_ATTENDANCE') {
            const res = await saveDailyAttendance(item.payload, { fromOfflineQueue: true });
            success = res.success && !res.queuedOffline;
          } else if (item.type === 'SYNC_ATTENDANCE_TO_REPORT_CARDS') {
            const { className, session, term, options } = item.payload;
            const res = await syncAttendanceToReportCards(className, session, term, {
              ...options,
              fromOfflineQueue: true
            });
            success = res.success && !res.queuedOffline;
          }
        } catch (err: any) {
          await updateOfflineQueueItem({
            ...item,
            retryCount: (item.retryCount || 0) + 1,
            lastError: err?.message || 'Sync error'
          });
        }

        if (success) {
          await removeOfflineQueueItem(item.id);
          syncedCount++;
        } else {
          await updateOfflineQueueItem({
            ...item,
            retryCount: (item.retryCount || 0) + 1
          });
        }
      }
    } finally {
      setOfflineSyncingState(false);
    }

    const remaining = await getOfflineQueueItems();
    return { syncedCount, remainingCount: remaining.length };
  })();

  try {
    return await activeOfflineSyncPromise;
  } finally {
    activeOfflineSyncPromise = null;
  }
}

/**
 * Execute Session Rollover & Promotion Engine
 * Promotes students (e.g. Basic 1 → Basic 2, JSS 3 → SSS 1), archives graduating classes (SSS 3 → Graduated Alumni),
 * updates student classes in Firestore, updates student summary promotion decisions, and logs the execution.
 */
export async function executeSessionRollover(options: {
  currentSession: string;
  nextSession: string;
  studentDecisions: RolloverStudentDecision[];
  executedBy?: string;
  notes?: string;
}): Promise<{
  success: boolean;
  message: string;
  summary: {
    total: number;
    promoted: number;
    repeated: number;
    graduated: number;
  };
}> {
  try {
    const { currentSession, nextSession, studentDecisions, executedBy, notes } = options;
    if (!studentDecisions || studentDecisions.length === 0) {
      return {
        success: false,
        message: 'No student promotion decisions provided for rollover.',
        summary: { total: 0, promoted: 0, repeated: 0, graduated: 0 }
      };
    }

    const stSnap = await getDocs(collection(db, 'students'));
    const studentDocMap = new Map<string, any>();
    stSnap.forEach((d) => {
      const data = d.data() as Student;
      studentDocMap.set(data.StudentID.toUpperCase().trim(), d.ref);
    });

    const batch = writeBatch(db);
    let promoted = 0;
    let repeated = 0;
    let graduated = 0;

    for (const dec of studentDecisions) {
      const cleanId = dec.studentId.toUpperCase().trim();
      const stRef = studentDocMap.get(cleanId);
      if (!stRef) continue;

      let newClass = dec.currentClass;
      let finalDecisionText = dec.promotionDecisionText || 'Promoted';

      if (dec.action === 'Promote' || dec.action === 'PromoteOnTrial' || dec.action === 'Custom') {
        newClass = dec.targetClass;
        finalDecisionText = `Promoted to ${dec.targetClass}`;
        promoted++;
      } else if (dec.action === 'Repeat') {
        newClass = dec.currentClass;
        finalDecisionText = `Advised to Repeat ${dec.currentClass}`;
        repeated++;
      } else if (dec.action === 'Graduate') {
        newClass = 'Graduated (Alumni)';
        finalDecisionText = 'Graduated';
        graduated++;
      }

      // Update Student's enrolled class in students collection
      batch.update(stRef, {
        Class: newClass,
        UpdatedAt: new Date().toISOString()
      });

      // Save promotion decision in currentSession's Third Term StudentSummary
      const summaryDocId = getSummaryDocId(dec.studentId, currentSession, 'Third Term');
      const summaryDocRef = doc(db, 'summaries', summaryDocId);
      batch.set(
        summaryDocRef,
        {
          StudentID: dec.studentId,
          Session: currentSession,
          Term: 'Third Term' as TermType,
          PromotionDecision: finalDecisionText,
          UpdatedAt: new Date().toISOString()
        },
        { merge: true }
      );
    }

    // Save Rollover History Log in settings/rollover_history
    const historyDocId = `rollover_${currentSession.replace(/[^a-zA-Z0-9]/g, '_')}_to_${nextSession.replace(/[^a-zA-Z0-9]/g, '_')}_${Date.now()}`;
    const historyRef = doc(db, 'settings', 'rollover_history');
    const historySnap = await getDoc(historyRef);
    const existingLogs: RolloverHistoryRecord[] = historySnap.exists() ? (historySnap.data()?.logs || []) : [];

    const newLog: RolloverHistoryRecord = {
      id: historyDocId,
      timestamp: new Date().toISOString(),
      fromSession: currentSession,
      toSession: nextSession,
      promotedCount: promoted,
      repeatedCount: repeated,
      graduatedCount: graduated,
      executedBy: executedBy || 'Administrator',
      notes: notes || `Annual Rollover from ${currentSession} to ${nextSession}`
    };

    batch.set(historyRef, {
      logs: [newLog, ...existingLogs],
      lastRollover: newLog,
      currentActiveSession: nextSession,
      updatedAt: new Date().toISOString()
    }, { merge: true });

    await batch.commit();

    return {
      success: true,
      message: `Academic Session Rollover Completed! Successfully transitioned ${promoted} pupils to next grade level, held ${repeated} repeaters, and archived ${graduated} graduating pupils into Alumni.`,
      summary: {
        total: studentDecisions.length,
        promoted,
        repeated,
        graduated
      }
    };
  } catch (err: any) {
    console.error('Failed to execute session rollover:', err);
    return {
      success: false,
      message: `Failed to execute session rollover: ${err.message || 'Firebase error'}`,
      summary: { total: 0, promoted: 0, repeated: 0, graduated: 0 }
    };
  }
}

/**
 * Fetch Session Rollover Logs & History
 */
export async function fetchRolloverHistory(): Promise<RolloverHistoryRecord[]> {
  try {
    const historyRef = doc(db, 'settings', 'rollover_history');
    const snap = await getDoc(historyRef);
    if (snap.exists() && snap.data()?.logs) {
      return snap.data()?.logs as RolloverHistoryRecord[];
    }
    return [];
  } catch (err) {
    console.warn('Failed to fetch rollover history from Firebase:', err);
    return [];
  }
}

/**
 * Get Cached Website Configuration immediately from localStorage
 */
export function getCachedWebsiteConfig(): WebsiteConfig | null {
  try {
    const cached =
      safeStorage.getItem(WEBSITE_CACHE_KEY) ||
      safeStorage.getItem('school_branding_config') ||
      safeStorage.getItem('school_website_config_cache');
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed) {
        if (
          parsed.schoolName &&
          (parsed.schoolName.includes('Supreme') ||
           parsed.schoolName.includes('Eminent') ||
           parsed.schoolName.includes('ERCA'))
        ) {
          safeStorage.removeItem(WEBSITE_CACHE_KEY);
          safeStorage.removeItem('school_branding_config');
          safeStorage.removeItem('school_website_config_cache');
          return DEFAULT_WEBSITE_CONFIG;
        }
        if (parsed.enableFacilities === undefined) {
          parsed.enableFacilities = false;
        }
        if (parsed.enableGallery === undefined) {
          parsed.enableGallery = false;
        }
        if (!parsed.gallery || parsed.gallery.length === 0) {
          parsed.gallery = DEFAULT_WEBSITE_CONFIG.gallery;
        }
        return {
          ...DEFAULT_WEBSITE_CONFIG,
          ...parsed
        };
      }
    }
  } catch {}
  return DEFAULT_WEBSITE_CONFIG;
}

/**
 * Recursively strips any undefined values from an object before passing to Firestore setDoc/updateDoc.
 * Firestore strictly rejects undefined field values.
 */
export function cleanFirestorePayload<T>(obj: T): T {
  if (obj === null || obj === undefined) {
    return (obj === undefined ? '' : null) as unknown as T;
  }
  if (Array.isArray(obj)) {
    return obj.map((item) => cleanFirestorePayload(item)) as unknown as T;
  }
  if (typeof obj === 'object') {
    const cleaned: Record<string, any> = {};
    for (const [key, value] of Object.entries(obj)) {
      if (value !== undefined) {
        cleaned[key] = cleanFirestorePayload(value);
      } else {
        cleaned[key] = ''; // Convert undefined fields to empty string instead of undefined
      }
    }
    return cleaned as T;
  }
  return obj;
}

/**
 * Fetch Public Website Configuration from Firestore
 */
export async function fetchWebsiteConfig(): Promise<WebsiteConfig> {
  try {
    const websiteDocRef = doc(db, 'settings', 'website_config');
    const snap = await getDoc(websiteDocRef);
    if (snap.exists()) {
      const data = snap.data() as WebsiteConfig;
      // Merge with defaults to ensure all required fields and facilities exist
      const merged: WebsiteConfig = {
        ...DEFAULT_WEBSITE_CONFIG,
        ...data,
        stampLogoUrl: data.stampLogoUrl || DEFAULT_WEBSITE_CONFIG.stampLogoUrl || '',
        enableFacilities: data.enableFacilities === true,
        enableGallery: data.enableGallery === true,
        facilities: data.facilities && data.facilities.length > 0 ? data.facilities : DEFAULT_WEBSITE_CONFIG.facilities,
        gallery: data.gallery && data.gallery.length > 0 ? data.gallery : DEFAULT_WEBSITE_CONFIG.gallery,
        programmes: data.programmes && data.programmes.length > 0 ? data.programmes : DEFAULT_WEBSITE_CONFIG.programmes,
        values: data.values && data.values.length > 0 ? data.values : DEFAULT_WEBSITE_CONFIG.values,
        announcements: data.announcements && data.announcements.length > 0 ? data.announcements : DEFAULT_WEBSITE_CONFIG.announcements
      };

      safeStorage.setItem(WEBSITE_CACHE_KEY, JSON.stringify(merged));
      saveSchoolBrandingLocally(merged);
      applySchoolThemeToDocument(getActiveSchoolConfig(merged));
      return merged;
    }

    // If not yet saved in Firestore, store defaults
    await setDoc(websiteDocRef, cleanFirestorePayload(DEFAULT_WEBSITE_CONFIG), { merge: true });
    safeStorage.setItem(WEBSITE_CACHE_KEY, JSON.stringify(DEFAULT_WEBSITE_CONFIG));
    saveSchoolBrandingLocally(DEFAULT_WEBSITE_CONFIG);
    applySchoolThemeToDocument(getActiveSchoolConfig(DEFAULT_WEBSITE_CONFIG));
    return DEFAULT_WEBSITE_CONFIG;
  } catch (err) {
    console.warn('Failed to fetch website config from Firestore, loading local cache:', err);
    try {
      const cached = safeStorage.getItem(WEBSITE_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed) {
          saveSchoolBrandingLocally(parsed);
          applySchoolThemeToDocument(getActiveSchoolConfig(parsed));
          return parsed;
        }
      }
    } catch {}
    return DEFAULT_WEBSITE_CONFIG;
  }
}

/**
 * Save & Publish Website Configuration to Firestore Live Website
 */
export async function saveWebsiteConfig(
  config: Partial<WebsiteConfig> | WebsiteConfig,
  publishedBy = 'Administrator'
): Promise<{ success: boolean; message: string; config: WebsiteConfig }> {
  const buildMergedWebsiteConfig = (existingDoc: Partial<WebsiteConfig> | null): WebsiteConfig => {
    const cachedBase = getCachedWebsiteConfig() || DEFAULT_WEBSITE_CONFIG;
    const base: WebsiteConfig = {
      ...DEFAULT_WEBSITE_CONFIG,
      ...cachedBase,
      ...(existingDoc || {})
    };

    const pickArray = <T>(incoming: T[] | undefined, fallback: T[] | undefined): T[] =>
      Array.isArray(incoming) ? incoming : Array.isArray(fallback) ? fallback : [];

    return {
      ...base,
      ...config,
      stampLogoUrl: config.stampLogoUrl !== undefined ? config.stampLogoUrl : base.stampLogoUrl || '',
      enableFacilities:
        config.enableFacilities !== undefined ? config.enableFacilities : base.enableFacilities === true,
      enableGallery:
        config.enableGallery !== undefined ? config.enableGallery : base.enableGallery === true,
      facilities: pickArray(config.facilities, base.facilities),
      gallery: pickArray(config.gallery, base.gallery),
      programmes: pickArray(config.programmes, base.programmes),
      values: pickArray(config.values, base.values),
      announcements: pickArray(config.announcements, base.announcements),
      adminSecretCode:
        config.adminSecretCode !== undefined ? config.adminSecretCode : base.adminSecretCode,
      lastPublishedAt: new Date().toISOString(),
      lastPublishedBy: publishedBy
    };
  };

  try {
    const websiteDocRef = doc(db, 'settings', 'website_config');
    let remoteExisting: Partial<WebsiteConfig> | null = null;
    try {
      const existingSnap = await getDoc(websiteDocRef);
      if (existingSnap.exists()) {
        remoteExisting = existingSnap.data() as WebsiteConfig;
      }
    } catch {
      // Fall back cleanly to cached base when offline or unreadable
    }

    const updatedConfig = buildMergedWebsiteConfig(remoteExisting);
    const cleanPayload = cleanFirestorePayload(updatedConfig);
    await setDoc(websiteDocRef, cleanPayload, { merge: true });

    safeStorage.setItem(WEBSITE_CACHE_KEY, JSON.stringify(updatedConfig));
    saveSchoolBrandingLocally(updatedConfig);
    applySchoolThemeToDocument(getActiveSchoolConfig(updatedConfig));

    return {
      success: true,
      message: 'Website changes and branding updates successfully published to the live school website!',
      config: updatedConfig
    };
  } catch (err: any) {
    console.error('Failed to publish website config to Firestore:', err);
    const merged = buildMergedWebsiteConfig(null);
    safeStorage.setItem(WEBSITE_CACHE_KEY, JSON.stringify(merged));
    saveSchoolBrandingLocally(merged);
    applySchoolThemeToDocument(getActiveSchoolConfig(merged));
    return {
      success: true,
      message: 'Website configuration saved to local cache (Supabase offline).',
      config: merged
    };
  }
}

/**
 * Reset Website Configuration back to default template preset
 */
export async function resetWebsiteConfig(): Promise<{ success: boolean; message: string; config: WebsiteConfig }> {
  try {
    const websiteDocRef = doc(db, 'settings', 'website_config');
    await setDoc(websiteDocRef, cleanFirestorePayload(DEFAULT_WEBSITE_CONFIG), { merge: false });

    safeStorage.setItem(WEBSITE_CACHE_KEY, JSON.stringify(DEFAULT_WEBSITE_CONFIG));

    return {
      success: true,
      message: 'Website content and facilities successfully reset to default template.',
      config: DEFAULT_WEBSITE_CONFIG
    };
  } catch (err: any) {
    console.error('Failed to reset website config in Firestore:', err);
    safeStorage.setItem(WEBSITE_CACHE_KEY, JSON.stringify(DEFAULT_WEBSITE_CONFIG));
    return {
      success: true,
      message: 'Website content reset locally.',
      config: DEFAULT_WEBSITE_CONFIG
    };
  }
}

export async function authenticateStaff(
  username: string,
  password: string,
  teachersFallback: Teacher[] = [],
  studentsFallback: Student[] = []
): Promise<
  | { kind: 'staff'; teacher: Teacher }
  | { kind: 'student'; student: Student }
  | { kind: 'switch_to_student'; message: string }
  | { kind: 'error'; message: string }
> {
  const cleanUsername = username.trim();
  const cleanPassword = password.trim();
  if (!cleanUsername || !cleanPassword) {
    return { kind: 'error', message: 'Please enter both your login ID/username and password.' };
  }

  const rpcRes = await verifyPortalLoginRpc('staff', cleanUsername, cleanPassword);
  if (rpcRes.supported) {
    if (rpcRes.ok === true) {
      const raw = rpcRes.account as Partial<Teacher>;
      const role: 'admin' | 'teacher' =
        raw.Role === 'admin' || String(raw.Username || rpcRes.docId).toLowerCase() === 'admin'
          ? 'admin'
          : 'teacher';
      const teacher = stripClientCredentials<Teacher>({
        ...raw,
        Username: String(raw.Username || rpcRes.docId),
        Password: '',
        FullName: raw.FullName || (role === 'admin' ? 'Portal Administrator' : 'Class Teacher'),
        ClassAssigned: role === 'admin' ? 'Admin' : String(raw.ClassAssigned || ''),
        Role: role
      });
      return { kind: 'staff', teacher };
    } else {
      if (rpcRes.reason === 'wrong_password') {
        return { kind: 'error', message: 'Incorrect password. Please verify your credentials and try again.' };
      }

      // Check if the user accidentally entered a Student ID on the Staff tab
      if (rpcRes.reason === 'not_found') {
        const stRpc = await verifyPortalLoginRpc('student', cleanUsername, cleanPassword);
        if (stRpc.supported) {
          if (stRpc.ok === true) {
            return {
              kind: 'student',
              student: stripClientCredentials(stRpc.account as Student)
            };
          } else if (stRpc.reason === 'wrong_password') {
            return { kind: 'switch_to_student', message: 'Incorrect password. Please try again.' };
          }
        }
        return { kind: 'error', message: 'Staff account not found. Please verify your username and password.' };
      }

      return { kind: 'error', message: rpcRes.message || 'Authentication failed. Please try again.' };
    }
  }

  // Fallback client-side verification before Hardened Auth SQL is applied in Supabase
  const hasAnyAdminInDb = teachersFallback.some((t) => t.Role === 'admin');
  const isTryingMasterAdmin = cleanUsername.toLowerCase() === 'admin';

  if (isTryingMasterAdmin) {
    const explicitAdmin =
      teachersFallback.find(
        (t) => String(t.Username ?? '').trim().toLowerCase() === 'admin' && t.Role === 'admin'
      ) || teachersFallback.find((t) => String(t.Username ?? '').trim().toLowerCase() === 'admin');

    const adminAccount =
      explicitAdmin ||
      (!hasAnyAdminInDb
        ? {
            Username: 'admin',
            Password: 'admin',
            ClassAssigned: 'Admin',
            FullName: 'Portal Administrator',
            Role: 'admin' as const
          }
        : null);

    if (adminAccount) {
      const actualAdminPass = String(adminAccount.Password ?? '').trim() || 'admin';
      if (cleanPassword === actualAdminPass) {
        return { kind: 'staff', teacher: { ...adminAccount, Role: 'admin', ClassAssigned: 'Admin' } };
      }
      return { kind: 'error', message: 'Incorrect administrator password. Please try again.' };
    }
  }

  let matched = teachersFallback.find(
    (t) => String(t.Username ?? '').trim().toLowerCase() === cleanUsername.toLowerCase()
  );

  if (!matched) {
    matched = teachersFallback.find(
      (t) =>
        t.Role !== 'admin' &&
        t.PreviousUsernames?.some((u) => u.toLowerCase() === cleanUsername.toLowerCase())
    );
  }

  if (!matched) {
    const normalizedInput = cleanUsername.toLowerCase().replace(/[\s._-]/g, '').replace(/^teacher/, '');
    matched = teachersFallback.find((t) => {
      if (t.Role === 'admin') return false;
      const normalizedClass = String(t.ClassAssigned ?? '').toLowerCase().replace(/[\s._-]/g, '');
      return (
        normalizedClass === normalizedInput ||
        isMatchingClass(t.ClassAssigned, cleanUsername) ||
        cleanUsername.toLowerCase() === `teacher_${normalizedClass}`
      );
    });
  }

  if (matched) {
    if (matched.Role === 'admin') {
      const actualAdminPass = (matched.Password || 'admin').trim();
      if (cleanPassword === actualAdminPass) {
        return { kind: 'staff', teacher: { ...matched, Role: 'admin', ClassAssigned: 'Admin' } };
      }
      return { kind: 'error', message: 'Incorrect administrator password. Please try again.' };
    }
    const actualTeacherPass = String(matched.Password ?? '').trim() || 'password123';
    if (cleanPassword === actualTeacherPass) {
      return { kind: 'staff', teacher: { ...matched, Role: 'teacher', ClassAssigned: matched.ClassAssigned } };
    }
    return { kind: 'error', message: 'Incorrect password. Please verify your credentials and try again.' };
  }

  const cleanStudentInputId = cleanUsername.toLowerCase().replace(/[\s/_-]/g, '');
  const potentialStudent = studentsFallback.find((s) => {
    const sId = String(s.StudentID ?? '').trim().toLowerCase().replace(/[\s/_-]/g, '');
    return sId === cleanStudentInputId || String(s.StudentID ?? '').toLowerCase() === cleanUsername.toLowerCase();
  });

  if (potentialStudent) {
    const actualPass = String(potentialStudent.Password ?? 'password').trim();
    if (cleanPassword === actualPass) {
      return { kind: 'student', student: potentialStudent };
    }
    return { kind: 'switch_to_student', message: 'Incorrect password. Please try again.' };
  }

  return { kind: 'error', message: 'Staff account not found. Please verify your username and password.' };
}

export async function authenticateStudent(
  studentId: string,
  password: string,
  studentsFallback: Student[] = []
): Promise<{ ok: true; student: Student } | { ok: false; message: string }> {
  const cleanId = studentId.trim();
  const cleanPassword = password.trim();
  if (!cleanId || !cleanPassword) {
    return { ok: false, message: 'Please enter both your Student ID and password.' };
  }

  const rpcRes = await verifyPortalLoginRpc('student', cleanId, cleanPassword);
  if (rpcRes.supported) {
    if (rpcRes.ok === true) {
      return {
        ok: true,
        student: stripClientCredentials(rpcRes.account as Student)
      };
    } else {
      if (rpcRes.reason === 'wrong_password') {
        return { ok: false, message: 'Incorrect password entered. Please check your password and try again.' };
      }
      if (rpcRes.reason === 'not_found') {
        const prefix = (getActiveSchoolConfig().studentIdPrefixPrimary || 'CNS').toUpperCase();
        return {
          ok: false,
          message: `Student account not found. Please verify your Student ID (e.g., ${prefix}/2026/001).`
        };
      }
      return { ok: false, message: rpcRes.message || 'Failed to verify student credentials.' };
    }
  }

  const normalizedInputId = cleanId.toLowerCase().replace(/[\s/_-]/g, '');
  const matchedStudent = studentsFallback.find((s) => {
    const sId = String(s.StudentID ?? '').trim().toLowerCase().replace(/[\s/_-]/g, '');
    return sId === normalizedInputId || String(s.StudentID ?? '').toLowerCase() === cleanId.toLowerCase();
  });

  if (!matchedStudent) {
    const prefix = (getActiveSchoolConfig().studentIdPrefixPrimary || 'CNS').toUpperCase();
    return {
      ok: false,
      message: `Student account not found. Please verify your Student ID (e.g., ${prefix}/2026/001).`
    };
  }

  const actualPass = String(matchedStudent.Password ?? '').trim() || 'password';
  if (cleanPassword === actualPass) {
    return { ok: true, student: matchedStudent };
  }

  return { ok: false, message: 'Incorrect password entered. Please check your password and try again.' };
}

/**
 * Alias object export for seamless compatibility
 */
export const FirebaseService = {
  isConfigured: () => isConfigured,
  isHardenedAuthActive,
  refreshAuthModeStatus,
  verifyPortalSession: verifyPortalSessionRpc,
  logoutPortalSession: logoutPortalSessionRpc,
  authenticateStaff,
  authenticateStudent,
  changeOwnPortalPassword: changeOwnPortalPasswordRpc,
  loadAllData,
  fetchClasses,
  saveClass,
  deleteClass,
  updateClass,
  fetchFreshStudentData,
  saveStudentReportCard,
  ensureReportCardVerificationToken,
  saveBatchSubjectScores,
  deleteStudentReportCard,
  saveStudent,
  updateStudentProfileAndIdentifier,
  promoteClassStudents,
  resetAllStaffPasswords,
  addStudent,
  createStudentWithNextId,
  getNextStudentIdPreview,
  isSecondaryClass,
  STUDENT_ID_PREFIX,
  SECONDARY_STUDENT_ID_PREFIX,
  deleteStudent,
  bulkUploadStudents,
  createSchoolBackup,
  restoreSchoolBackup,
  addSubject,
  deleteSubject,
  renameSubject,
  exportJuniorSecondaryCurriculum,
  updateTeacherCredentials,
  createTeacher,
  deleteTeacher,
  resetClassStudentPasswords,
  updateStudentPassword,
  getPublishedRecords,
  isClassResultPublished,
  subscribeToPublishedRecords,
  setClassPublishStatus,
  fetchGradingScales,
  saveGradingScales,
  fetchScoringConfig,
  fetchAllScoringConfigs,
  saveScoringConfig,
  saveDailyAttendance,
  fetchAttendanceRecords,
  deleteAttendanceRecords,
  resetReportCardAttendance,
  syncAttendanceToReportCards,
  processOfflineSyncQueue,
  getOfflineQueueItems,
  subscribeToOfflineQueue,
  executeSessionRollover,
  fetchRolloverHistory,
  getCachedWebsiteConfig,
  fetchWebsiteConfig,
  saveWebsiteConfig,
  resetWebsiteConfig,
  clearAllMockData,
  seedInitialDatabase,
  getDatabaseStats
};

// Also export as SheetService alias so any residual imports resolve cleanly
export const SheetService = FirebaseService;
export const INITIAL_MOCK_SUBJECTS = INITIAL_DEFAULT_SUBJECTS;
