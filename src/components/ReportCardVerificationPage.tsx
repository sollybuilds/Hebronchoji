import useSWR from 'swr';
import { CheckCircle2, ShieldCheck, XCircle } from 'lucide-react';
import { db, isConfigured } from '../services/supabaseFirestore';
import { getActiveSchoolConfig } from '../config/schoolConfig';
import { SchoolLogo } from './SchoolLogo';

interface ReportCardVerificationPageProps {
  token: string;
}

interface VerificationResult {
  verified: boolean;
  student_name: string | null;
}

export function ReportCardVerificationPage({ token }: ReportCardVerificationPageProps) {
  const activeSchool = getActiveSchoolConfig();
  const isValidTokenFormat = token.length >= 32 && token.length <= 128;
  const { data, error, isLoading } = useSWR<VerificationResult | null>(
    isConfigured && isValidTokenFormat ? `report-card-verification:${token}` : null,
    async () => {
      const { data: result, error: rpcError } = await db.client.rpc('verify_report_card', {
        p_token: token
      });
      if (rpcError) throw rpcError;
      return Array.isArray(result) ? (result[0] as VerificationResult | undefined) ?? null : null;
    }
  );

  const isVerified = data?.verified === true;
  const title = isLoading
    ? 'Checking report card'
    : isVerified
      ? 'Report card verified'
      : 'Report card not verified';

  return (
    <main className="min-h-screen bg-slate-100 px-4 py-12 flex items-center justify-center">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-sm">
        <div className="mb-4 flex flex-col items-center gap-2">
          <SchoolLogo size="sm" src={activeSchool.logoUrl} alt={activeSchool.schoolName} className="w-14 h-14 object-contain" />
          <p className="text-xs font-black uppercase tracking-wider text-slate-800">{activeSchool.schoolName}</p>
        </div>
        <div className={`mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full ${isVerified ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
          {isVerified ? <CheckCircle2 className="h-7 w-7" /> : error ? <XCircle className="h-7 w-7" /> : <ShieldCheck className="h-7 w-7" />}
        </div>
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-slate-500">Digital report verification</p>
        <h1 className="mt-2 text-2xl font-black tracking-tight text-slate-950">{title}</h1>
        {isLoading ? (
          <p className="mt-3 text-sm text-slate-600">Confirming this report with {activeSchool.shortName || activeSchool.schoolName}&apos;s verification service.</p>
        ) : isVerified ? (
          <div className="mt-5 rounded-xl bg-emerald-50 px-4 py-3 text-left">
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">Student name</p>
            <p className="mt-1 text-base font-bold text-emerald-950">{data?.student_name || 'Name not provided'}</p>
            <p className="mt-2 text-xs text-emerald-800">This report card has a matching record in the school verification system.</p>
          </div>
        ) : !isConfigured ? (
          <p className="mt-3 text-sm text-slate-600">The verification service is currently unavailable. Please contact the school office.</p>
        ) : error ? (
          <p className="mt-3 text-sm text-slate-600">We could not reach the verification service. Please try again later.</p>
        ) : (
          <p className="mt-3 text-sm text-slate-600">No matching report card was found. Check the QR code or contact the school office.</p>
        )}
        <p className="mt-7 text-[11px] text-slate-400">This page confirms authenticity only. It does not display marks or remarks.</p>
      </section>
    </main>
  );
}
