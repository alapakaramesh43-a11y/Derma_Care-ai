import { useCallback, useEffect, useId, useRef, useState, type DragEvent } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  FlaskConical,
  ImagePlus,
  RefreshCw,
  Upload,
  VideoOff,
  X,
} from 'lucide-react';
import type { ClinicalSample, SymptomInput } from '@shared/types';
import { validateImageFile } from '@client/lib/api';

export interface CapturedImageSelection {
  source: 'upload' | 'webcam' | 'sample';
  label: string;
  previewUrl: string;
  submission:
    | { kind: 'file'; file: Blob; filename: string }
    | { kind: 'base64'; imageBase64: string };
  sampleId?: string;
  sampleMeta?: ClinicalSample;
}

export interface ImageCapturePanelProps {
  selectedImage: CapturedImageSelection | null;
  onSelectImage: (next: CapturedImageSelection | null) => void;
  samples: ClinicalSample[];
  samplesLoading: boolean;
  samplesError: string | null;
  onRetrySamples: () => void;
  onApplySuggestedSymptoms: (symptoms: SymptomInput, sampleTitle: string) => void;
  disabled?: boolean;
}

type CaptureMode = 'upload' | 'webcam' | 'samples';
type CameraStatus = 'idle' | 'starting' | 'active' | 'error';

const CAPTURE_MODES: readonly {
  id: CaptureMode;
  label: string;
  icon: typeof Upload;
}[] = [
  { id: 'upload', label: 'Upload Photo', icon: Upload },
  { id: 'webcam', label: 'Live Webcam', icon: Camera },
  { id: 'samples', label: 'Clinical Samples', icon: FlaskConical },
];

const SOURCE_BADGE_LABELS: Record<CapturedImageSelection['source'], string> = {
  upload: 'Uploaded Photo',
  webcam: 'Webcam Snapshot',
  sample: 'Clinical Sample',
};

function mapCameraErrorMessage(err: unknown): string {
  if (err instanceof DOMException || (typeof err === 'object' && err !== null && 'name' in err)) {
    const errName = (err as { name?: string }).name ?? '';
    if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
      return 'Camera permission was denied. Allow browser camera access to capture a snapshot, or switch to Upload Photo or Clinical Samples.';
    }
    if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
      return 'No camera device was detected on this system. You can use Upload Photo or Clinical Samples instead.';
    }
    if (errName === 'NotReadableError' || errName === 'TrackStartError') {
      return 'The camera is currently busy in another application. Close other camera apps or use Upload Photo or Clinical Samples.';
    }
  }
  return 'Unable to start live webcam preview. Please use Upload Photo or Clinical Samples.';
}

export function ImageCapturePanel({
  selectedImage,
  onSelectImage,
  samples,
  samplesLoading,
  samplesError,
  onRetrySamples,
  onApplySuggestedSymptoms,
  disabled = false,
}: ImageCapturePanelProps) {
  const [mode, setMode] = useState<CaptureMode>('upload');
  const [isDragging, setIsDragging] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('idle');
  const [cameraError, setCameraError] = useState<string | null>(null);

  const fileInputId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cameraRequestIdRef = useRef(0);
  const isMountedRef = useRef(true);

  const isWebcamSupported =
    typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);

  const revokeActiveObjectUrl = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  const stopCameraStream = useCallback(() => {
    cameraRequestIdRef.current += 1;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraStatus((prev) => (prev === 'active' || prev === 'starting' ? 'idle' : prev));
  }, []);

  useEffect(() => {
    if (objectUrlRef.current && selectedImage?.previewUrl !== objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, [selectedImage]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      cameraRequestIdRef.current += 1;
      revokeActiveObjectUrl();
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };
  }, [revokeActiveObjectUrl]);

  useEffect(() => {
    if (mode !== 'webcam') {
      stopCameraStream();
    }
  }, [mode, stopCameraStream]);

  useEffect(() => {
    if (cameraStatus === 'active' && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {
        // Auto-play promise can reject in headless/restricted environments; user controls remain usable.
      });
    }
  }, [cameraStatus]);

  const handleModeChange = (nextMode: CaptureMode) => {
    if (nextMode === mode) {
      return;
    }
    setUploadError(null);
    if (nextMode !== 'webcam') {
      stopCameraStream();
    }
    setMode(nextMode);
  };

  const processSelectedFile = (file: File | null | undefined) => {
    if (!file || disabled) {
      return;
    }

    const validation = validateImageFile({
      name: file.name,
      type: file.type,
      size: file.size,
    });

    if (!validation.valid) {
      setUploadError(validation.reason);
      return;
    }

    setUploadError(null);
    revokeActiveObjectUrl();
    const previewUrl = URL.createObjectURL(file);
    objectUrlRef.current = previewUrl;

    onSelectImage({
      source: 'upload',
      label: file.name,
      previewUrl,
      submission: {
        kind: 'file',
        file,
        filename: file.name,
      },
    });
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    if (disabled) {
      return;
    }
    const droppedFile = event.dataTransfer.files?.[0];
    processSelectedFile(droppedFile);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!disabled) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
  };

  const startCamera = async () => {
    if (!isWebcamSupported || disabled) {
      return;
    }

    stopCameraStream();
    const requestId = ++cameraRequestIdRef.current;
    setCameraError(null);
    setCameraStatus('starting');

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'environment',
            width: { ideal: 640 },
            height: { ideal: 640 },
          },
        });
      } catch (primaryErr) {
        const errName =
          typeof primaryErr === 'object' && primaryErr !== null && 'name' in primaryErr
            ? String((primaryErr as { name?: unknown }).name ?? '')
            : '';
        if (
          errName === 'NotAllowedError' ||
          errName === 'PermissionDeniedError' ||
          errName === 'NotFoundError' ||
          errName === 'DevicesNotFoundError'
        ) {
          throw primaryErr;
        }
        stream = await navigator.mediaDevices.getUserMedia({ video: true });
      }

      if (cameraRequestIdRef.current !== requestId) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      setCameraStatus('active');
    } catch (err) {
      if (cameraRequestIdRef.current !== requestId) {
        return;
      }
      setCameraStatus('error');
      setCameraError(mapCameraErrorMessage(err));
    }
  };

  const captureSnapshot = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth <= 0 || video.videoHeight <= 0 || disabled) {
      setCameraError('Video frame is not ready yet. Please wait a moment and try again.');
      return;
    }

    const side = Math.min(video.videoWidth, video.videoHeight);
    const sx = Math.floor((video.videoWidth - side) / 2);
    const sy = Math.floor((video.videoHeight - side) / 2);

    const canvas = document.createElement('canvas');
    canvas.width = 448;
    canvas.height = 448;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setCameraError('Unable to initialize snapshot canvas in this browser.');
      return;
    }

    ctx.drawImage(video, sx, sy, side, side, 0, 0, 448, 448);

    canvas.toBlob(
      (blob) => {
        if (!isMountedRef.current) {
          return;
        }
        stopCameraStream();
        revokeActiveObjectUrl();

        if (blob) {
          const previewUrl = URL.createObjectURL(blob);
          objectUrlRef.current = previewUrl;
          onSelectImage({
            source: 'webcam',
            label: `Webcam Snapshot (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`,
            previewUrl,
            submission: {
              kind: 'file',
              file: blob,
              filename: 'webcam-snapshot.png',
            },
          });
          return;
        }

        const dataUrl = canvas.toDataURL('image/png');
        onSelectImage({
          source: 'webcam',
          label: 'Webcam Snapshot',
          previewUrl: dataUrl,
          submission: {
            kind: 'base64',
            imageBase64: dataUrl,
          },
        });
      },
      'image/png',
    );
  };

  const handleSelectSample = (sample: ClinicalSample) => {
    if (disabled) {
      return;
    }
    setUploadError(null);
    revokeActiveObjectUrl();
    onSelectImage({
      source: 'sample',
      label: sample.title,
      previewUrl: sample.dataUrl,
      submission: {
        kind: 'base64',
        imageBase64: sample.dataUrl,
      },
      sampleId: sample.id,
      sampleMeta: sample,
    });
    onApplySuggestedSymptoms(sample.suggestedSymptoms, sample.title);
  };

  return (
    <section
      aria-labelledby="image-capture-heading"
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2
            id="image-capture-heading"
            className="text-base font-semibold text-clinical-900"
          >
            1. Skin Image Capture
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Upload a PNG/JPEG lesion photo, snap via webcam, or test a synthetic clinical preset.
          </p>
        </div>
        <span className="rounded-full bg-clinical-50 px-2.5 py-1 text-[11px] font-medium text-clinical-700 ring-1 ring-clinical-600/20">
          224&times;224 Preprocessing
        </span>
      </div>

      <div
        role="tablist"
        aria-label="Image Capture Source"
        className="mt-4 grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1"
      >
        {CAPTURE_MODES.map((item) => {
          const Icon = item.icon;
          const active = mode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              disabled={disabled}
              onClick={() => handleModeChange(item.id)}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition ${
                active
                  ? 'bg-white text-clinical-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              } disabled:cursor-not-allowed disabled:opacity-60`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-4">
        {mode === 'upload' && (
          <div>
            <div
              onDrop={handleDrop}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-7 text-center transition ${
                isDragging
                  ? 'border-clinical-600 bg-clinical-50'
                  : 'border-slate-300 bg-slate-50/70 hover:border-clinical-600/60 hover:bg-clinical-50/40'
              } ${disabled ? 'pointer-events-none opacity-60' : ''}`}
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-clinical-50 text-clinical-700 ring-1 ring-clinical-600/20">
                <ImagePlus className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="mt-3 text-sm font-medium text-slate-800">
                Drag &amp; drop a skin photo here
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Accepted formats: PNG or JPEG (.png, .jpg, .jpeg) up to 10 MB
              </p>

              <input
                ref={fileInputRef}
                id={fileInputId}
                type="file"
                accept="image/png,image/jpeg,.png,.jpg,.jpeg"
                disabled={disabled}
                onChange={(event) => {
                  const chosen = event.target.files?.[0];
                  processSelectedFile(chosen);
                  event.target.value = '';
                }}
                className="sr-only"
              />
              <label
                htmlFor={fileInputId}
                className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-clinical-700 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-clinical-900 focus-within:ring-2 focus-within:ring-clinical-600 focus-within:ring-offset-2"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                Choose PNG / JPEG File
              </label>
            </div>

            {uploadError && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
                <span>{uploadError}</span>
              </div>
            )}
          </div>
        )}

        {mode === 'webcam' && (
          <div className="space-y-3">
            {!isWebcamSupported ? (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950"
              >
                <VideoOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                <div>
                  <p className="font-semibold">Live webcam unavailable in this browser</p>
                  <p className="mt-1 leading-relaxed">
                    Your browser or context does not expose{' '}
                    <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11px]">
                      navigator.mediaDevices.getUserMedia
                    </code>
                    . Switch to <strong>Upload Photo</strong> or <strong>Clinical Samples</strong>{' '}
                    above to run screening.
                  </p>
                </div>
              </div>
            ) : (
              <>
                <div className="relative mx-auto aspect-square max-w-[280px] overflow-hidden rounded-xl border border-slate-300 bg-slate-900">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className={`h-full w-full object-cover ${
                      cameraStatus === 'active' ? 'opacity-100' : 'opacity-0'
                    }`}
                  />

                  {cameraStatus === 'active' ? (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-4 rounded-xl border-2 border-dashed border-white/75 shadow-[0_0_0_9999px_rgba(15,23,42,0.22)]"
                    />
                  ) : (
                    <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center text-slate-200">
                      <Camera className="h-8 w-8 text-clinical-50/80" aria-hidden="true" />
                      <p className="mt-2 text-xs font-medium">
                        {cameraStatus === 'starting'
                          ? 'Requesting camera permission...'
                          : 'Center the skin region inside the square frame'}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-400">
                        Use bright, even lighting and hold steady for clear focus.
                      </p>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2">
                  {cameraStatus !== 'active' ? (
                    <button
                      type="button"
                      disabled={disabled || cameraStatus === 'starting'}
                      onClick={startCamera}
                      className="inline-flex items-center gap-2 rounded-lg bg-clinical-700 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-clinical-900 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                      {cameraStatus === 'starting' ? 'Starting Camera...' : 'Start Camera'}
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={captureSnapshot}
                        className="inline-flex items-center gap-2 rounded-lg bg-clinical-700 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-clinical-900 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Capture Snapshot
                      </button>
                      <button
                        type="button"
                        onClick={stopCameraStream}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                      >
                        Stop Camera
                      </button>
                    </>
                  )}
                </div>

                {cameraError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                    <span>{cameraError}</span>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {mode === 'samples' && (
          <div>
            {samplesLoading ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" aria-busy="true">
                {Array.from({ length: 4 }, (_, idx) => (
                  <div
                    key={idx}
                    className="h-28 animate-pulse rounded-xl border border-slate-200 bg-slate-100 p-3"
                  />
                ))}
              </div>
            ) : samplesError ? (
              <div
                role="alert"
                className="flex flex-col items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900 sm:flex-row sm:items-center"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
                  <span>{samplesError}</span>
                </div>
                <button
                  type="button"
                  onClick={onRetrySamples}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 font-semibold text-rose-900 ring-1 ring-rose-300 transition hover:bg-rose-100"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Retry
                </button>
              </div>
            ) : samples.length === 0 ? (
              <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-600">
                No synthetic clinical presets returned by the API.
              </p>
            ) : (
              <div className="grid max-h-[340px] grid-cols-1 gap-2.5 overflow-y-auto pr-0.5 sm:grid-cols-2">
                {samples.map((sample) => {
                  const isSelected =
                    selectedImage?.source === 'sample' && selectedImage.sampleId === sample.id;
                  const isLowQuality = sample.qualityExpectation === 'low_quality';

                  return (
                    <button
                      key={sample.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => handleSelectSample(sample)}
                      className={`group flex items-start gap-3 rounded-xl border p-2.5 text-left transition ${
                        isSelected
                          ? 'border-clinical-600 bg-clinical-50 ring-2 ring-clinical-600/25'
                          : 'border-slate-200 bg-white hover:border-clinical-600/50 hover:bg-slate-50'
                      } disabled:cursor-not-allowed disabled:opacity-60`}
                    >
                      <img
                        src={sample.dataUrl}
                        alt={sample.title}
                        width={224}
                        height={224}
                        className="h-14 w-14 shrink-0 rounded-lg border border-slate-200 object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-xs font-semibold text-slate-900">
                            {sample.title}
                          </span>
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                              isLowQuality
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {isLowQuality ? 'Low-Quality Test' : 'Clear'}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-slate-600">
                          {sample.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {selectedImage && (
        <div
          aria-label="Active Screening Input"
          className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-clinical-600/25 bg-clinical-50/70 p-3"
        >
          <div className="flex min-w-0 items-center gap-3">
            <img
              src={selectedImage.previewUrl}
              alt={`Selected screening input: ${selectedImage.label}`}
              className="h-14 w-14 shrink-0 rounded-lg border border-clinical-600/20 bg-white object-cover"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-clinical-700">
                  Active Screening Input
                </span>
                <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 ring-1 ring-slate-200">
                  {SOURCE_BADGE_LABELS[selectedImage.source]}
                </span>
              </div>
              <p className="mt-0.5 truncate text-xs font-semibold text-slate-900">
                {selectedImage.label}
              </p>
              {selectedImage.sampleMeta && (
                <p className="mt-0.5 text-[11px] text-slate-600">
                  Suggested symptoms synced &middot;{' '}
                  {selectedImage.sampleMeta.qualityExpectation === 'low_quality'
                    ? 'Expected quality/uncertainty warning'
                    : 'Clear diagnostic quality'}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={disabled}
            onClick={() => onSelectImage(null)}
            aria-label="Clear selected image"
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Clear
          </button>
        </div>
      )}
    </section>
  );
}
