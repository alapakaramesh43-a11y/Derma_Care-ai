import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Stethoscope,
} from 'lucide-react';
import { MEDICAL_DISCLAIMER } from '@shared/schemas';
import type {
  ClinicalSample,
  ConditionsResponse,
  HealthResponse,
  ScreeningResult,
  SymptomInput,
  TriageUrgency,
} from '@shared/types';
import {
  ApiClientError,
  DEFAULT_SYMPTOMS,
  fetchConditions,
  fetchHealth,
  fetchSamples,
  screenSkin,
  type ScreenSubmissionPayload,
} from '@client/lib/api';
import {
  ImageCapturePanel,
  type CapturedImageSelection,
} from '@client/components/ImageCapturePanel';
import { SymptomIntakeForm } from '@client/components/SymptomIntakeForm';

type WorkspaceTab = 'screening' | 'catalog';

const TRIAGE_BADGE_MAP: Record<
  TriageUrgency,
  { label: string; badgeClass: string; panelClass: string }
> = {
  routine: {
    label: 'Routine Monitoring',
    badgeClass: 'bg-emerald-100 text-emerald-900 ring-1 ring-emerald-300',
    panelClass: 'border-emerald-200 bg-emerald-50/70 text-emerald-950',
  },
  recommended_visit: {
    label: 'Recommended Dermatology Visit',
    badgeClass: 'bg-amber-100 text-amber-900 ring-1 ring-amber-300',
    panelClass: 'border-amber-200 bg-amber-50/70 text-amber-950',
  },
  prompt_evaluation: {
    label: 'Prompt Clinical Evaluation',
    badgeClass: 'bg-rose-100 text-rose-900 ring-1 ring-rose-300',
    panelClass: 'border-rose-200 bg-rose-50/70 text-rose-950',
  },
};

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiClientError) {
    return err.message;
  }
  if (err instanceof Error && err.message.trim().length > 0) {
    return err.message;
  }
  return fallback;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('screening');

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthLoading, setHealthLoading] = useState(true);
  const [healthError, setHealthError] = useState<string | null>(null);

  const [samples, setSamples] = useState<ClinicalSample[]>([]);
  const [samplesLoading, setSamplesLoading] = useState(true);
  const [samplesError, setSamplesError] = useState<string | null>(null);

  const [conditionsData, setConditionsData] = useState<ConditionsResponse | null>(null);
  const [conditionsLoading, setConditionsLoading] = useState(true);
  const [conditionsError, setConditionsError] = useState<string | null>(null);

  const [selectedImage, setSelectedImage] = useState<CapturedImageSelection | null>(null);
  const [symptoms, setSymptoms] = useState<SymptomInput>(DEFAULT_SYMPTOMS);
  const [appliedPresetTitle, setAppliedPresetTitle] = useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [screenError, setScreenError] = useState<string | null>(null);
  const [screeningResult, setScreeningResult] = useState<ScreeningResult | null>(null);

  const screenSeqRef = useRef(0);

  const loadBootstrapData = useCallback(async (signal: AbortSignal) => {
    setHealthLoading(true);
    setSamplesLoading(true);
    setConditionsLoading(true);

    const [healthRes, samplesRes, conditionsRes] = await Promise.allSettled([
      fetchHealth(signal),
      fetchSamples(signal),
      fetchConditions(signal),
    ]);

    if (signal.aborted) {
      return;
    }

    if (healthRes.status === 'fulfilled') {
      setHealth(healthRes.value);
      setHealthError(null);
    } else {
      setHealth(null);
      setHealthError(getErrorMessage(healthRes.reason, 'Screening API unavailable.'));
    }
    setHealthLoading(false);

    if (samplesRes.status === 'fulfilled') {
      setSamples(samplesRes.value.samples);
      setSamplesError(null);
    } else {
      setSamplesError(getErrorMessage(samplesRes.reason, 'Unable to load clinical samples.'));
    }
    setSamplesLoading(false);

    if (conditionsRes.status === 'fulfilled') {
      setConditionsData(conditionsRes.value);
      setConditionsError(null);
    } else {
      setConditionsError(
        getErrorMessage(conditionsRes.reason, 'Unable to load condition catalog.'),
      );
    }
    setConditionsLoading(false);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadBootstrapData(controller.signal);
    return () => {
      controller.abort();
    };
  }, [loadBootstrapData]);

  const reloadHealth = useCallback(async () => {
    setHealthLoading(true);
    setHealthError(null);
    try {
      const next = await fetchHealth();
      setHealth(next);
    } catch (err) {
      setHealth(null);
      setHealthError(getErrorMessage(err, 'Screening API unavailable.'));
    } finally {
      setHealthLoading(false);
    }
  }, []);

  const reloadSamples = useCallback(async () => {
    setSamplesLoading(true);
    setSamplesError(null);
    try {
      const next = await fetchSamples();
      setSamples(next.samples);
    } catch (err) {
      setSamplesError(getErrorMessage(err, 'Unable to load clinical samples.'));
    } finally {
      setSamplesLoading(false);
    }
  }, []);

  const reloadConditions = useCallback(async () => {
    setConditionsLoading(true);
    setConditionsError(null);
    try {
      const next = await fetchConditions();
      setConditionsData(next);
    } catch (err) {
      setConditionsError(getErrorMessage(err, 'Unable to load condition catalog.'));
    } finally {
      setConditionsLoading(false);
    }
  }, []);

  const handleSelectImage = useCallback((next: CapturedImageSelection | null) => {
    setSelectedImage(next);
    setScreenError(null);
    if (!next || next.source !== 'sample') {
      setAppliedPresetTitle(null);
    }
  }, []);

  const handleApplySuggestedSymptoms = useCallback(
    (suggested: SymptomInput, sampleTitle: string) => {
      setSymptoms({ ...suggested });
      setAppliedPresetTitle(sampleTitle);
    },
    [],
  );

  const handleResetSymptoms = useCallback(() => {
    setSymptoms({ ...DEFAULT_SYMPTOMS });
    setAppliedPresetTitle(null);
  }, []);

  const handleRunScreening = useCallback(async () => {
    if (!selectedImage || isSubmitting) {
      return;
    }

    const requestSeq = ++screenSeqRef.current;
    setScreenError(null);
    setIsSubmitting(true);

    const payload: ScreenSubmissionPayload =
      selectedImage.submission.kind === 'file'
        ? {
            kind: 'file',
            file: selectedImage.submission.file,
            filename: selectedImage.submission.filename,
            symptoms,
          }
        : {
            kind: 'base64',
            imageBase64: selectedImage.submission.imageBase64,
            symptoms,
          };

    try {
      const result = await screenSkin(payload);
      if (screenSeqRef.current !== requestSeq) {
        return;
      }
      setScreeningResult(result);
    } catch (err) {
      if (screenSeqRef.current !== requestSeq) {
        return;
      }
      setScreenError(
        getErrorMessage(err, 'An unexpected error occurred while running multimodal screening.'),
      );
    } finally {
      if (screenSeqRef.current === requestSeq) {
        setIsSubmitting(false);
      }
    }
  }, [isSubmitting, selectedImage, symptoms]);

  const topThreeProbabilities = screeningResult
    ? [...screeningResult.probabilities]
        .sort((a, b) => b.probability - a.probability)
        .slice(0, 3)
    : [];

  return (
    <div className="min-h-screen bg-clinical-50 text-slate-900">
      <header className="border-b border-clinical-600/20 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center rounded-full bg-clinical-50 px-3 py-1 text-xs font-semibold text-clinical-900 ring-1 ring-clinical-600/25">
                  Velammal Institute of Technology &middot; Dept. of CSE (2026&ndash;2027)
                </span>
                <span className="inline-flex items-center rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700 ring-1 ring-slate-200">
                  IEEE ICCMC 2026 Extension &middot; DOI: 10.1109/ICCMC69250.2026.11625204
                </span>
              </div>

              <h1 className="mt-2.5 flex items-center gap-2.5 text-2xl font-bold tracking-tight text-clinical-900 sm:text-3xl">
                <Stethoscope className="h-7 w-7 shrink-0 text-clinical-700" aria-hidden="true" />
                <span>AI-Based Skin Disease Screening &amp; Care Platform</span>
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Multimodal Hybrid CNN &amp; Vision Transformer screening fusing 224&times;224
                dermatological biomarkers with symptom ratings and uncertainty calibration.
              </p>
            </div>

            <div className="flex flex-col items-start gap-2 lg:items-end">
              {health ? (
                <div
                  role="status"
                  className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900"
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full bg-emerald-500"
                    aria-hidden="true"
                  />
                  <span>{health.model}</span>
                  <span className="text-emerald-700">&middot;</span>
                  <span>{health.conditionCount} Conditions Ready</span>
                </div>
              ) : healthLoading ? (
                <div
                  role="status"
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700"
                >
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-clinical-700" aria-hidden="true" />
                  <span>API Connecting...</span>
                </div>
              ) : (
                <div
                  role="status"
                  className="inline-flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-950"
                >
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                  <span>API Offline</span>
                  {healthError && (
                    <button
                      type="button"
                      onClick={() => void reloadHealth()}
                      className="ml-1 inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-amber-900 ring-1 ring-amber-300 hover:bg-amber-100"
                    >
                      <RefreshCw className="h-3 w-3" aria-hidden="true" />
                      Retry
                    </button>
                  )}
                </div>
              )}

              <nav
                aria-label="Workspace Sections"
                className="flex items-center gap-1.5 rounded-xl bg-slate-100 p-1 print:hidden"
              >
                <button
                  type="button"
                  aria-pressed={activeTab === 'screening'}
                  onClick={() => setActiveTab('screening')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                    activeTab === 'screening'
                      ? 'bg-white text-clinical-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                  Screening Workspace
                </button>
                <button
                  type="button"
                  aria-pressed={activeTab === 'catalog'}
                  onClick={() => setActiveTab('catalog')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                    activeTab === 'catalog'
                      ? 'bg-white text-clinical-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  IEEE 2026 &amp; Condition Catalog
                </button>
              </nav>
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 pt-5 sm:px-6 lg:px-8">
        <section
          role="note"
          aria-label="Medical Disclaimer"
          className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs leading-relaxed text-amber-950 shadow-sm sm:text-sm"
        >
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
          <div>
            <p className="font-semibold text-amber-950">
              Preliminary Educational Screening Disclaimer
            </p>
            <p className="mt-0.5">{MEDICAL_DISCLAIMER}</p>
          </div>
        </section>
      </div>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {activeTab === 'screening' ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-5">
              <ImageCapturePanel
                selectedImage={selectedImage}
                onSelectImage={handleSelectImage}
                samples={samples}
                samplesLoading={samplesLoading}
                samplesError={samplesError}
                onRetrySamples={() => void reloadSamples()}
                onApplySuggestedSymptoms={handleApplySuggestedSymptoms}
                disabled={isSubmitting}
              />

              <SymptomIntakeForm
                symptoms={symptoms}
                onChange={setSymptoms}
                onReset={handleResetSymptoms}
                onSubmit={() => void handleRunScreening()}
                canSubmit={Boolean(selectedImage)}
                isSubmitting={isSubmitting}
                appliedPresetTitle={appliedPresetTitle}
              />
            </div>

            <div className="space-y-5 lg:col-span-7">
              {screenError && (
                <div
                  role="alert"
                  className="flex items-start justify-between gap-3 rounded-2xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-950 shadow-sm"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertCircle
                      className="mt-0.5 h-5 w-5 shrink-0 text-rose-600"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-semibold">Screening Request Failed</p>
                      <p className="mt-1 text-xs leading-relaxed text-rose-900">{screenError}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setScreenError(null)}
                    className="rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-rose-900 ring-1 ring-rose-300 hover:bg-rose-100"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {isSubmitting ? (
                <section
                  aria-busy="true"
                  aria-label="Screening in progress"
                  className="rounded-2xl border border-clinical-600/25 bg-white p-8 text-center shadow-sm"
                >
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-clinical-50 text-clinical-700">
                    <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
                  </div>
                  <h2 className="mt-4 text-lg font-semibold text-clinical-900">
                    Running Multimodal Screening Pipeline
                  </h2>
                  <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-slate-600">
                    Decoding image to 224&times;224 RGB, checking lighting &amp; sharpness quality,
                    computing CNN-local &amp; 4&times;4 ViT patch attention biomarkers, and fusing
                    with reported symptom ratings...
                  </p>
                </section>
              ) : screeningResult ? (
                <section
                  aria-label="Preliminary Screening Summary"
                  className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-clinical-700">
                        Preliminary Multimodal Screening Output
                      </p>
                      <h2 className="mt-1 text-2xl font-bold text-clinical-900">
                        {screeningResult.conditionLabel}
                      </h2>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-clinical-50 px-3 py-1 text-xs font-semibold text-clinical-900 ring-1 ring-clinical-600/25">
                        Calibrated Confidence:{' '}
                        {Math.round(screeningResult.uncertainty.calibratedConfidence * 100)}%
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${
                          screeningResult.quality.passed
                            ? 'bg-emerald-100 text-emerald-900'
                            : 'bg-amber-100 text-amber-950'
                        }`}
                      >
                        {screeningResult.quality.passed ? (
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {screeningResult.quality.passed ? 'Quality Passed' : 'Low Quality Input'}
                      </span>
                    </div>
                  </div>

                  {screeningResult.uncertainty.isUncertain && (
                    <div
                      role="alert"
                      className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950"
                    >
                      <p className="flex items-center gap-1.5 font-semibold">
                        <AlertTriangle className="h-4 w-4 text-amber-700" aria-hidden="true" />
                        Uncertain / Low-Confidence Screening Flagged
                      </p>
                      {screeningResult.uncertainty.reasons.length > 0 && (
                        <ul className="mt-1.5 list-disc space-y-1 pl-5">
                          {screeningResult.uncertainty.reasons.map((reason, idx) => (
                            <li key={idx}>{reason}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}

                  {screeningResult.quality.warnings.length > 0 && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
                      <p className="font-semibold text-slate-900">Image Quality Warnings</p>
                      <ul className="mt-1 list-disc space-y-0.5 pl-5">
                        {screeningResult.quality.warnings.map((warning, idx) => (
                          <li key={idx}>{warning}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Top 3 Condition Probabilities
                    </h3>
                    <div className="mt-2.5 space-y-2.5">
                      {topThreeProbabilities.map((item) => {
                        const pct = Math.round(item.probability * 100);
                        return (
                          <div
                            key={item.conditionId}
                            className="rounded-xl border border-slate-100 bg-slate-50/70 p-3"
                          >
                            <div className="flex items-center justify-between text-xs font-semibold text-slate-900">
                              <span>{item.label}</span>
                              <span className="font-mono text-clinical-900">{pct}%</span>
                            </div>
                            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-200">
                              <div
                                className="h-full rounded-full bg-clinical-600 transition-all"
                                style={{ width: `${Math.max(2, pct)}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div
                    className={`rounded-xl border p-4 text-xs ${
                      TRIAGE_BADGE_MAP[screeningResult.triage.urgency].panelClass
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold uppercase tracking-wide">
                        Consultation Triage Guidance
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          TRIAGE_BADGE_MAP[screeningResult.triage.urgency].badgeClass
                        }`}
                      >
                        {TRIAGE_BADGE_MAP[screeningResult.triage.urgency].label}
                      </span>
                    </div>
                    <p className="mt-2 text-sm font-semibold">{screeningResult.triage.headline}</p>
                    <p className="mt-1 leading-relaxed">
                      {screeningResult.triage.recommendedAction}
                    </p>
                  </div>
                </section>
              ) : (
                <section
                  aria-label="Getting Started Guide"
                  className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
                >
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-clinical-50 text-clinical-700 ring-1 ring-clinical-600/20">
                      <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div>
                      <h2 className="text-lg font-semibold text-clinical-900">
                        Ready for Multimodal Screening
                      </h2>
                      <p className="mt-1 text-sm text-slate-600">
                        Select or capture a skin image and adjust symptom ratings to run multimodal
                        screening.
                      </p>
                    </div>
                  </div>

                  <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                      <p className="text-xs font-semibold text-clinical-900">
                        Step 1 &middot; Image Input
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        Upload a PNG/JPEG lesion image, capture via live webcam, or load one of the
                        8 synthetic clinical presets.
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                      <p className="text-xs font-semibold text-clinical-900">
                        Step 2 &middot; Symptom Fusion
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        Score itching, redness, pain, swelling (0&ndash;10) and onset duration to
                        complement computer vision features.
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                      <p className="text-xs font-semibold text-clinical-900">
                        Step 3 &middot; Explain &amp; Triage
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        Review calibrated confidence, quality warnings, top probabilities, and
                        dermatologist triage urgency.
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center gap-2 rounded-xl border border-clinical-600/20 bg-clinical-50/60 px-3.5 py-2.5 text-xs text-clinical-900">
                    <Sparkles className="h-4 w-4 shrink-0 text-clinical-700" aria-hidden="true" />
                    <span>
                      Tip: Open the <strong>Clinical Samples</strong> tab in Step 1 to test clear
                      condition fixtures or the blurry low-quality uncertainty gate immediately.
                    </span>
                  </div>
                </section>
              )}
            </div>
          </div>
        ) : (
          <section
            aria-label="IEEE 2026 Base Paper and Condition Catalog"
            className="space-y-6"
          >
            {conditionsLoading ? (
              <div className="space-y-4" aria-busy="true">
                <div className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white" />
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {Array.from({ length: 4 }, (_, idx) => (
                    <div
                      key={idx}
                      className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-white"
                    />
                  ))}
                </div>
              </div>
            ) : conditionsError ? (
              <div
                role="alert"
                className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-900 sm:flex-row sm:items-center"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">Unable to Load Condition Catalog</p>
                    <p className="mt-0.5 text-xs">{conditionsError}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void reloadConditions()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-rose-900 ring-1 ring-rose-300 hover:bg-rose-100"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Retry
                </button>
              </div>
            ) : conditionsData ? (
              <>
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                  <p className="text-xs font-semibold uppercase tracking-wider text-clinical-700">
                    Academic Baseline &amp; Research Gaps Addressed
                  </p>
                  <h2 className="mt-1 text-xl font-bold text-clinical-900">
                    {conditionsData.ieeeComparison.basePaperTitle}
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    {conditionsData.ieeeComparison.basePaperAuthors} &middot;{' '}
                    {conditionsData.ieeeComparison.venue} &middot; DOI:{' '}
                    <span className="font-mono">{conditionsData.ieeeComparison.doi}</span>
                  </p>

                  <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                    {conditionsData.ieeeComparison.gapsAddressed.map((gap) => (
                      <div
                        key={gap.aspect}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs"
                      >
                        <p className="font-semibold text-clinical-900">{gap.aspect}</p>
                        <p className="mt-1 text-slate-600">
                          <strong>Base Paper:</strong> {gap.basePaperLimitation}
                        </p>
                        <p className="mt-1 text-slate-800">
                          <strong>Platform Extension:</strong> {gap.platformExtension}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                  <h3 className="text-base font-semibold text-clinical-900">
                    Supported Screening Conditions ({conditionsData.conditions.length})
                  </h3>
                  <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                    {conditionsData.conditions.map((cond) => (
                      <article
                        key={cond.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/60 p-4"
                      >
                        <h4 className="text-sm font-semibold text-clinical-900">{cond.label}</h4>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600">
                          {cond.summary}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {cond.typicalBiomarkers.slice(0, 3).map((marker) => (
                            <span
                              key={marker}
                              className="rounded-full bg-white px-2 py-0.5 text-[10px] font-medium text-clinical-900 ring-1 ring-clinical-600/20"
                            >
                              {marker}
                            </span>
                          ))}
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              </>
            ) : null}
          </section>
        )}
      </main>
    </div>
  );
}
