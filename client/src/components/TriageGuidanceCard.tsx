import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Download,
  Printer,
  Stethoscope,
} from 'lucide-react';
import type { ScreeningResult } from '@shared/types';
import {
  TRIAGE_META,
  buildScreeningReportJson,
  formatReportFilename,
} from '@client/lib/visualHelpers';

export interface TriageGuidanceCardProps {
  result: ScreeningResult;
}

export function TriageGuidanceCard({ result }: TriageGuidanceCardProps) {
  const triageMeta = TRIAGE_META[result.triage.urgency];

  const handlePrintReport = () => {
    window.print();
  };

  const handleExportJson = () => {
    const report = buildScreeningReportJson(result);
    const jsonString = JSON.stringify(report, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json' });
    const objectUrl = URL.createObjectURL(blob);

    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = formatReportFilename(result.condition);
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(objectUrl);
  };

  const UrgencyIcon =
    triageMeta.tone === 'rose'
      ? AlertOctagon
      : triageMeta.tone === 'amber'
        ? AlertTriangle
        : CheckCircle2;

  return (
    <section
      aria-labelledby="triage-guidance-heading"
      className={`print-avoid-break rounded-2xl border p-5 shadow-sm ${triageMeta.panelClass} ${triageMeta.accentBorderClass}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-700">
              <Stethoscope className="h-3.5 w-3.5 text-clinical-700" aria-hidden="true" />
              Professional Consultation Triage
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${triageMeta.badgeClass}`}
            >
              <UrgencyIcon className="h-3.5 w-3.5" aria-hidden="true" />
              {triageMeta.label}
            </span>
          </div>
          <h2 id="triage-guidance-heading" className="text-base font-bold sm:text-lg">
            {result.triage.headline}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={handlePrintReport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5 text-clinical-700" aria-hidden="true" />
            Print Report
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 rounded-lg bg-clinical-700 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-clinical-900"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export JSON
          </button>
        </div>
      </div>

      <div className="mt-3 space-y-2.5 text-xs leading-relaxed">
        <p>{result.triage.rationale}</p>
        <div className="rounded-xl border border-black/10 bg-white/80 p-3 text-slate-900">
          <span className="font-semibold">Recommended Next Step: </span>
          <span>{result.triage.recommendedAction}</span>
        </div>
      </div>

      {result.triage.redFlags.length > 0 && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-white/85 p-3.5 text-xs text-rose-950">
          <p className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="h-3.5 w-3.5 text-rose-700" aria-hidden="true" />
            Red-Flag Symptoms Requiring Prompt Medical Evaluation
          </p>
          <ul className="mt-1.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {result.triage.redFlags.map((flag, idx) => (
              <li key={idx} className="flex items-start gap-1.5">
                <span
                  aria-hidden="true"
                  className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-600"
                />
                <span className="leading-snug">{flag}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
