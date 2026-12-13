import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Loader2,
  Stethoscope,
} from 'lucide-react';
import type {
  ClinicalSample,
  ConditionsResponse,
  ScreeningResult,
  SymptomInput,
} from '@shared/types';
import {
  ApiClientError,
  DEFAULT_SYMPTOMS,
  fetchConditions,
  fetchSamples,
  screenSkin,
  type ScreenSubmissionPayload,
} from '@client/lib/api';
import { AttentionHeatmapViewer } from '@client/components/AttentionHeatmapViewer';
import { CareNutritionPanel } from '@client/components/CareNutritionPanel';
import { ExplainabilityBreakdown } from '@client/components/ExplainabilityBreakdown';
import {
  ImageCapturePanel,
  type CapturedImageSelection,
} from '@client/components/ImageCapturePanel';
import { SymptomIntakeForm } from '@client/components/SymptomIntakeForm';
import { TriageGuidanceCard } from '@client/components/TriageGuidanceCard';
import { UncertaintyQualityBanner } from '@client/components/UncertaintyQualityBanner';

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
  const [samples, setSamples] = useState<ClinicalSample[]>([]);
  const [samplesLoading, setSamplesLoading] = useState(true);
  const [samplesError, setSamplesError] = useState<string | null>(null);

  const [conditionsData, setConditionsData] = useState<ConditionsResponse | null>(null);

  const [selectedImage, setSelectedImage] = useState<CapturedImageSelection | null>(null);
  const [symptoms, setSymptoms] = useState<SymptomInput>(DEFAULT_SYMPTOMS);
  const [appliedPresetTitle, setAppliedPresetTitle] = useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [screenError, setScreenError] = useState<string | null>(null);
  const [screeningResult, setScreeningResult] = useState<ScreeningResult | null>(null);

  const screenSeqRef = useRef(0);

  const loadBootstrapData = useCallback(async (signal: AbortSignal) => {
    setSamplesLoading(true);

    const [samplesRes, conditionsRes] = await Promise.allSettled([
      fetchSamples(signal),
      fetchConditions(signal),
    ]);

    if (signal.aborted) {
      return;
    }

    if (samplesRes.status === 'fulfilled') {
      setSamples(samplesRes.value.samples);
      setSamplesError(null);
    } else {
      setSamplesError(getErrorMessage(samplesRes.reason, 'Unable to load clinical samples.'));
    }
    setSamplesLoading(false);

    if (conditionsRes.status === 'fulfilled') {
      setConditionsData(conditionsRes.value);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadBootstrapData(controller.signal);
    return () => {
      controller.abort();
    };
  }, [loadBootstrapData]);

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

  const handleBackToCapture = useCallback(() => {
    screenSeqRef.current += 1;
    setScreeningResult(null);
    setScreenError(null);
    setIsSubmitting(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
      window.scrollTo({ top: 0, behavior: 'smooth' });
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
              <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-clinical-900 sm:text-3xl">
                <Stethoscope className="h-7 w-7 shrink-0 text-clinical-700" aria-hidden="true" />
                <span>AI-Based Skin Disease Screening &amp; Care Platform</span>
              </h1>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8">
        {screenError && (
          <div
            role="alert"
            className="mx-auto mb-5 flex max-w-3xl items-start justify-between gap-3 rounded-2xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-950 shadow-sm"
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
            className="mx-auto max-w-2xl rounded-2xl border border-clinical-600/25 bg-white p-10 text-center shadow-sm"
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-clinical-50 text-clinical-700">
              <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-clinical-900">
              Running Multimodal Screening Pipeline
            </h2>
            <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-slate-600">
              Decoding image to 224&times;224 RGB, checking lighting &amp; sharpness quality,
              computing CNN-local &amp; 4&times;4 ViT patch attention biomarkers, and fusing with
              reported symptom ratings...
            </p>
          </section>
        ) : screeningResult ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm print:hidden">
              <button
                type="button"
                onClick={handleBackToCapture}
                className="inline-flex items-center gap-2 rounded-xl border border-clinical-600/30 bg-clinical-50 px-3.5 py-2 text-xs font-semibold text-clinical-900 transition hover:bg-teal-100"
              >
                <ArrowLeft className="h-4 w-4 text-clinical-700" aria-hidden="true" />
                Back to Image Capture
              </button>
              {selectedImage && (
                <p className="text-xs text-slate-600">
                  Analyzed input:{' '}
                  <span className="font-semibold text-slate-900">{selectedImage.label}</span>
                </p>
              )}
            </div>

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
          </div>
        ) : (
          <div className="mx-auto max-w-3xl space-y-5">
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
        )}
      </main>
    </div>
  );
}
