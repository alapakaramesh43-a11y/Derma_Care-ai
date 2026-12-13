import fs from 'node:fs';
import type http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ApiErrorResponseSchema,
  CONDITION_IDS,
  ConditionsResponseSchema,
  HealthResponseSchema,
  MEDICAL_DISCLAIMER,
  SamplesResponseSchema,
  ScreeningResultSchema,
} from '../../shared/schemas';
import { createApp, MAX_IMAGE_BYTES } from '../app';
import { getClinicalSampleBuffer } from '../fixtures/clinicalSamples';

function createSolidPng(width: number, height: number, rgb: [number, number, number]): Buffer {
  const png = new PNG({ width, height });
  for (let i = 0; i < width * height; i++) {
    const idx = i * 4;
    png.data[idx] = rgb[0];
    png.data[idx + 1] = rgb[1];
    png.data[idx + 2] = rgb[2];
    png.data[idx + 3] = 255;
  }
  return PNG.sync.write(png);
}

function createHealthySkinJpegBuffer(width = 224, height = 224): Buffer {
  const raw = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const shade = Math.sin(x / 36) * 14 + Math.cos(y / 34) * 13;
      const pore = ((((x * 73 + y * 139) ^ (x * 19 - y * 41)) & 15) - 7) * 1.25;
      raw[idx] = Math.max(0, Math.min(255, Math.round(212 + shade + pore)));
      raw[idx + 1] = Math.max(0, Math.min(255, Math.round(168 + shade * 0.85 + pore * 0.9)));
      raw[idx + 2] = Math.max(0, Math.min(255, Math.round(138 + shade * 0.75 + pore * 0.8)));
      raw[idx + 3] = 255;
    }
  }
  return jpeg.encode({ data: raw, width, height }, 95).data;
}

describe('Express Screening REST API', () => {
  let server: http.Server;
  let baseUrl = '';

  beforeAll(async () => {
    const app = createApp({ staticDir: false });
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
  });

  it('GET /api/health returns service metadata and IEEE 2026 DOI', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    const json = HealthResponseSchema.parse(await res.json());
    expect(json.status).toBe('ok');
    expect(json.conditionCount).toBe(7);
    expect(json.ieeeReference).toBe('10.1109/ICCMC69250.2026.11625204');
  });

  it('GET /api/conditions returns 7 conditions, 5 IEEE gaps, and medical disclaimer', async () => {
    const res = await fetch(`${baseUrl}/api/conditions`);
    expect(res.status).toBe(200);
    const json = ConditionsResponseSchema.parse(await res.json());
    expect(json.conditions.map((c) => c.id)).toEqual([...CONDITION_IDS]);
    expect(json.ieeeComparison.gapsAddressed).toHaveLength(5);
    expect(json.disclaimer).toBe(MEDICAL_DISCLAIMER);
  });

  it('GET /api/samples returns 8 deterministic clinical samples with PNG data URLs', async () => {
    const res = await fetch(`${baseUrl}/api/samples`);
    expect(res.status).toBe(200);
    const json = SamplesResponseSchema.parse(await res.json());
    expect(json.samples).toHaveLength(8);
    expect(json.samples.map((s) => s.id)).toEqual(
      expect.arrayContaining([
        'eczema',
        'psoriasis',
        'acne',
        'tinea',
        'urticaria_contact',
        'pigmented_lesion',
        'healthy',
        'low_quality_blurry_dark',
      ]),
    );
  });

  it('POST /api/screen (JSON) accurately classifies all 7 clear clinical samples and raw base64', async () => {
    const samplesRes = await fetch(`${baseUrl}/api/samples`);
    const { samples } = SamplesResponseSchema.parse(await samplesRes.json());
    const clearSamples = samples.filter((s) => s.qualityExpectation === 'clear');
    expect(clearSamples).toHaveLength(7);

    for (const sample of clearSamples) {
      const res = await fetch(`${baseUrl}/api/screen`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: sample.dataUrl,
          symptoms: sample.suggestedSymptoms,
        }),
      });
      expect(res.status).toBe(200);
      const parsed = ScreeningResultSchema.parse(await res.json());
      expect(parsed.condition).toBe(sample.expectedCondition);
      expect(parsed.quality.passed).toBe(true);
      expect(parsed.uncertainty.isUncertain).toBe(false);
      expect(parsed.processedDimensions).toEqual({ width: 224, height: 224 });
      expect(parsed.disclaimer).toBe(MEDICAL_DISCLAIMER);
      expect(parsed.ieeeComparison.gapsAddressed).toHaveLength(5);

      const probSum = parsed.probabilities.reduce((sum, p) => sum + p.probability, 0);
      expect(probSum).toBeCloseTo(1, 3);
    }

    // Raw base64 without data: prefix
    const eczemaSample = clearSamples.find((s) => s.id === 'eczema');
    expect(eczemaSample).toBeDefined();
    const rawBase64 = eczemaSample!.dataUrl.replace(/^data:image\/png;base64,/, '');
    const rawRes = await fetch(`${baseUrl}/api/screen`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: rawBase64,
        symptoms: eczemaSample!.suggestedSymptoms,
      }),
    });
    expect(rawRes.status).toBe(200);
    const rawParsed = ScreeningResultSchema.parse(await rawRes.json());
    expect(rawParsed.condition).toBe('eczema');
  });

  it('POST /api/screen (multipart) handles PNG and JPEG uploads with JSON or flat symptom fields', async () => {
    const psoriasisPng = getClinicalSampleBuffer('psoriasis');
    expect(psoriasisPng).toBeDefined();

    const samplesRes = await fetch(`${baseUrl}/api/samples`);
    const { samples } = SamplesResponseSchema.parse(await samplesRes.json());
    const psoriasisSample = samples.find((s) => s.id === 'psoriasis')!;

    const pngForm = new FormData();
    pngForm.append('image', new Blob([new Uint8Array(psoriasisPng!)], { type: 'image/png' }), 'psoriasis.png');
    pngForm.append('symptoms', JSON.stringify(psoriasisSample.suggestedSymptoms));

    const pngRes = await fetch(`${baseUrl}/api/screen`, {
      method: 'POST',
      body: pngForm,
    });
    expect(pngRes.status).toBe(200);
    const pngParsed = ScreeningResultSchema.parse(await pngRes.json());
    expect(pngParsed.condition).toBe('psoriasis');

    // Healthy JPEG with flat symptom form fields
    const healthyJpeg = createHealthySkinJpegBuffer();
    const jpgForm = new FormData();
    jpgForm.append('image', new Blob([new Uint8Array(healthyJpeg)], { type: 'image/jpeg' }), 'healthy.jpg');
    jpgForm.append('itching', '0');
    jpgForm.append('redness', '0');
    jpgForm.append('pain', '0');
    jpgForm.append('swelling', '0');
    jpgForm.append('duration', 'acute_days');

    const jpgRes = await fetch(`${baseUrl}/api/screen`, {
      method: 'POST',
      body: jpgForm,
    });
    expect(jpgRes.status).toBe(200);
    const jpgParsed = ScreeningResultSchema.parse(await jpgRes.json());
    expect(jpgParsed.condition).toBe('healthy');
    expect(jpgParsed.quality.passed).toBe(true);
  });

  it('POST /api/screen flags low-quality blurry/dark images as uncertain in JSON and multipart modes', async () => {
    const samplesRes = await fetch(`${baseUrl}/api/samples`);
    const { samples } = SamplesResponseSchema.parse(await samplesRes.json());
    const blurrySample = samples.find((s) => s.id === 'low_quality_blurry_dark')!;
    const blurryBuf = getClinicalSampleBuffer('low_quality_blurry_dark')!;

    const jsonRes = await fetch(`${baseUrl}/api/screen`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: blurrySample.dataUrl,
        symptoms: blurrySample.suggestedSymptoms,
      }),
    });
    expect(jsonRes.status).toBe(200);
    const jsonParsed = ScreeningResultSchema.parse(await jsonRes.json());
    expect(jsonParsed.quality.passed).toBe(false);
    expect(jsonParsed.uncertainty.isUncertain).toBe(true);
    expect(jsonParsed.quality.warnings.length).toBeGreaterThanOrEqual(2);
    expect(jsonParsed.uncertainty.calibratedConfidence).toBeLessThan(0.5);

    const form = new FormData();
    form.append('image', new Blob([new Uint8Array(blurryBuf)], { type: 'image/png' }), 'blurry.png');
    form.append('symptoms', JSON.stringify(blurrySample.suggestedSymptoms));
    const multiRes = await fetch(`${baseUrl}/api/screen`, {
      method: 'POST',
      body: form,
    });
    expect(multiRes.status).toBe(200);
    const multiParsed = ScreeningResultSchema.parse(await multiRes.json());
    expect(multiParsed.quality.passed).toBe(false);
    expect(multiParsed.uncertainty.isUncertain).toBe(true);
  });

  it('returns 400, 413, 415, and 404 for invalid requests and error paths', async () => {
    // 400: out-of-range symptom
    const outOfRangeRes = await fetch(`${baseUrl}/api/screen`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: createSolidPng(64, 64, [200, 160, 140]).toString('base64'),
        symptoms: { itching: 11, redness: 2, pain: 0, swelling: 0, duration: 'weeks' },
      }),
    });
    expect(outOfRangeRes.status).toBe(400);
    ApiErrorResponseSchema.parse(await outOfRangeRes.json());

    // 400: invalid duration
    const badDurationRes = await fetch(`${baseUrl}/api/screen`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: createSolidPng(64, 64, [200, 160, 140]).toString('base64'),
        symptoms: { itching: 2, redness: 2, pain: 0, swelling: 0, duration: 'decades' },
      }),
    });
    expect(badDurationRes.status).toBe(400);

    // 400: missing symptoms
    const missingSymptomsRes = await fetch(`${baseUrl}/api/screen`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: createSolidPng(64, 64, [200, 160, 140]).toString('base64'),
      }),
    });
    expect(missingSymptomsRes.status).toBe(400);

    // 400: malformed JSON body
    const malformedJsonRes = await fetch(`${baseUrl}/api/screen`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not-valid-json',
    });
    expect(malformedJsonRes.status).toBe(400);

    // 400: invalid base64
    const badBase64Res = await fetch(`${baseUrl}/api/screen`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: '!!!not_base64!!!',
        symptoms: { itching: 1, redness: 1, pain: 0, swelling: 0, duration: 'acute_days' },
      }),
    });
    expect(badBase64Res.status).toBe(400);

    // 400: tiny 8x8 PNG
    const tinyPngRes = await fetch(`${baseUrl}/api/screen`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: createSolidPng(8, 8, [200, 160, 140]).toString('base64'),
        symptoms: { itching: 1, redness: 1, pain: 0, swelling: 0, duration: 'acute_days' },
      }),
    });
    expect(tinyPngRes.status).toBe(400);

    // 400: multipart missing file & invalid symptoms JSON & corrupt PNG
    const missingFileForm = new FormData();
    missingFileForm.append('itching', '3');
    const missingFileRes = await fetch(`${baseUrl}/api/screen`, { method: 'POST', body: missingFileForm });
    expect(missingFileRes.status).toBe(400);

    const validPng = createSolidPng(64, 64, [200, 160, 140]);
    const badMultiJsonForm = new FormData();
    badMultiJsonForm.append('image', new Blob([new Uint8Array(validPng)], { type: 'image/png' }), 'a.png');
    badMultiJsonForm.append('symptoms', '{bad');
    const badMultiJsonRes = await fetch(`${baseUrl}/api/screen`, { method: 'POST', body: badMultiJsonForm });
    expect(badMultiJsonRes.status).toBe(400);

    const corruptForm = new FormData();
    corruptForm.append(
      'image',
      new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01])], { type: 'image/png' }),
      'corrupt.png',
    );
    corruptForm.append('itching', '2');
    corruptForm.append('redness', '2');
    corruptForm.append('pain', '0');
    corruptForm.append('swelling', '0');
    corruptForm.append('duration', 'acute_days');
    const corruptRes = await fetch(`${baseUrl}/api/screen`, { method: 'POST', body: corruptForm });
    expect(corruptRes.status).toBe(400);

    // 415: text/plain file upload
    const textFileForm = new FormData();
    textFileForm.append('image', new Blob(['hello world'], { type: 'text/plain' }), 'note.txt');
    textFileForm.append('itching', '1');
    textFileForm.append('redness', '1');
    textFileForm.append('pain', '0');
    textFileForm.append('swelling', '0');
    textFileForm.append('duration', 'acute_days');
    const textFileRes = await fetch(`${baseUrl}/api/screen`, { method: 'POST', body: textFileForm });
    expect(textFileRes.status).toBe(415);

    // 415: spoofed WebP bytes with image/png mime
    const webpMagic = Buffer.from([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
    ]);
    const spoofForm = new FormData();
    spoofForm.append('image', new Blob([new Uint8Array(webpMagic)], { type: 'image/png' }), 'spoof.png');
    spoofForm.append('itching', '1');
    spoofForm.append('redness', '1');
    spoofForm.append('pain', '0');
    spoofForm.append('swelling', '0');
    spoofForm.append('duration', 'acute_days');
    const spoofRes = await fetch(`${baseUrl}/api/screen`, { method: 'POST', body: spoofForm });
    expect(spoofRes.status).toBe(415);

    // 415: data:image/webp data URL & text/plain POST content-type
    const webpJsonRes = await fetch(`${baseUrl}/api/screen`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: `data:image/webp;base64,${webpMagic.toString('base64')}`,
        symptoms: { itching: 1, redness: 1, pain: 0, swelling: 0, duration: 'acute_days' },
      }),
    });
    expect(webpJsonRes.status).toBe(415);

    const textBodyRes = await fetch(`${baseUrl}/api/screen`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: 'plain text',
    });
    expect(textBodyRes.status).toBe(415);

    // 413: oversized multipart (>10 MB) and JSON (>10 MB decoded)
    const oversizedBuf = Buffer.alloc(MAX_IMAGE_BYTES + 1024, 0x41);
    const bigForm = new FormData();
    bigForm.append('image', new Blob([new Uint8Array(oversizedBuf)], { type: 'image/png' }), 'big.png');
    bigForm.append('itching', '1');
    bigForm.append('redness', '1');
    bigForm.append('pain', '0');
    bigForm.append('swelling', '0');
    bigForm.append('duration', 'acute_days');
    const bigMultiRes = await fetch(`${baseUrl}/api/screen`, { method: 'POST', body: bigForm });
    expect(bigMultiRes.status).toBe(413);

    const bigJsonRes = await fetch(`${baseUrl}/api/screen`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: oversizedBuf.toString('base64'),
        symptoms: { itching: 1, redness: 1, pain: 0, swelling: 0, duration: 'acute_days' },
      }),
    });
    expect(bigJsonRes.status).toBe(413);

    // 404: unknown API route
    const notFoundRes = await fetch(`${baseUrl}/api/unknown-endpoint`);
    expect(notFoundRes.status).toBe(404);
    const notFoundJson = ApiErrorResponseSchema.parse(await notFoundRes.json());
    expect(notFoundJson.code).toBe('API_NOT_FOUND');
  });
});

describe('Production Static Asset Serving', () => {
  it('serves SPA routes while preserving /api/* JSON endpoints and 404 handling', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skincare-static-'));
    let server: http.Server | undefined;

    try {
      fs.writeFileSync(
        path.join(tmpDir, 'index.html'),
        '<!doctype html><html><body>SkinCareProd</body></html>',
        'utf8',
      );
      const app = createApp({ staticDir: tmpDir });
      await new Promise<void>((resolve) => {
        server = app.listen(0, '127.0.0.1', () => resolve());
      });
      const addr = server!.address() as AddressInfo;
      const url = `http://127.0.0.1:${addr.port}`;

      const rootRes = await fetch(`${url}/`);
      expect(rootRes.status).toBe(200);
      expect(rootRes.headers.get('content-type')).toContain('text/html');
      expect(await rootRes.text()).toContain('SkinCareProd');

      const spaRes = await fetch(`${url}/results`);
      expect(spaRes.status).toBe(200);
      expect(await spaRes.text()).toContain('SkinCareProd');

      const healthRes = await fetch(`${url}/api/health`);
      expect(healthRes.status).toBe(200);
      HealthResponseSchema.parse(await healthRes.json());

      const api404Res = await fetch(`${url}/api/unknown`);
      expect(api404Res.status).toBe(404);
      ApiErrorResponseSchema.parse(await api404Res.json());
    } finally {
      if (server) {
        await new Promise<void>((resolve, reject) => {
          server!.close((err) => (err ? reject(err) : resolve()));
        });
      }
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
