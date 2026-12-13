import { AlertCircle, BookOpen, CheckCircle2, RefreshCw } from 'lucide-react';
import type {
  ConditionId,
  ConditionInfo,
  IeeeBasePaperComparison,
} from '@shared/types';

export interface IeeeComparisonCatalogProps {
  ieeeComparison?: IeeeBasePaperComparison | null;
  conditions: ConditionInfo[];
  activeConditionId?: ConditionId;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

export function IeeeComparisonCatalog({
  ieeeComparison,
  conditions,
  activeConditionId,
  loading = false,
  error = null,
  onRetry,
}: IeeeComparisonCatalogProps) {
  if (loading && !ieeeComparison && conditions.length === 0) {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }, (_, idx) => (
            <div
              key={idx}
              className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white"
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <section
      aria-label="IEEE 2026 Base Paper and Condition Catalog"
      className="space-y-6"
    >
      {error && (
        <div
          role="alert"
          className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-900 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" aria-hidden="true" />
            <div>
              <p className="font-semibold">Unable to Load Condition Catalog</p>
              <p className="mt-0.5 text-xs">{error}</p>
            </div>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-rose-900 ring-1 ring-rose-300 hover:bg-rose-100"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </button>
          )}
        </div>
      )}

      {ieeeComparison && (
        <div className="print-avoid-break rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-clinical-700">
                Academic Baseline &amp; 5 Research Gaps Addressed
              </p>
              <h2 className="mt-1 flex items-start gap-2 text-xl font-bold text-clinical-900">
                <BookOpen
                  className="mt-1 h-5 w-5 shrink-0 text-clinical-700"
                  aria-hidden="true"
                />
                <span>{ieeeComparison.basePaperTitle}</span>
              </h2>
              <p className="mt-1.5 text-xs text-slate-600">
                {ieeeComparison.basePaperAuthors} &middot; {ieeeComparison.venue}
              </p>
            </div>

            <span className="inline-flex items-center rounded-full bg-clinical-50 px-3 py-1 font-mono text-xs font-semibold text-clinical-900 ring-1 ring-clinical-600/25">
              DOI: {ieeeComparison.doi}
            </span>
          </div>

          <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-700">
                <tr>
                  <th scope="col" className="px-4 py-3">
                    Aspect
                  </th>
                  <th scope="col" className="px-4 py-3">
                    2026 IEEE Base Paper Limitation
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Our Platform Extension
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {ieeeComparison.gapsAddressed.map((gap) => (
                  <tr key={gap.aspect} className="align-top hover:bg-slate-50/70">
                    <th
                      scope="row"
                      className="whitespace-nowrap px-4 py-3 font-semibold text-clinical-900"
                    >
                      {gap.aspect}
                    </th>
                    <td className="px-4 py-3 leading-relaxed text-slate-600">
                      {gap.basePaperLimitation}
                    </td>
                    <td className="px-4 py-3 leading-relaxed text-slate-900">
                      <span className="inline-flex items-start gap-1.5">
                        <CheckCircle2
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-clinical-700"
                          aria-hidden="true"
                        />
                        <span>{gap.platformExtension}</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {conditions.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-clinical-900">
                Supported Screening Conditions ({conditions.length})
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                Reference visual biomarkers and clinical symptom signatures across all screening
                classes.
              </p>
            </div>
            {activeConditionId && (
              <span className="rounded-full bg-clinical-50 px-3 py-1 text-xs font-semibold text-clinical-900 ring-1 ring-clinical-600/25">
                Highlighting Active Screening Match
              </span>
            )}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            {conditions.map((cond) => {
              const isActive = cond.id === activeConditionId;
              return (
                <article
                  key={cond.id}
                  className={`print-avoid-break rounded-xl border p-4 transition ${
                    isActive
                      ? 'border-clinical-600 bg-clinical-50/60 ring-1 ring-clinical-600/30'
                      : 'border-slate-200 bg-slate-50/60'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-clinical-900">{cond.label}</h4>
                    {isActive && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-clinical-700 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        Active Screen
                      </span>
                    )}
                  </div>

                  <p className="mt-1.5 text-xs leading-relaxed text-slate-700">{cond.summary}</p>

                  <div className="mt-3 space-y-2.5">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                        Typical Visual Biomarkers
                      </p>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-slate-700">
                        {cond.typicalBiomarkers.map((marker) => (
                          <li key={marker}>{marker}</li>
                        ))}
                      </ul>
                    </div>

                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                        Typical Symptom Profile
                      </p>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-slate-700">
                        {cond.typicalSymptoms.map((symptom) => (
                          <li key={symptom}>{symptom}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
