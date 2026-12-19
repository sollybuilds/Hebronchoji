import React, { useMemo, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Student, SubjectRule, SubjectScore, StudentSummary, TermType, WebsiteConfig } from '../types';
import { ReportCardSheet } from './ReportCardSheet';
import { printReportCardDirectly } from '../utils/printHelper';
import { FirebaseService } from '../services/firebaseService';
import { processPassportPhoto } from '../utils/imageUpload';
import { safeStorage, safeSessionStorage } from '../utils/safeStorage';
import { DEFAULT_CURRENT_SESSION } from '../utils/grading';
import {
  prepareClassReportData,
  buildReportCardSheetProps,
  findStudentSummary,
  hasReportData as checkHasReportData,
} from '../utils/reportCardBuilder';
import { Printer, X, Camera, FileCheck } from 'lucide-react';
import { SchoolTemplateConfig } from '../config/schoolConfig';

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
  publishedDate?: string | null;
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
  // -------------------------------------------------------------------------
  // ALL hooks stay strictly above any early return.
  // -------------------------------------------------------------------------
  const safeFullName = student?.FullName || 'Pupil';
  const safeStudentId = student?.StudentID || '—';
  const safeClass = student?.Class || '—';
  const safeSession = session || DEFAULT_CURRENT_SESSION;
  const safeTerm: TermType = (term as TermType) || 'First Term';

  const cleanStudentId = useMemo(() => {
    return (student?.StudentID || '').replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
  }, [student?.StudentID]);

  const resolveStudentPhoto = (studentRecord: Partial<Student> | undefined, fallbackId?: string) => {
    const storedFallback = safeStorage.getItem(`student_photo_${fallbackId || cleanStudentId}`) || '';
    return studentRecord?.PhotoURL || studentRecord?.PassportUrl || (studentRecord as { photoUrl?: string })?.photoUrl || storedFallback;
  };

  const [studentPhoto, setStudentPhoto] = useState<string>(() => resolveStudentPhoto(student, cleanStudentId));

  useEffect(() => {
    const nextPhoto = resolveStudentPhoto(student, cleanStudentId);
    setStudentPhoto(nextPhoto);
  }, [student, cleanStudentId]);

  // Class-wide context, computed once using the shared builder.
  const reportContext = useMemo(
    () =>
      prepareClassReportData({
        className: student?.Class ?? '',
        students: allClassStudents,
        subjectsList,
        allScores,
        session: safeSession,
        term: safeTerm,
      }),
    [student?.Class, allClassStudents, subjectsList, allScores, safeSession, safeTerm],
  );

  // Summary & data existence guards for verification token lifecycle.
  const summaryRecord = useMemo(
    () => (student ? findStudentSummary(student, allSummaries, safeSession, safeTerm) : undefined),
    [student, allSummaries, safeSession, safeTerm],
  );

  const hasData = useMemo(
    () => (student ? checkHasReportData(student, allScores, allSummaries, safeSession, safeTerm) : false),
    [student, allScores, allSummaries, safeSession, safeTerm],
  );

  const reportVerificationKey = `${safeStudentId}|${safeSession}|${safeTerm}`;
  const [generatedVerification, setGeneratedVerification] = useState<{
    reportKey: string;
    token: string;
  } | null>(null);
  const [verificationTokenErrorKey, setVerificationTokenErrorKey] = useState('');

  // Keep BOTH guards: only create/read a verification token when the pupil HAS
  // report data AND does not already have a saved VerificationToken.
  useEffect(() => {
    if (!isOpen || !student || !hasData || summaryRecord?.VerificationToken) return;
    let cancelled = false;
    FirebaseService.ensureReportCardVerificationToken(
      safeStudentId,
      safeSession,
      safeTerm,
      safeFullName,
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
    student,
    hasData,
    summaryRecord?.VerificationToken,
    safeStudentId,
    safeSession,
    safeTerm,
    safeFullName,
    reportVerificationKey,
  ]);

  const verificationToken =
    summaryRecord?.VerificationToken ||
    (generatedVerification?.reportKey === reportVerificationKey ? generatedVerification.token : '');
  const verificationFailed = verificationTokenErrorKey === reportVerificationKey;

  useEffect(() => {
    if (!isOpen) return;
    document.body.classList.add('report-card-modal-open');
    return () => {
      document.body.classList.remove('report-card-modal-open');
    };
  }, [isOpen]);

  const built = useMemo(() => {
    if (!isOpen || !student) return null;
    return buildReportCardSheetProps({
      student,
      context: reportContext,
      allScores,
      allSummaries,
      session: safeSession,
      term: safeTerm,
      publishedDate,
      websiteConfig,
      schoolConfig,
      verificationToken,
      verificationFailed,
      photoUrlOverride: studentPhoto,
    });
  }, [
    isOpen,
    student,
    reportContext,
    allScores,
    allSummaries,
    safeSession,
    safeTerm,
    publishedDate,
    websiteConfig,
    schoolConfig,
    verificationToken,
    verificationFailed,
    studentPhoto,
  ]);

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
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to process passport photograph.';
      alert(message);
    } finally {
      if (e.target) e.target.value = '';
    }
  };

  const handlePrint = () => {
    if (!built) return;
    try {
      const docTitle = `Report_Card_${(safeFullName || 'Student').replace(/[^a-zA-Z0-9]/g, '_')}_${(safeClass || '').replace(/[^a-zA-Z0-9]/g, '_')}_${(safeTerm || '').replace(/[^a-zA-Z0-9]/g, '_')}`;
      printReportCardDirectly(built.sheetProps.sheetId, docTitle);
    } catch (e) {
      console.warn('Direct print error, falling back:', e);
      window.print();
    }
  };

  // Early return is safe: every hook above is unconditional.
  if (!isOpen || !student || !built) return null;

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
          <ReportCardSheet {...built.sheetProps} />
        </div>
      </div>
    </div>,
    document.body
  );
};
