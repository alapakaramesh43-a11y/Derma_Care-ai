import { AlertTriangle, CheckCircle2, Gauge, ShieldCheck } from 'lucide-react';
import type { ImageQualityReport, UncertaintyReport } from '@shared/types';
import { formatPercent } from '@client/lib/visualHelpers';

export interface UncertaintyQualityBannerProps {
  quality: ImageQualityReport;
  uncertainty: UncertaintyReport;
}

export function UncertaintyQualityBanner({
  quality,
  uncertainty,
}: UncertaintyQualityBannerProps) {
  const isUncertain = uncertainty.isUncertain;

  const telemetryTiles = [
    {
      label: 'Calibrated Confidence',
      value: formatPercent(uncertainty.calibratedConfidence, 0),
      hint: 'Quality & entropy adjusted',
    },
    {
      label: 'Normalized Entropy',
      value: formatPercent(uncertainty.normalizedEntropy, 0),
      hint: `${uncertainty.normalizedEntropy.toFixed(2)} raw Shannon`,
    },
    {
      label: 'Top-2 Margin',
      value: formatPercent(uncertainty.topMargin, 1),
      hint: 'Lead over runner-up',
    },
    {
      label: 'Modality Agreement',
      value: formatPercent(uncertainty.modalityAgreement, 0),
      hint: 'Vision vs. symptoms',
    },
  ];

  const qualityMetrics = [
    { label: 'Sharpness', value: formatPercent(quality.sharpness, 0) },
    { label: 'Brightness', value: formatPercent(quality.brightness, 0) },
    { label: 'Contrast', value: formatPercent(quality.contrast, 0) },
    { label: 'Skin Coverage', value: formatPercent(quality.skinCoverage, 0) },
  ];

  return (
    <section
      aria-label="Uncertainty Calibration and Image Quality Gate"
      className="print-avoid-break space-y-4"
    >
      <div
        role={isUncertain ? 'alert' : 'status'}
        className={`rounded-2xl border p-5 shadow-sm ${
          isUncertain
            ? 'border-amber-300 bg-gradient-to-br from-amber-50 to-rose-50/70 text-amber-950'
            : 'border-clinical-600/25 bg-white text-slate-900'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                isUncertain
                  ? 'bg-amber-100 text-amber-800 ring-1 ring-amber-300'
                  : 'bg-clinical-50 text-clinical-700 ring-1 ring-clinical-600/20'
              }`}
            >
              {isUncertain ? (
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-tight sm:text-base">
                {isUncertain
                  ? 'Uncertain / Low-Confidence Screening — Clinician Review Advised'
                  : 'Calibrated Multimodal Confidence Passed'}
              </h2>
              <p
                className={`mt-0.5 text-xs ${
                  isUncertain ? 'text-amber-900' : 'text-slate-600'
                }`}
              >
                {isUncertain
                  ? 'One or more reliability checks flagged elevated ambiguity or input noise. Avoid relying on this preliminary output alone.'
                  : 'Image quality, top-class separation, and symptom agreement met screening reliability thresholds.'}
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
              isUncertain
                ? 'bg-rose-100 text-rose-950 ring-1 ring-rose-300'
                : 'bg-teal-100 text-teal-900 ring-1 ring-teal-300'
            }`}
          >
            <Gauge className="h-3.5 w-3.5" aria-hidden="true" />
            {isUncertain ? 'Uncertainty Flagged' : 'Confidence Nominal'}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {telemetryTiles.map((tile) => (
            <div
              key={tile.label}
              className={`rounded-xl border px-3 py-2.5 ${
                isUncertain
                  ? 'border-amber-200/80 bg-white/80'
                  : 'border-slate-200 bg-slate-50/80'
              }`}
            >
              <p className="text-[11px] font-medium text-slate-600">{tile.label}</p>
              <p className="mt-0.5 font-mono text-base font-bold text-clinical-900">
                {tile.value}
              </p>
              <p className="text-[10px] text-slate-500">{tile.hint}</p>
            </div>
          ))}
        </div>

        {uncertainty.reasons.length > 0 && (
          <div className="mt-3.5 rounded-xl border border-amber-300/80 bg-white/85 p-3.5 text-xs text-amber-950">
            <p className="font-semibold">Uncertainty &amp; Reliability Reasons</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-5">
              {uncertainty.reasons.map((reason, idx) => (
                <li key={idx} className="leading-relaxed">
                  {reason}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                quality.passed
                  ? 'bg-emerald-100 text-emerald-900 ring-1 ring-emerald-300'
                  : 'bg-amber-100 text-amber-950 ring-1 ring-amber-300'
              }`}
            >
              {quality.passed ? (
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {quality.passed ? '224×224 Quality Gate Passed' : '224×224 Quality Gate Warning'}
            </span>
            <span className="text-xs font-semibold text-slate-700">
              Composite Score:{' '}
              <span className="font-mono text-clinical-900">
                {formatPercent(quality.qualityScore, 0)}
              </span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {qualityMetrics.map((metric) => (
              <span
                key={metric.label}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700"
              >
                <span>{metric.label}:</span>
                <span className="font-mono font-semibold text-slate-900">{metric.value}</span>
              </span>
            ))}
          </div>
        </div>

        {quality.warnings.length > 0 && (
          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-950">
            <p className="font-semibold">Image Quality Warnings</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              {quality.warnings.map((warning, idx) => (
                <li key={idx}>{warning}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
