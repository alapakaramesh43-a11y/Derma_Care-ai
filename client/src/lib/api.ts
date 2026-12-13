import type { z } from 'zod';
import {
  ApiErrorResponseSchema,
  ConditionsResponseSchema,
  HealthResponseSchema,
  SamplesResponseSchema,
  ScreeningResultSchema,
} from '@shared/schemas';
import type {
  ConditionsResponse,
  HealthResponse,
  SamplesResponse,
  ScreeningResult,
  SymptomDuration,
  SymptomInput,
} from '@shared/types';

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export const ALLOWED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
]);

export const ALLOWED_IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg'] as const;

export const DEFAULT_SYMPTOMS: SymptomInput = {
  itching: 3,
  redness: 3,
  pain: 1,
  swelling: 1,
  duration: 'weeks',
};

export type SymptomNumericKey = Exclude<keyof SymptomInput, 'duration'>;

export interface SymptomSliderSpec {
  key: SymptomNumericKey;
  label: string;
  hint: string;
  lowAnchor: string;
  highAnchor: string;
}

export const SYMPTOM_SLIDER_SPECS: readonly SymptomSliderSpec[] = [
  {
    key: 'itching',
    label: 'Itching (Pruritus)',
    hint: 'Urge to scratch or prickling irritation in the affected region.',
    lowAnchor: '0 · None',
    highAnchor: '10 · Intense / Persistent',
  },
  {
    key: 'redness',
    label: 'Visible Redness (Erythema)',
    hint: 'Degree of pink, red, or flushed skin tone around the area.',
    lowAnchor: '0 · Normal tone',
    highAnchor: '10 · Deep crimson',
  },
  {
    key: 'pain',
    label: 'Pain / Tenderness',
    hint: 'Soreness, burning, stinging, or discomfort on light touch.',
    lowAnchor: '0 · Pain-free',
    highAnchor: '10 · Severe tenderness',
  },
  {
    key: 'swelling',
    label: 'Swelling / Raised Border',
    hint: 'Local puffiness, edema, wheals, or raised plaque elevation.',
    lowAnchor: '0 · Flat',
    highAnchor: '10 · Marked swelling',
  },
] as const;

export interface SymptomDurationOption {
  value: SymptomDuration;
  label: string;
  subtext: string;
}

export const SYMPTOM_DURATION_OPTIONS: readonly SymptomDurationOption[] = [
  {
    value: 'acute_days',
    label: 'Acute (Days)',
    subtext: '1–7 days',
  },
  {
    value: 'weeks',
    label: 'Subacute (Weeks)',
    subtext: '1–6 weeks',
  },
  {
    value: 'chronic_months',
    label: 'Chronic (Months+)',
    subtext: '> 6 weeks',
  },
] as const;

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(
    message: string,
    status: number,
    code = 'API_ERROR',
    details?: unknown,
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
    Object.setPrototypeOf(this, ApiClientError.prototype);
  }
}

export type ImageValidationResult =
  | { valid: true }
  | { valid: false; reason: string };

export function validateImageFile(file: {
  name: string;
  type: string;
  size: number;
}): ImageValidationResult {
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return {
      valid: false,
      reason: 'Selected image file is empty (0 bytes). Please choose a valid PNG or JPEG photo.',
    };
  }

  if (file.size > MAX_IMAGE_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    return {
      valid: false,
      reason: `Image is ${sizeMb} MB, which exceeds the 10 MB upload limit.`,
    };
  }

  const normalizedMime = file.type.trim().toLowerCase();
  if (normalizedMime !== '' && normalizedMime !== 'application/octet-stream') {
    if (!ALLOWED_IMAGE_MIMES.has(normalizedMime)) {
      return {
        valid: false,
        reason: `Unsupported file format "${file.type}". Please upload a PNG or JPEG (.png, .jpg, .jpeg) image.`,
      };
    }
    return { valid: true };
  }

  const normalizedName = file.name.trim().toLowerCase();
  const hasAllowedExtension = ALLOWED_IMAGE_EXTENSIONS.some((ext) =>
    normalizedName.endsWith(ext),
  );
  if (!hasAllowedExtension) {
    return {
      valid: false,
      reason: `Unsupported file extension for "${file.name || 'unnamed file'}". Please upload a PNG or JPEG (.png, .jpg, .jpeg) image.`,
    };
  }

  return { valid: true };
}

export type ScreenSubmissionPayload =
  | {
      kind: 'file';
      file: Blob;
      filename: string;
      symptoms: SymptomInput;
    }
  | {
      kind: 'base64';
      imageBase64: string;
      symptoms: SymptomInput;
    };

function buildFallbackHttpMessage(status: number, statusText: string, rawText: string): string {
  const trimmed = rawText.trim();
  if (trimmed.length > 0 && !trimmed.startsWith('<')) {
    return trimmed.slice(0, 280);
  }
  if (statusText.trim().length > 0) {
    return `Request failed (${status} ${statusText.trim()}).`;
  }
  return `Request failed with HTTP ${status}.`;
}

async function requestJson<T>(
  url: string,
  init: RequestInit | undefined,
  schema: z.ZodType<T>,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw err;
    }
    const message =
      err instanceof Error && err.message.trim().length > 0
        ? err.message
        : 'Unable to reach screening API server.';
    throw new ApiClientError(message, 0, 'NETWORK_ERROR');
  }

  const rawText = await response.text();
  let parsedJson: unknown;
  let jsonParseFailed = false;

  if (rawText.trim().length > 0) {
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      jsonParseFailed = true;
    }
  }

  if (!response.ok) {
    if (!jsonParseFailed && parsedJson !== undefined) {
      const apiErr = ApiErrorResponseSchema.safeParse(parsedJson);
      if (apiErr.success) {
        throw new ApiClientError(
          apiErr.data.message,
          response.status,
          apiErr.data.code,
          apiErr.data.details,
        );
      }
    }

    throw new ApiClientError(
      buildFallbackHttpMessage(response.status, response.statusText, rawText),
      response.status,
      'HTTP_ERROR',
    );
  }

  if (jsonParseFailed || parsedJson === undefined) {
    throw new ApiClientError(
      'Server returned an empty or non-JSON response.',
      response.status,
      'INVALID_RESPONSE_JSON',
    );
  }

  const validated = schema.safeParse(parsedJson);
  if (!validated.success) {
    throw new ApiClientError(
      'Server response did not match the expected clinical schema.',
      response.status,
      'INVALID_RESPONSE_SCHEMA',
      validated.error.flatten(),
    );
  }

  return validated.data;
}

export function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return requestJson(
    '/api/health',
    signal ? { method: 'GET', signal } : { method: 'GET' },
    HealthResponseSchema,
  );
}

export function fetchConditions(signal?: AbortSignal): Promise<ConditionsResponse> {
  return requestJson(
    '/api/conditions',
    signal ? { method: 'GET', signal } : { method: 'GET' },
    ConditionsResponseSchema,
  );
}

export function fetchSamples(signal?: AbortSignal): Promise<SamplesResponse> {
  return requestJson(
    '/api/samples',
    signal ? { method: 'GET', signal } : { method: 'GET' },
    SamplesResponseSchema,
  );
}

export function screenSkin(
  payload: ScreenSubmissionPayload,
  signal?: AbortSignal,
): Promise<ScreeningResult> {
  if (payload.kind === 'file') {
    const formData = new FormData();
    formData.append('image', payload.file, payload.filename);
    formData.append('symptoms', JSON.stringify(payload.symptoms));

    const init: RequestInit = {
      method: 'POST',
      body: formData,
    };
    if (signal) {
      init.signal = signal;
    }

    return requestJson('/api/screen', init, ScreeningResultSchema);
  }

  const init: RequestInit = {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      imageBase64: payload.imageBase64,
      symptoms: payload.symptoms,
    }),
  };
  if (signal) {
    init.signal = signal;
  }

  return requestJson('/api/screen', init, ScreeningResultSchema);
}
