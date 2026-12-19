import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Upload
} from 'lucide-react';
import { FirebaseService } from '../services/firebaseService';
import { PublishedRecord, Student, SubjectRule, SubjectScore, TermType } from '../types';
import {
  findScoreForSubject,
  getAuthoritativeSubjectsForClass,
  isMatchingClass,
  isMatchingStudentId,
  isMatchingSubject
} from '../utils/grading';
import { parseScoreSpreadsheet, ScoreSpreadsheetParseResult, ScoreSpreadsheetRow, downloadScoreSpreadsheet } from '../utils/scoreSpreadsheet';

interface ScoreSpreadsheetToolsProps {
  scores: SubjectScore[];
  students: Student[];
  subjects: SubjectRule[];
  publishedRecords: PublishedRecord[];
  session: string;
  term: TermType;
  schoolName: string;
  isLive: boolean;
  isLoading: boolean;
  onRefreshData: () => Promise<void>;
}

interface ReviewedRow {
  row: ScoreSpreadsheetRow;
  current?: SubjectScore;
  values: Pick<SubjectScore, 'CA1' | 'CA2' | 'Exam' | 'Total'>;
  changed: boolean;
  published: boolean;
  staleInFile: boolean;
}

const normalizeSession = (value: string) =>
  value.toLowerCase().replace(/academic\s*session|session/g, '').replace(/\s+/g, '');
const normalizeSubject = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');
const normalizeId = (value: string) => value.trim().toLowerCase();
const scoreKey = (studentId: string, session: string, term: string, subject: string) =>
  `${normalizeId(studentId)}|${normalizeSession(session)}|${term.toLowerCase()}|${normalizeSubject(subject)}`;
const sameValue = (a: number | null | undefined, b: number | null | undefined) => {
  const aIsBlank = a === null || a === undefined;
  const bIsBlank = b === null || b === undefined;
  if (aIsBlank || bIsBlank) return aIsBlank && bIsBlank;
  return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) < 0.001;
};

function isPublishedForStudent(
  student: Student,
  session: string,
  term: TermType,
  records: PublishedRecord[]
) {
  return records.some((record) =>
    record.isPublished &&
    (!record.term || record.term === term) &&
    (!record.session || normalizeSession(record.session) === normalizeSession(session)) &&
    isMatchingClass(record.className, student.Class)
  );
}

export const ScoreSpreadsheetTools: React.FC<ScoreSpreadsheetToolsProps> = ({
  scores,
  students,
  subjects,
  publishedRecords,
  session,
  term,
  schoolName,
  isLive,
  isLoading,
  onRefreshData
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [parsedFile, setParsedFile] = useState<ScoreSpreadsheetParseResult | null>(null);
  const [fileName, setFileName] = useState('');
  const [isReading, setIsReading] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [progress, setProgress] = useState({ complete: 0, total: 0 });
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [isOnline, setIsOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const scopedScores = useMemo(
    () => scores.filter((score) => normalizeSession(score.Session) === normalizeSession(session) && score.Term === term),
    [scores, session, term]
  );

  const currentScoreMap = useMemo(() => {
    const map = new Map<string, SubjectScore>();
    scopedScores.forEach((score) => {
      map.set(scoreKey(score.StudentID, score.Session, score.Term, score.Subject), score);
    });
    return map;
  }, [scopedScores]);

  const sourceDuplicateKeys = useMemo(() => {
    const seen = new Set<string>();
    const duplicates = new Set<string>();
    scopedScores.forEach((score) => {
      const key = scoreKey(score.StudentID, score.Session, score.Term, score.Subject);
      if (seen.has(key)) duplicates.add(key);
      else seen.add(key);
    });
    return duplicates;
  }, [scopedScores]);
  const sourceDuplicateCount = sourceDuplicateKeys.size;

  const reviewedRows = useMemo<ReviewedRow[]>(() => {
    return (parsedFile?.rows || []).map((row) => {
      const current = currentScoreMap.get(scoreKey(row.student.StudentID, row.session, row.term, row.subject));
      const values = {
        CA1: row.CA1 ?? current?.CA1 ?? null,
        CA2: row.CA2 ?? current?.CA2 ?? null,
        Exam: row.Exam ?? current?.Exam ?? null,
        Total: row.CA1 !== null || row.CA2 !== null || row.Exam !== null
          ? (row.CA1 ?? current?.CA1 ?? 0) + (row.CA2 ?? current?.CA2 ?? 0) + (row.Exam ?? current?.Exam ?? 0)
          : current?.Total ?? null
      };
      const changed = !current ||
        !sameValue(current.CA1, values.CA1) ||
        !sameValue(current.CA2, values.CA2) ||
        !sameValue(current.Exam, values.Exam) ||
        !sameValue(current.Total, values.Total);
      return {
        row,
        current,
        values,
        changed,
        published: changed && isPublishedForStudent(row.student, row.session, row.term, publishedRecords),
        staleInFile: Boolean(row.sourceUpdatedAt && row.sourceUpdatedAt !== (current?.UpdatedAt || null))
      };
    });
  }, [parsedFile, currentScoreMap, publishedRecords]);

  const changedRows = useMemo(() => reviewedRows.filter((entry) => entry.changed), [reviewedRows]);
  const ambiguousImportRows = reviewedRows.filter(({ row }) =>
    sourceDuplicateKeys.has(scoreKey(row.student.StudentID, row.session, row.term, row.subject))
  ).length;
  const staleInFileRows = reviewedRows.filter((entry) => entry.staleInFile).length;
  const unversionedExistingRows = reviewedRows.filter((entry) => entry.current && !entry.row.sourceUpdatedAt).length;
  const changedStudents = useMemo(
    () => new Set(changedRows.map((entry) => normalizeId(entry.row.student.StudentID))).size,
    [changedRows]
  );
  const publishedClasses = useMemo(
    () => Array.from(new Set(changedRows.filter((entry) => entry.published).map((entry) => entry.row.student.Class))),
    [changedRows]
  );
  const deliveryAudit = useMemo(() => {
    const relevant = publishedRecords.filter((record) =>
      record.isPublished &&
      (!record.term || record.term === term) &&
      (!record.session || normalizeSession(record.session) === normalizeSession(session))
    );
    const classes: string[] = [];
    relevant.forEach((record) => {
      if (record.className && !classes.some((name) => isMatchingClass(name, record.className))) {
        classes.push(record.className);
      }
    });

    let checkedStudents = 0;
    let missingSubjects = 0;
    let incompleteScoreRows = 0;
    let inconsistentTotals = 0;
    const duplicateKeys = new Set<string>();
    classes.forEach((className) => {
      const classStudents = students.filter((student) => isMatchingClass(student.Class, className));
      const classSubjects = getAuthoritativeSubjectsForClass(className, subjects);
      checkedStudents += classStudents.length;
      classStudents.forEach((student) => {
        const studentScores = scopedScores.filter((score) =>
          isMatchingStudentId(score.StudentID, student.StudentID)
        );
        classSubjects.forEach((subject) => {
          const matching = studentScores.filter((score) =>
            isMatchingSubject(score.Subject, subject, classSubjects)
          );
          const score = findScoreForSubject(studentScores, subject, classSubjects);
          if (matching.length > 1) duplicateKeys.add(scoreKey(student.StudentID, session, term, subject));
          if (!score || (score.CA1 == null && score.CA2 == null && score.Exam == null)) {
            missingSubjects += 1;
            return;
          }
          if (score.CA1 == null || score.CA2 == null || score.Exam == null) incompleteScoreRows += 1;
          const calculatedTotal = (score.CA1 ?? 0) + (score.CA2 ?? 0) + (score.Exam ?? 0);
          if (score.Total == null || Math.abs(score.Total - calculatedTotal) > 0.01) inconsistentTotals += 1;
        });
      });
    });

    return {
      publishedClassCount: classes.length,
      checkedStudents,
      missingSubjects,
      incompleteScoreRows,
      inconsistentTotals,
      duplicateKeys: duplicateKeys.size
    };
  }, [publishedRecords, session, term, students, subjects, scopedScores]);

  const canUseLiveData = isLive && !isLoading && isOnline;

  const handleExport = () => {
    setFeedback(null);
    if (!scopedScores.length) {
      setFeedback({ type: 'error', message: `There are no saved scores for ${term}, ${session} to export.` });
      return;
    }
    const count = downloadScoreSpreadsheet(scores, students, session, term, schoolName);
    setFeedback({ type: 'success', message: `Downloaded ${count} score rows for ${term}, ${session}. The workbook opens in Excel or Google Sheets.` });
  };

  const handleTemplate = () => {
    downloadScoreSpreadsheet([], [], session, term, schoolName, true);
    setFeedback({ type: 'success', message: 'Downloaded a blank upload template for the selected session and term.' });
  };

  const handleFileSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setFileName(file.name);
    setParsedFile(null);
    setConfirmed(false);
    setFeedback(null);
    setIsReading(true);
    try {
      const result = await parseScoreSpreadsheet(file, { students, subjects, session, term });
      setParsedFile(result);
    } catch {
      setParsedFile({ rows: [], errors: ['The spreadsheet could not be validated. Please check the file and try again.'], warnings: [], totalRows: 0, sheetName: '' });
    } finally {
      setIsReading(false);
    }
  };

  const handleApply = async () => {
    if (!canUseLiveData || !parsedFile || parsedFile.errors.length || ambiguousImportRows > 0 || staleInFileRows > 0 || !confirmed || !changedRows.length) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setFeedback({ type: 'error', message: 'You are offline. Reconnect before importing so results are not left waiting in a device queue.' });
      return;
    }

    const groups = new Map<string, ReviewedRow[]>();
    changedRows.forEach((entry) => {
      const key = normalizeId(entry.row.student.StudentID);
      groups.set(key, [...(groups.get(key) || []), entry]);
    });

    setIsApplying(true);
    setFeedback(null);
    setProgress({ complete: 0, total: groups.size });

    // Create a recovery point before making any live score changes.
    downloadScoreSpreadsheet(scores, students, session, term, schoolName, false, 'pre_import_scores_backup');

    let completedStudents = 0;
    let completedRows = 0;
    let failure = '';
    const groupEntries = Array.from(groups.values());

    for (let index = 0; index < groupEntries.length; index += 1) {
      const entries = groupEntries[index];
      const first = entries[0].row;
      try {
        const result = await FirebaseService.saveStudentReportCard({
          studentId: first.student.StudentID,
          className: first.student.Class,
          session,
          term,
          scores: entries.map(({ row, current, values }) => ({
            Subject: row.subject,
            CA1: row.CA1,
            CA2: row.CA2,
            Exam: row.Exam,
            Total: values.Total,
            checkUpdatedAt: true,
            expectedUpdatedAt: current?.UpdatedAt ?? null
          })),
          summary: {
            DaysPresent: null,
            DaysOpened: null,
            TeacherComment: '',
            PrincipalComment: ''
          }
        }, { preserveNulls: true });

        if (result.queuedOffline) {
          failure = `The connection dropped after ${completedStudents} students. Their remaining rows were not confirmed as saved; reconnect and review the backup before retrying.`;
          break;
        }
        if (!result.success) {
          failure = `Import stopped after ${completedStudents} students because one save failed. The current student's group may be partially saved; refresh and compare their report card before retrying. ${result.message || ''}`;
          break;
        }

        completedStudents += 1;
        completedRows += entries.length;
        setProgress({ complete: completedStudents, total: groups.size });
      } catch {
        failure = `Import stopped after ${completedStudents} students because the connection failed. Refresh the portal before retrying.`;
        break;
      }

      if (index < groupEntries.length - 1 && typeof navigator !== 'undefined' && !navigator.onLine) {
        failure = `Import stopped after ${completedStudents} students because the device went offline. Refresh and review the pre-import backup before retrying.`;
        break;
      }
    }

    let refreshFailed = false;
    try {
      await onRefreshData();
    } catch {
      refreshFailed = true;
    }

    if (!failure && refreshFailed) {
      failure = 'Scores were saved, but the portal could not confirm the refresh. Refresh the page and compare the student dashboard before sharing results.';
    }

    if (failure) {
      setFeedback({
        type: 'error',
        message: `${failure} Confirmed saved: ${completedRows} subject rows across ${completedStudents} students. A pre-import workbook was downloaded.`
      });
      setConfirmed(false);
    } else {
      setFeedback({
        type: 'success',
        message: `Saved and refreshed ${completedRows} subject rows across ${completedStudents} students. A pre-import workbook was downloaded. Existing publish settings were not changed.`
      });
      setParsedFile(null);
      setFileName('');
      setConfirmed(false);
    }
    setIsApplying(false);
  };

  const importDisabled = !canUseLiveData || isReading || isApplying;

  return (
    <section className="rounded-xl border border-blue-200 bg-white p-5 shadow-xs space-y-4" aria-labelledby="score-spreadsheet-title">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-800">
            <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h3 id="score-spreadsheet-title" className="text-sm font-black uppercase text-slate-900">
              Report Card Score Spreadsheet
            </h3>
            <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-600">
              Export or review scores for <strong>{term}, {session}</strong> in a workbook that opens in Google Sheets. Uploads are checked against the live student roster, class subjects, configured score limits, and totals before anything is saved.
            </p>
          </div>
        </div>
        <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold ${canUseLiveData ? 'bg-emerald-50 text-emerald-800' : 'bg-pink-50 text-pink-900'}`}>
          {canUseLiveData ? <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> : <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />}
          {canUseLiveData ? 'Live data ready' : 'Live connection required'}
        </span>
      </div>

      {!canUseLiveData && (
        <p className="rounded-lg border border-pink-200 bg-pink-50 px-3 py-2 text-xs text-pink-950" role="status">
          {isLoading ? 'Wait for the portal to finish loading current records.' : !isOnline ? 'Reconnect to the internet before exporting or applying score changes.' : 'Live Supabase data is unavailable. Export and import are paused to avoid acting on stale local data.'}
        </p>
      )}

      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-800" aria-hidden="true" />
          <div>
            <h4 className="text-xs font-black uppercase tracking-wide text-slate-900">Student dashboard delivery check</h4>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
              Students only see results when their class is published for this session and term. This audit checks published classes against enrolled students, assigned subjects, score components, and stored totals.
            </p>
          </div>
        </div>
        {!canUseLiveData ? (
          <p className="rounded-lg border border-pink-200 bg-pink-50 p-3 text-xs text-pink-950" role="status">
            The delivery audit is paused until live records finish loading.
          </p>
        ) : deliveryAudit.publishedClassCount === 0 ? (
          <p className="rounded-lg border border-pink-200 bg-pink-50 p-3 text-xs text-pink-950" role="status">
            No classes are published for {term}, {session}. Draft scores stay hidden from student dashboards.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-lg bg-white p-3"><p className="text-[10px] font-bold uppercase text-slate-500">Published classes</p><p className="mt-1 text-lg font-black text-slate-900">{deliveryAudit.publishedClassCount}</p></div>
              <div className="rounded-lg bg-white p-3"><p className="text-[10px] font-bold uppercase text-slate-500">Pupils checked</p><p className="mt-1 text-lg font-black text-slate-900">{deliveryAudit.checkedStudents}</p></div>
              <div className={`rounded-lg p-3 ${deliveryAudit.missingSubjects ? 'bg-rose-50' : 'bg-white'}`}><p className="text-[10px] font-bold uppercase text-slate-500">Missing subjects</p><p className={`mt-1 text-lg font-black ${deliveryAudit.missingSubjects ? 'text-rose-800' : 'text-emerald-800'}`}>{deliveryAudit.missingSubjects}</p></div>
              <div className={`rounded-lg p-3 ${deliveryAudit.incompleteScoreRows + deliveryAudit.inconsistentTotals + deliveryAudit.duplicateKeys ? 'bg-pink-50' : 'bg-white'}`}><p className="text-[10px] font-bold uppercase text-slate-500">Other score issues</p><p className={`mt-1 text-lg font-black ${deliveryAudit.incompleteScoreRows + deliveryAudit.inconsistentTotals + deliveryAudit.duplicateKeys ? 'text-pink-900' : 'text-emerald-800'}`}>{deliveryAudit.incompleteScoreRows + deliveryAudit.inconsistentTotals + deliveryAudit.duplicateKeys}</p></div>
            </div>
            <p className={`rounded-lg border p-3 text-xs leading-relaxed ${deliveryAudit.missingSubjects + deliveryAudit.incompleteScoreRows + deliveryAudit.inconsistentTotals + deliveryAudit.duplicateKeys ? 'border-pink-200 bg-pink-50 text-pink-950' : 'border-emerald-200 bg-emerald-50 text-emerald-900'}`} role={deliveryAudit.missingSubjects + deliveryAudit.incompleteScoreRows + deliveryAudit.inconsistentTotals + deliveryAudit.duplicateKeys ? 'alert' : 'status'}>
              {deliveryAudit.missingSubjects + deliveryAudit.incompleteScoreRows + deliveryAudit.inconsistentTotals + deliveryAudit.duplicateKeys
                ? `Review recommended: ${deliveryAudit.missingSubjects} missing subject scores, ${deliveryAudit.incompleteScoreRows} incomplete component rows, ${deliveryAudit.inconsistentTotals} total mismatches, and ${deliveryAudit.duplicateKeys} duplicate score keys.`
                : 'No missing subject scores, incomplete components, duplicate rows, or total mismatches were found in the published results.'}
            </p>
          </>
        )}
      </div>

      {sourceDuplicateCount > 0 && (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900" role="alert">
          The current live dataset contains {sourceDuplicateCount} duplicate student/session/term/subject score key{sourceDuplicateCount === 1 ? '' : 's'}. {ambiguousImportRows > 0 ? `${ambiguousImportRows} uploaded row(s) target ambiguous data, so this import is blocked until those records are corrected.` : 'Imports targeting those score keys will be blocked.'}
        </p>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
          <div>
            <h4 className="text-xs font-black uppercase tracking-wide text-slate-800">Download score backup</h4>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Includes every saved subject row in the selected session and term, with a calculated-total check column. This contains student records; keep it restricted to authorized staff.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={handleExport}
              disabled={!canUseLiveData || !scopedScores.length || isApplying}
              className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download className="h-4 w-4" aria-hidden="true" /> Export {scopedScores.length} score rows
            </button>
            <button
              type="button"
              onClick={handleTemplate}
              disabled={!canUseLiveData || isApplying}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" /> Blank template
            </button>
          </div>
          <p className="text-[11px] leading-relaxed text-slate-500">
            The workbook keeps the stored Total for auditing and calculates a separate total. Upload recalculates Total from CA1 + CA2 + Exam; blank score cells never erase live scores.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
          <div>
            <h4 className="text-xs font-black uppercase tracking-wide text-slate-800">Review &amp; upload scores</h4>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Upload an exported workbook or Google Sheets download. The import only changes scores for this selected session and term; it never changes publication status.
            </p>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="sr-only"
            aria-label="Choose report card score spreadsheet"
            onChange={handleFileSelected}
            disabled={importDisabled}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={importDisabled}
            className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-blue-300 bg-white px-3 py-2 text-xs font-bold text-blue-900 transition-colors hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isReading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Upload className="h-4 w-4" aria-hidden="true" />}
            {isReading ? 'Reading and validating…' : fileName ? 'Choose a different spreadsheet' : 'Choose .xlsx, .xls, or .csv'}
          </button>
          {fileName && <p className="truncate text-[11px] text-slate-600">Selected: {fileName}</p>}
        </div>
      </div>

      {parsedFile && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-black uppercase tracking-wide text-slate-900">Import review</h4>
              <p className="mt-1 text-[11px] text-slate-600">Sheet: {parsedFile.sheetName || 'Not detected'} · {parsedFile.totalRows} data rows found</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setParsedFile(null);
                setFileName('');
                setConfirmed(false);
                setFeedback(null);
              }}
              disabled={isApplying}
              className="text-xs font-bold text-slate-600 underline decoration-slate-300 underline-offset-2 hover:text-slate-900 disabled:opacity-50"
            >
              Clear file
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] font-bold uppercase text-slate-500">Valid rows</p><p className="mt-1 text-lg font-black text-slate-900">{parsedFile.rows.length}</p></div>
            <div className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] font-bold uppercase text-slate-500">Changes</p><p className="mt-1 text-lg font-black text-blue-900">{changedRows.length}</p></div>
            <div className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] font-bold uppercase text-slate-500">Students</p><p className="mt-1 text-lg font-black text-slate-900">{changedStudents}</p></div>
            <div className={`rounded-lg p-3 ${parsedFile.errors.length ? 'bg-rose-50' : 'bg-emerald-50'}`}><p className="text-[10px] font-bold uppercase text-slate-500">Blocking issues</p><p className={`mt-1 text-lg font-black ${parsedFile.errors.length ? 'text-rose-800' : 'text-emerald-800'}`}>{parsedFile.errors.length}</p></div>
          </div>

          {parsedFile.errors.length > 0 && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3" role="alert">
              <div className="flex items-center gap-2 text-xs font-black text-rose-900"><AlertCircle className="h-4 w-4" aria-hidden="true" /> Fix these rows in the spreadsheet and upload it again</div>
              <ul className="mt-2 max-h-36 list-inside list-disc space-y-1 overflow-auto text-[11px] text-rose-900">
                {parsedFile.errors.slice(0, 30).map((error, index) => <li key={`${index}-${error}`}>{error}</li>)}
              </ul>
              {parsedFile.errors.length > 30 && <p className="mt-1 text-[11px] text-rose-800">Showing the first 30 issues.</p>}
            </div>
          )}

          {parsedFile.warnings.length > 0 && (
            <div className="rounded-lg border border-pink-200 bg-pink-50 p-3">
              <div className="flex items-center gap-2 text-xs font-black text-pink-950"><AlertTriangle className="h-4 w-4" aria-hidden="true" /> Review these checks</div>
              <ul className="mt-2 max-h-28 list-inside list-disc space-y-1 overflow-auto text-[11px] text-pink-950">
                {parsedFile.warnings.slice(0, 20).map((warning, index) => <li key={`${index}-${warning}`}>{warning}</li>)}
              </ul>
              {parsedFile.warnings.length > 20 && <p className="mt-1 text-[11px] text-pink-900">Showing the first 20 warnings.</p>}
            </div>
          )}

          {changedRows.length > 0 && (
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-xs font-bold text-slate-800">Changes to apply (showing up to 8)</p>
              <ul className="mt-2 grid gap-x-4 gap-y-1 text-[11px] text-slate-600 sm:grid-cols-2">
                {changedRows.slice(0, 8).map(({ row, current, values }) => (
                  <li key={`${row.sourceRow}-${row.student.StudentID}-${row.subject}`} className="truncate">
                    <span className="font-bold text-slate-800">{row.student.FullName}</span> · {row.subject}: {current?.Total ?? '—'} → <span className="font-bold text-blue-900">{values.Total ?? '—'}</span>
                  </li>
                ))}
              </ul>
              {changedRows.length > 8 && <p className="mt-2 text-[11px] text-slate-500">And {changedRows.length - 8} more subject rows.</p>}
            </div>
          )}

          {publishedClasses.length > 0 && (
            <div className="rounded-lg border border-pink-300 bg-pink-50 p-3 text-xs leading-relaxed text-pink-950" role="alert">
              <strong>{publishedClasses.length} already-published class{publishedClasses.length === 1 ? '' : 'es'} will be affected:</strong> {publishedClasses.join(', ')}. Students may see corrected scores after their dashboard refreshes. This import will not publish any draft results.
            </div>
          )}

          {parsedFile.rows.length > 0 && parsedFile.errors.length === 0 && changedRows.length === 0 && (
            <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900" role="status">
              <CheckCircle2 className="mr-1 inline h-4 w-4" aria-hidden="true" /> These rows already match the live scores; nothing needs to be saved.
            </p>
          )}

          {ambiguousImportRows > 0 && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900" role="alert">
              {ambiguousImportRows} uploaded row{ambiguousImportRows === 1 ? '' : 's'} match duplicate score records in the live database. This import cannot safely choose which record is authoritative.
            </p>
          )}

          {staleInFileRows > 0 && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900" role="alert">
              {staleInFileRows} row{staleInFileRows === 1 ? ' was' : 's were'} changed in the live database after this workbook was exported. Export a fresh file and reconcile the changes before importing.
            </p>
          )}

          {unversionedExistingRows > 0 && (
            <p className="rounded-lg border border-pink-200 bg-pink-50 p-3 text-xs text-pink-950" role="status">
              {unversionedExistingRows} imported row{unversionedExistingRows === 1 ? ' matches' : 's match'} existing scores but has no export timestamp. The live version is checked again immediately before saving; compare the before and after scores carefully.
            </p>
          )}

          {changedRows.length > 0 && parsedFile.errors.length === 0 && (
            <div className="space-y-3 border-t border-slate-200 pt-3">
              <label className="flex items-start gap-2 text-xs leading-relaxed text-slate-700">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(event) => setConfirmed(event.target.checked)}
                  disabled={isApplying}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-blue-800"
                />
                <span>I reviewed the validation, changes, and published-class warning. I authorize updating these live scores. A pre-import spreadsheet backup will download first.</span>
              </label>
              <button
                type="button"
                onClick={handleApply}
                disabled={!confirmed || importDisabled || ambiguousImportRows > 0 || staleInFileRows > 0}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-900 px-4 py-2.5 text-xs font-black uppercase tracking-wide text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isApplying ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
                {isApplying ? `Saving ${progress.complete} of ${progress.total} students…` : `Apply ${changedRows.length} score changes`}
              </button>
            </div>
          )}
        </div>
      )}

      {feedback && (
        <p className={`rounded-lg border px-3 py-2 text-xs leading-relaxed ${feedback.type === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-rose-200 bg-rose-50 text-rose-900'}`} role={feedback.type === 'error' ? 'alert' : 'status'}>
          {feedback.type === 'success' ? <CheckCircle2 className="mr-1 inline h-4 w-4" aria-hidden="true" /> : <AlertCircle className="mr-1 inline h-4 w-4" aria-hidden="true" />}
          {feedback.message}
        </p>
      )}
    </section>
  );
};
