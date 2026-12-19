import React, { useMemo, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Student, SubjectRule, SubjectScore, StudentSummary, TermType, WebsiteConfig } from '../types';
import { ReportCardSheet } from './ReportCardSheet';
import { printReportCardDirectly } from '../utils/printHelper';
import { FirebaseService } from '../services/firebaseService';
import { processPassportPhoto } from '../utils/imageUpload';
import { safeStorage, safeSessionStorage } from '../utils/safeStorage';
import {
  getGradeAndRemark,
  getSubjectScoreTotal,
  getScoringConfig,
  calculateStudentOverallAverage,
  computeClassRankings,
  computeSubjectPositionsForStudent,
  getAuthoritativeSubjectsForClass,
  getEffectiveSubjectsForStudent,
  getStudentReligiousStudiesChoice,
  isMatchingClass,
  isMatchingStudentId,
  isMatchingTerm,
  isMatchingSession,
  isMatchingSubject,
  findScoreForSubject,
  DEFAULT_CURRENT_SESSION
} from '../utils/grading';
import { Printer, X, Camera, FileCheck } from 'lucide-react';
import { getActiveSchoolConfig, getReportCardWebsiteDisplay, SchoolTemplateConfig } from '../config/schoolConfig';
import { getAutoTeacherRemark, getAutoPrincipalRemark, resolveRemark } from '../utils/reportRemarks';

interface StudentReportCardModalProps {
  isOpen: boolean;
  onClose: () => void;
  student: Student;
  allClassStudents?: Student[];
  allScores?: SubjectScore[];
  allSummaries?: StudentSummary[];
  subjectsList?: SubjectRule[];
  session?: string;
  term?: TermType;
  publishedDate?: string;
  websiteConfig?: WebsiteConfig;
  schoolConfig?: Partial<SchoolTemplateConfig>;
}

export const StudentReportCardModal: React.FC<StudentReportCardModalProps> = ({
  isOpen,
  onClose,
  student,
  allClassStudents = [],
  allScores = [],
  allSummaries = [],
  subjectsList = [],
  session = DEFAULT_CURRENT_SESSION,
  term = 'First Term',
  publishedDate,
  websiteConfig,
  schoolConfig
}) => {
  const activeSchool = websiteConfig
    ? getActiveSchoolConfig({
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
        ...schoolConfig
      })
    : getActiveSchoolConfig(schoolConfig);
  const reportCardWebsite = getReportCardWebsiteDisplay(activeSchool);

  const cleanStudentId = useMemo(() => {
    return (student?.StudentID || '').replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
  }, [student?.StudentID]);

  const scoringConfig = useMemo(() => getScoringConfig(session, term), [session, term]);

  const resolveStudentPhoto = (studentRecord: Partial<Student> | undefined, fallbackId?: string) => {
    const storedFallback = safeStorage.getItem(`student_photo_${fallbackId || cleanStudentId}`) || '';
    return studentRecord?.PhotoURL || studentRecord?.PassportUrl || (studentRecord as any)?.photoUrl || storedFallback;
  };

  const [studentPhoto, setStudentPhoto] = useState<string>(() => resolveStudentPhoto(student, cleanStudentId));
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);

  useEffect(() => {
    const nextPhoto = resolveStudentPhoto(student, cleanStudentId);
    setStudentPhoto(nextPhoto);
  }, [student, cleanStudentId]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      alert('Selected file is not an image. Please choose a valid image file (JPG or PNG).');
      return;
    }

    if (file.size > 100 * 1024) {
      alert(
        `Passport photograph must be 100KB or lower. Selected file is ${(file.size / 1024).toFixed(1)}KB.`
      );
      return;
    }

    try {
      setIsUploadingPhoto(true);
      const dataUrl = await processPassportPhoto(file, 100 * 1024);
      const studentIdValue = student.StudentID || '';
      const cId = studentIdValue.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();

      setStudentPhoto(dataUrl);
      safeStorage.setItem(`student_photo_${cId}`, dataUrl);

      const updatedStudent = { ...student, PhotoURL: dataUrl, PassportUrl: dataUrl };

      try {
        const savedAuth = safeSessionStorage.getItem('school_portal_student_auth');
        if (savedAuth) {
          const authStudent = JSON.parse(savedAuth);
          if (authStudent?.StudentID?.toUpperCase() === studentIdValue.toUpperCase()) {
            safeSessionStorage.setItem(
              'school_portal_student_auth',
              JSON.stringify({ ...authStudent, PhotoURL: dataUrl, PassportUrl: dataUrl })
            );
          }
        }
      } catch {}

      try {
        await FirebaseService.saveStudent(updatedStudent);
      } catch (saveErr) {
        console.warn('Could not persist student photo in database:', saveErr);
      }
    } catch (err: any) {
      alert(err.message || 'Failed to process passport photograph.');
    } finally {
      setIsUploadingPhoto(false);
      if (e.target) e.target.value = '';
    }
  };

  if (!isOpen || !student) return null;

  const safeFullName = student.FullName || 'Pupil';
  const safeStudentId = student.StudentID || '—';
  const safeClass = student.Class || '—';
  const safeGender = student.Gender || 'Pupil';
  const safeSession = session || DEFAULT_CURRENT_SESSION;
  const safeTerm: TermType = (term as TermType) || 'First Term';

  const classAuthoritativeSubjects = useMemo(() => {
    try {
      return getAuthoritativeSubjectsForClass(safeClass, subjectsList) || [];
    } catch {
      return [];
    }
  }, [safeClass, subjectsList]);

  const authoritativeSubjects = useMemo(() => {
    try {
      return getAuthoritativeSubjectsForClass(
        safeClass,
        subjectsList,
        getStudentReligiousStudiesChoice(
          safeStudentId,
          allScores,
          allSummaries,
          safeClass,
          subjectsList,
          safeTerm,
          safeSession
        )
      ) || [];
    } catch {
      return [];
    }
  }, [safeClass, subjectsList, safeStudentId, allScores, allSummaries, safeTerm, safeSession]);

  const subjectPositions = useMemo(() => {
    try {
      return computeSubjectPositionsForStudent(
        student,
        allClassStudents,
        allScores,
        safeSession,
        safeTerm,
        classAuthoritativeSubjects
      );
    } catch (e) {
      console.error('Failed to compute subject positions:', e);
      return {};
    }
  }, [student, allClassStudents, allScores, safeSession, safeTerm, classAuthoritativeSubjects]);

  const studentScores = useMemo(() => {
    return (allScores || []).filter(
      (s) =>
        s &&
        isMatchingStudentId(s.StudentID, safeStudentId) &&
        isMatchingTerm(s.Term, safeTerm) &&
        isMatchingSession(s.Session, safeSession)
    );
  }, [allScores, safeStudentId, safeTerm, safeSession]);

  const effectiveSubjects = useMemo(() => {
    return getEffectiveSubjectsForStudent(authoritativeSubjects, studentScores);
  }, [authoritativeSubjects, studentScores]);

  const scoreRows = useMemo(() => {
    const parseNum = (val: unknown): number | null => {
      if (val === null || val === undefined) return null;
      if (typeof val === 'string' && val.trim() === '') return null;
      const n = Number(val);
      return Number.isFinite(n) ? n : null;
    };

    return effectiveSubjects.map((subjectName) => {
      const matched = findScoreForSubject(studentScores, subjectName, effectiveSubjects);
      const ca1 = parseNum(matched?.CA1);
      const ca2 = parseNum(matched?.CA2);
      const exam = parseNum(matched?.Exam);
      const total = getSubjectScoreTotal(matched);
      const gradeInfo = getGradeAndRemark(total);
      const exactPosKey = String(subjectName).trim().toLowerCase();
      const matchedPos =
        subjectPositions[exactPosKey] ||
        Object.entries(subjectPositions).find(
          ([k]) => !k.includes('__') && isMatchingSubject(k, subjectName, effectiveSubjects)
        )?.[1] ||
        '—';
      const subjPos = total !== null ? matchedPos : '—';

      return {
        subject: subjectName,
        ca1,
        ca2,
        exam,
        total,
        grade: gradeInfo.grade,
        remark: gradeInfo.remark,
        position: subjPos
      };
    });
  }, [effectiveSubjects, studentScores, subjectPositions]);

  const displayRows = scoreRows;

  const overallStats = useMemo(() => {
    try {
      return calculateStudentOverallAverage(
        displayRows.map((r) => ({ subject: r.subject, total: r.total }))
      );
    } catch {
      return { completedCount: 0, totalMarks: 0, average: null };
    }
  }, [displayRows]);

  const summaryRecord = useMemo(() => {
    return (allSummaries || []).find(
      (s) =>
        s &&
        isMatchingStudentId(s.StudentID, safeStudentId) &&
        isMatchingTerm(s.Term, safeTerm) &&
        isMatchingSession(s.Session, safeSession)
    );
  }, [allSummaries, safeStudentId, safeTerm, safeSession]);

  const classPeers = useMemo(() => {
    return (allClassStudents || []).filter((s) => s && isMatchingClass(s.Class, safeClass));
  }, [allClassStudents, safeClass]);

  const classRankings = useMemo(() => {
    try {
      return computeClassRankings(
        classPeers,
        allScores,
        safeSession,
        safeTerm,
        classAuthoritativeSubjects,
        subjectsList
      );
    } catch {
      return [];
    }
  }, [classPeers, allScores, safeSession, safeTerm, classAuthoritativeSubjects, subjectsList]);

  const studentRanking = useMemo(() => {
    return classRankings.find((r) => r?.student && isMatchingStudentId(r.student.StudentID, safeStudentId));
  }, [classRankings, safeStudentId]);

  const daysPresent = summaryRecord?.DaysPresent ?? null;
  const daysOpened = summaryRecord?.DaysOpened ?? null;
  const reportVerificationKey = `${safeStudentId}|${safeSession}|${safeTerm}`;
  const hasReportData = Boolean(
    summaryRecord ||
      (allScores || []).some(
        (score) =>
          score &&
          isMatchingStudentId(score.StudentID, safeStudentId) &&
          isMatchingTerm(score.Term, safeTerm) &&
          isMatchingSession(score.Session, safeSession)
      )
  );
  const [generatedVerification, setGeneratedVerification] = useState<{
    reportKey: string;
    token: string;
  } | null>(null);
  const [verificationTokenErrorKey, setVerificationTokenErrorKey] = useState('');

  useEffect(() => {
    if (!isOpen || !hasReportData || summaryRecord?.VerificationToken) return;
    let cancelled = false;
    FirebaseService.ensureReportCardVerificationToken(
      safeStudentId,
      safeSession,
      safeTerm,
      safeFullName
    )
      .then((token) => {
        if (cancelled) return;
        if (token) {
          setGeneratedVerification({ reportKey: reportVerificationKey, token });
          setVerificationTokenErrorKey('');
        } else {
          setVerificationTokenErrorKey(reportVerificationKey);
        }
      })
      .catch((error) => {
        if (cancelled) return;
        console.warn('Could not create report verification QR code:', error);
        setVerificationTokenErrorKey(reportVerificationKey);
      });

    return () => {
      cancelled = true;
    };
  }, [
    isOpen,
    hasReportData,
    summaryRecord?.VerificationToken,
    safeStudentId,
    safeSession,
    safeTerm,
    safeFullName,
    reportVerificationKey
  ]);

  const verificationToken =
    summaryRecord?.VerificationToken ||
    (generatedVerification?.reportKey === reportVerificationKey ? generatedVerification.token : '');
  const verificationUrl = verificationToken
    ? `${window.location.origin}/?verifyReport=${encodeURIComponent(verificationToken)}`
    : '';
  useEffect(() => {
    if (!isOpen) return;
    document.body.classList.add('report-card-modal-open');
    return () => {
      document.body.classList.remove('report-card-modal-open');
    };
  }, [isOpen]);

  const handlePrint = () => {
    try {
      const docTitle = `Report_Card_${(safeFullName || 'Student').replace(/[^a-zA-Z0-9]/g, '_')}_${(safeClass || '').replace(/[^a-zA-Z0-9]/g, '_')}_${(safeTerm || '').replace(/[^a-zA-Z0-9]/g, '_')}`;
      printReportCardDirectly(`printable-report-sheet-${cleanStudentId}`, docTitle);
    } catch (e) {
      console.warn('Direct print error, falling back:', e);
      window.print();
    }
  };

  const formatDate = (dateStr?: string | null) => {
    if (!dateStr) return new Date().toLocaleDateString();
    try {
      const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? `${dateStr}T12:00:00` : dateStr);
      return isNaN(d.getTime()) ? new Date().toLocaleDateString() : d.toLocaleDateString();
    } catch {
      return new Date().toLocaleDateString();
    }
  };

  const getAffectiveRating = (key: string) => {
    const ratings = summaryRecord?.AffectiveRatings as Record<string, number | undefined> | undefined;
    const legacyKey = key.charAt(0).toUpperCase() + key.slice(1);
    return ratings?.[key] ?? ratings?.[legacyKey] ?? '—';
  };

  const conductTraits = [
    { label: 'Politeness / Conduct', value: getAffectiveRating('politeness') },
    { label: 'Punctuality', value: getAffectiveRating('punctuality') },
    { label: 'Neatness', value: getAffectiveRating('neatness') },
    { label: 'Honesty', value: getAffectiveRating('honesty') },
    { label: 'Attentiveness', value: getAffectiveRating('attentiveness') },
    { label: 'Self-Control', value: getAffectiveRating('selfControl') }
  ];

  const verificationNote = hasReportData
    ? verificationTokenErrorKey === reportVerificationKey
      ? 'QR code could not be created. Save this report again.'
      : 'Preparing verification QR code…'
    : 'Save this report to create a verification QR code.';

  return createPortal(
    <div
      id="report-card-modal-backdrop"
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex justify-center items-start overflow-y-auto p-0 sm:p-4 md:p-6"
    >
      <div
        id="report-card-modal-container"
        className="bg-white rounded-none sm:rounded-2xl shadow-2xl max-w-4xl w-full my-0 sm:my-3 overflow-hidden border-0 sm:border border-slate-200 flex flex-col min-h-screen sm:min-h-0"
      >
        <div className="no-print bg-slate-950 text-white px-3 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between border-b border-slate-800 shrink-0 sticky top-0 z-30 shadow-md">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <FileCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-xs sm:text-sm font-black text-white tracking-wide uppercase truncate">
                {safeFullName}
              </h2>
              <p className="text-[10px] sm:text-[11px] text-slate-400 truncate">
                {safeStudentId} &bull; {safeClass} &bull; {safeTerm} &bull; {safeSession}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <label
              htmlFor="modal-photo-upload-input"
              className="flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white transition-colors cursor-pointer"
              title="Upload / Change Student Passport Photograph"
            >
              <Camera className="w-3.5 h-3.5 text-pink-400" />
              <span className="hidden sm:inline">{studentPhoto ? 'Change Photo' : 'Add Photo'}</span>
              <input
                id="modal-photo-upload-input"
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handlePhotoUpload}
              />
            </label>

            <button
              id="print-report-card-btn"
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl text-xs font-black bg-pink-400 hover:bg-pink-300 active:scale-95 text-slate-950 transition-all shadow-lg"
              title="Print or save as 1-page A4 PDF"
            >
              <Printer className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span>Print / PDF</span>
            </button>

            <button
              id="close-report-modal-btn"
              onClick={onClose}
              className="p-1.5 sm:p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 active:scale-90 transition-colors cursor-pointer"
              title="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-2 sm:p-4 md:p-5 overflow-auto bg-slate-200/70 print:bg-white print:p-0 print:overflow-visible flex-1">
          <ReportCardSheet
            sheetId={`printable-report-sheet-${cleanStudentId}`}
            school={{
              name: activeSchool.schoolName,
              motto: activeSchool.motto,
              addressLine: [activeSchool.campusAddress, activeSchool.cityState].filter(Boolean).join(', '),
              phone: activeSchool.phonePrimary,
              logoUrl: activeSchool.logoUrl,
              stampTopText: activeSchool.stampTopText,
              stampBottomText: activeSchool.stampBottomText,
              website: reportCardWebsite,
              primaryColor: activeSchool.primaryColor,
              accentColor: activeSchool.accentColor
            }}
            student={{
              fullName: safeFullName,
              studentId: safeStudentId,
              className: safeClass,
              gender: safeGender,
              photoUrl: studentPhoto
            }}
            session={safeSession}
            term={safeTerm}
            daysPresent={daysPresent}
            daysOpened={daysOpened}
            scoring={scoringConfig}
            rows={displayRows}
            totalMarks={overallStats.totalMarks}
            gradedCount={overallStats.completedCount}
            average={overallStats.average}
            classSize={classPeers.length}
            classPosition={studentRanking ? studentRanking.positionLabel : '—'}
            conductTraits={conductTraits}
teacherComment={resolveRemark(
  summaryRecord?.TeacherComment,
  getAutoTeacherRemark({
    average: overallStats.average,
    studentId: safeStudentId,
    session: safeSession,
    term: safeTerm
  })
)}
principalComment={resolveRemark(
  summaryRecord?.PrincipalComment,
  getAutoPrincipalRemark({
    average: overallStats.average,
    studentId: safeStudentId,
    session: safeSession,
    term: safeTerm,
    promotionDecision: summaryRecord?.PromotionDecision,
    className: student.Class
  })
)}
            nextTermBegins={summaryRecord?.NextTermBegins ? formatDate(summaryRecord.NextTermBegins) : ''}
            issuedOn={formatDate(publishedDate)}
            verificationUrl={verificationUrl}
            verificationNote={verificationNote}
          />
        </div>
      </div>
    </div>,
    document.body
  );
};
