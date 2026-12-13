import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CONDITION_IDS,
  CONDITION_LABELS,
  MEDICAL_DISCLAIMER,
} from '@shared/schemas';
import type {
  ConditionsResponse,
  HealthResponse,
  SamplesResponse,
  ScreeningResult,
  SymptomInput,
} from '@shared/types';
import {
  ApiClientError,
  DEFAULT_SYMPTOMS,
  MAX_IMAGE_BYTES,
  fetchConditions,
  fetchHealth,
  fetchSamples,
  screenSkin,
  validateImageFile,
} from '../api';

function buildMockScreeningResult(symptoms: SymptomInput): ScreeningResult {
  const cells = Array.from({ length: 16 }, (_, idx) => {
    const row = Math.floor(idx / 4);
    const col = idx % 4;
    return {
      row,
      col,
      weight: idx === 5 ? 0.35 : 0.0433,
      erythema: idx === 5 ? 0.8 : 0.2,
      pigmentation: 0.25,
      texture: 0.4,
      lesionFraction: idx === 5 ? 0.75 : 0.1,
      dominantSignal: idx === 5 ? 'Focal erythema & scaling' : 'Baseline surrounding skin',
    };
  });

  const grid = Array.from({ length: 4 }, (_, r) =>
    Array.from({ length: 4 }, (_, c) => (r === 1 && c === 1 ? 0.35 : 0.0433)),
  );

  return {
    condition: 'eczema',
    conditionLabel: CONDITION_LABELS.eczema,
    probabilities: CONDITION_IDS.map((conditionId, idx) => ({
      conditionId,
      label: CONDITION_LABELS[conditionId],
      probability: idx === 0 ? 0.64 : 0.06,
      visualScore: idx === 0 ? 2.1 : 0.3,
      symptomScore: idx === 0 ? 1.8 : 0.2,
      fusedLogit: idx === 0 ? 3.9 : 0.5,
    })),
    quality: {
      passed: true,
      qualityScore: 0.88,
      sharpness: 0.82,
      brightness: 0.65,
      contrast: 0.72,
      skinCoverage: 0.85,
      warnings: [],
    },
    visualFeatures: {
      biomarkers: {
        erythemaIndex: 0.68,
        melaninIndex: 0.22,
        colorVariegation: 0.34,
        borderIrregularity: 0.42,
        asymmetryScore: 0.38,
        textureRoughness: 0.61,
        scalingScore: 0.55,
        lesionCoverageRatio: 0.41,
      },
      cnnLocal: {
        sobelEdgeDensity: 0.49,
        microTextureEnergy: 0.63,
        papulePustuleScore: 0.14,
        annularRingScore: 0.11,
        plaqueSharpness: 0.31,
        diffuseFlushScore: 0.58,
      },
      vitAttention: {
        gridSize: 4,
        cells,
        grid,
        focalConcentration: 0.71,
        globalDispersion: 0.45,
        maxPatchWeight: 0.35,
      },
    },
    symptoms,
    uncertainty: {
      isUncertain: false,
      calibratedConfidence: 0.79,
      normalizedEntropy: 0.41,
      topMargin: 0.58,
      modalityAgreement: 0.91,
      reasons: [],
    },
    contributions: [
      {
        feature: 'Itching (Pruritus)',
        category: 'symptom',
        weight: 0.44,
        explanation: 'Elevated pruritus aligns strongly with atopic flare presentation.',
      },
      {
        feature: 'Diffuse Erythema Index',
        category: 'visual_biomarker',
        weight: 0.38,
        explanation: 'Elevated local redness across central lesion patches.',
      },
    ],
    recommendations: {
      amRoutine: ['Use a fragrance-free ceramide cleanser with lukewarm water.'],
      pmRoutine: ['Apply a thick ceramide barrier ointment within 3 minutes of bathing.'],
      safeActives: ['Colloidal oatmeal', 'Ceramides', 'Panthenol'],
      ingredientsToAvoid: ['Synthetic fragrance', 'High-alcohol toners'],
      nutritionFoods: ['Omega-3 rich fish or flaxseed', 'Leafy greens'],
      micronutrients: ['Vitamin D', 'Zinc'],
      hydrationGuidance: 'Maintain steady daily water intake and indoor humidity.',
      triggersToLimit: ['Harsh soaps', 'Hot prolonged showers'],
      symptomAdaptations: ['High itch score: prioritize cooling barrier emollients.'],
    },
    triage: {
      urgency: 'recommended_visit',
      headline: 'Non-urgent dermatology or primary care evaluation recommended',
      rationale: 'Persistent inflammatory flare warrants routine clinician review.',
      redFlags: ['Yellow crusting or oozing suggestive of secondary infection'],
      recommendedAction: 'Schedule an outpatient dermatology review within 1–2 weeks.',
    },
    disclaimer: MEDICAL_DISCLAIMER,
    ieeeComparison: {
      basePaperTitle: 'Skin Disease Detection using a Hybrid CNN and Vision Transformer Model',
      basePaperAuthors: 'Namasivayam et al.',
      venue: 'IEEE ICCMC 2026',
      doi: '10.1109/ICCMC69250.2026.11625204',
      gapsAddressed: [
        {
          aspect: 'Input Modality',
          basePaperLimitation: 'Image-only visual inference without patient symptoms.',
          platformExtension: 'Fuses 224x224 visual biomarkers with 5 symptom signals.',
        },
      ],
    },
    preprocessedPreviewBase64: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    processedDimensions: {
      width: 224,
      height: 224,
    },
  };
}

function mockJsonResponse(body: unknown, status = 200, statusText = 'OK'): Response {
  return new Response(JSON.stringify(body), {
    status,
    statusText,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('validateImageFile', () => {
  it('accepts valid PNG and JPEG MIME types under 10 MB', () => {
    expect(validateImageFile({ name: 'lesion.png', type: 'image/png', size: 2048 })).toEqual({
      valid: true,
    });
    expect(validateImageFile({ name: 'lesion.jpg', type: 'image/jpeg', size: 4096 })).toEqual({
      valid: true,
    });
    expect(validateImageFile({ name: 'lesion.jpeg', type: 'image/jpg', size: 1024 })).toEqual({
      valid: true,
    });
  });

  it('falls back to filename extension when MIME is empty or application/octet-stream', () => {
    expect(validateImageFile({ name: 'capture.PNG', type: '', size: 512 })).toEqual({
      valid: true,
    });
    expect(
      validateImageFile({ name: 'sample.jpeg', type: 'application/octet-stream', size: 512 }),
    ).toEqual({
      valid: true,
    });
    const badExt = validateImageFile({
      name: 'document.pdf',
      type: 'application/octet-stream',
      size: 512,
    });
    expect(badExt.valid).toBe(false);
  });

  it('rejects empty files, files over 10 MB, and unsupported MIME formats', () => {
    const empty = validateImageFile({ name: 'empty.png', type: 'image/png', size: 0 });
    expect(empty.valid).toBe(false);

    const tooLarge = validateImageFile({
      name: 'huge.jpg',
      type: 'image/jpeg',
      size: MAX_IMAGE_BYTES + 1,
    });
    expect(tooLarge.valid).toBe(false);

    for (const bad of [
      { name: 'img.webp', type: 'image/webp', size: 1024 },
      { name: 'anim.gif', type: 'image/gif', size: 1024 },
      { name: 'report.pdf', type: 'application/pdf', size: 1024 },
    ]) {
      const res = validateImageFile(bad);
      expect(res.valid).toBe(false);
    }
  });
});

describe('API client methods', () => {
  it('fetches and validates /api/health, /api/conditions, and /api/samples', async () => {
    const healthPayload: HealthResponse = {
      status: 'ok',
      service: 'skincare-ai-screening',
      version: '1.0.0',
      model: 'Hybrid-CNN-ViT-Multimodal-v1',
      ieeeReference: '10.1109/ICCMC69250.2026.11625204',
      conditionCount: 7,
      timestamp: '2026-12-13T12:00:00.000Z',
    };

    const conditionsPayload: ConditionsResponse = {
      conditions: CONDITION_IDS.map((id) => ({
        id,
        label: CONDITION_LABELS[id],
        summary: `Clinical screening profile for ${CONDITION_LABELS[id]}.`,
        typicalBiomarkers: ['Erythema index'],
        typicalSymptoms: ['Redness'],
      })),
      ieeeComparison: {
        basePaperTitle: 'Skin Disease Detection using a Hybrid CNN and Vision Transformer Model',
        basePaperAuthors: 'Namasivayam et al.',
        venue: 'IEEE ICCMC 2026',
        doi: '10.1109/ICCMC69250.2026.11625204',
        gapsAddressed: [
          {
            aspect: 'Uncertainty Handling',
            basePaperLimitation: 'No low-confidence or blurry-input rejection.',
            platformExtension: 'Entropy & margin calibration plus quality gate.',
          },
        ],
      },
      disclaimer: MEDICAL_DISCLAIMER,
    };

    const samplesPayload: SamplesResponse = {
      samples: [
        {
          id: 'sample-eczema',
          title: 'Eczema Patch Preset',
          description: 'Synthetic erythematous eczematous patch.',
          expectedCondition: 'eczema',
          qualityExpectation: 'clear',
          suggestedSymptoms: { ...DEFAULT_SYMPTOMS, itching: 8, redness: 7 },
          mimeType: 'image/png',
          width: 224,
          height: 224,
          dataUrl:
            'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
        },
      ],
    };

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(mockJsonResponse(healthPayload))
      .mockResolvedValueOnce(mockJsonResponse(conditionsPayload))
      .mockResolvedValueOnce(mockJsonResponse(samplesPayload));

    await expect(fetchHealth()).resolves.toEqual(healthPayload);
    await expect(fetchConditions()).resolves.toEqual(conditionsPayload);
    await expect(fetchSamples()).resolves.toEqual(samplesPayload);

    expect(fetchSpy).toHaveBeenNthCalledWith(1, '/api/health', { method: 'GET' });
    expect(fetchSpy).toHaveBeenNthCalledWith(2, '/api/conditions', { method: 'GET' });
    expect(fetchSpy).toHaveBeenNthCalledWith(3, '/api/samples', { method: 'GET' });
  });

  it('dispatches multipart FormData without manual Content-Type for file submissions', async () => {
    const symptoms: SymptomInput = {
      itching: 8,
      redness: 7,
      pain: 2,
      swelling: 3,
      duration: 'chronic_months',
    };
    const expectedResult = buildMockScreeningResult(symptoms);
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(mockJsonResponse(expectedResult));

    const blob = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' });
    const result = await screenSkin({
      kind: 'file',
      file: blob,
      filename: 'lesion.png',
      symptoms,
    });

    expect(result.condition).toBe('eczema');
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('/api/screen');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toBeUndefined();
    expect(init?.body).toBeInstanceOf(FormData);

    const sentForm = init?.body as FormData;
    expect(sentForm.get('symptoms')).toBe(JSON.stringify(symptoms));
    const uploaded = sentForm.get('image');
    expect(uploaded).toBeInstanceOf(Blob);
  });

  it('dispatches application/json imageBase64 payload for sample/base64 submissions', async () => {
    const symptoms: SymptomInput = { ...DEFAULT_SYMPTOMS, itching: 6 };
    const expectedResult = buildMockScreeningResult(symptoms);
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(mockJsonResponse(expectedResult));

    const dataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const result = await screenSkin({
      kind: 'base64',
      imageBase64: dataUrl,
      symptoms,
    });

    expect(result.conditionLabel).toBe(CONDITION_LABELS.eczema);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('/api/screen');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(init?.body).toBe(JSON.stringify({ imageBase64: dataUrl, symptoms }));
  });

  it('maps HTTP 400 and 415 API error payloads into structured ApiClientError', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        mockJsonResponse(
          {
            error: 'Bad Request',
            code: 'VALIDATION_ERROR',
            message: 'Invalid symptom input values.',
            details: { fieldErrors: { itching: ['Must be <= 10'] } },
          },
          400,
          'Bad Request',
        ),
      )
      .mockResolvedValueOnce(
        mockJsonResponse(
          {
            error: 'Unsupported Media Type',
            code: 'UNSUPPORTED_MEDIA_TYPE',
            message: 'Only PNG and JPEG images are accepted.',
          },
          415,
          'Unsupported Media Type',
        ),
      )
      .mockResolvedValueOnce(
        new Response('<html>502 Bad Gateway</html>', {
          status: 502,
          statusText: 'Bad Gateway',
        }),
      );

    await expect(fetchHealth()).rejects.toMatchObject({
      name: 'ApiClientError',
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Invalid symptom input values.',
      details: { fieldErrors: { itching: ['Must be <= 10'] } },
    });

    try {
      await fetchHealth();
      throw new Error('Expected ApiClientError');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiClientError);
      const apiErr = err as ApiClientError;
      expect(apiErr.status).toBe(415);
      expect(apiErr.code).toBe('UNSUPPORTED_MEDIA_TYPE');
      expect(apiErr.message).toBe('Only PNG and JPEG images are accepted.');
    }

    await expect(fetchHealth()).rejects.toMatchObject({
      name: 'ApiClientError',
      status: 502,
      code: 'HTTP_ERROR',
    });
  });
});
