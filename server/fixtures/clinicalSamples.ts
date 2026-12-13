import { PNG } from 'pngjs';
import { ClinicalSampleSchema } from '../../shared/schemas';
import type {
  ClinicalSample,
  ConditionId,
  SampleQualityExpectation,
  SymptomInput,
} from '../../shared/types';

const SAMPLE_WIDTH = 224;
const SAMPLE_HEIGHT = 224;

type PixelRgb = readonly [number, number, number];
type PixelGenerator = (x: number, y: number) => PixelRgb;

interface SampleBlueprint {
  id: string;
  title: string;
  description: string;
  expectedCondition: ConditionId | null;
  qualityExpectation: SampleQualityExpectation;
  suggestedSymptoms: SymptomInput;
  pixelAt: PixelGenerator;
}

function clampByte(value: number): number {
  return value < 0 ? 0 : value > 255 ? 255 : Math.round(value);
}

function hashTexture(x: number, y: number): number {
  const n = ((x * 73 + y * 139) ^ (x * 19 - y * 41)) & 15;
  return n - 7;
}

function naturalSkinPixel(x: number, y: number): PixelRgb {
  const shade = Math.sin(x / 36) * 14 + Math.cos(y / 34) * 13;
  const micro = hashTexture(x, y) * 1.1;
  return [
    clampByte(212 + shade + micro),
    clampByte(168 + shade * 0.85 + micro * 0.9),
    clampByte(138 + shade * 0.75 + micro * 0.8),
  ];
}

function encodePng224(pixelAt: PixelGenerator): Buffer {
  const png = new PNG({ width: SAMPLE_WIDTH, height: SAMPLE_HEIGHT });
  for (let y = 0; y < SAMPLE_HEIGHT; y++) {
    for (let x = 0; x < SAMPLE_WIDTH; x++) {
      const idx = (y * SAMPLE_WIDTH + x) * 4;
      const [r, g, b] = pixelAt(x, y);
      png.data[idx] = r;
      png.data[idx + 1] = g;
      png.data[idx + 2] = b;
      png.data[idx + 3] = 255;
    }
  }
  return PNG.sync.write(png);
}

const ECZEMA_PATCHES = [
  { cx: 74, cy: 76, rx: 32, ry: 26 },
  { cx: 148, cy: 84, rx: 30, ry: 28 },
  { cx: 88, cy: 148, rx: 34, ry: 26 },
  { cx: 152, cy: 148, rx: 28, ry: 24 },
] as const;

const ACNE_PAPULES = [
  { cx: 64, cy: 68, pustule: true },
  { cx: 102, cy: 62, pustule: false },
  { cx: 146, cy: 70, pustule: true },
  { cx: 76, cy: 104, pustule: false },
  { cx: 114, cy: 96, pustule: true },
  { cx: 156, cy: 108, pustule: false },
  { cx: 68, cy: 144, pustule: true },
  { cx: 108, cy: 136, pustule: false },
  { cx: 144, cy: 148, pustule: true },
  { cx: 124, cy: 168, pustule: false },
  { cx: 88, cy: 168, pustule: true },
  { cx: 132, cy: 118, pustule: false },
] as const;

const SAMPLE_BLUEPRINTS: readonly SampleBlueprint[] = [
  {
    id: 'eczema',
    title: 'Eczema (Atopic Patchy Flare)',
    description:
      'Multi-patch feathered erythematous plaques with dry micro-roughness, scattered flakes, and chronic pruritus.',
    expectedCondition: 'eczema',
    qualityExpectation: 'clear',
    suggestedSymptoms: {
      itching: 9,
      redness: 6,
      pain: 1,
      swelling: 2,
      duration: 'chronic_months',
    },
    pixelAt: (x, y) => {
      const [baseR, baseG, baseB] = naturalSkinPixel(x, y);
      let maxWeight = 0;
      for (const patch of ECZEMA_PATCHES) {
        const dist = Math.hypot((x - patch.cx) / patch.rx, (y - patch.cy) / patch.ry);
        const weight = Math.max(0, Math.min(1, (1.25 - dist) / 0.55));
        if (weight > maxWeight) {
          maxWeight = weight;
        }
      }

      if (maxWeight > 0.02) {
        const rough = hashTexture(x, y) * 3.8;
        const isDryFlake = (x * 11 + y * 23) % 23 < 3;
        const targetR = isDryFlake ? 228 + rough * 0.4 : 206 + rough;
        const targetG = isDryFlake ? 216 + rough * 0.4 : 112 + rough * 0.85;
        const targetB = isDryFlake ? 208 + rough * 0.4 : 104 + rough * 0.75;
        return [
          clampByte(baseR * (1 - maxWeight) + targetR * maxWeight),
          clampByte(baseG * (1 - maxWeight) + targetG * maxWeight),
          clampByte(baseB * (1 - maxWeight) + targetB * maxWeight),
        ];
      }

      return [baseR, baseG, baseB];
    },
  },
  {
    id: 'psoriasis',
    title: 'Psoriasis (Well-Demarcated Scaled Plaque)',
    description:
      'Sharply demarcated central erythematous plaque topped with bright silvery-white keratotic scales.',
    expectedCondition: 'psoriasis',
    qualityExpectation: 'clear',
    suggestedSymptoms: {
      itching: 5,
      redness: 7,
      pain: 1,
      swelling: 2,
      duration: 'chronic_months',
    },
    pixelAt: (x, y) => {
      const dx = x - 112;
      const dy = y - 112;
      const normDist = (dx * dx) / (46 * 46) + (dy * dy) / (38 * 38);
      if (normDist <= 1) {
        const micro = hashTexture(x, y);
        const isScaleFleck =
          (x * 13 + y * 29) % 19 < 4 || Math.sin(x * 0.52) * Math.cos(y * 0.48) > 0.56;
        if (isScaleFleck) {
          return [
            clampByte(236 + micro * 0.5),
            clampByte(233 + micro * 0.5),
            clampByte(231 + micro * 0.5),
          ];
        }
        return [
          clampByte(214 + micro * 0.8),
          clampByte(76 + micro * 0.8),
          clampByte(74 + micro * 0.7),
        ];
      }
      return naturalSkinPixel(x, y);
    },
  },
  {
    id: 'acne',
    title: 'Acne Vulgaris (Papules & Pustules)',
    description:
      'Discrete multi-focal erythematous papules and pale central pustules with localized tenderness.',
    expectedCondition: 'acne',
    qualityExpectation: 'clear',
    suggestedSymptoms: {
      itching: 1,
      redness: 7,
      pain: 6,
      swelling: 5,
      duration: 'weeks',
    },
    pixelAt: (x, y) => {
      const micro = hashTexture(x, y);
      for (const papule of ACNE_PAPULES) {
        const dist = Math.hypot(x - papule.cx, y - papule.cy);
        if (dist <= 4.4) {
          if (papule.pustule && dist <= 1.7) {
            return [
              clampByte(218 + micro * 0.4),
              clampByte(148 + micro * 0.4),
              clampByte(128 + micro * 0.4),
            ];
          }
          return [
            clampByte(218 + micro * 0.6),
            clampByte(72 + micro * 0.5),
            clampByte(70 + micro * 0.5),
          ];
        }
      }
      return naturalSkinPixel(x, y);
    },
  },
  {
    id: 'tinea',
    title: 'Tinea (Annular Ring-Shaped Lesion)',
    description:
      'Active erythematous annular rim with relatively clearer central skin and sub-acute itching.',
    expectedCondition: 'tinea',
    qualityExpectation: 'clear',
    suggestedSymptoms: {
      itching: 8,
      redness: 6,
      pain: 1,
      swelling: 1,
      duration: 'weeks',
    },
    pixelAt: (x, y) => {
      const dist = Math.hypot(x - 112, y - 112);
      const micro = hashTexture(x, y);
      if (dist >= 28 && dist <= 46) {
        return [
          clampByte(216 + micro * 0.9),
          clampByte(82 + micro * 0.8),
          clampByte(78 + micro * 0.7),
        ];
      }
      if (dist < 28) {
        return [
          clampByte(208 + micro * 0.7),
          clampByte(158 + micro * 0.7),
          clampByte(130 + micro * 0.6),
        ];
      }
      return naturalSkinPixel(x, y);
    },
  },
  {
    id: 'urticaria_contact',
    title: 'Urticaria / Acute Contact Dermatitis',
    description:
      'Broad uniform diffuse erythematous flush without scaling, paired with acute swelling and intense itching.',
    expectedCondition: 'urticaria_contact',
    qualityExpectation: 'clear',
    suggestedSymptoms: {
      itching: 9,
      redness: 8,
      pain: 2,
      swelling: 7,
      duration: 'acute_days',
    },
    pixelAt: (x, y) => {
      const shade = Math.sin(x / 36) * 18 + Math.cos(y / 34) * 18;
      const micro = hashTexture(x, y) * 1.1;
      return [
        clampByte(218 + shade + micro),
        clampByte(116 + shade * 0.78 + micro * 0.8),
        clampByte(112 + shade * 0.75 + micro * 0.8),
      ];
    },
  },
  {
    id: 'pigmented_lesion',
    title: 'Pigmented Lesion (ABCDE Evaluation)',
    description:
      'Asymmetric, irregular-border multi-tonal brown/tan pigmented lesion triggering ABCDE prompt triage.',
    expectedCondition: 'pigmented_lesion',
    qualityExpectation: 'clear',
    suggestedSymptoms: {
      itching: 0,
      redness: 0,
      pain: 0,
      swelling: 0,
      duration: 'chronic_months',
    },
    pixelAt: (x, y) => {
      const dx = x - 106;
      const dy = y - 116;
      const dist = Math.hypot(dx, dy);
      const theta = Math.atan2(dy, dx);
      const radiusLimit =
        36 +
        14 * Math.cos(theta) +
        10 * Math.sin(2 * theta) +
        8 * Math.cos(5 * theta) +
        5 * Math.sin(7 * theta);

      if (dist < radiusLimit) {
        const micro = hashTexture(x, y);
        if (dx < 2 && dy < 10 && dist < radiusLimit * 0.52) {
          return [
            clampByte(56 + micro),
            clampByte(37 + micro * 0.8),
            clampByte(26 + micro * 0.6),
          ];
        }
        if (dist < radiusLimit * 0.74) {
          return [
            clampByte(106 + micro),
            clampByte(70 + micro * 0.8),
            clampByte(45 + micro * 0.6),
          ];
        }
        return [
          clampByte(154 + micro),
          clampByte(110 + micro * 0.8),
          clampByte(74 + micro * 0.6),
        ];
      }

      return naturalSkinPixel(x, y);
    },
  },
  {
    id: 'healthy',
    title: 'Healthy / Baseline Intact Skin',
    description:
      'Intact balanced skin tone with subtle natural lighting gradient, fine micro-texture, and no active lesions.',
    expectedCondition: 'healthy',
    qualityExpectation: 'clear',
    suggestedSymptoms: {
      itching: 0,
      redness: 0,
      pain: 0,
      swelling: 0,
      duration: 'acute_days',
    },
    pixelAt: (x, y) => naturalSkinPixel(x, y),
  },
  {
    id: 'low_quality_blurry_dark',
    title: 'Low-Quality Sample (Blurry & Underexposed)',
    description:
      'Intentionally dark, out-of-focus, low-contrast capture demonstrating the pre-screening quality gate and uncertainty alert.',
    expectedCondition: null,
    qualityExpectation: 'low_quality',
    suggestedSymptoms: {
      itching: 4,
      redness: 5,
      pain: 1,
      swelling: 1,
      duration: 'weeks',
    },
    pixelAt: (x, y) => {
      const dx = x - 112;
      const dy = y - 112;
      const blend = Math.exp(-(dx * dx + dy * dy) / (2 * 44 * 44));
      return [
        clampByte(24 + 14 * blend),
        clampByte(17 + 9 * blend),
        clampByte(14 + 7 * blend),
      ];
    },
  },
];

interface SampleEntry {
  sample: ClinicalSample;
  buffer: Buffer;
}

const sampleEntries: readonly SampleEntry[] = SAMPLE_BLUEPRINTS.map((blueprint) => {
  const buffer = encodePng224(blueprint.pixelAt);
  const sample = ClinicalSampleSchema.parse({
    id: blueprint.id,
    title: blueprint.title,
    description: blueprint.description,
    expectedCondition: blueprint.expectedCondition,
    qualityExpectation: blueprint.qualityExpectation,
    suggestedSymptoms: blueprint.suggestedSymptoms,
    mimeType: 'image/png',
    width: SAMPLE_WIDTH,
    height: SAMPLE_HEIGHT,
    dataUrl: `data:image/png;base64,${buffer.toString('base64')}`,
  });

  return { sample, buffer };
});

const sampleById = new Map<string, SampleEntry>(
  sampleEntries.map((entry) => [entry.sample.id, entry]),
);

export const CLINICAL_SAMPLES: readonly ClinicalSample[] = Object.freeze(
  sampleEntries.map((entry) => entry.sample),
);

export function getClinicalSampleById(id: string): ClinicalSample | undefined {
  return sampleById.get(id)?.sample;
}

export function getClinicalSampleBuffer(id: string): Buffer | undefined {
  return sampleById.get(id)?.buffer;
}
