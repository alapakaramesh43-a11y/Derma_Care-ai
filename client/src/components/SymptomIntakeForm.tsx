import type { FormEvent } from 'react';
import { Loader2, RotateCcw, Sparkles } from 'lucide-react';
import type { SymptomDuration, SymptomInput } from '@shared/types';
import {
  SYMPTOM_DURATION_OPTIONS,
  SYMPTOM_SLIDER_SPECS,
  type SymptomNumericKey,
} from '@client/lib/api';

export interface SymptomIntakeFormProps {
  symptoms: SymptomInput;
  onChange: (next: SymptomInput) => void;
  onReset: () => void;
  onSubmit: () => void;
  canSubmit: boolean;
  isSubmitting: boolean;
  appliedPresetTitle?: string | null;
}

function getSeverityBadge(value: number): { label: string; className: string } {
  if (value <= 0) {
    return { label: 'None', className: 'bg-slate-100 text-slate-700' };
  }
  if (value <= 3) {
    return { label: 'Mild', className: 'bg-emerald-100 text-emerald-800' };
  }
  if (value <= 6) {
    return { label: 'Moderate', className: 'bg-amber-100 text-amber-900' };
  }
  return { label: 'Severe', className: 'bg-rose-100 text-rose-900' };
}

export function SymptomIntakeForm({
  symptoms,
  onChange,
  onReset,
  onSubmit,
  canSubmit,
  isSubmitting,
  appliedPresetTitle = null,
}: SymptomIntakeFormProps) {
  const handleSliderChange = (key: SymptomNumericKey, value: number) => {
    onChange({
      ...symptoms,
      [key]: value,
    });
  };

  const handleDurationChange = (duration: SymptomDuration) => {
    onChange({
      ...symptoms,
      duration,
    });
  };

  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (canSubmit && !isSubmitting) {
      onSubmit();
    }
  };

  return (
    <form
      onSubmit={handleFormSubmit}
      aria-labelledby="symptom-intake-heading"
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2
            id="symptom-intake-heading"
            className="text-base font-semibold text-clinical-900"
          >
            2. Multimodal Symptom Intake
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Rate patient-reported symptoms (0–10) and onset duration to fuse with visual biomarkers.
          </p>
        </div>

        <button
          type="button"
          disabled={isSubmitting}
          onClick={onReset}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Reset Symptoms
        </button>
      </div>

      {appliedPresetTitle && (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-clinical-600/20 bg-clinical-50 px-3 py-2 text-xs text-clinical-900">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-clinical-700" aria-hidden="true" />
          <span>
            Loaded suggested symptom profile for <strong>{appliedPresetTitle}</strong>. You can
            adjust any rating below to test multimodal fusion sensitivity.
          </span>
        </div>
      )}

      <div className="mt-4 space-y-4">
        {SYMPTOM_SLIDER_SPECS.map((spec) => {
          const value = symptoms[spec.key];
          const severity = getSeverityBadge(value);
          const inputId = `symptom-slider-${spec.key}`;

          return (
            <div key={spec.key} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor={inputId} className="text-xs font-semibold text-slate-900">
                  {spec.label}
                </label>
                <div className="flex items-center gap-1.5">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${severity.className}`}
                  >
                    {severity.label}
                  </span>
                  <span className="min-w-[2.75rem] rounded-md bg-white px-2 py-0.5 text-center font-mono text-xs font-semibold text-clinical-900 ring-1 ring-slate-200">
                    {value}/10
                  </span>
                </div>
              </div>

              <p className="mt-0.5 text-[11px] text-slate-600">{spec.hint}</p>

              <input
                id={inputId}
                type="range"
                min={0}
                max={10}
                step={1}
                disabled={isSubmitting}
                value={value}
                onChange={(event) => handleSliderChange(spec.key, Number(event.target.value))}
                className="mt-2 h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-clinical-700 disabled:cursor-not-allowed disabled:opacity-60"
              />

              <div className="mt-1 flex justify-between text-[10px] font-medium text-slate-500">
                <span>{spec.lowAnchor}</span>
                <span>{spec.highAnchor}</span>
              </div>
            </div>
          );
        })}
      </div>

      <fieldset className="mt-4">
        <legend className="text-xs font-semibold text-slate-900">Symptom Onset Duration</legend>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {SYMPTOM_DURATION_OPTIONS.map((option) => {
            const active = symptoms.duration === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                disabled={isSubmitting}
                onClick={() => handleDurationChange(option.value)}
                className={`rounded-xl border px-3 py-2 text-left transition ${
                  active
                    ? 'border-clinical-600 bg-clinical-50 text-clinical-900 ring-2 ring-clinical-600/20'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                } disabled:cursor-not-allowed disabled:opacity-60`}
              >
                <div className="text-xs font-semibold">{option.label}</div>
                <div className="mt-0.5 text-[11px] text-slate-500">{option.subtext}</div>
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="mt-5 border-t border-slate-200 pt-4">
        <button
          type="submit"
          disabled={!canSubmit || isSubmitting}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-clinical-700 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-clinical-900 focus:outline-none focus:ring-2 focus:ring-clinical-600 focus:ring-offset-2 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Running Multimodal Screening...
            </>
          ) : (
            'Run Multimodal Screening'
          )}
        </button>

        {!canSubmit && !isSubmitting && (
          <p className="mt-2 text-center text-[11px] text-slate-500">
            Select, capture, or load a skin image above to enable multimodal screening.
          </p>
        )}
      </div>
    </form>
  );
}
