import * as XLSX from 'xlsx';
import { Student, SubjectRule, SubjectScore, TermType } from '../types';
import { getScoringConfig, getAuthoritativeSubjectsForClass, isMatchingClass, isMatchingStudentId, isMatchingSubject } from './grading';

export interface ScoreSpreadsheetRow {
  sourceRow: number;
  student: Student;
  session: string;
  term: TermType;
  subject: string;
  CA1: number | null;
  CA2: number | null;
  Exam: number | null;
  Total: number | null;
  sourceUpdatedAt: string | null;
}

export interface ScoreSpreadsheetParseResult {
  rows: ScoreSpreadsheetRow[];
  errors: string[];
  warnings: string[];
  totalRows: number;
  sheetName: string;
}

const MAX_FILE_SIZE = 8 * 1024 * 1024;
const MAX_DATA_ROWS = 10000;
const SCORE_HEADERS = [
  'Student ID',
  'Student Name',
  'Class',
  'Session',
  'Term',
  'Subject',
  'CA1',
  'CA2',
  'Exam',
  'Total',
  'Calculated Total',
  'Check',
  'Score Version'
];

const normalizeHeader = (value: unknown) => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const normalizeId = (value: string) => value.trim().toLowerCase();
const normalizeSubject = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');
const normalizeSession = (value: string) =>
  value.toLowerCase().replace(/academic\s*session|session/g, '').replace(/\s+/g, '');

function parseTerm(value: unknown): TermType | null {
  const clean = String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (/^(first|1st|1)(\s*term)?$/.test(clean)) return 'First Term';
  if (/^(second|2nd|2)(\s*term)?$/.test(clean)) return 'Second Term';
  if (/^(third|3rd|3)(\s*term)?$/.test(clean)) return 'Third Term';
  return null;
}

function parseScore(value: unknown): number | null | undefined {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  const parsed = typeof value === 'number' ? value : Number(String(value).replace(/,/g, '').trim());
  return Number.isFinite(parsed) ? parsed : undefined;
}

function findHeaderIndex(headers: unknown[], aliases: string[]): number {
  const normalized = headers.map(normalizeHeader);
  return normalized.findIndex((header) => aliases.includes(header));
}

function sheetToRows(sheet: XLSX.WorkSheet): unknown[][] {
  return XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    defval: null,
    raw: true,
    blankrows: false
  }) as unknown[][];
}

export async function parseScoreSpreadsheet(
  file: File,
  options: {
    students: Student[];
    subjects: SubjectRule[];
    session: string;
    term: TermType;
  }
): Promise<ScoreSpreadsheetParseResult> {
  if (file.size > MAX_FILE_SIZE) {
    return { rows: [], errors: ['File exceeds the 8 MB upload limit.'], warnings: [], totalRows: 0, sheetName: '' };
  }

  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false });
  } catch {
    return { rows: [], errors: ['Could not read this file. Upload a valid .xlsx, .xls, or .csv spreadsheet.'], warnings: [], totalRows: 0, sheetName: '' };
  }

  const sheetName = workbook.SheetNames.includes('Scores') ? 'Scores' : workbook.SheetNames[0];
  const sheet = sheetName ? workbook.Sheets[sheetName] : undefined;
  if (!sheet) {
    return { rows: [], errors: ['The workbook does not contain a readable sheet.'], warnings: [], totalRows: 0, sheetName: '' };
  }

  const rawRows = sheetToRows(sheet);
  const aliases = {
    studentId: ['studentid', 'pupilid', 'admissionno', 'admissionnumber', 'admno'],
    studentName: ['studentname', 'pupilname', 'fullname', 'name'],
    className: ['class', 'classname', 'classlevel'],
    session: ['session', 'academicsession', 'academicyear', 'schoolyear'],
    term: ['term', 'academicterm'],
    subject: ['subject', 'subjectname'],
    ca1: ['ca1', 'ca1score', 'continuousassessment1', 'test1'],
    ca2: ['ca2', 'ca2score', 'continuousassessment2', 'test2'],
    exam: ['exam', 'examscore', 'examination'],
    total: ['total', 'totalscore', 'score'],
    updatedAt: ['scoreversion', 'updatedat', 'lastupdated', 'sourceupdatedat']
  };

  let headerRowIndex = -1;
  let columns: Record<keyof typeof aliases, number> | null = null;
  for (let index = 0; index < Math.min(rawRows.length, 10); index += 1) {
    const candidate = rawRows[index] || [];
    const candidateColumns = Object.fromEntries(
      Object.entries(aliases).map(([key, values]) => [key, findHeaderIndex(candidate, values)])
    ) as Record<keyof typeof aliases, number>;
    if (
      candidateColumns.studentId >= 0 && candidateColumns.session >= 0 &&
      candidateColumns.term >= 0 && candidateColumns.subject >= 0 &&
      candidateColumns.ca1 >= 0 && candidateColumns.ca2 >= 0 && candidateColumns.exam >= 0
    ) {
      headerRowIndex = index;
      columns = candidateColumns;
      break;
    }
  }

  if (headerRowIndex < 0 || !columns) {
    return {
      rows: [],
      errors: ['Required columns are Student ID, Session, Term, Subject, CA1, CA2, and Exam. Download the template for the expected layout.'],
      warnings: [],
      totalRows: 0,
      sheetName
    };
  }

  const rows: ScoreSpreadsheetRow[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];
  const seen = new Map<string, number>();
  const selectedSession = normalizeSession(options.session);
  const config = getScoringConfig(options.session, options.term);
  let totalRows = 0;

  for (let index = headerRowIndex + 1; index < rawRows.length; index += 1) {
    const cells = rawRows[index] || [];
    if (cells.every((cell) => cell === null || cell === undefined || String(cell).trim() === '')) continue;
    totalRows += 1;
    const sourceRow = index + 1;
    if (totalRows > MAX_DATA_ROWS) {
      errors.push(`The spreadsheet exceeds the ${MAX_DATA_ROWS.toLocaleString()} row limit.`);
      break;
    }

    const cell = (key: keyof typeof aliases) => columns![key] >= 0 ? cells[columns![key]] : null;
    const studentId = String(cell('studentId') ?? '').trim();
    const session = String(cell('session') ?? '').trim();
    const term = parseTerm(cell('term'));
    const subjectText = String(cell('subject') ?? '').trim();
    const rowErrors: string[] = [];

    if (!studentId) rowErrors.push('Student ID is missing.');
    if (!session) rowErrors.push('Session is missing.');
    else if (normalizeSession(session) !== selectedSession) rowErrors.push(`Session must match the selected ${options.session} session.`);
    if (!term) rowErrors.push('Term must be First Term, Second Term, or Third Term.');
    else if (term !== options.term) rowErrors.push(`Term must match the selected ${options.term}.`);
    if (!subjectText) rowErrors.push('Subject is missing.');

    const parsedCA1 = parseScore(cell('ca1'));
    const parsedCA2 = parseScore(cell('ca2'));
    const parsedExam = parseScore(cell('exam'));
    if (parsedCA1 === undefined) rowErrors.push('CA1 must be a number or blank.');
    if (parsedCA2 === undefined) rowErrors.push('CA2 must be a number or blank.');
    if (parsedExam === undefined) rowErrors.push('Exam must be a number or blank.');

    const CA1 = parsedCA1 === undefined ? null : parsedCA1;
    const CA2 = parsedCA2 === undefined ? null : parsedCA2;
    const Exam = parsedExam === undefined ? null : parsedExam;
    if (CA1 === null && CA2 === null && Exam === null && !rowErrors.length) {
      warnings.push(`Row ${sourceRow} has no score components and was ignored; blank cells never erase existing scores.`);
      continue;
    }
    if (CA1 !== null && (CA1 < 0 || CA1 > config.maxCA1)) rowErrors.push(`CA1 must be between 0 and ${config.maxCA1}.`);
    if (CA2 !== null && (CA2 < 0 || CA2 > config.maxCA2)) rowErrors.push(`CA2 must be between 0 and ${config.maxCA2}.`);
    if (Exam !== null && (Exam < 0 || Exam > config.maxExam)) rowErrors.push(`Exam must be between 0 and ${config.maxExam}.`);

    const student = options.students.find((item) => isMatchingStudentId(item.StudentID, studentId));
    if (!student && studentId) rowErrors.push(`Student ID ${studentId} was not found in the current roster.`);
    const fileClass = String(cell('className') ?? '').trim();
    if (student && fileClass && !isMatchingClass(fileClass, student.Class)) {
      rowErrors.push(`Class ${fileClass} does not match the roster class ${student.Class}.`);
    }

    const classSubjects = student
      ? getAuthoritativeSubjectsForClass(student.Class, options.subjects)
      : [];
    const subject = student
      ? classSubjects.find((candidate) => normalizeSubject(candidate) === normalizeSubject(subjectText)) ||
        classSubjects.find((candidate) => isMatchingSubject(candidate, subjectText, classSubjects))
      : undefined;
    if (student && !subject) rowErrors.push(`${subjectText} is not an assigned subject for ${student.Class}.`);

    const resolvedSubjectKey = normalizeSubject(subject || subjectText);
    const key = `${normalizeId(studentId)}|${normalizeSession(session)}|${term || ''}|${resolvedSubjectKey}`;
    const firstSeen = seen.get(key);
    if (firstSeen) rowErrors.push(`Duplicate score row; the same student, session, term, and subject already appears on row ${firstSeen}.`);
    else if (studentId && session && subjectText && term) seen.set(key, sourceRow);

    const uploadedTotal = parseScore(cell('total'));
    if (uploadedTotal === undefined) rowErrors.push('Total must be a number or blank.');
    const computedTotal = CA1 !== null || CA2 !== null || Exam !== null
      ? (CA1 ?? 0) + (CA2 ?? 0) + (Exam ?? 0)
      : null;
    if (computedTotal !== null && computedTotal > config.maxTotal) {
      rowErrors.push(`Calculated total exceeds the configured maximum of ${config.maxTotal}.`);
    }
    if (uploadedTotal !== null && uploadedTotal !== undefined && computedTotal !== null && Math.abs(uploadedTotal - computedTotal) > 0.01) {
      warnings.push(`Row ${sourceRow}: spreadsheet Total (${uploadedTotal}) does not match its components (${computedTotal}). Import will recalculate Total from CA1 + CA2 + Exam.`);
    }

    if (rowErrors.length) {
      errors.push(`Row ${sourceRow}: ${rowErrors.join(' ')}`);
      continue;
    }

    rows.push({
      sourceRow,
      student: student!,
      session: options.session,
      term: options.term,
      subject: subject!,
      CA1,
      CA2,
      Exam,
      Total: computedTotal,
      sourceUpdatedAt: cell('updatedAt')
        ? String(cell('updatedAt')).trim().replace(/^version:/i, '')
        : null
    });
  }

  if (!totalRows) errors.push('No score rows were found below the header.');
  return { rows, errors, warnings, totalRows, sheetName };
}

export function createScoreSpreadsheetWorkbook(
  scores: SubjectScore[],
  students: Student[],
  session: string,
  term: TermType,
  schoolName: string,
  templateOnly = false,
  backupLabel = ''
): { workbook: XLSX.WorkBook; count: number; fileName: string } {
  const studentById = new Map(students.map((student) => [normalizeId(student.StudentID), student]));
  const scopedScores = templateOnly ? [] : scores.filter(
    (score) => normalizeSession(score.Session) === normalizeSession(session) && score.Term === term
  );

  const data: unknown[][] = [SCORE_HEADERS];
  scopedScores.forEach((score) => {
    const student = studentById.get(normalizeId(score.StudentID));
    data.push([
      score.StudentID,
      student?.FullName || '',
      student?.Class || '',
      session,
      term,
      score.Subject,
      score.CA1 ?? '',
      score.CA2 ?? '',
      score.Exam ?? '',
      score.Total ?? '',
      '',
      '',
      score.UpdatedAt ? `version:${score.UpdatedAt}` : ''
    ]);
  });

  const scoreSheet = XLSX.utils.aoa_to_sheet(data);
  for (let row = 2; row <= data.length; row += 1) {
    const rowValues = data[row - 1];
    const components = rowValues.slice(6, 9).map((value) => value === '' ? null : Number(value));
    const hasComponents = components.some((value) => value !== null);
    const calculatedTotal = components.reduce<number>((sum, value) => sum + (value ?? 0), 0);
    const storedTotal = rowValues[9] === '' ? null : Number(rowValues[9]);
    const totalMatches = hasComponents
      ? storedTotal !== null && Math.abs(storedTotal - calculatedTotal) <= 0.01
      : storedTotal === null;

    scoreSheet[`K${row}`] = hasComponents
      ? { t: 'n', v: calculatedTotal, f: `IF(COUNT(G${row}:I${row})=0,"",SUM(G${row}:I${row}))` }
      : { t: 's', v: '', f: `IF(COUNT(G${row}:I${row})=0,"",SUM(G${row}:I${row}))` };
    scoreSheet[`L${row}`] = {
      t: 's',
      v: totalMatches ? 'OK' : 'CHECK',
      f: `IF(COUNT(G${row}:I${row})=0,IF(J${row}="","OK","CHECK"),IF(ROUND(SUM(G${row}:I${row}),2)=J${row},"OK","CHECK"))`
    };
  }
  scoreSheet['!cols'] = [
    { wch: 18 }, { wch: 26 }, { wch: 18 }, { wch: 14 }, { wch: 16 }, { wch: 24 },
    { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 12 }, { wch: 18 }, { wch: 12 }, { wch: 26 }
  ];
  scoreSheet['!autofilter'] = { ref: `A1:M${Math.max(1, data.length)}` };
  scoreSheet['!freeze'] = { xSplit: 0, ySplit: 1, topLeftCell: 'A2', activePane: 'bottomLeft', state: 'frozen' };

  const instructions = XLSX.utils.aoa_to_sheet([
    ['Report Card Score Backup'],
    ['School', schoolName],
    ['Session', session],
    ['Term', term],
    ['Rows in backup', scopedScores.length],
    [],
    ['How to review or upload'],
    ['Use the Scores sheet to compare the stored Total with Calculated Total and Check.'],
    ['Import accepts .xlsx, .xls, or .csv files using the Scores sheet headers.'],
    ['Keep Student ID, Session, Term, Subject, Score Version, and score component columns intact.'],
    ['Do not change the Score Version value; the import uses it to detect edits made after export.'],
    ['Blank score components do not erase saved scores. To clear scores, edit them in the portal.'],
    ['On import, Total is recalculated from CA1 + CA2 + Exam; a mismatched spreadsheet Total is flagged for review.'],
    ['Importing a score updates the saved report card; already published results may become visible to students after refresh.'],
    ['This file contains student educational records. Store and share it only with authorized school staff.']
  ]);
  instructions['!cols'] = [{ wch: 30 }, { wch: 100 }];

  const workbook = XLSX.utils.book_new();
  workbook.Props = {
    Title: `${schoolName} report card scores`,
    Subject: `${term} ${session} score backup`,
    Author: schoolName
  };
  XLSX.utils.book_append_sheet(workbook, scoreSheet, 'Scores');
  XLSX.utils.book_append_sheet(workbook, instructions, 'Instructions');
  const slug = schoolName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'school';
  const suffix = templateOnly
    ? 'score_upload_template'
    : backupLabel || `scores_${term.toLowerCase().replace(/\s+/g, '_')}`;
  const timestamp = backupLabel ? `_${new Date().toISOString().replace(/[:.]/g, '-')}` : '';
  const fileName = `${slug}_${suffix}_${session.replace(/[^a-z0-9]/gi, '-')}${timestamp}.xlsx`;
  return { workbook, count: scopedScores.length, fileName };
}

export function downloadScoreSpreadsheet(
  scores: SubjectScore[],
  students: Student[],
  session: string,
  term: TermType,
  schoolName: string,
  templateOnly = false,
  backupLabel = ''
): number {
  const { workbook, count, fileName } = createScoreSpreadsheetWorkbook(
    scores,
    students,
    session,
    term,
    schoolName,
    templateOnly,
    backupLabel
  );
  XLSX.writeFile(workbook, fileName);
  return count;
}
