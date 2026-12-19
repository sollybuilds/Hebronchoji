// src/components/BulkReportCardPrintModal.tsx

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  FileStack,
  Loader2,
  Printer,
  Users,
  X,
} from 'lucide-react';
import type {
  PublishedRecord,
  Student,
  SubjectScore,
  StudentSummary,
  SubjectRule,
  TermType,
  WebsiteConfig,
} from '../types';
import {
  ReportCardSheet,
  REPORT_CARD_STYLES,
  type ReportCardSheetProps,
} from './ReportCardSheet';
import { FirebaseService } from '../services/firebaseService';
import {
  prepareClassReportData,
  buildReportCardSheetProps,
  findPublishedRecord,
  findStudentSummary,
  hasReportData,
} from '../utils/reportCardBuilder';
import { printBulkReportCards } from '../utils/bulkPrint';
import type { SchoolTemplateConfig } from '../config/schoolConfig';

const PRINT_CONTAINER_ID = 'bulk-report-print-container';
const TOKEN_CONCURRENCY = 4;

const yieldToBrowser = (): Promise<void> =>
  new Promise((resolve) => window.setTimeout(resolve, 0));

export interface BulkReportCardPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The class to print. Named targetClass, not className. */
  targetClass: string;
  students: Student[];
  allScores: SubjectScore[];
  allSummaries: StudentSummary[];
  subjectsList: SubjectRule[];
  session: string;
  term: TermType;
  /** Teachers pass false (their button is disabled upstream when unpublished).
   *  Admins pass true and get a confirm warning when unpublished. */
  allowUnpublished: boolean;
  publishedRecords?: PublishedRecord[];
  publishedDate?: string | null;
  websiteConfig?: WebsiteConfig | null;
  schoolConfig?: Partial<SchoolTemplateConfig>;
}

type Phase = 'confirm' | 'preparing' | 'ready' | 'error';

export function BulkReportCardPrintModal(
  props: BulkReportCardPrintModalProps,
) {
  const {
    isOpen,
    onClose,
    targetClass,
    students,
    allScores,
    allSummaries,
    subjectsList,
    session,
    term,
    allowUnpublished,
    publishedRecords,
    publishedDate,
    websiteConfig,
    schoolConfig,
  } = props;

  // -------------------------------------------------------------------------
  // ALL hooks above any early return.
  // -------------------------------------------------------------------------
  const [phase, setPhase] = useState<Phase>('confirm');
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [sheets, setSheets] = useState<ReportCardSheetProps[]>([]);
  const [skippedNames, setSkippedNames] = useState<string[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [errorMessage, setErrorMessage] = useState('');
  const [isPrinting, setIsPrinting] = useState(false);
  const cancelRef = useRef(false);

  // Class-wide context, computed once and reused for every pupil.
  const context = useMemo(
    () =>
      prepareClassReportData({
        className: targetClass,
        students,
        subjectsList,
        allScores,
        session,
        term,
      }),
    [targetClass, students, subjectsList, allScores, session, term],
  );

  // Split peers into pupils with data (printable) and skipped pupils.
  const { eligible, skipped } = useMemo(() => {
    const withData: Student[] = [];
    const withoutData: Student[] = [];
    for (const peer of context.classPeers) {
      if (hasReportData(peer, allScores, allSummaries, session, term)) {
        withData.push(peer);
      } else {
        withoutData.push(peer);
      }
    }
    return { eligible: withData, skipped: withoutData };
  }, [context, allScores, allSummaries, session, term]);

  // Publish record & synchronous publish status (reactive via publishedRecords when passed).
  const matchedPublishedRecord = useMemo(() => {
    if (!targetClass) return undefined;
    return findPublishedRecord(publishedRecords, targetClass, term, session);
  }, [publishedRecords, targetClass, term, session]);

  const published = useMemo(() => {
    if (!targetClass) return false;
    if (matchedPublishedRecord !== undefined) {
      return Boolean(matchedPublishedRecord.isPublished);
    }
    return Boolean(FirebaseService.isClassResultPublished(targetClass, term, session));
  }, [matchedPublishedRecord, targetClass, term, session]);

  const resolvedPublishedDate = useMemo(
    () =>
      publishedDate ??
      matchedPublishedRecord?.publishedAt ??
      matchedPublishedRecord?.adminApprovedAt ??
      null,
    [publishedDate, matchedPublishedRecord],
  );

  // Reset whenever the modal opens.
  useEffect(() => {
    if (!isOpen) return;
    cancelRef.current = false;
    setPhase('confirm');
    setProgress({ done: 0, total: 0 });
    setSheets([]);
    setSkippedNames([]);
    setWarnings([]);
    setErrorMessage('');
    setIsPrinting(false);
  }, [isOpen]);

  const handleGenerate = useCallback(async () => {
    cancelRef.current = false;
    setWarnings([]);
    setErrorMessage('');
    setPhase('preparing');
    setProgress({ done: 0, total: eligible.length });

    const output: ReportCardSheetProps[] = new Array(eligible.length);
    const nextWarnings: string[] = [];
    let cursor = 0;

    const worker = async (): Promise<void> => {
      while (cursor < eligible.length) {
        if (cancelRef.current) return;
        const index = cursor;
        cursor += 1;
        const student = eligible[index];

        await yieldToBrowser(); // keep the UI responsive on phones

        // Tokens: reuse the summary's token; only create (a DB write) for
        // pupils WITH data who don't have one yet.
        const summary = findStudentSummary(
          student,
          allSummaries,
          session,
          term,
        );
        let token = (summary?.VerificationToken ?? '').trim();
        let failed = false;

        if (!token) {
          try {
            const created =
              await FirebaseService.ensureReportCardVerificationToken(
                student.StudentID,
                session,
                term,
                student.FullName,
              );
            token = typeof created === 'string' ? created.trim() : '';
          } catch {
            token = '';
          }
          if (!token) {
            failed = true;
            nextWarnings.push(
              `${student.FullName}: verification QR could not be created.`,
            );
          }
        }

        if (cancelRef.current) return;

        output[index] = buildReportCardSheetProps({
          student,
          context,
          allScores,
          allSummaries,
          session,
          term,
          publishedDate: resolvedPublishedDate,
          websiteConfig,
          schoolConfig,
          verificationToken: token,
          verificationFailed: failed,
        }).sheetProps;

        setProgress((p) => ({ ...p, done: p.done + 1 }));
      }
    };

    try {
      const workerCount = Math.min(
        TOKEN_CONCURRENCY,
        Math.max(eligible.length, 1),
      );
      await Promise.all(Array.from({ length: workerCount }, () => worker()));

      if (cancelRef.current) {
        setPhase('confirm');
        return;
      }

      setSheets(output.filter(Boolean));
      setSkippedNames(skipped.map((s) => s.FullName));
      setWarnings(nextWarnings);
      setPhase('ready');
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Something went wrong while building the report cards.',
      );
      setPhase('error');
    }
  }, [
    eligible,
    skipped,
    context,
    allScores,
    allSummaries,
    session,
    term,
    resolvedPublishedDate,
    websiteConfig,
    schoolConfig,
  ]);

  const handleCancelPreparing = useCallback(() => {
    cancelRef.current = true;
    setPhase('confirm');
    setProgress({ done: 0, total: 0 });
  }, []);

  const handlePrint = useCallback(async () => {
    setIsPrinting(true);
    try {
      await printBulkReportCards(
        PRINT_CONTAINER_ID,
        `${targetClass} report cards - ${term} - ${session}`,
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Printing failed.');
      setPhase('error');
    } finally {
      setIsPrinting(false);
    }
  }, [targetClass, term, session]);

  // Early return is safe: every hook above is unconditional.
  if (!isOpen) return null;

  const blocked = !published && !allowUnpublished;
  const percent =
    progress.total > 0
      ? Math.round((progress.done / progress.total) * 100)
      : 0;

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 no-print">
        <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                <FileStack className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Bulk report cards
                </h2>
                <p className="text-sm text-slate-500">
                  {targetClass} &middot; {term} &middot; {session}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={phase === 'preparing'}
              className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Body */}
          <div className="space-y-4 px-6 py-5">
            {phase === 'confirm' && (
              <>
                <div className="flex items-start gap-3 rounded-xl bg-slate-50 p-4">
                  <Users className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" />
                  <p className="text-sm text-slate-700">
                    <strong>{eligible.length}</strong> of{' '}
                    <strong>{context.classPeers.length}</strong> pupils in{' '}
                    <strong>{targetClass}</strong> have report data and will get
                    a report card (one A4 page per pupil).
                    {skipped.length > 0 && (
                      <>
                        {' '}
                        <strong>{skipped.length}</strong>{' '}
                        {skipped.length === 1 ? 'pupil has' : 'pupils have'} no
                        scores recorded and will be skipped.
                      </>
                    )}
                  </p>
                </div>

                <p className="text-xs leading-relaxed text-slate-500">
                  Verification QR codes may be created for pupils who do not
                  have one yet — this writes to the database, the same as
                  opening a single report card.
                </p>

                <p className="text-xs leading-relaxed text-slate-500">
                  Tip: choose <strong>“Save as PDF”</strong> in the print dialog
                  to get one PDF for the whole class.
                </p>

                {!published && allowUnpublished && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      Results for <strong>{targetClass}</strong> have not been
                      published. Pupils will not see them yet. You can still
                      print them as an administrator.
                    </span>
                  </div>
                )}

                {blocked && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      Bulk printing is available after this class’s results are
                      published.
                    </span>
                  </div>
                )}
              </>
            )}

            {phase === 'preparing' && (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm text-slate-700">
                  <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                  Preparing report cards… {progress.done} of {progress.total}
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                    style={{ width: `${percent}%` }}
                  />
                </div>
              </div>
            )}

            {phase === 'ready' && (
              <div className="space-y-3">
                <div className="flex items-start gap-3 rounded-xl bg-emerald-50 p-4">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  <p className="text-sm text-emerald-900">
                    <strong>{sheets.length}</strong> report card
                    {sheets.length === 1 ? '' : 's'} ready — one A4 page per
                    pupil. Use “Save as PDF” in the print dialog for one PDF
                    for the whole class.
                  </p>
                </div>

                {skippedNames.length > 0 && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <p className="mb-1 text-xs font-semibold text-slate-700">
                      Skipped — no scores recorded ({skippedNames.length}):
                    </p>
                    <p className="max-h-24 overflow-y-auto text-xs text-slate-600">
                      {skippedNames.join(', ')}
                    </p>
                  </div>
                )}

                {warnings.length > 0 && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                    <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-amber-800">
                      <AlertTriangle className="h-4 w-4" />
                      {warnings.length} warning
                      {warnings.length === 1 ? '' : 's'}
                    </div>
                    <ul className="max-h-24 list-disc space-y-1 overflow-y-auto pl-6 text-xs text-amber-800">
                      {warnings.map((w) => (
                        <li key={w}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {phase === 'error' && (
              <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                <p className="text-sm text-rose-800">{errorMessage}</p>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-3 border-t border-slate-200 px-6 py-4">
            {phase === 'confirm' && (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleGenerate}
                  disabled={eligible.length === 0 || blocked}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <FileStack className="h-4 w-4" />
                  Generate {eligible.length} report card
                  {eligible.length === 1 ? '' : 's'}
                </button>
              </>
            )}

            {phase === 'preparing' && (
              <button
                type="button"
                onClick={handleCancelPreparing}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Cancel
              </button>
            )}

            {phase === 'ready' && (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  disabled={isPrinting || sheets.length === 0}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isPrinting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Printer className="h-4 w-4" />
                  )}
                  Print {sheets.length} report card
                  {sheets.length === 1 ? '' : 's'}
                </button>
              </>
            )}

            {phase === 'error' && (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={handleGenerate}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700"
                >
                  Try again
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Prepared sheets live in a portal as a DIRECT child of <body>, in
          normal flow, each in its own page-break wrapper (no break after the
          last, so there is no blank trailing page). Report card CSS is hoisted
          once here instead of duplicated on every card. Hidden on screen; the
          print helper reveals it only for the in-place phone print path. */}
      {sheets.length > 0 &&
        createPortal(
          <div id={PRINT_CONTAINER_ID} style={{ display: 'none' }}>
            <style>{REPORT_CARD_STYLES}</style>
            {sheets.map((sheet, index) => (
              <div
                key={sheet.sheetId}
                className="bulk-report-page"
                style={{
                  breakAfter: index === sheets.length - 1 ? 'auto' : 'page',
                  pageBreakAfter:
                    index === sheets.length - 1 ? 'auto' : 'always',
                }}
              >
                <ReportCardSheet {...sheet} includeStyles={false} />
              </div>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}

export default BulkReportCardPrintModal;
