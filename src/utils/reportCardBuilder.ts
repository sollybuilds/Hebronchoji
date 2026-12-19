// src/utils/reportCardBuilder.ts
//
// Single source of truth for building ReportCardSheet props.
// Used by StudentReportCardModal (one pupil) and BulkReportCardPrintModal
// (whole class). Output is identical either way.

import type {
  PublishedRecord,
  Student,
  SubjectScore,
  StudentSummary,
  SubjectRule,
  TermType,
  WebsiteConfig,
} from '../types';
import type { ReportCardSheetProps } from '../components/ReportCardSheet';
import {
  getScoringConfig,
  getAuthoritativeSubjectsForClass,
  getEffectiveSubjectsForStudent,
  findScoreForSubject,
  getSubjectScoreTotal,
  getGradeAndRemark,
  calculateStudentOverallAverage,
  computeClassRankings,
  computeSubjectPositionsForStudent,
  isMatchingClass,
  isMatchingStudentId,
  isMatchingTerm,
  isMatchingSession,
  isMatchingSubject,
  normalizeClassIdentifier,
} from './grading';
import {
  resolveRemark,
  getAutoTeacherRemark,
  getAutoPrincipalRemark,
} from './reportRemarks';
import {
  getActiveSchoolConfig,
  getReportCardWebsiteDisplay,
  type SchoolTemplateConfig,
} from '../config/schoolConfig';
import { safeStorage } from './safeStorage';

// ---------------------------------------------------------------------------
// Types derived from the real functions (no guessed element types)
// ---------------------------------------------------------------------------

export type ClassSubjects = ReturnType<typeof getAuthoritativeSubjectsForClass>;
export type ClassRankings = ReturnType<typeof computeClassRankings>;

export interface ClassReportContext {
  classPeers: Student[];
  classSubjects: ClassSubjects;
  rankings: ClassRankings;
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function cleanStudentId(studentId: string): string {
  return String(studentId ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_');
}

function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function capitalizeFirst(value: string): string {
  return value.length === 0 ? value : value[0].toUpperCase() + value.slice(1);
}

/** Empty or invalid input -> today's date. YYYY-MM-DD is parsed at noon so the
 *  day never shifts across time zones. */
function formatDate(value?: string | null): string {
  if (!value) return new Date().toLocaleDateString();
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const parsed = dateOnly ? new Date(`${value}T12:00:00`) : new Date(value);
  return Number.isNaN(parsed.getTime())
    ? new Date().toLocaleDateString()
    : parsed.toLocaleDateString();
}

/** Finds the newest matching PublishedRecord for a class, term, and session. */
export function findPublishedRecord(
  publishedRecords: PublishedRecord[] | undefined,
  className: string,
  term: TermType,
  session: string,
): PublishedRecord | undefined {
  if (!className || !publishedRecords || publishedRecords.length === 0) {
    return undefined;
  }
  const cleanClass = normalizeClassIdentifier(className);
  const cleanTerm = (term || '').trim().toLowerCase();
  const cleanSession = (session || '')
    .trim()
    .toLowerCase()
    .replace(/academic\s*session/g, '')
    .replace(/session/g, '')
    .trim();

  for (let i = publishedRecords.length - 1; i >= 0; i--) {
    const r = publishedRecords[i];
    const rClass = normalizeClassIdentifier(r.className);
    const rTerm = (r.term || '').trim().toLowerCase();
    const rSession = (r.session || '')
      .trim()
      .toLowerCase()
      .replace(/academic\s*session/g, '')
      .replace(/session/g, '')
      .trim();

    const classMatches = rClass === cleanClass || isMatchingClass(r.className, className);
    const termMatches =
      !rTerm ||
      !cleanTerm ||
      rTerm === cleanTerm ||
      rTerm.includes(cleanTerm) ||
      cleanTerm.includes(rTerm);
    const sessionMatches =
      !rSession ||
      !cleanSession ||
      rSession === cleanSession ||
      rSession.includes(cleanSession) ||
      cleanSession.includes(rSession);

    if (classMatches && termMatches && sessionMatches) {
      return r;
    }
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Class-wide context — compute ONCE per class, reuse for every pupil
// ---------------------------------------------------------------------------

export function prepareClassReportData(input: {
  className: string;
  students: Student[];
  subjectsList: SubjectRule[];
  allScores: SubjectScore[];
  session: string;
  term: TermType;
}): ClassReportContext {
  const { className, students, subjectsList, allScores, session, term } = input;

  const classPeers = (students || []).filter((s) => s && isMatchingClass(s.Class, className));

  // NO religious-studies choice — one general "CRS/IRS" subject for everyone.
  const classSubjects = getAuthoritativeSubjectsForClass(className, subjectsList);

  // Rankings use the CLASS-WIDE subject list, computed once per class.
  const rankings = computeClassRankings(
    classPeers,
    allScores,
    session,
    term,
    classSubjects,
    subjectsList,
  );

  return { classPeers, classSubjects, rankings };
}

// ---------------------------------------------------------------------------
// Lookups (also used by the bulk modal for skip logic and tokens)
// ---------------------------------------------------------------------------

export function findStudentSummary(
  student: Student,
  allSummaries: StudentSummary[],
  session: string,
  term: TermType,
): StudentSummary | undefined {
  return (allSummaries || []).find(
    (s) =>
      s &&
      isMatchingStudentId(s.StudentID, student.StudentID) &&
      isMatchingTerm(s.Term, term) &&
      isMatchingSession(s.Session, session),
  );
}

export function findStudentScores(
  student: Student,
  allScores: SubjectScore[],
  session: string,
  term: TermType,
): SubjectScore[] {
  return (allScores || []).filter(
    (s) =>
      s &&
      isMatchingStudentId(s.StudentID, student.StudentID) &&
      isMatchingTerm(s.Term, term) &&
      isMatchingSession(s.Session, session),
  );
}

/** A pupil has report data only if a matching summary exists OR at least one
 *  score matches the pupil, term and session. */
export function hasReportData(
  student: Student,
  allScores: SubjectScore[],
  allSummaries: StudentSummary[],
  session: string,
  term: TermType,
): boolean {
  return (
    Boolean(findStudentSummary(student, allSummaries, session, term)) ||
    findStudentScores(student, allScores, session, term).length > 0
  );
}

// ---------------------------------------------------------------------------
// The shared builder
// ---------------------------------------------------------------------------

export interface BuildReportCardSheetInput {
  student: Student;
  context: ClassReportContext;
  allScores: SubjectScore[];
  allSummaries: StudentSummary[];
  session: string;
  term: TermType;
  publishedDate?: string | null;
  websiteConfig?: WebsiteConfig | null;
  schoolConfig?: Partial<SchoolTemplateConfig>;
  /** null/undefined = still being created; '' = creation failed. */
  verificationToken?: string | null;
  verificationFailed?: boolean;
  /** Optional photo URL override (e.g. immediately after uploading in modal). */
  photoUrlOverride?: string | null;
}

export interface BuiltReportCard {
  sheetProps: ReportCardSheetProps;
  hasData: boolean;
}

const CONDUCT_TRAITS: ReadonlyArray<{ key: string; label: string }> = [
  { key: 'politeness', label: 'Politeness / Conduct' },
  { key: 'punctuality', label: 'Punctuality' },
  { key: 'neatness', label: 'Neatness' },
  { key: 'honesty', label: 'Honesty' },
  { key: 'attentiveness', label: 'Attentiveness' },
  { key: 'selfControl', label: 'Self-Control' },
];

export function buildReportCardSheetProps(
  input: BuildReportCardSheetInput,
): BuiltReportCard {
  const {
    student,
    context,
    allScores,
    allSummaries,
    session,
    term,
    publishedDate,
    websiteConfig,
    schoolConfig,
    verificationToken,
    verificationFailed = false,
    photoUrlOverride,
  } = input;

  const { classPeers, classSubjects, rankings } = context;

  // -- Scores, summary, hasData ---------------------------------------------
  const studentScores = findStudentScores(student, allScores, session, term);
  const summary = findStudentSummary(student, allSummaries, session, term);
  const hasData = Boolean(summary) || studentScores.length > 0;

  // -- Effective subjects for THIS pupil ------------------------------------
  const effectiveSubjects = getEffectiveSubjectsForStudent(
    classSubjects,
    studentScores,
  );

  // -- Subject positions: CLASS-WIDE subject list, per pupil ----------------
  const subjectPositions: Record<string, string> = computeSubjectPositionsForStudent(
    student,
    classPeers,
    allScores,
    session,
    term,
    classSubjects,
  );

  const rows = effectiveSubjects.map((subject) => {
    const matchedScore = findScoreForSubject(
      studentScores,
      subject,
      effectiveSubjects,
    );
    const total = getSubjectScoreTotal(matchedScore);
    const { grade, remark } = getGradeAndRemark(total);

    let position: string | undefined = subjectPositions[subject.trim().toLowerCase()];
    if (!position) {
      for (const [key, value] of Object.entries(subjectPositions)) {
        if (key.includes('__')) continue;
        if (isMatchingSubject(key, subject, effectiveSubjects)) {
          position = value;
          break;
        }
      }
    }

    return {
      subject,
      ca1: toNullableNumber(matchedScore?.CA1),
      ca2: toNullableNumber(matchedScore?.CA2),
      exam: toNullableNumber(matchedScore?.Exam),
      total,
      grade,
      remark,
      // Show the position only when the row's total is not null.
      position: total !== null && position ? position : '—',
    };
  });

  // -- Totals / average -------------------------------------------------------
  const { completedCount, totalMarks, average } =
    calculateStudentOverallAverage(
      rows.map((r) => ({ subject: r.subject, total: r.total })),
    );

  // -- Class position / size --------------------------------------------------
  const ownRanking = rankings.find((r) =>
    r?.student && isMatchingStudentId(r.student.StudentID, student.StudentID),
  );
  const classPosition = ownRanking?.positionLabel ?? '—';
  const classSize = classPeers.length;

  // -- Conduct traits ---------------------------------------------------------
  const ratings = (summary?.AffectiveRatings ?? {}) as Record<string, unknown>;
  const conductTraits = CONDUCT_TRAITS.map(({ key, label }) => {
    const raw = ratings[key] ?? ratings[capitalizeFirst(key)];
    const value =
      raw !== null && raw !== undefined && String(raw).trim() !== ''
        ? String(raw)
        : '—';
    return { label, value };
  });

  // -- Remarks ----------------------------------------------------------------
  const studentId = student.StudentID;
  const teacherComment = resolveRemark(
    summary?.TeacherComment,
    getAutoTeacherRemark({ average, studentId, session, term }),
  );
  const principalComment = resolveRemark(
    summary?.PrincipalComment,
    getAutoPrincipalRemark({
      average,
      studentId,
      session,
      term,
      promotionDecision: summary?.PromotionDecision,
      className: student.Class,
    }),
  );

  // -- School branding ----------------------------------------------------------
  const activeConfig = getActiveSchoolConfig(
    websiteConfig
      ? {
          schoolId: websiteConfig.schoolId,
          schoolName: websiteConfig.schoolName,
          shortName: websiteConfig.shortName,
          motto: websiteConfig.motto,
          subMotto: websiteConfig.subMotto,
          logoUrl: websiteConfig.logoUrl,
          stampTopText: websiteConfig.stampTopText,
          stampBottomText: websiteConfig.stampBottomText,
          primaryColor: websiteConfig.primaryColor,
          secondaryColor: websiteConfig.secondaryColor,
          accentColor: websiteConfig.accentColor,
          websiteUrl: websiteConfig.websiteUrl,
          campusAddress: websiteConfig.campusAddress,
          cityState: websiteConfig.cityState,
          phonePrimary: websiteConfig.phonePrimary,
          ...schoolConfig,
        }
      : schoolConfig,
  );

  const school = {
    name: activeConfig.schoolName,
    motto: activeConfig.motto,
    addressLine: [activeConfig.campusAddress, activeConfig.cityState]
      .filter((part) => part && String(part).trim() !== '')
      .join(', '),
    phone: activeConfig.phonePrimary,
    logoUrl: activeConfig.logoUrl,
    stampTopText: activeConfig.stampTopText,
    stampBottomText: activeConfig.stampBottomText,
    website: getReportCardWebsiteDisplay(activeConfig),
    primaryColor: activeConfig.primaryColor,
    accentColor: activeConfig.accentColor,
  };

  // -- Photo ------------------------------------------------------------------
  const photoUrl =
    (photoUrlOverride !== undefined && photoUrlOverride !== null ? photoUrlOverride : '') ||
    student.PhotoURL ||
    student.PassportUrl ||
    (student as { photoUrl?: string }).photoUrl ||
    safeStorage.getItem(`student_photo_${cleanStudentId(student.StudentID)}`) ||
    '';

  // -- Verification QR ----------------------------------------------------------
  const token =
    verificationToken && verificationToken.trim() !== ''
      ? verificationToken.trim()
      : null;
  const verificationUrl = token
    ? `${window.location.origin}/?verifyReport=${encodeURIComponent(token)}`
    : '';
  const verificationNote = !hasData
    ? 'Save this report to create a verification QR code.'
    : verificationFailed
      ? 'QR code could not be created. Save this report again.'
      : 'Preparing verification QR code…';

  // -- Assemble -----------------------------------------------------------------
  const sheetProps: ReportCardSheetProps = {
    sheetId: `printable-report-sheet-${cleanStudentId(student.StudentID)}`,
    school,
    student: {
      fullName: student.FullName?.trim() ? student.FullName : 'Pupil',
      studentId: student.StudentID || '—',
      className: student.Class || '—',
      gender: student.Gender || 'Pupil',
      photoUrl,
    },
    session,
    term,
    daysPresent: summary?.DaysPresent ?? null,
    daysOpened: summary?.DaysOpened ?? null,
    scoring: getScoringConfig(session, term),
    rows,
    totalMarks,
    gradedCount: completedCount,
    average,
    classSize,
    classPosition,
    conductTraits,
    teacherComment,
    principalComment,
    nextTermBegins: summary?.NextTermBegins
      ? formatDate(summary.NextTermBegins)
      : '',
    issuedOn: formatDate(publishedDate),
    verificationUrl,
    verificationNote,
  };

  return { sheetProps, hasData };
}
