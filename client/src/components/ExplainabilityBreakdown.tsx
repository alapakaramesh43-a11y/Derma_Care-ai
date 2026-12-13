import { BarChart3, Cpu, Layers, Microscope } from 'lucide-react';
import type { ConditionInfo, ScreeningResult } from '@shared/types';
import {
  BIOMARKER_META,
  CNN_LOCAL_META,
  CONTRIBUTION_CATEGORY_META,
  formatPercent,
} from '@client/lib/visualHelpers';

export interface ExplainabilityBreakdownProps {
  result: ScreeningResult;
  conditionCatalog?: ConditionInfo[];
}

export function ExplainabilityBreakdown({
  result,
  conditionCatalog,
}: ExplainabilityBreakdownProps) {
  const matchedConditionInfo = conditionCatalog?.find(
    (entry) => entry.id === result.condition,
  );

  const sortedProbabilities = [...result.probabilities].sort(
    (a, b) => b.probability - a.probability,
  );

  return (
    <section
      aria-labelledby="explainability-heading"
      className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-clinical-700">
            Preliminary Multimodal Prediction
          </p>
          <h2 id="explainability-heading" className="mt-1 text-xl font-bold text-clinical-900 sm:text-2xl">
            {result.conditionLabel}
          </h2>
          {matchedConditionInfo && (
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              {matchedConditionInfo.summary}
            </p>
          )}
        </div>

        <div className="flex flex-col items-start gap-1 sm:items-end">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-clinical-50 px-3 py-1 text-xs font-bold text-clinical-900 ring-1 ring-clinical-600/25">
            Calibrated Confidence: {formatPercent(result.uncertainty.calibratedConfidence, 0)}
          </span>
          <span className="text-[11px] text-slate-500">
            Processed {result.processedDimensions.width}×{result.processedDimensions.height} px
          </span>
        </div>
      </div>

      {/* 7-Condition Differential Probability Breakdown */}
      <div className="print-avoid-break">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-clinical-900">
            <BarChart3 className="h-4 w-4 text-clinical-700" aria-hidden="true" />
            <span>7-Condition Differential Probability Breakdown</span>
          </h3>
          <div className="flex items-center gap-3 text-[11px] font-medium text-slate-600">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-sky-600" aria-hidden="true" />
              Visual Score
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
              Symptom Score
            </span>
          </div>
        </div>

        <div className="mt-3 space-y-2.5">
          {sortedProbabilities.map((item, idx) => {
            const isTop = item.conditionId === result.condition;
            return (
              <div
                key={item.conditionId}
                className={`rounded-xl border p-3 ${
                  isTop
                    ? 'border-clinical-600/35 bg-clinical-50/60'
                    : 'border-slate-200 bg-slate-50/60'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex h-5 w-5 items-center justify-center rounded-full font-mono text-[10px] font-bold ${
                        isTop
                          ? 'bg-clinical-700 text-white'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <span className="font-semibold text-slate-900">{item.label}</span>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="font-mono text-[11px] text-slate-500">
                      Logit: {item.fusedLogit.toFixed(2)}
                    </span>
                    <span className="font-mono text-xs font-bold text-clinical-900">
                      {formatPercent(item.probability, 1)}
                    </span>
                  </div>
                </div>

                <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={`h-full rounded-full transition-all ${
                      isTop ? 'bg-clinical-700' : 'bg-clinical-600/75'
                    }`}
                    style={{ width: formatPercent(item.probability, 1) }}
                  />
                </div>

                <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <div className="flex items-center justify-between text-[11px] text-slate-600">
                      <span>Visual Score</span>
                      <span className="font-mono font-semibold text-slate-800">
                        {formatPercent(item.visualScore, 0)}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full rounded-full bg-sky-600"
                        style={{ width: formatPercent(item.visualScore, 0) }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px] text-slate-600">
                      <span>Symptom Score</span>
                      <span className="font-mono font-semibold text-slate-800">
                        {formatPercent(item.symptomScore, 0)}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full rounded-full bg-amber-500"
                        style={{ width: formatPercent(item.symptomScore, 0) }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Multimodal Feature Contributions */}
      <div className="print-avoid-break border-t border-slate-100 pt-4">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-clinical-900">
          <Layers className="h-4 w-4 text-clinical-700" aria-hidden="true" />
          <span>Multimodal Feature Contributions</span>
        </h3>
        <div className="mt-3 space-y-2.5">
          {result.contributions.map((contrib) => {
            const meta = CONTRIBUTION_CATEGORY_META[contrib.category];
            return (
              <div
                key={`${contrib.category}-${contrib.feature}`}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                    >
                      {meta.label}
                    </span>
                    <span className="text-xs font-semibold text-slate-900">
                      {contrib.feature}
                    </span>
                  </div>
                  <span className="font-mono text-xs font-bold text-clinical-900">
                    {formatPercent(contrib.weight, 1)}
                  </span>
                </div>

                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={`h-full rounded-full ${meta.barClass}`}
                    style={{ width: formatPercent(contrib.weight, 1) }}
                  />
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  {contrib.explanation}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Dermatological Biomarkers (8) & CNN Local Descriptors (6) */}
      <div className="grid grid-cols-1 gap-5 border-t border-slate-100 pt-4 xl:grid-cols-2">
        <div className="print-avoid-break">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-clinical-900">
            <Microscope className="h-4 w-4 text-clinical-700" aria-hidden="true" />
            <span>8 Dermatological Biomarkers</span>
          </h3>
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {BIOMARKER_META.map((item) => {
              const rawValue = result.visualFeatures.biomarkers[item.key];
              const isAbcde = Boolean(item.abcdeTag);
              return (
                <div
                  key={item.key}
                  className={`rounded-xl border p-3 ${
                    isAbcde
                      ? 'border-clinical-600/30 bg-clinical-50/50'
                      : 'border-slate-200 bg-slate-50/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-slate-900">{item.label}</p>
                      {item.abcdeTag && (
                        <span className="mt-0.5 inline-block rounded bg-clinical-700 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">
                          {item.abcdeTag}
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-xs font-bold text-clinical-900">
                      {formatPercent(rawValue, 0)}
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200">
                    <div
                      className={`h-full rounded-full ${
                        isAbcde ? 'bg-clinical-700' : 'bg-clinical-600'
                      }`}
                      style={{ width: formatPercent(rawValue, 0) }}
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] leading-snug text-slate-600">
                    {item.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="print-avoid-break">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-clinical-900">
            <Cpu className="h-4 w-4 text-clinical-700" aria-hidden="true" />
            <span>6 CNN Local Feature Descriptors</span>
          </h3>
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {CNN_LOCAL_META.map((item) => {
              const rawValue = result.visualFeatures.cnnLocal[item.key];
              return (
                <div
                  key={item.key}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">{item.label}</span>
                    <span className="font-mono text-xs font-bold text-sky-900">
                      {formatPercent(rawValue, 0)}
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full rounded-full bg-sky-600"
                      style={{ width: formatPercent(rawValue, 0) }}
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] leading-snug text-slate-600">
                    {item.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
