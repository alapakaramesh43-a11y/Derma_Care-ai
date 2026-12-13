import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  BookOpen,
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
import { AttentionHeatmapViewer } from '@client/components/AttentionHeatmapViewer';
import { CareNutritionPanel } from '@client/components/CareNutritionPanel';
import { ExplainabilityBreakdown } from '@client/components/ExplainabilityBreakdown';
import { IeeeComparisonCatalog } from '@client/components/IeeeComparisonCatalog';
import {
  ImageCapturePanel,
  type CapturedImageSelection,
} from '@client/components/ImageCapturePanel';
import { SymptomIntakeForm } from '@client/components/SymptomIntakeForm';
import { TriageGuidanceCard } from '@client/components/TriageGuidanceCard';
import { UncertaintyQualityBanner } from '@client/components/UncertaintyQualityBanner';

type WorkspaceTab = 'screening' | 'catalog';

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
    screenSeqRef.current += 1;
    setSelectedImage(next);
    setScreeningResult(null);
    setScreenError(null);
    setIsSubmitting(false);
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
          <div
            className={`grid grid-cols-1 gap-6 lg:grid-cols-12 ${
              screeningResult ? 'print:block' : ''
            }`}
          >
            <div
              className={`space-y-5 lg:col-span-5 ${
                screeningResult ? 'print:hidden' : ''
              }`}
            >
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

            <div
              className={`space-y-5 lg:col-span-7 ${
                screeningResult ? 'print:col-span-12' : ''
              }`}
            >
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
                <div className="space-y-5">
                  <UncertaintyQualityBanner
                    quality={screeningResult.quality}
                    uncertainty={screeningResult.uncertainty}
                  />

                  <TriageGuidanceCard result={screeningResult} />

                  <div className="grid grid-cols-1 gap-5">
                    <AttentionHeatmapViewer
                      preprocessedPreviewBase64={screeningResult.preprocessedPreviewBase64}
                      vitAttention={screeningResult.visualFeatures.vitAttention}
                      conditionLabel={screeningResult.conditionLabel}
                    />

                    <ExplainabilityBreakdown
                      result={screeningResult}
                      conditionCatalog={conditionsData?.conditions}
                    />
                  </div>

                  <CareNutritionPanel
                    recommendations={screeningResult.recommendations}
                    conditionLabel={screeningResult.conditionLabel}
                  />

                  <footer className="print-avoid-break flex flex-col items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-600 shadow-sm sm:flex-row sm:items-center">
                    <div>
                      <p className="font-semibold text-clinical-900">
                        Academic Traceability &middot; {screeningResult.ieeeComparison.basePaperAuthors} (ICCMC 2026)
                      </p>
                      <p className="mt-0.5">
                        Extending{' '}
                        <em>&ldquo;{screeningResult.ieeeComparison.basePaperTitle}&rdquo;</em> (DOI:{' '}
                        <span className="font-mono">{screeningResult.ieeeComparison.doi}</span>)
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('catalog')}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-clinical-600/30 bg-clinical-50 px-3 py-1.5 text-xs font-semibold text-clinical-900 transition hover:bg-teal-100 print:hidden"
                    >
                      <BookOpen className="h-3.5 w-3.5 text-clinical-700" aria-hidden="true" />
                      View Full IEEE 2026 Gap Table &amp; 7-Condition Catalog
                    </button>
                  </footer>
                </div>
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
                        Review calibrated confidence, quality warnings, 4&times;4 attention heatmap,
                        care routine, and dermatologist triage urgency.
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
          <IeeeComparisonCatalog
            ieeeComparison={conditionsData?.ieeeComparison ?? screeningResult?.ieeeComparison}
            conditions={conditionsData?.conditions ?? []}
            activeConditionId={screeningResult?.condition}
            loading={conditionsLoading}
            error={conditionsError}
            onRetry={() => void reloadConditions()}
          />
        )}
      </main>
    </div>
  );
}
