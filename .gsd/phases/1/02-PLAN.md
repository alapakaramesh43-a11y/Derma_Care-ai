---
phase: 1
plan: 02
wave: 2
depends_on: ["01"]
files_modified:
  - server/engine/imageDecoder.ts
  - server/engine/preprocess.ts
  - server/engine/qualityGate.ts
  - server/engine/visualFeatures.ts
  - server/engine/__tests__/visionPipeline.test.ts
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "Uploaded PNG and JPEG image buffers decode purely in JavaScript and resize deterministically to 224x224 RGBA pixels"
    - "Image quality gate computes sharpness, brightness, contrast, and skin coverage, flagging blurry, underexposed, overexposed, or non-skin inputs"
    - "Visual feature extractor computes real pixel-derived dermatological biomarkers, CNN-local edge/texture/lesion-morphology signals, and a normalized 4x4 ViT patch attention grid"
    - "Identical image inputs produce bit-identical biomarkers and attention weights, and distinct lesion morphologies produce measurably distinct feature signatures"
  artifacts:
    - "server/engine/imageDecoder.ts"
    - "server/engine/preprocess.ts"
    - "server/engine/qualityGate.ts"
    - "server/engine/visualFeatures.ts"
    - "server/engine/__tests__/visionPipeline.test.ts"
  key_links:
    - "server/engine/preprocess.ts consumes DecodedImage from imageDecoder.ts and outputs 224x224 PreprocessedImage"
    - "server/engine/qualityGate.ts and visualFeatures.ts consume PreprocessedImage and return shared/types.ts ImageQualityReport and VisualFeatures"
    - "visionPipeline.test.ts generates deterministic synthetic PNG and JPEG pixel buffers and asserts decoder, 224x224 preprocessor, quality gate, and visual feature invariants"
---

# Plan 1.2: Deterministic 224×224 CV Preprocessing, Quality Gate & Hybrid CNN+ViT Feature Extraction

## Objective
Implement the pure-JS skin image computer vision pipeline: PNG/JPEG magic-byte decoding, deterministic `224×224` center-square crop + bilinear RGBA normalization, sharpness/exposure/skin-coverage quality gating, dermatological lesion segmentation & biomarker computation, local CNN-style multi-scale filter responses, and global `4×4` ViT patch self-attention extraction, validated by deterministic Vitest unit tests.

Purpose: Satisfy REQ-02 and the visual branch of REQ-03 with 100% deterministic, honest pixel-level computation instead of random or mocked metrics.
Output: `server/engine/` CV modules (`imageDecoder.ts`, `preprocess.ts`, `qualityGate.ts`, `visualFeatures.ts`) and passing `visionPipeline.test.ts`.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/DECISIONS.md
- shared/types.ts
- server/types/jpeg-js.d.ts

## Tasks

<task type="auto">
  <name>Implement pure-JS PNG/JPEG decoder and deterministic 224×224 bilinear preprocessor</name>
  <files>
    server/engine/imageDecoder.ts
    server/engine/preprocess.ts
  </files>
  <action>
    Build the pure-JS image decoding and standardized 224x224 preprocessing layers.

    Steps:
    1. Create `server/engine/imageDecoder.ts`:
       - Export `ImageDecodeError` extending `Error` (with `code: 'EMPTY_BUFFER' | 'UNSUPPORTED_FORMAT' | 'CORRUPT_IMAGE' | 'INVALID_DIMENSIONS'`).
       - Export `DecodedImage`: `{ width: number; height: number; rgba: Uint8Array; format: 'png' | 'jpeg' }`.
       - Export `decodeImageBuffer(buffer: Buffer): DecodedImage`:
         - Validate `Buffer.isBuffer(buffer)` and `buffer.length >= 12`.
         - Inspect magic bytes: PNG (`0x89 0x50 0x4E 0x47`), JPEG (`0xFF 0xD8 0xFF`). If RIFF+WEBP (`RIFF` at 0..3 and `WEBP` at 8..11), throw `ImageDecodeError` (`UNSUPPORTED_FORMAT`) explaining server decodes PNG/JPEG and client converts WebP via canvas prior to upload. Any other header throws `ImageDecodeError`.
         - Decode PNG with `PNG.sync.read(buffer)` (`import { PNG } from 'pngjs'`).
         - Decode JPEG with `jpeg.decode(buffer, { useTArray: true, formatAsRGBA: true })` (`import jpeg from 'jpeg-js'`).
         - Reject `width < 16 || height < 16 || width > 8192 || height > 8192 || width * height > 25_000_000`.
         - Guarantee returned `rgba` is a `Uint8Array` of exact length `width * height * 4`.
    2. Create `server/engine/preprocess.ts`:
       - Export `TARGET_SIZE = 224`.
       - Export `PreprocessedImage`: `{ width: 224; height: 224; rgba: Uint8Array; luminance: Float32Array; pngBase64: string }`.
       - Export `preprocessTo224(image: DecodedImage): PreprocessedImage`:
         - Compute center-square crop: `cropSize = Math.min(image.width, image.height)`, `offsetX = Math.floor((image.width - cropSize) / 2)`, `offsetY = Math.floor((image.height - cropSize) / 2)`.
         - Resample cropped square to `224 × 224` RGBA using bilinear interpolation (`srcX = offsetX + (x + 0.5) * (cropSize / 224) - 0.5`, clamped to `[0, image.width - 1]`, same for `y`), rounding RGB channels cleanly and forcing alpha `255` (opaque canvas composite over neutral background if input alpha < 255).
         - Compute `luminance = new Float32Array(224 * 224)` via `0.2126 * r + 0.7152 * g + 0.0722 * b`.
         - Encode the `224 × 224` RGBA buffer as `'data:image/png;base64,' + PNG.sync.write(...)` for Phase 3 attention heatmap overlay alignment.

    AVOID: Using `Math.random()` or native dependencies (`sharp`, `canvas`).
    AVOID: Named import `import { decode } from 'jpeg-js'` (use default import `import jpeg from 'jpeg-js'`).
  </action>
  <verify>
    npm run typecheck; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npx tsx -e "import { PNG } from 'pngjs'; import { decodeImageBuffer } from './server/engine/imageDecoder'; import { preprocessTo224 } from './server/engine/preprocess'; const p = new PNG({ width: 320, height: 200 }); p.data.fill(180); const out = preprocessTo224(decodeImageBuffer(PNG.sync.write(p))); if (out.width !== 224) throw new Error('Width'); if (out.height !== 224) throw new Error('Height'); if (out.rgba.length !== 224 * 224 * 4) throw new Error('Rgba'); if (out.luminance.length !== 224 * 224) throw new Error('Lum'); console.log('Preprocessed OK:', out.width, out.height, out.pngBase64.startsWith('data:image/png;base64,'))"
  </verify>
  <done>
    Non-square PNG and JPEG buffers decode and resize deterministically to `224×224` RGBA + luminance + PNG preview data URI; invalid or WebP headers throw `ImageDecodeError`.
  </done>
</task>

<task type="auto">
  <name>Implement quality gate, dermatological biomarkers, CNN-local filters, and 4×4 ViT patch attention</name>
  <files>
    server/engine/qualityGate.ts
    server/engine/visualFeatures.ts
  </files>
  <action>
    Implement the deterministic quality assessment gate and the Hybrid CNN-local + ViT 4x4 global patch attention visual extractor.

    Steps:
    1. Create `server/engine/qualityGate.ts` exporting `assessImageQuality(img: PreprocessedImage): ImageQualityReport`:
       - Compute `brightness` (mean `luminance`), `contrast` (standard deviation of `luminance`).
       - Compute `sharpness` as variance of the 4-neighbor Laplacian kernel (`lap = lum[center]*(-4) + up + down + left + right`) over interior pixels `(1..222, 1..222)`.
       - Compute `skinCoverage`: fraction of pixels matching broad human skin / dermatological lesion color bounds (e.g., warm skin tones `R > G * 0.92 && R > B * 1.05 && R > 40`, or erythematous pink/red `R - G > 18`, or pigmented melanin brown/tan `R >= B && G >= B * 0.78 && luminance < 220`, while rejecting flat blue/green/cyan/pure-grayscale synthetic frames where `Math.max(r,g,b) - Math.min(r,g,b) < 6 && luminance < 230` or `B > R * 1.15`).
       - Generate actionable warnings:
         - `brightness < 42` -> `"Image is too dark / underexposed; use brighter indirect lighting."`
         - `brightness > 228` -> `"Image is overexposed / washed out; reduce direct flash or glare."`
         - `contrast < 9` -> `"Very low image contrast; lesion boundaries are hard to distinguish."`
         - `sharpness < 18` -> `"Image appears blurry or out of focus; hold camera steady and refocus."`
         - `skinCoverage < 0.20` -> `"Insufficient skin area detected in frame; center the affected skin region."`
       - Compute normalized `qualityScore` in `[0, 1]` from sharpness, exposure optimality, contrast, and skin coverage; set `passed = warnings.length === 0 && qualityScore >= 0.45`.
    2. Create `server/engine/visualFeatures.ts` exporting `extractVisualFeatures(img: PreprocessedImage): VisualFeatures`:
       - **Peripheral Baseline & Lesion Segmentation**:
         - Sample outer border ring (`16px` margin inside `8px` edge) to estimate surrounding baseline skin mean `(baseR, baseG, baseB, baseLum)`.
         - Score each pixel in central `180×180` region (and whole frame) for lesion deviation: excess redness `(R - 0.5*(G+B))` minus baseline excess redness, darkness deficit `baseLum - lum`, and Euclidean RGB delta from baseline. Build a binary `224×224` `lesionMask` (`Uint8Array` 0/1) with 3×3 majority morphological smoothing to suppress single-pixel noise.
       - **Dermatological Biomarkers (`DermatologicalBiomarkers`, clamped `[0, 1]`)**:
         - `erythemaIndex`: normalized excess redness inside lesion (or central region if diffuse) above baseline.
         - `melaninIndex`: normalized melanin darkness + warm brown chromaticity inside lesion.
         - `colorVariegation`: color spread (std dev of normalized R, G, B and red-brown-blue spread across lesion pixels).
         - `borderIrregularity`: count lesion boundary pixels `P` (mask=1 adjacent to mask=0) and area `A`; compute normalized isoperimetric ratio `(P * P) / (4 * Math.PI * Math.max(A, 1)) - 1` scaled to `[0, 1]` (returns low near 0 if no distinct lesion boundary).
         - `asymmetryScore`: find lesion centroid `(cx, cy)` and compute normalized XOR mismatch across horizontal flip (`x -> 2*cx - x`) and vertical flip (`y -> 2*cy - y`).
         - `textureRoughness`: mean normalized Sobel gradient energy inside lesion/ROI.
         - `scalingScore`: fraction of high-luminance desaturated micro-pixels (`lum > baseLum + 10` and `max-min < 28` or local high-frequency bright flakes) adjacent to erythematous tissue.
         - `lesionCoverageRatio`: `lesionPixels / (224 * 224)`.
       - **CNN-Local Receptive Field Branch (`CnnLocalFeatures`, clamped `[0, 1]`)**:
         - Compute 3×3 Sobel gradient magnitude (`sobelEdgeDensity`), 3×3 Laplacian/high-pass texture (`microTextureEnergy`), multi-scale 5×5 vs 9×9 Difference-of-Gaussians local peak count for discrete papules/pustules (`papulePustuleScore`), radial center-vs-ring erythema gradient ratio (`annularRingScore` capturing Tinea ring borders), sharp boundary transition slope (`plaqueSharpness` for Psoriasis plaques), and broad spatially uniform redness (`diffuseFlushScore` for Urticaria/Contact Dermatitis).
       - **ViT-Global 4×4 Patch Attention Branch (`VitPatchAttention`)**:
         - Divide `224×224` into `4×4` grid of `56×56` patches (`row 0..3`, `col 0..3`).
         - Compute patch features: `erythema`, `pigmentation`, `texture`, `lesionFraction`, edge energy, and spatial center prior (`0.15` slight center focus + `0.85` data-driven self-attention similarity).
         - Compute scaled dot-product / cosine attention affinity between each patch's feature vector and the global salient lesion prototype vector, pass through temperature-scaled softmax so all 16 `PatchAttentionCell.weight` values sum to `1.0`.
         - Assign human-readable `dominantSignal` per patch based on the patch's strongest normalized feature (`'Erythema & Inflammation'`, `'Pigment / Melanin'`, `'Texture & Scaling'`, `'Border Activity'`, or `'Baseline Skin'`).
         - Populate `grid` (`4×4` `number[][]`), `focalConcentration` (sum of top-4 patch weights), `globalDispersion` (normalized entropy of the 16 patch weights), and `maxPatchWeight`.

    AVOID: Hardcoding static weights or returning unnormalized patch weights (weights must sum to `1.0 ± 1e-6`).
  </action>
  <verify>
    npm run typecheck; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npx tsx -e "import { PNG } from 'pngjs'; import { decodeImageBuffer } from './server/engine/imageDecoder'; import { preprocessTo224 } from './server/engine/preprocess'; import { assessImageQuality } from './server/engine/qualityGate'; import { extractVisualFeatures } from './server/engine/visualFeatures'; const p = new PNG({ width: 224, height: 224 }); for (let y = 0; y < 224; y++) { for (let x = 0; x < 224; x++) { const i = (y * 224 + x) * 4; const d = (x - 112) * (x - 112) + (y - 112) * (y - 112); const inL = d < 42 * 42; const tex = ((x + y) % 5 === 0) ? 14 : 0; p.data[i] = inL ? 215 : 210 + tex; p.data[i+1] = inL ? 88 + tex : 165; p.data[i+2] = inL ? 80 : 138; p.data[i+3] = 255; } } const pre = preprocessTo224(decodeImageBuffer(PNG.sync.write(p))); const q = assessImageQuality(pre); const vf = extractVisualFeatures(pre); const sum = vf.vitAttention.cells.reduce((a, c) => a + c.weight, 0); if (vf.vitAttention.cells.length !== 16) throw new Error('CellCount'); if (Math.abs(sum - 1) > 0.0001) throw new Error('WeightSum'); console.log('Quality:', q.passed, q.qualityScore.toFixed(2), 'Erythema:', vf.biomarkers.erythemaIndex.toFixed(2), 'Center:', vf.vitAttention.grid[1][1].toFixed(3), 'Corner:', vf.vitAttention.grid[0][0].toFixed(3))"
  </verify>
  <done>
    `assessImageQuality` accurately detects lighting/blur/framing issues, and `extractVisualFeatures` extracts deterministic biomarkers, CNN local signals, and a normalized `4×4` attention grid concentrating weight over the central lesion relative to corner background skin.
  </done>
</task>

<task type="auto">
  <name>Write deterministic Vitest unit tests for CV preprocessing, quality gate, and visual feature extraction</name>
  <files>
    server/engine/__tests__/visionPipeline.test.ts
  </files>
  <action>
    Create `server/engine/__tests__/visionPipeline.test.ts` using deterministic pixel buffer helpers (`pngjs` + `jpeg-js`) to empirically validate all CV guarantees.

    Steps:
    1. Build deterministic helper generators inside the test file (no random noise — use deterministic sin/hash pixel modulation for natural skin micro-texture):
       - `makeHealthySkinPng()` / `makeHealthySkinJpeg()`
       - `makePsoriasisPlaquePng()` (raised erythematous sharply-demarcated plaque with bright silvery-white scale flecks)
       - `makePigmentedAsymmetricPng()` (irregularly bordered, asymmetric multi-tone dark brown/tan macule)
       - `makeTineaAnnularPng()` (ring-shaped red border with clearer center)
       - `makeBlurryImagePng()`, `makeDarkImagePng()`, `makeOverexposedImagePng()`, `makeBlueNonSkinPng()`
    2. Test suites:
       - **Decoding & 224×224 Preprocessing**: verifies PNG & JPEG decode, rectangular `360×220` crops cleanly to `224×224`, running `extractVisualFeatures(preprocessTo224(...))` twice on identical buffer yields `toEqual(...)` bit-identical metrics, corrupt/empty/WebP buffers throw `ImageDecodeError`.
       - **Quality Gate**: verifies well-lit textured skin passes (`quality.passed === true`), dark (`brightness < 42`), overexposed (`brightness > 228`), heavily blurred (`sharpness < 18`), and non-skin blue canvas (`skinCoverage < 0.20`) fail with explicit descriptive warnings.
       - **Biomarkers & Hybrid CNN+ViT Differentiation**: verifies Psoriasis fixture scores higher on `scalingScore` & `plaqueSharpness` than Healthy; Pigmented fixture scores higher on `melaninIndex`, `colorVariegation`, `asymmetryScore`, & `borderIrregularity` than Healthy; Tinea annular fixture scores higher on `annularRingScore` than uniform flush; and `vitAttention.cells` always has length 16, sums to `1.0`, and places higher attention weight on central lesion patches `(1,1)/(1,2)/(2,1)/(2,2)` than corner baseline patches `(0,0)/(3,3)` for central lesions.

    AVOID: Using `Math.random()` inside test image generators (keep test fixtures 100% deterministic).
  </action>
  <verify>
    npx vitest run server/engine/__tests__/visionPipeline.test.ts
  </verify>
  <done>
    All tests in `visionPipeline.test.ts` execute and pass 100% under `vitest run` with zero skipped assertions.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] Pure-JS `decodeImageBuffer` decodes PNG/JPEG and rejects corrupt/WebP bytes with `ImageDecodeError`
- [ ] `preprocessTo224` produces deterministic `224×224` RGBA pixels, luminance array, and PNG preview URI
- [ ] `assessImageQuality` catches dark, overexposed, blurry, and non-skin images
- [ ] `extractVisualFeatures` computes dermatological biomarkers, CNN-local filter scores, and a normalized `4×4` ViT patch attention grid
- [ ] `visionPipeline.test.ts` passes 100% under `npx vitest run`

## Success Criteria
- [ ] All tasks verified passing
- [ ] Must-haves confirmed
- [ ] Zero native dependencies or non-deterministic randomness in CV pipeline
