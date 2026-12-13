import { useEffect, useMemo, useState } from 'react';
import { Eye, EyeOff, Grid2X2, Sparkles } from 'lucide-react';
import type { PatchAttentionCell, VitPatchAttention } from '@shared/types';
import {
  formatPercent,
  getAttentionOverlayRgba,
  normalizeAttentionCellIntensity,
} from '@client/lib/visualHelpers';

export interface AttentionHeatmapViewerProps {
  preprocessedPreviewBase64?: string;
  vitAttention: VitPatchAttention;
  conditionLabel: string;
}

function findPeakCoord(cells: PatchAttentionCell[]): { row: number; col: number } {
  if (cells.length === 0) {
    return { row: 0, col: 0 };
  }
  let peak = cells[0];
  for (const cell of cells) {
    if (cell.weight > peak.weight) {
      peak = cell;
    }
  }
  return { row: peak.row, col: peak.col };
}

export function AttentionHeatmapViewer({
  preprocessedPreviewBase64,
  vitAttention,
  conditionLabel,
}: AttentionHeatmapViewerProps) {
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [opacityPercent, setOpacityPercent] = useState(55);
  const [selectedCoord, setSelectedCoord] = useState<{ row: number; col: number }>(() =>
    findPeakCoord(vitAttention.cells),
  );

  useEffect(() => {
    setSelectedCoord(findPeakCoord(vitAttention.cells));
  }, [vitAttention]);

  const sortedCells = useMemo(
    () =>
      [...vitAttention.cells].sort(
        (a, b) => a.row * 4 + a.col - (b.row * 4 + b.col),
      ),
    [vitAttention.cells],
  );

  const { minWeight, maxWeight } = useMemo(() => {
    if (sortedCells.length === 0) {
      return { minWeight: 0, maxWeight: vitAttention.maxPatchWeight || 1 };
    }
    let minVal = sortedCells[0].weight;
    let maxVal = sortedCells[0].weight;
    for (const cell of sortedCells) {
      if (cell.weight < minVal) minVal = cell.weight;
      if (cell.weight > maxVal) maxVal = cell.weight;
    }
    return {
      minWeight: minVal,
      maxWeight: Math.max(maxVal, vitAttention.maxPatchWeight),
    };
  }, [sortedCells, vitAttention.maxPatchWeight]);

  const activeCell =
    sortedCells.find(
      (cell) => cell.row === selectedCoord.row && cell.col === selectedCoord.col,
    ) ?? sortedCells[0];

  const effectiveOpacity = showHeatmap ? opacityPercent / 100 : 0;

  const cellMetrics = activeCell
    ? [
        { label: 'Erythema', value: activeCell.erythema, barClass: 'bg-rose-500' },
        { label: 'Pigmentation', value: activeCell.pigmentation, barClass: 'bg-amber-600' },
        { label: 'Texture', value: activeCell.texture, barClass: 'bg-indigo-500' },
        { label: 'Lesion Fraction', value: activeCell.lesionFraction, barClass: 'bg-clinical-600' },
      ]
    : [];

  return (
    <section
      aria-labelledby="attention-heatmap-heading"
      className="print-avoid-break rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h3
            id="attention-heatmap-heading"
            className="flex items-center gap-2 text-base font-semibold text-clinical-900"
          >
            <Grid2X2 className="h-4 w-4 text-clinical-700" aria-hidden="true" />
            <span>224×224 Preprocessed Input &amp; 4×4 ViT Patch Attention</span>
          </h3>
          <p className="mt-0.5 text-xs text-slate-600">
            Hover, focus, or click any of the 16 patches (56×56 px each) to inspect spatial drivers
            for <strong>{conditionLabel}</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 print:hidden">
          <button
            type="button"
            aria-pressed={showHeatmap}
            onClick={() => setShowHeatmap((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              showHeatmap
                ? 'bg-clinical-700 text-white hover:bg-clinical-900'
                : 'bg-slate-100 text-slate-700 ring-1 ring-slate-300 hover:bg-slate-200'
            }`}
          >
            {showHeatmap ? (
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {showHeatmap ? 'Heatmap On' : 'Heatmap Off'}
          </button>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <span>Opacity</span>
            <input
              type="range"
              min={0}
              max={85}
              step={5}
              value={opacityPercent}
              disabled={!showHeatmap}
              aria-label="Heatmap overlay opacity"
              onChange={(event) => setOpacityPercent(Number(event.target.value))}
              className="h-1.5 w-24 cursor-pointer accent-clinical-700 disabled:cursor-not-allowed disabled:opacity-50"
            />
            <span className="w-8 text-right font-mono text-[11px] font-semibold text-slate-900">
              {showHeatmap ? `${opacityPercent}%` : '0%'}
            </span>
          </label>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-12">
        <div className="flex flex-col items-center md:col-span-6">
          <div className="relative aspect-square w-full max-w-[300px] overflow-hidden rounded-xl border border-slate-300 bg-slate-100 shadow-inner">
            {preprocessedPreviewBase64 ? (
              <img
                src={preprocessedPreviewBase64}
                alt={`Preprocessed 224x224 skin input for ${conditionLabel}`}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 p-4 text-center text-xs text-slate-500">
                <Grid2X2 className="mb-1.5 h-6 w-6 text-slate-400" aria-hidden="true" />
                <span>224×224 Normalized RGB Grid</span>
              </div>
            )}

            <div
              role="grid"
              aria-label="4 by 4 Vision Transformer patch attention grid"
              className="absolute inset-0 grid grid-cols-4 grid-rows-4"
            >
              {[0, 1, 2, 3].map((rowIndex) => (
                <div key={rowIndex} role="row" className="contents">
                  {sortedCells
                    .filter((cell) => cell.row === rowIndex)
                    .map((cell) => {
                      const isSelected =
                        activeCell?.row === cell.row && activeCell?.col === cell.col;
                      const intensity = normalizeAttentionCellIntensity(
                        cell.weight,
                        maxWeight,
                        minWeight,
                      );
                      const overlayColor = showHeatmap
                        ? getAttentionOverlayRgba(intensity, effectiveOpacity)
                        : 'transparent';

                      return (
                        <div key={`${cell.row}-${cell.col}`} role="gridcell" className="relative">
                          <button
                            type="button"
                            aria-pressed={isSelected}
                            aria-label={`Patch row ${cell.row + 1} column ${cell.col + 1}, attention ${formatPercent(
                              cell.weight,
                              1,
                            )}, signal ${cell.dominantSignal}`}
                            onMouseEnter={() => setSelectedCoord({ row: cell.row, col: cell.col })}
                            onFocus={() => setSelectedCoord({ row: cell.row, col: cell.col })}
                            onClick={() => setSelectedCoord({ row: cell.row, col: cell.col })}
                            style={{ backgroundColor: overlayColor }}
                            className={`relative flex h-full w-full items-end justify-end border border-white/25 p-1 text-[10px] font-semibold transition focus:outline-none ${
                              isSelected
                                ? 'z-10 ring-2 ring-inset ring-white shadow-[inset_0_0_0_1px_rgba(15,23,42,0.55)]'
                                : 'hover:ring-1 hover:ring-inset hover:ring-white/80'
                            }`}
                          >
                            <span
                              className={`rounded px-1 py-0.5 font-mono text-[9px] leading-none ${
                                isSelected
                                  ? 'bg-slate-900/85 text-white'
                                  : 'bg-slate-900/45 text-white/95'
                              }`}
                            >
                              {formatPercent(cell.weight, 0)}
                            </span>
                          </button>
                        </div>
                      );
                    })}
                </div>
              ))}
            </div>
          </div>

          <div className="mt-3 flex w-full max-w-[300px] items-center justify-between gap-2 text-[10px] font-medium text-slate-600">
            <span>Low Attention</span>
            <div
              className="h-2 flex-1 rounded-full border border-slate-200"
              style={{
                background:
                  'linear-gradient(90deg, rgb(14,165,233) 0%, rgb(245,158,11) 50%, rgb(225,29,72) 100%)',
              }}
              aria-hidden="true"
            />
            <span>Peak Salience</span>
          </div>
        </div>

        <div className="flex flex-col justify-between space-y-3 md:col-span-6">
          {activeCell && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/75 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-clinical-700">
                    Cell Inspector
                  </p>
                  <h4 className="text-sm font-bold text-slate-900">
                    Patch (Row {activeCell.row + 1}, Col {activeCell.col + 1})
                  </h4>
                </div>
                <span className="rounded-full bg-clinical-50 px-2.5 py-1 font-mono text-xs font-bold text-clinical-900 ring-1 ring-clinical-600/25">
                  Weight: {formatPercent(activeCell.weight, 1)}
                </span>
              </div>

              <div className="mt-3 flex items-start gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">
                <Sparkles
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-clinical-700"
                  aria-hidden="true"
                />
                <div>
                  <span className="font-semibold text-slate-800">Dominant Signal: </span>
                  <span className="text-slate-700">{activeCell.dominantSignal}</span>
                </div>
              </div>

              <div className="mt-3.5 space-y-2.5">
                {cellMetrics.map((metric) => (
                  <div key={metric.label}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700">{metric.label}</span>
                      <span className="font-mono font-semibold text-slate-900">
                        {formatPercent(metric.value, 0)}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200">
                      <div
                        className={`h-full rounded-full ${metric.barClass} transition-all`}
                        style={{ width: formatPercent(metric.value, 0) }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5">
              <p className="text-[11px] font-medium text-slate-600">Focal Concentration</p>
              <p className="mt-0.5 font-mono text-sm font-bold text-clinical-900">
                {formatPercent(vitAttention.focalConcentration, 0)}
              </p>
              <p className="text-[10px] text-slate-500">Top-4 patch share</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5">
              <p className="text-[11px] font-medium text-slate-600">Global Dispersion</p>
              <p className="mt-0.5 font-mono text-sm font-bold text-clinical-900">
                {formatPercent(vitAttention.globalDispersion, 0)}
              </p>
              <p className="text-[10px] text-slate-500">Spatial entropy spread</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
