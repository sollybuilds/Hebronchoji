import React from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { SchoolLogo } from './SchoolLogo';
import { SchoolStamp } from './SchoolStamp';
import { ScoringConfig } from '../types';

export interface ReportCardSubjectRow {
  subject: string;
  ca1: number | null;
  ca2: number | null;
  exam: number | null;
  total: number | null;
  grade: string;
  remark: string;
  position: string;
}

export interface ReportCardTrait {
  label: string;
  value: number | string;
}

export interface ReportCardSchool {
  name: string;
  motto: string;
  addressLine: string;
  phone: string;
  website?: string;
  logoUrl?: string;
  stampTopText?: string;
  stampBottomText?: string;
  primaryColor?: string;
  accentColor?: string;
}

export interface ReportCardStudent {
  fullName: string;
  studentId: string;
  className: string;
  gender: string;
  photoUrl?: string;
}

export interface ReportCardSheetProps {
  sheetId: string;
  school: ReportCardSchool;
  student: ReportCardStudent;
  session: string;
  term: string;
  daysPresent: number | null;
  daysOpened: number | null;
  scoring: ScoringConfig;
  rows: ReportCardSubjectRow[];
  totalMarks: number;
  gradedCount: number;
  average: number | null;
  classSize: number;
  classPosition: string;
  conductTraits: ReportCardTrait[];
  teacherComment: string;
  principalComment: string;
  nextTermBegins: string;
  issuedOn: string;
  verificationUrl: string;
  verificationNote: string;
  /** Set to false when a parent container already injects REPORT_CARD_STYLES once (e.g. bulk printing). */
  includeStyles?: boolean;
}

export const REPORT_CARD_STYLES = `
  @page { size: A4 portrait; margin: 0; }

  .rc-sheet {
    --rc-navy: #0b2545;
    --rc-gold: #b8912a;
    --rc-ink: #111827;
    --rc-muted: #64748b;
    --rc-rule: #cbd5e1;
    font-family: Arial, Helvetica, sans-serif;
    color: var(--rc-ink);
    background: #ffffff;
    line-height: 1.3;
    text-align: left;
  }

  .rc-sheet * { box-sizing: border-box; }

  .rc-page {
    position: relative;
    width: 210mm;
    height: 268mm;
    margin: 0 auto;
    padding: 5mm 6mm 5mm;
    display: flex;
    flex-direction: column;
    background: #ffffff;
    overflow: hidden;
  }

  .rc-page::before {
    content: "";
    position: absolute;
    inset: 3.5mm 3.5mm 2mm;
    border: 0.9mm double var(--rc-navy);
    pointer-events: none;
    z-index: 2;
  }

  .rc-watermark {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    opacity: 0.07;
    pointer-events: none;
    z-index: 0;
  }

  .rc-watermark-mark { width: 150mm; height: 150mm; }

  .rc-content {
    position: relative;
    z-index: 1;
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 1mm;
  }

  .rc-masthead {
    display: flex;
    align-items: center;
    gap: 5mm;
    padding-bottom: 2mm;
    border-bottom: 0.8mm solid var(--rc-navy);
  }

  .rc-logo-box { width: 18mm; height: 18mm; flex-shrink: 0; }

  .rc-school { flex: 1; min-width: 0; text-align: center; }

  .rc-school-name {
    font-family: Georgia, "Times New Roman", serif;
    font-size: 17pt;
    font-weight: 700;
    color: var(--rc-navy);
    text-transform: uppercase;
    letter-spacing: 0.02em;
    line-height: 1.1;
  }

  .rc-motto {
    margin-top: 1mm;
    font-size: 10pt;
    font-style: italic;
    font-weight: 700;
  }

  .rc-address {
    margin-top: 1mm;
    font-size: 8.5pt;
    color: var(--rc-muted);
  }

  .rc-website {
    margin-top: 0.6mm;
    font-size: 8.5pt;
    font-weight: 700;
    color: var(--rc-navy);
  }

  .rc-photo-box {
    width: 22mm;
    height: 22mm;
    flex-shrink: 0;
    border: 0.3mm solid var(--rc-rule);
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    font-size: 8pt;
    font-weight: 700;
    color: var(--rc-muted);
    text-transform: uppercase;
    text-align: center;
  }

  .rc-photo-box img { width: 100%; height: 100%; object-fit: cover; }

  .rc-title {
    background: var(--rc-navy);
    color: #ffffff;
    text-align: center;
    font-size: 10pt;
    font-weight: 700;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    padding: 1.5mm 3mm;
    border-bottom: 0.8mm solid var(--rc-gold);
  }

  .rc-info {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 0.3mm;
    background: var(--rc-rule);
    border: 0.3mm solid var(--rc-rule);
  }

  .rc-cell { background: #ffffff; padding: 1.2mm 2.4mm; min-width: 0; }
  .rc-cell-span-2 { grid-column: span 2; }

  .rc-label {
    display: block;
    font-size: 7.5pt;
    font-weight: 700;
    color: var(--rc-muted);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .rc-value {
    display: block;
    margin-top: 0.4mm;
    font-size: 10pt;
    font-weight: 700;
    color: var(--rc-ink);
  }

  .rc-results {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    font-size: 9.5pt;
  }

  .rc-results th {
    background: var(--rc-navy);
    color: #ffffff;
    font-size: 8pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.03em;
    line-height: 1.15;
    text-align: center;
    padding: 1.3mm 1.2mm;
    border: 0.3mm solid var(--rc-navy);
  }

  .rc-results td {
    padding: 0.3mm 1.4mm;
    border: 0.3mm solid var(--rc-rule);
    text-align: center;
    vertical-align: middle;
    line-height: 1.2;
  }

  .rc-results .rc-subject { text-align: left; font-weight: 700; padding-left: 2mm; }
  .rc-results .rc-remark { text-align: left; font-size: 8.5pt; }
  .rc-results .rc-grade { font-weight: 700; font-size: 10.5pt; }
  .rc-results .rc-total { font-weight: 700; }
  .rc-results .rc-empty { text-align: center; color: var(--rc-muted); padding: 3mm; }

  .rc-results tfoot td {
    font-weight: 700;
    border-top: 0.6mm solid var(--rc-navy);
    padding: 1.2mm 1.4mm;
  }

  .rc-results tfoot .rc-right { text-align: right; padding-right: 2mm; text-transform: uppercase; }
  .rc-results tfoot .rc-left { text-align: left; font-size: 8.5pt; }

  .rc-results tr { break-inside: avoid; }

  .rc-two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 3mm;
  }

  .rc-box {
    border: 0.3mm solid var(--rc-rule);
    break-inside: avoid;
  }

  .rc-box-title {
    background: var(--rc-navy);
    color: #ffffff;
    font-size: 8pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    padding: 1.4mm 2.2mm;
  }

  .rc-trait {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 2mm;
    padding: 0.7mm 2.2mm;
    font-size: 9.5pt;
    border-top: 0.2mm solid var(--rc-rule);
  }

  .rc-trait strong { font-size: 10pt; }

  .rc-remark-body {
    min-height: 8mm;
    padding: 2mm 2.2mm;
    font-size: 9.5pt;
    font-style: italic;
    line-height: 1.35;
  }

  .rc-resume {
    display: flex;
    align-items: center;
    gap: 3mm;
    border: 0.6mm solid var(--rc-navy);
    padding: 2.2mm 3mm;
    break-inside: avoid;
  }

  .rc-resume-label {
    font-size: 9pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.03em;
    color: var(--rc-navy);
    white-space: nowrap;
  }

  .rc-resume-value {
    flex: 1;
    min-height: 5mm;
    padding: 0 2mm 0.5mm;
    font-size: 10.5pt;
    font-weight: 700;
    border-bottom: 0.3mm dotted var(--rc-ink);
  }

  .rc-footer {
    margin-top: 2mm;
    display: grid;
    grid-template-columns: 26mm 1fr 34mm;
    align-items: end;
    gap: 4mm;
    break-inside: avoid;
  }

  .rc-qr {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1mm;
  }

  .rc-qr-caption {
    font-size: 7.5pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--rc-muted);
  }

  .rc-qr-note {
    font-size: 7.5pt;
    color: var(--rc-muted);
    text-align: center;
  }

  .rc-sign {
    padding-top: 2mm;
    text-align: center;
    font-size: 8.5pt;
    font-weight: 700;
  }

  .rc-sign-line { border-top: 0.3mm solid var(--rc-ink); padding-top: 1mm; }

  .rc-stamp {
    height: 10mm;
    display: flex;
    align-items: flex-end;
    justify-content: center;
  }

  .rc-fineprint {
    margin-top: 1mm;
    padding-top: 1.5mm;
    border-top: 0.3mm solid var(--rc-rule);
    text-align: center;
    font-size: 7.5pt;
    color: var(--rc-muted);
  }

  @media print {
    @page { size: A4 portrait; margin: 0; }
    .rc-page { box-shadow: none; width: 210mm; height: 268mm; }
  }
`;

const valueOrDash = (value: number | string | null | undefined) =>
  value === null || value === undefined || value === '' ? '—' : value;

export const ReportCardSheet: React.FC<ReportCardSheetProps> = ({
  sheetId,
  school,
  student,
  session,
  term,
  daysPresent,
  daysOpened,
  scoring,
  rows,
  totalMarks,
  gradedCount,
  average,
  classSize,
  classPosition,
  conductTraits,
  teacherComment,
  principalComment,
  nextTermBegins,
  issuedOn,
  verificationUrl,
  verificationNote,
  includeStyles = true
}) => {
  const daysAbsent =
    daysOpened !== null && daysPresent !== null ? Math.max(daysOpened - daysPresent, 0) : null;
  const averageLabel = average !== null ? `${average}%` : '—';

  const infoCells = [
    { label: "Pupil's Full Name", value: student.fullName, span: true },
    { label: 'Admission No / ID', value: student.studentId },
    { label: 'Gender', value: student.gender },
    { label: 'Class / Grade', value: student.className },
    { label: 'Term', value: term },
    { label: 'Academic Session', value: session },
    { label: 'Days School Opened', value: valueOrDash(daysOpened) },
    { label: 'Days Present', value: valueOrDash(daysPresent) },
    { label: 'Days Absent', value: valueOrDash(daysAbsent) },
    { label: `Position in Class${classSize ? ` (of ${classSize})` : ''}`, value: classPosition, span: true }
  ];

  const sheetThemeVars = {
    ...(school.primaryColor ? { '--rc-navy': school.primaryColor } : {}),
    ...(school.accentColor ? { '--rc-gold': school.accentColor } : {})
  } as React.CSSProperties;

  return (
    <div id={sheetId} className="rc-sheet" style={sheetThemeVars}>
      {includeStyles && <style>{REPORT_CARD_STYLES}</style>}
      <div className="rc-page">
        <div aria-hidden="true" className="rc-watermark">
          <div className="rc-watermark-mark">
            <SchoolLogo className="w-full h-full" src={school.logoUrl} alt="" />
          </div>
        </div>

        <div className="rc-content">
          <div className="rc-masthead">
            <div className="rc-logo-box">
              <SchoolLogo className="w-full h-full" src={school.logoUrl} alt={`${school.name} logo`} />
            </div>

            <div className="rc-school">
              <div className="rc-school-name">{school.name}</div>
              <div className="rc-motto">Motto: {school.motto}</div>
              <div className="rc-address">
                {school.addressLine} &bull; Tel: {school.phone}
              </div>
              {school.website && <div className="rc-website">{school.website}</div>}
            </div>

            <div className="rc-photo-box" title="Student passport photograph">
              {student.photoUrl ? <img src={student.photoUrl} alt={student.fullName} /> : <span>Passport Photo</span>}
            </div>
          </div>

          <div className="rc-title">Continuous Assessment &amp; Terminal Report Sheet</div>

          <div className="rc-info">
            {infoCells.map((cell) => (
              <div key={cell.label} className={`rc-cell${cell.span ? ' rc-cell-span-2' : ''}`}>
                <span className="rc-label">{cell.label}</span>
                <strong className="rc-value">{cell.value || '—'}</strong>
              </div>
            ))}
          </div>

          <table className="rc-results">
            <colgroup>
              <col style={{ width: '8mm' }} />
              <col />
              <col style={{ width: '14mm' }} />
              <col style={{ width: '14mm' }} />
              <col style={{ width: '14mm' }} />
              <col style={{ width: '14mm' }} />
              <col style={{ width: '13mm' }} />
              <col style={{ width: '17mm' }} />
              <col style={{ width: '28mm' }} />
            </colgroup>
            <thead>
              <tr>
                <th>S/N</th>
                <th className="rc-subject-head" style={{ textAlign: 'left', paddingLeft: '2mm' }}>Subject</th>
                <th>CA 1 ({scoring.maxCA1})</th>
                <th>CA 2 ({scoring.maxCA2})</th>
                <th>Exam ({scoring.maxExam})</th>
                <th>Total ({scoring.maxTotal})</th>
                <th>Grade</th>
                <th>Position</th>
                <th style={{ textAlign: 'left', paddingLeft: '2mm' }}>Remark</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="rc-empty">No subjects recorded for this term.</td>
                </tr>
              ) : (
                rows.map((row, index) => (
                  <tr key={`${row.subject}-${index}`}>
                    <td>{index + 1}</td>
                    <td className="rc-subject">{row.subject}</td>
                    <td>{valueOrDash(row.ca1)}</td>
                    <td>{valueOrDash(row.ca2)}</td>
                    <td>{valueOrDash(row.exam)}</td>
                    <td className="rc-total">{valueOrDash(row.total)}</td>
                    <td className="rc-grade">{row.grade || '—'}</td>
                    <td>{row.position || '—'}</td>
                    <td className="rc-remark">{row.remark || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={5} className="rc-right">Total Marks Obtained</td>
                <td className="rc-total">{totalMarks}</td>
                <td colSpan={3} className="rc-left">
                  {gradedCount} of {rows.length} subjects graded &bull; Average: {averageLabel}
                </td>
              </tr>
            </tfoot>
          </table>

          <div className="rc-two">
            <div className="rc-box">
              <div className="rc-box-title">Affective Domain (Rating 1 - 5)</div>
              {conductTraits.map((trait) => (
                <div key={trait.label} className="rc-trait">
                  <span>{trait.label}</span>
                  <strong>{valueOrDash(trait.value)}</strong>
                </div>
              ))}
            </div>

            <div className="rc-box">
              <div className="rc-box-title">Academic Summary</div>
              <div className="rc-trait">
                <span>Total Marks Obtained</span>
                <strong>{totalMarks}</strong>
              </div>
              <div className="rc-trait">
                <span>Subjects Graded</span>
                <strong>{`${gradedCount} of ${rows.length}`}</strong>
              </div>
              <div className="rc-trait">
                <span>Average Score</span>
                <strong>{averageLabel}</strong>
              </div>
              <div className="rc-trait">
                <span>Class Position</span>
                <strong>{classPosition || '—'}</strong>
              </div>
            </div>
          </div>

          <div className="rc-two">
            <div className="rc-box">
              <div className="rc-box-title">Form Master / Mistress&apos;s Remarks</div>
              <p className="rc-remark-body">{teacherComment}</p>
            </div>
            <div className="rc-box">
              <div className="rc-box-title">Head of School&apos;s Remarks</div>
              <p className="rc-remark-body">{principalComment}</p>
            </div>
          </div>

          <div className="rc-resume">
            <span className="rc-resume-label">Next Term Resumes:</span>
            <span className="rc-resume-value">{nextTermBegins}</span>
          </div>

          <div className="rc-footer">
            <div className="rc-qr">
              {verificationUrl ? (
                <QRCodeSVG value={verificationUrl} size={50} level="M" includeMargin aria-label="QR code to verify this report card" />
              ) : (
                <span className="rc-qr-note">{verificationNote}</span>
              )}
              {verificationUrl && <span className="rc-qr-caption">Scan to verify</span>}
            </div>

            <div className="rc-sign">
              <div className="rc-sign-line">Parent / Guardian&apos;s Signature &amp; Date</div>
            </div>

            <div className="rc-stamp">
              <div className="scale-[0.45] origin-bottom-right h-8 w-12">
                <SchoolStamp
                  date={issuedOn}
                  size="sm"
                  schoolName={school.stampTopText || school.name}
                  bottomText={school.stampBottomText || school.motto}
                  color={school.primaryColor}
                />
              </div>
            </div>
          </div>

          <div className="rc-fineprint">
            Issued on {issuedOn} &bull; Verify the authenticity of this report by scanning the QR code
          </div>
        </div>
      </div>
    </div>
  );
};
