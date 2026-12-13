import {
  Apple,
  Ban,
  CheckCircle2,
  Droplets,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
} from 'lucide-react';
import type { CareRecommendations } from '@shared/types';

export interface CareNutritionPanelProps {
  recommendations: CareRecommendations;
  conditionLabel: string;
}

export function CareNutritionPanel({
  recommendations,
  conditionLabel,
}: CareNutritionPanelProps) {
  return (
    <section
      aria-labelledby="care-nutrition-heading"
      className="grid grid-cols-1 gap-5 xl:grid-cols-2"
    >
      {/* Personalized Skin-Care Routine */}
      <article className="print-avoid-break rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="border-b border-slate-100 pb-3.5">
          <p className="text-xs font-semibold uppercase tracking-wider text-clinical-700">
            Condition &amp; Symptom-Adapted Care
          </p>
          <h3
            id="care-nutrition-heading"
            className="mt-1 flex items-center gap-2 text-lg font-bold text-clinical-900"
          >
            <Sparkles className="h-4 w-4 text-clinical-700" aria-hidden="true" />
            <span>Personalized Skin-Care Routine</span>
          </h3>
          <p className="mt-0.5 text-xs text-slate-600">
            Educational barrier-support regimen tailored for <strong>{conditionLabel}</strong>.
          </p>
        </div>

        {recommendations.symptomAdaptations.length > 0 && (
          <div className="mt-4 rounded-xl border border-clinical-600/25 bg-clinical-50/80 p-3.5 text-xs text-clinical-900">
            <p className="font-semibold">Symptom-Triggered Adaptations</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-5">
              {recommendations.symptomAdaptations.map((adaptation, idx) => (
                <li key={idx} className="leading-relaxed">
                  {adaptation}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-amber-800">
              <Sun className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
              AM Routine
            </h4>
            <ol className="mt-2.5 space-y-2 text-xs text-slate-700">
              {recommendations.amRoutine.map((step, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-amber-100 font-mono text-[10px] font-bold text-amber-900">
                    {idx + 1}
                  </span>
                  <span className="leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-indigo-900">
              <Moon className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
              PM Routine
            </h4>
            <ol className="mt-2.5 space-y-2 text-xs text-slate-700">
              {recommendations.pmRoutine.map((step, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-indigo-100 font-mono text-[10px] font-bold text-indigo-900">
                    {idx + 1}
                  </span>
                  <span className="leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>

        <div className="mt-4">
          <h4 className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            Safe Barrier-Friendly Actives
          </h4>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {recommendations.safeActives.map((active) => (
              <span
                key={active}
                className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-900 ring-1 ring-emerald-300/80"
              >
                <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-700" aria-hidden="true" />
                {active}
              </span>
            ))}
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50/70 p-3.5">
          <h4 className="flex items-center gap-1.5 text-xs font-semibold text-rose-950">
            <Ban className="h-3.5 w-3.5 text-rose-700" aria-hidden="true" />
            Ingredients &amp; Habits to Avoid
          </h4>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-rose-900">
            {recommendations.ingredientsToAvoid.map((item, idx) => (
              <li key={idx} className="leading-relaxed">
                {item}
              </li>
            ))}
          </ul>
        </div>
      </article>

      {/* Evidence-Informed Nutrition Guidance */}
      <article className="print-avoid-break rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="border-b border-slate-100 pb-3.5">
          <p className="text-xs font-semibold uppercase tracking-wider text-clinical-700">
            Skin-Gut &amp; Anti-Inflammatory Support
          </p>
          <h3 className="mt-1 flex items-center gap-2 text-lg font-bold text-clinical-900">
            <Apple className="h-4 w-4 text-clinical-700" aria-hidden="true" />
            <span>Evidence-Informed Nutrition Guidance</span>
          </h3>
          <p className="mt-0.5 text-xs text-slate-600">
            Dietary patterns and hydration cues supporting epidermal recovery.
          </p>
        </div>

        <div className="mt-4">
          <h4 className="text-xs font-semibold text-slate-900">
            Anti-Inflammatory Foods to Emphasize
          </h4>
          <ul className="mt-2 space-y-2 text-xs text-slate-700">
            {recommendations.nutritionFoods.map((food, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2"
              >
                <CheckCircle2
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-clinical-700"
                  aria-hidden="true"
                />
                <span className="leading-relaxed">{food}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-4">
          <h4 className="text-xs font-semibold text-slate-900">Key Supporting Micronutrients</h4>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {recommendations.micronutrients.map((nutrient) => (
              <span
                key={nutrient}
                className="rounded-full bg-clinical-50 px-2.5 py-1 text-[11px] font-semibold text-clinical-900 ring-1 ring-clinical-600/25"
              >
                {nutrient}
              </span>
            ))}
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-sky-200 bg-sky-50/75 p-3.5 text-xs text-sky-950">
          <p className="flex items-center gap-1.5 font-semibold">
            <Droplets className="h-3.5 w-3.5 text-sky-700" aria-hidden="true" />
            Hydration Guidance
          </p>
          <p className="mt-1 leading-relaxed">{recommendations.hydrationGuidance}</p>
        </div>

        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/75 p-3.5 text-xs text-amber-950">
          <h4 className="font-semibold">Dietary Triggers to Moderate / Limit</h4>
          <ul className="mt-1.5 list-disc space-y-1 pl-5">
            {recommendations.triggersToLimit.map((trigger, idx) => (
              <li key={idx} className="leading-relaxed">
                {trigger}
              </li>
            ))}
          </ul>
        </div>
      </article>
    </section>
  );
}
