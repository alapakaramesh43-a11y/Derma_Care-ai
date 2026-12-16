import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';
import {
  MEDICAL_DISCLAIMER,
  ScreeningRequestSchema,
  SymptomInputSchema,
} from '../shared/schemas';
import type {
  ApiErrorResponse,
  ConditionsResponse,
  HealthResponse,
  SamplesResponse,
} from '../shared/types';
import { ImageDecodeError } from './engine/imageDecoder';
import { CONDITION_CATALOG, IEEE_2026_COMPARISON } from './engine/recommendations';
import { runScreeningPipeline } from './engine/screenPipeline';
import { CLINICAL_SAMPLES } from './fixtures/clinicalSamples';

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export interface CreateAppOptions {
  staticDir?: string | false;
}

const SERVICE_NAME = 'skincare-ai-screening';
const SERVICE_VERSION = '1.0.0';
const MODEL_NAME = 'Hybrid-CNN-ViT-Multimodal-v1';
const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg']);
const STRICT_BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;
const DATA_URL_BASE64_RE = /^data:([^;,]+);base64,(.*)$/is;

function sendError(
  res: Response,
  status: number,
  error: string,
  code: string,
  message: string,
  details?: unknown,
): void {
  const payload: ApiErrorResponse =
    details !== undefined
      ? { error, code, message, details }
      : { error, code, message };
  res.status(status).json(payload);
}

function parseNumericFormField(value: unknown): unknown {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? Number(trimmed) : undefined;
  }
  return value;
}

function resolveStaticDir(staticDirOption?: string | false): string | null {
  if (staticDirOption === false) {
    return null;
  }

  if (typeof staticDirOption === 'string') {
    const resolvedCustom = path.resolve(staticDirOption);
    return fs.existsSync(path.join(resolvedCustom, 'index.html')) ? resolvedCustom : null;
  }

  const projectRoot = fileURLToPath(new URL('..', import.meta.url));
  const candidates = [
    path.join(projectRoot, 'dist', 'client'),
    path.join(projectRoot, 'client', 'dist'),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, 'index.html'))) {
      return candidate;
    }
  }

  return null;
}

function handlePipelineError(res: Response, next: NextFunction, err: unknown): void {
  if (err instanceof ImageDecodeError) {
    if (err.code === 'UNSUPPORTED_FORMAT') {
      sendError(res, 415, 'Unsupported Media Type', 'UNSUPPORTED_MEDIA_TYPE', err.message);
      return;
    }
    sendError(res, 400, 'Bad Request', 'INVALID_IMAGE', err.message);
    return;
  }

  if (err instanceof ZodError) {
    sendError(
      res,
      400,
      'Bad Request',
      'VALIDATION_ERROR',
      'Invalid screening input parameters.',
      err.flatten(),
    );
    return;
  }

  next(err);
}

export function createApp(options: CreateAppOptions = {}): express.Express {
  const app = express();

  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  const allowedOriginsEnv = (process.env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const vercelOrigins = new Set(
    [
      process.env.VERCEL_URL,
      process.env.VERCEL_BRANCH_URL,
      process.env.VERCEL_PROJECT_PRODUCTION_URL,
    ]
      .filter((host): host is string => Boolean(host && host.trim()))
      .map((host) => `https://${host.trim()}`),
  );

  app.use(
    cors((req, callback) => {
      const origin = req.headers.origin;
      if (!origin) {
        callback(null, { origin: true });
        return;
      }
      if (allowedOriginsEnv.includes(origin) || vercelOrigins.has(origin)) {
        callback(null, { origin: true });
        return;
      }
      const forwardedHost = req.headers['x-forwarded-host'];
      const rawHost = Array.isArray(forwardedHost)
        ? forwardedHost[0]
        : (forwardedHost ?? req.headers.host);
      if (
        typeof rawHost === 'string' &&
        rawHost.trim().length > 0 &&
        (origin === `https://${rawHost.trim()}` || origin === `http://${rawHost.trim()}`)
      ) {
        callback(null, { origin: true });
        return;
      }
      if (allowedOriginsEnv.length > 0) {
        callback(null, { origin: false });
        return;
      }
      const isLocalOrigin = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
      callback(null, { origin: isLocalOrigin });
    }),
  );
  app.use(express.json({ limit: '15mb' }));

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_IMAGE_BYTES,
      files: 1,
    },
  });

  const uploadFields = upload.fields([
    { name: 'image', maxCount: 1 },
    { name: 'file', maxCount: 1 },
  ]);

  const runMultipartUpload = (req: Request, res: Response): Promise<void> =>
    new Promise((resolve, reject) => {
      uploadFields(req, res, (err: unknown) => {
        if (err) {
          reject(err);
          return;
        }
        resolve();
      });
    });

  app.get('/api/health', (_req, res) => {
    const body: HealthResponse = {
      status: 'ok',
      service: SERVICE_NAME,
      version: SERVICE_VERSION,
      model: MODEL_NAME,
      ieeeReference: IEEE_2026_COMPARISON.doi,
      conditionCount: CONDITION_CATALOG.length,
      timestamp: new Date().toISOString(),
    };
    res.status(200).json(body);
  });

  app.get('/api/conditions', (_req, res) => {
    const body: ConditionsResponse = {
      conditions: CONDITION_CATALOG,
      ieeeComparison: IEEE_2026_COMPARISON,
      disclaimer: MEDICAL_DISCLAIMER,
    };
    res.status(200).json(body);
  });

  app.get('/api/samples', (_req, res) => {
    const body: SamplesResponse = {
      samples: [...CLINICAL_SAMPLES],
    };
    res.status(200).json(body);
  });

  app.post('/api/screen', async (req, res, next) => {
    if (req.is('multipart/form-data')) {
      try {
        await runMultipartUpload(req, res);
      } catch (err) {
        next(err);
        return;
      }

      const files = req.files as Record<string, Express.Multer.File[]> | undefined;
      const file = files?.image?.[0] ?? files?.file?.[0];
      if (!file) {
        sendError(
          res,
          400,
          'Bad Request',
          'MISSING_IMAGE',
          'Multipart request must include an image file under field "image" or "file".',
        );
        return;
      }

      const mime = file.mimetype?.trim().toLowerCase() ?? '';
      if (mime !== '' && mime !== 'application/octet-stream' && !ALLOWED_IMAGE_MIMES.has(mime)) {
        sendError(
          res,
          415,
          'Unsupported Media Type',
          'UNSUPPORTED_MEDIA_TYPE',
          `Unsupported image MIME type "${file.mimetype}". Only PNG and JPEG images are accepted.`,
        );
        return;
      }

      const body = req.body as Record<string, unknown> | undefined;
      let rawSymptoms: unknown;

      if (body?.symptoms !== undefined) {
        if (typeof body.symptoms === 'string') {
          const trimmed = body.symptoms.trim();
          if (trimmed.length === 0) {
            sendError(
              res,
              400,
              'Bad Request',
              'INVALID_SYMPTOMS_JSON',
              'The "symptoms" field must be non-empty JSON.',
            );
            return;
          }
          try {
            rawSymptoms = JSON.parse(trimmed);
          } catch {
            sendError(
              res,
              400,
              'Bad Request',
              'INVALID_SYMPTOMS_JSON',
              'The "symptoms" field contains invalid JSON.',
            );
            return;
          }
        } else {
          rawSymptoms = body.symptoms;
        }
      } else {
        rawSymptoms = {
          itching: parseNumericFormField(body?.itching),
          redness: parseNumericFormField(body?.redness),
          pain: parseNumericFormField(body?.pain),
          swelling: parseNumericFormField(body?.swelling),
          duration: body?.duration,
        };
      }

      const parsedSymptoms = SymptomInputSchema.safeParse(rawSymptoms);
      if (!parsedSymptoms.success) {
        sendError(
          res,
          400,
          'Bad Request',
          'VALIDATION_ERROR',
          'Invalid symptom input values.',
          parsedSymptoms.error.flatten(),
        );
        return;
      }

      try {
        const result = runScreeningPipeline(file.buffer, parsedSymptoms.data);
        res.status(200).json(result);
      } catch (err) {
        handlePipelineError(res, next, err);
      }
      return;
    }

    if (req.is('application/json')) {
      const parsedRequest = ScreeningRequestSchema.safeParse(req.body);
      if (!parsedRequest.success) {
        sendError(
          res,
          400,
          'Bad Request',
          'VALIDATION_ERROR',
          'Invalid JSON screening request payload.',
          parsedRequest.error.flatten(),
        );
        return;
      }

      let base64Payload = parsedRequest.data.imageBase64;
      if (/^data:/i.test(base64Payload)) {
        const dataUrlMatch = DATA_URL_BASE64_RE.exec(base64Payload);
        if (!dataUrlMatch) {
          sendError(
            res,
            400,
            'Bad Request',
            'INVALID_BASE64',
            'Malformed data URL; expected data:image/png;base64,... or data:image/jpeg;base64,...',
          );
          return;
        }
        const declaredMime = dataUrlMatch[1].trim().toLowerCase();
        if (!ALLOWED_IMAGE_MIMES.has(declaredMime)) {
          sendError(
            res,
            415,
            'Unsupported Media Type',
            'UNSUPPORTED_MEDIA_TYPE',
            `Unsupported data URL MIME type "${declaredMime}". Only PNG and JPEG images are accepted.`,
          );
          return;
        }
        base64Payload = dataUrlMatch[2];
      }

      const sanitizedBase64 = base64Payload.replace(/\s+/g, '');
      if (
        sanitizedBase64.length === 0 ||
        sanitizedBase64.length % 4 !== 0 ||
        !STRICT_BASE64_RE.test(sanitizedBase64)
      ) {
        sendError(
          res,
          400,
          'Bad Request',
          'INVALID_BASE64',
          'Image payload must be valid non-empty base64-encoded PNG or JPEG data.',
        );
        return;
      }

      const imageBuffer = Buffer.from(sanitizedBase64, 'base64');
      if (imageBuffer.length === 0) {
        sendError(
          res,
          400,
          'Bad Request',
          'EMPTY_IMAGE',
          'Decoded image buffer is empty.',
        );
        return;
      }

      if (imageBuffer.length > MAX_IMAGE_BYTES) {
        sendError(
          res,
          413,
          'Payload Too Large',
          'PAYLOAD_TOO_LARGE',
          `Decoded image exceeds maximum allowed size of ${MAX_IMAGE_BYTES} bytes.`,
        );
        return;
      }

      try {
        const result = runScreeningPipeline(imageBuffer, parsedRequest.data.symptoms);
        res.status(200).json(result);
      } catch (err) {
        handlePipelineError(res, next, err);
      }
      return;
    }

    sendError(
      res,
      415,
      'Unsupported Media Type',
      'UNSUPPORTED_MEDIA_TYPE',
      'Content-Type must be multipart/form-data or application/json.',
    );
  });

  app.use('/api', (_req, res) => {
    sendError(
      res,
      404,
      'Not Found',
      'API_NOT_FOUND',
      'The requested API route was not found.',
    );
  });

  const resolvedStaticDir = resolveStaticDir(options.staticDir);
  if (
    resolvedStaticDir &&
    (process.env.NODE_ENV === 'production' || typeof options.staticDir === 'string')
  ) {
    app.use(express.static(resolvedStaticDir));
    app.get('*', (req, res, next) => {
      if (req.path === '/api' || req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(resolvedStaticDir, 'index.html'));
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        sendError(
          res,
          413,
          'Payload Too Large',
          'PAYLOAD_TOO_LARGE',
          `Uploaded image exceeds maximum allowed size of ${MAX_IMAGE_BYTES} bytes.`,
        );
        return;
      }
      sendError(
        res,
        400,
        'Bad Request',
        'UPLOAD_ERROR',
        err.message || 'Invalid multipart upload request.',
      );
      return;
    }

    if (err instanceof SyntaxError && 'body' in err) {
      sendError(
        res,
        400,
        'Bad Request',
        'INVALID_JSON',
        'Request body contains malformed JSON.',
      );
      return;
    }

    if (
      typeof err === 'object' &&
      err !== null &&
      (('type' in err && (err as { type?: unknown }).type === 'entity.too.large') ||
        ('status' in err && (err as { status?: unknown }).status === 413) ||
        ('statusCode' in err && (err as { statusCode?: unknown }).statusCode === 413))
    ) {
      sendError(
        res,
        413,
        'Payload Too Large',
        'PAYLOAD_TOO_LARGE',
        'Request body exceeds the maximum allowed size.',
      );
      return;
    }

    sendError(
      res,
      500,
      'Internal Server Error',
      'INTERNAL_ERROR',
      'An unexpected server error occurred while processing the request.',
    );
  });

  return app;
}
