import type {
  CnnLocalFeatures,
  DermatologicalBiomarkers,
  PatchAttentionCell,
  VisualFeatures,
  VitPatchAttention,
} from '../../shared/types';
import { TARGET_SIZE, type PreprocessedImage } from './preprocess';

const PATCH_GRID_SIZE = 4 as const;
const PATCH_SIZE = TARGET_SIZE / PATCH_GRID_SIZE; // 56px

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function buildIntegralImage(plane: Float32Array, size: number): Float64Array {
  const stride = size + 1;
  const integral = new Float64Array(stride * stride);

  for (let y = 1; y <= size; y++) {
    let rowSum = 0;
    const srcRow = (y - 1) * size;
    const dstRow = y * stride;
    const prevRow = (y - 1) * stride;
    for (let x = 1; x <= size; x++) {
      rowSum += plane[srcRow + x - 1];
      integral[dstRow + x] = integral[prevRow + x] + rowSum;
    }
  }
  return integral;
}

function boxMean(
  integral: Float64Array,
  size: number,
  cx: number,
  cy: number,
  radius: number,
): number {
  const x0 = Math.max(0, cx - radius);
  const y0 = Math.max(0, cy - radius);
  const x1 = Math.min(size - 1, cx + radius);
  const y1 = Math.min(size - 1, cy + radius);

  const stride = size + 1;
  const sum =
    integral[(y1 + 1) * stride + (x1 + 1)] -
    integral[y0 * stride + (x1 + 1)] -
    integral[(y1 + 1) * stride + x0] +
    integral[y0 * stride + x0];

  const area = (x1 - x0 + 1) * (y1 - y0 + 1);
  return sum / area;
}

function computeStdDev(values: number[]): number {
  if (values.length <= 1) return 0;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
  }
  const mean = sum / values.length;
  let sq = 0;
  for (let i = 0; i < values.length; i++) {
    const d = values[i] - mean;
    sq += d * d;
  }
  return Math.sqrt(sq / values.length);
}

/**
 * Extracts deterministic dermatological biomarkers, CNN-local receptive field signals,
 * and 4x4 ViT global patch self-attention weights from a 224x224 preprocessed image.
 */
export function extractVisualFeatures(img: PreprocessedImage): VisualFeatures {
  const { rgba, luminance } = img;
  const size = TARGET_SIZE;
  const totalPixels = size * size;

  // 1. Sample outer 16px border ring (inside 8px edge margin) for surrounding baseline skin
  let baseRSum = 0;
  let baseGSum = 0;
  let baseBSum = 0;
  let baseLumSum = 0;
  let baseCount = 0;

  for (let y = 8; y < size - 8; y++) {
    for (let x = 8; x < size - 8; x++) {
      const inInnerCore = x >= 24 && x < size - 24 && y >= 24 && y < size - 24;
      if (inInnerCore) continue;

      const idx = y * size + x;
      const p = idx * 4;
      baseRSum += rgba[p];
      baseGSum += rgba[p + 1];
      baseBSum += rgba[p + 2];
      baseLumSum += luminance[idx];
      baseCount++;
    }
  }

  const baseR = baseRSum / baseCount;
  const baseG = baseGSum / baseCount;
  const baseB = baseBSum / baseCount;
  const baseLum = baseLumSum / baseCount;
  const baseRedness = baseR - 0.5 * (baseG + baseB);
  const baseSum = Math.max(baseR + baseG + baseB, 1);
  const baseRNorm = baseR / baseSum;
  const baseGNorm = baseG / baseSum;
  const baseBNorm = baseB / baseSum;

  // Per-pixel maps
  const erythemaMap = new Float32Array(totalPixels);
  const hemoglobinMap = new Float32Array(totalPixels);
  const melaninMap = new Float32Array(totalPixels);
  const rawMask = new Uint8Array(totalPixels);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const p = idx * 4;
      const r = rgba[p];
      const g = rgba[p + 1];
      const b = rgba[p + 2];
      const lum = luminance[idx];

      const pixelRedness = r - 0.5 * (g + b);
      const relRedness = Math.max(0, pixelRedness - baseRedness);
      // Hemoglobin chromophore separates pink/red inflammation from warm tan skin
      const hemo = Math.max(0, r - g - 1.25 * Math.max(0, g - b));
      const darknessDeficit = Math.max(0, baseLum - lum);

      const dr = r - baseR;
      const dg = g - baseG;
      const db = b - baseB;
      const rgbDelta = Math.sqrt(dr * dr + dg * dg + db * db);

      const rgbSum = Math.max(r + g + b, 1);
      const chromaticDelta =
        Math.abs(r / rgbSum - baseRNorm) +
        Math.abs(g / rgbSum - baseGNorm) +
        Math.abs(b / rgbSum - baseBNorm);

      erythemaMap[idx] = Math.max(relRedness, Math.max(0, hemo - 10));
      hemoglobinMap[idx] = hemo;

      // Suppress melanin credit when pixel is strongly red-dominant (pure erythema)
      const redOverTan = (r - g) / Math.max(r - b, 12);
      const nonRedWeight = clamp01(1 - (redOverTan - 0.68) / 0.24);
      const darkMelaninTone =
        r >= b && g >= b * 0.78 && r >= g * 0.9
          ? clamp01((126 - lum) / 86) * nonRedWeight
          : 0;
      // Ignore mild illumination shading (< 28 lum deficit without chromatic shift)
      const effectiveDarkDeficit =
        darknessDeficit > 28 || chromaticDelta > 0.04 ? darknessDeficit : 0;
      const relMelanin = clamp01(effectiveDarkDeficit / 105) * nonRedWeight;
      melaninMap[idx] = Math.max(relMelanin, darkMelaninTone);

      const inCentralZone = x >= 20 && x < size - 20 && y >= 20 && y < size - 20;
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      const isRedLesion = relRedness > 16 && rgbDelta > 22;
      const isPigmentedLesion =
        (darknessDeficit > 32 && rgbDelta > 36) ||
        (darknessDeficit > 20 && chromaticDelta > 0.042);
      const isBrightScaleOnRoi =
        inCentralZone && lum - baseLum > 18 && rgbDelta > 28 && chroma < 42;

      if (isRedLesion || isPigmentedLesion || isBrightScaleOnRoi) {
        rawMask[idx] = 1;
      }
    }
  }

  // 2. 3x3 majority smoothing + interior hole filling so plaque scales do not fragment the mask
  const smoothedMask = new Uint8Array(totalPixels);
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      let neighbors = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const row = (y + dy) * size;
        for (let dx = -1; dx <= 1; dx++) {
          neighbors += rawMask[row + x + dx];
        }
      }
      if (neighbors >= 5) {
        smoothedMask[y * size + x] = 1;
      }
    }
  }

  const lesionMask = new Uint8Array(totalPixels);
  let lesionPixels = 0;
  let roiDomainLesionPixels = 0;
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const idx = y * size + x;
      let val = smoothedMask[idx];
      if (val === 0) {
        let filledNeighbors = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const row = (y + dy) * size;
          for (let dx = -1; dx <= 1; dx++) {
            filledNeighbors += smoothedMask[row + x + dx];
          }
        }
        if (filledNeighbors >= 6) {
          val = 1;
        }
      }
      if (val === 1) {
        lesionMask[idx] = 1;
        lesionPixels++;
        if (x >= 20 && x < size - 20 && y >= 20 && y < size - 20) {
          roiDomainLesionPixels++;
        }
      }
    }
  }

  // 3. Sobel gradients & 3x3 Laplacian magnitude across frame
  const sobelGrad = new Float32Array(totalPixels);
  const absLap = new Float32Array(totalPixels);
  let totalEdgeHits = 0;
  let centralAbsLapSum = 0;
  let centralCount = 0;

  for (let y = 1; y < size - 1; y++) {
    const up = (y - 1) * size;
    const mid = y * size;
    const down = (y + 1) * size;
    for (let x = 1; x < size - 1; x++) {
      const gx =
        -luminance[up + x - 1] +
        luminance[up + x + 1] -
        2 * luminance[mid + x - 1] +
        2 * luminance[mid + x + 1] -
        luminance[down + x - 1] +
        luminance[down + x + 1];
      const gy =
        -luminance[up + x - 1] -
        2 * luminance[up + x] -
        luminance[up + x + 1] +
        luminance[down + x - 1] +
        2 * luminance[down + x] +
        luminance[down + x + 1];

      const grad = Math.sqrt(gx * gx + gy * gy) / 4;
      const idx = mid + x;
      sobelGrad[idx] = grad;
      if (grad > 20) {
        totalEdgeHits++;
      }

      const lap = Math.abs(
        luminance[idx] * -4 +
          luminance[idx - 1] +
          luminance[idx + 1] +
          luminance[up + x] +
          luminance[down + x],
      );
      absLap[idx] = lap;

      if (x >= 32 && x < size - 32 && y >= 32 && y < size - 32) {
        centralAbsLapSum += lap;
        centralCount++;
      }
    }
  }

  // 4. Integral images for fast multi-scale DoG (5x5 vs 9x9) and local bright-flake detection
  const lumIntegral = buildIntegralImage(luminance, size);
  const hemoIntegral = buildIntegralImage(hemoglobinMap, size);

  // 5. Compute Dermatological Biomarkers over lesion (or central 140x140 ROI if diffuse/healthy)
  const useLesionRoi = roiDomainLesionPixels >= 140;
  const roiMin = 42;
  const roiMax = size - 42;

  let roiCount = 0;
  let roiErythemaSum = 0;
  let roiMelaninSum = 0;
  let roiGradSum = 0;
  let scaleFlakeHits = 0;

  const rVals: number[] = [];
  const gVals: number[] = [];
  const bVals: number[] = [];
  const lumVals: number[] = [];

  for (let y = 20; y < size - 20; y++) {
    for (let x = 20; x < size - 20; x++) {
      const idx = y * size + x;
      const inRoi = useLesionRoi
        ? lesionMask[idx] === 1
        : x >= roiMin && x < roiMax && y >= roiMin && y < roiMax;

      if (!inRoi) continue;

      const p = idx * 4;
      const r = rgba[p];
      const g = rgba[p + 1];
      const b = rgba[p + 2];
      const lum = luminance[idx];

      roiCount++;
      roiErythemaSum += erythemaMap[idx];
      roiMelaninSum += melaninMap[idx];
      roiGradSum += sobelGrad[idx];

      rVals.push(r);
      gVals.push(g);
      bVals.push(b);
      lumVals.push(lum);

      // Scale flake check: bright desaturated flake adjacent to erythematous tissue
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      const localLum5 = boxMean(lumIntegral, size, x, y, 2);
      const localHemo9 = boxMean(hemoIntegral, size, x, y, 4);
      const isBrightDesat = lum > baseLum + 10 && chroma < 32;
      const isLocalBrightFlake = lum > localLum5 + 12 && lum > 155;
      const nearErythema = localHemo9 > 26 || erythemaMap[idx] > 18;

      if ((isBrightDesat || isLocalBrightFlake) && nearErythema) {
        scaleFlakeHits++;
      }
    }
  }

  const safeRoiCount = Math.max(roiCount, 1);
  const erythemaIndex = clamp01(roiErythemaSum / safeRoiCount / 75);
  const melaninIndex = clamp01(roiMelaninSum / safeRoiCount / 0.78);

  const stdR = computeStdDev(rVals);
  const stdG = computeStdDev(gVals);
  const stdB = computeStdDev(bVals);
  const stdLum = computeStdDev(lumVals);
  const colorSpread = (stdR + stdG + stdB) / 3;
  const colorVariegation = clamp01((0.6 * colorSpread + 0.4 * stdLum) / 36);

  // Border irregularity (Crofton-corrected isoperimetric ratio) & plaque sharpness
  let exposedEdges = 0;
  let borderGradientSum = 0;
  let borderErythemaSum = 0;
  let borderPixelCount = 0;
  let sumX = 0;
  let sumY = 0;
  const boundaryMask = new Uint8Array(totalPixels);

  if (useLesionRoi) {
    for (let y = 1; y < size - 1; y++) {
      for (let x = 1; x < size - 1; x++) {
        const idx = y * size + x;
        if (lesionMask[idx] !== 1) continue;

        sumX += x;
        sumY += y;

        let localExposed = 0;
        if (lesionMask[idx - 1] === 0) localExposed++;
        if (lesionMask[idx + 1] === 0) localExposed++;
        if (lesionMask[idx - size] === 0) localExposed++;
        if (lesionMask[idx + size] === 0) localExposed++;

        if (localExposed > 0) {
          exposedEdges += localExposed;
          boundaryMask[idx] = 1;
          borderPixelCount++;

          // Measure sharp RGB + luminance step across the lesion boundary
          const p = idx * 4;
          let maxColorStep = sobelGrad[idx];
          const dirs = [-1, 1, -size, size];
          for (const d of dirs) {
            if (lesionMask[idx + d] === 0) {
              const np = (idx + d) * 4;
              const step = Math.hypot(
                rgba[p] - rgba[np],
                rgba[p + 1] - rgba[np + 1],
                rgba[p + 2] - rgba[np + 2],
              );
              if (step > maxColorStep) maxColorStep = step;
            }
          }
          borderGradientSum += Math.max(sobelGrad[idx], maxColorStep * 0.55);
          borderErythemaSum += Math.max(erythemaMap[idx], hemoglobinMap[idx]);
        }
      }
    }
  }

  const croftonPerimeter = exposedEdges * (Math.PI / 4);
  const isoExcess =
    useLesionRoi && lesionPixels >= 140
      ? Math.max(0, (croftonPerimeter * croftonPerimeter) / (4 * Math.PI * lesionPixels) - 1)
      : 0;
  const borderIrregularity = clamp01(isoExcess / 1.8);

  // Asymmetry score (horizontal & vertical centroid flips + internal tonal asymmetry)
  let asymmetryScore = 0;
  if (useLesionRoi) {
    const cx = sumX / lesionPixels;
    const cy = sumY / lesionPixels;
    let shapeXor = 0;
    let toneDiffSum = 0;
    let tonePairCount = 0;

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = y * size + x;
        const m = lesionMask[idx];

        const mx = Math.round(2 * cx - x);
        const mh = mx >= 0 && mx < size ? lesionMask[y * size + mx] : 0;
        if (m !== mh) shapeXor++;
        if (m === 1 && mh === 1) {
          toneDiffSum += Math.abs(luminance[idx] - luminance[y * size + mx]);
          tonePairCount++;
        }

        const my = Math.round(2 * cy - y);
        const mv = my >= 0 && my < size ? lesionMask[my * size + x] : 0;
        if (m !== mv) shapeXor++;
        if (m === 1 && mv === 1) {
          toneDiffSum += Math.abs(luminance[idx] - luminance[my * size + x]);
          tonePairCount++;
        }
      }
    }

    const shapeAsymmetry = clamp01(shapeXor / (2 * lesionPixels) / 0.85);
    const toneAsymmetry =
      tonePairCount > 0 ? clamp01(toneDiffSum / tonePairCount / 36) : 0;
    asymmetryScore = clamp01(0.7 * shapeAsymmetry + 0.3 * toneAsymmetry);
  }

  const textureRoughness = clamp01(roiGradSum / safeRoiCount / 28);
  const scalingScore = clamp01(scaleFlakeHits / safeRoiCount / 0.2);
  const lesionCoverageRatio = clamp01(lesionPixels / totalPixels);

  const biomarkers: DermatologicalBiomarkers = {
    erythemaIndex,
    melaninIndex,
    colorVariegation,
    borderIrregularity,
    asymmetryScore,
    textureRoughness,
    scalingScore,
    lesionCoverageRatio,
  };

  // 6. CNN-Local Receptive Field Branch
  const interiorPixels = (size - 2) * (size - 2);
  const sobelEdgeDensity = clamp01(totalEdgeHits / interiorPixels / 0.22);
  const microTextureEnergy = clamp01(centralAbsLapSum / Math.max(centralCount, 1) / 30);

  // Multi-scale 5x5 vs 9x9 DoG peak detector for discrete papules/pustules
  const dogScore = new Float32Array(totalPixels);
  for (let y = 16; y < size - 16; y++) {
    for (let x = 16; x < size - 16; x++) {
      const idx = y * size + x;
      const h5 = boxMean(hemoIntegral, size, x, y, 2);
      const h9 = boxMean(hemoIntegral, size, x, y, 4);
      const l5 = boxMean(lumIntegral, size, x, y, 2);
      const l9 = boxMean(lumIntegral, size, x, y, 4);

      const redPeak = Math.max(0, h5 - h9);
      const p = idx * 4;
      const chroma = Math.max(rgba[p], rgba[p + 1], rgba[p + 2]) - Math.min(rgba[p], rgba[p + 1], rgba[p + 2]);
      const isSilveryScale = luminance[idx] > 210 && chroma < 32;
      const pustulePeak = h9 > 24 && !isSilveryScale ? Math.max(0, l5 - l9) : 0;
      dogScore[idx] = redPeak + 0.6 * pustulePeak;
    }
  }

  let papulePeaks = 0;
  for (let y = 18; y < size - 18; y++) {
    for (let x = 18; x < size - 18; x++) {
      const idx = y * size + x;
      const val = dogScore[idx];
      if (val < 6.5) continue;

      let isLocalMax = true;
      for (let dy = -2; dy <= 2 && isLocalMax; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (dx === 0 && dy === 0) continue;
          if (dogScore[(y + dy) * size + (x + dx)] > val) {
            isLocalMax = false;
            break;
          }
        }
      }
      if (isLocalMax) papulePeaks++;
    }
  }
  const papulePustuleScore = clamp01(papulePeaks / 14);

  // Radial center-vs-ring erythema gradient ratio (annular ring detector for Tinea)
  let eWeightSum = 0;
  let exSum = 0;
  let eySum = 0;
  for (let y = 20; y < size - 20; y++) {
    for (let x = 20; x < size - 20; x++) {
      const idx = y * size + x;
      const w = Math.max(0, erythemaMap[idx] - 10);
      if (w > 0) {
        eWeightSum += w;
        exSum += x * w;
        eySum += y * w;
      }
    }
  }

  let annularRingScore = 0;
  if (eWeightSum > 2500) {
    const ecx = exSum / eWeightSum;
    const ecy = eySum / eWeightSum;
    const numBins = 20;
    const binWidth = 5;
    const binSum = new Float64Array(numBins);
    const binCount = new Int32Array(numBins);

    for (let y = 8; y < size - 8; y++) {
      for (let x = 8; x < size - 8; x++) {
        const dist = Math.hypot(x - ecx, y - ecy);
        const bin = Math.floor(dist / binWidth);
        if (bin >= 0 && bin < numBins) {
          binSum[bin] += erythemaMap[y * size + x];
          binCount[bin]++;
        }
      }
    }

    const binMean = new Float64Array(numBins);
    for (let b = 0; b < numBins; b++) {
      binMean[b] = binCount[b] > 0 ? binSum[b] / binCount[b] : 0;
    }

    let bPeak = 3;
    let peakVal = -1;
    for (let b = 3; b < numBins - 2; b++) {
      if (binMean[b] > peakVal) {
        peakVal = binMean[b];
        bPeak = b;
      }
    }

    const coreEnd = Math.max(1, Math.floor(bPeak * 0.45));
    let coreSum = 0;
    for (let b = 0; b < coreEnd; b++) coreSum += binMean[b];
    const meanCore = coreSum / coreEnd;

    let outerSum = 0;
    let outerBins = 0;
    for (let b = bPeak + 3; b < Math.min(numBins, bPeak + 6); b++) {
      outerSum += binMean[b];
      outerBins++;
    }
    const meanOuter = outerBins > 0 ? outerSum / outerBins : 0;

    const innerDrop = Math.max(0, peakVal - meanCore);
    const outerDrop = Math.max(0, peakVal - meanOuter);
    const minDrop = Math.min(innerDrop, outerDrop);

    if (minDrop > 8) {
      // Check angular continuity across 8 sectors around the ring peak
      const peakRadius = (bPeak + 0.5) * binWidth;
      const sectorSum = new Float64Array(8);
      const sectorCount = new Int32Array(8);
      for (let y = 8; y < size - 8; y++) {
        for (let x = 8; x < size - 8; x++) {
          const dist = Math.hypot(x - ecx, y - ecy);
          if (Math.abs(dist - peakRadius) <= 7) {
            const angle = Math.atan2(y - ecy, x - ecx) + Math.PI;
            const sector = Math.min(7, Math.floor((angle / (2 * Math.PI)) * 8));
            sectorSum[sector] += erythemaMap[y * size + x];
            sectorCount[sector]++;
          }
        }
      }
      let activeSectors = 0;
      for (let s = 0; s < 8; s++) {
        const sMean = sectorCount[s] > 0 ? sectorSum[s] / sectorCount[s] : 0;
        if (sMean > meanCore + 8) activeSectors++;
      }
      const angularCoverage = clamp01(activeSectors / 7);
      annularRingScore = clamp01((minDrop / 45) * angularCoverage);
    }
  }

  // Sharp plaque border slope (weighted by erythematous plaque activity)
  let plaqueSharpness = 0;
  if (useLesionRoi && borderPixelCount > 0) {
    const meanBorderGrad = borderGradientSum / borderPixelCount;
    const meanBorderEryth = borderErythemaSum / borderPixelCount;
    const erythGate = clamp01((meanBorderEryth - 8) / 42);
    plaqueSharpness = clamp01((meanBorderGrad / 28) * (0.25 + 0.75 * erythGate));
  }

  // 7. Compute 4x4 Patch Statistics (used for both diffuseFlushScore and ViT self-attention)
  interface RawPatchStats {
    row: number;
    col: number;
    erythema: number;
    pigmentation: number;
    texture: number;
    lesionFraction: number;
    borderActivity: number;
    hemoNorm: number;
    centerPrior: number;
  }

  const patches: RawPatchStats[] = [];
  const patchPixels = PATCH_SIZE * PATCH_SIZE;
  let flushedPatchCount = 0;
  const patchHemoMeans: number[] = [];

  for (let row = 0; row < PATCH_GRID_SIZE; row++) {
    for (let col = 0; col < PATCH_GRID_SIZE; col++) {
      let pEryth = 0;
      let pHemo = 0;
      let pMel = 0;
      let pGrad = 0;
      let pLesion = 0;
      let pBorder = 0;

      const yStart = row * PATCH_SIZE;
      const xStart = col * PATCH_SIZE;

      for (let dy = 0; dy < PATCH_SIZE; dy++) {
        const y = yStart + dy;
        for (let dx = 0; dx < PATCH_SIZE; dx++) {
          const x = xStart + dx;
          const idx = y * size + x;
          pEryth += erythemaMap[idx];
          pHemo += hemoglobinMap[idx];
          pMel += melaninMap[idx];
          pGrad += sobelGrad[idx];
          if (lesionMask[idx] === 1) pLesion++;
          if (boundaryMask[idx] === 1) pBorder++;
        }
      }

      const hemoMean = pHemo / patchPixels;
      patchHemoMeans.push(hemoMean);
      if (hemoMean > 24) {
        flushedPatchCount++;
      }

      const normEryth = clamp01(Math.max(pEryth / patchPixels / 65, (hemoMean - 10) / 65));
      const normPigment = clamp01(pMel / patchPixels / 0.65);
      const normTexture = clamp01(pGrad / patchPixels / 26);
      const lesionFraction = clamp01(pLesion / patchPixels);
      const borderActivity = clamp01(pBorder / (PATCH_SIZE * 2.5));

      const distFromGridCenter = Math.hypot(row - 1.5, col - 1.5);
      const centerPrior = clamp01(1 - distFromGridCenter / 2.2);

      patches.push({
        row,
        col,
        erythema: normEryth,
        pigmentation: normPigment,
        texture: normTexture,
        lesionFraction,
        borderActivity,
        hemoNorm: clamp01((hemoMean - 8) / 70),
        centerPrior,
      });
    }
  }

  const patchHemoStd = computeStdDev(patchHemoMeans);
  const uniformityFactor = clamp01(1 - patchHemoStd / 45);
  const flushExtent = clamp01(flushedPatchCount / 14);
  const focalExclusion = clamp01(1 - plaqueSharpness * 0.45 - annularRingScore * 0.45);
  const diffuseFlushScore = clamp01(flushExtent * uniformityFactor * focalExclusion);

  const cnnLocal: CnnLocalFeatures = {
    sobelEdgeDensity,
    microTextureEnergy,
    papulePustuleScore,
    annularRingScore,
    plaqueSharpness,
    diffuseFlushScore,
  };

  // 8. ViT-Global 4x4 Patch Self-Attention
  // Build global salient prototype vector q weighted by patch dermatological salience
  const q = [0, 0, 0, 0, 0];
  let salienceSum = 0;

  for (const p of patches) {
    const salience =
      0.35 * p.lesionFraction +
      0.25 * p.erythema +
      0.2 * p.pigmentation +
      0.12 * p.texture +
      0.08 * p.borderActivity +
      1e-4;
    salienceSum += salience;
    q[0] += salience * p.erythema;
    q[1] += salience * p.pigmentation;
    q[2] += salience * p.texture;
    q[3] += salience * p.lesionFraction;
    q[4] += salience * p.borderActivity;
  }

  for (let k = 0; k < q.length; k++) {
    q[k] /= salienceSum;
  }
  const qNorm = Math.hypot(q[0], q[1], q[2], q[3], q[4]) || 1;

  // Scaled dot-product similarity + direct salience + mild 0.15 spatial center prior
  const rawLogits = patches.map((p) => {
    const v = [p.erythema, p.pigmentation, p.texture, p.lesionFraction, p.borderActivity];
    const vNorm = Math.hypot(v[0], v[1], v[2], v[3], v[4]) || 1;
    const cosineSim =
      (v[0] * q[0] + v[1] * q[1] + v[2] * q[2] + v[3] * q[3] + v[4] * q[4]) /
      (vNorm * qNorm);
    const directSalience =
      0.4 * p.lesionFraction +
      0.25 * p.erythema +
      0.2 * p.pigmentation +
      0.1 * p.texture +
      0.05 * p.borderActivity;
    const dataDriven = 0.55 * directSalience + 0.45 * cosineSim * Math.min(1, vNorm);
    const combined = 0.85 * dataDriven + 0.15 * p.centerPrior;
    return combined * 6.5;
  });

  const maxLogit = Math.max(...rawLogits);
  const exps = rawLogits.map((l) => Math.exp(l - maxLogit));
  const expSum = exps.reduce((acc, val) => acc + val, 0) || 1;

  const cells: PatchAttentionCell[] = [];
  const grid: number[][] = Array.from({ length: PATCH_GRID_SIZE }, () =>
    new Array<number>(PATCH_GRID_SIZE).fill(0),
  );

  for (let i = 0; i < patches.length; i++) {
    const p = patches[i];
    const weight = clamp01(exps[i] / expSum);

    let dominantSignal = 'Baseline Skin';
    const hasSignificantActivity =
      p.lesionFraction >= 0.04 ||
      p.erythema >= 0.18 ||
      p.pigmentation >= 0.18 ||
      p.texture >= 0.22 ||
      p.borderActivity >= 0.15;

    if (hasSignificantActivity) {
      const candidates: Array<[string, number]> = [
        ['Erythema & Inflammation', p.erythema],
        ['Pigment / Melanin', p.pigmentation],
        ['Texture & Scaling', p.texture],
        ['Border Activity', p.borderActivity * 1.1],
      ];
      candidates.sort((a, b) => b[1] - a[1]);
      dominantSignal = candidates[0][0];
    }

    cells.push({
      row: p.row,
      col: p.col,
      weight,
      erythema: p.erythema,
      pigmentation: p.pigmentation,
      texture: p.texture,
      lesionFraction: p.lesionFraction,
      dominantSignal,
    });
    grid[p.row][p.col] = weight;
  }

  const sortedWeights = cells.map((c) => c.weight).sort((a, b) => b - a);
  const focalConcentration = clamp01(
    sortedWeights[0] + sortedWeights[1] + sortedWeights[2] + sortedWeights[3],
  );
  const maxPatchWeight = clamp01(sortedWeights[0]);

  let entropy = 0;
  for (const w of sortedWeights) {
    if (w > 1e-12) {
      entropy -= w * Math.log(w);
    }
  }
  const globalDispersion = clamp01(entropy / Math.log(16));

  const vitAttention: VitPatchAttention = {
    gridSize: PATCH_GRID_SIZE,
    cells,
    grid,
    focalConcentration,
    globalDispersion,
    maxPatchWeight,
  };

  return {
    biomarkers,
    cnnLocal,
    vitAttention,
  };
}
