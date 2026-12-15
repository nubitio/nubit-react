import type { PivotCustomSummary, PivotPartial, PivotSummaryType } from '../types';

/** Running aggregate of one measure in one cell. Mergeable, so totals come from their parts. */
export interface Accumulator {
  sum: number;
  count: number;
  min: number | null;
  max: number | null;
  custom?: unknown;
}

export const emptyAccumulator = (): Accumulator => ({ sum: 0, count: 0, min: null, max: null });

const lower = (a: number | null, b: number | null) =>
  a === null ? b : b === null ? a : Math.min(a, b);
const higher = (a: number | null, b: number | null) =>
  a === null ? b : b === null ? a : Math.max(a, b);

/** Adds one raw value of a local row. A missing `dataField` counts the row itself. */
export function stepAccumulator(acc: Accumulator, raw: unknown, countsRows: boolean): void {
  if (countsRows) {
    acc.count += 1;
    return;
  }
  if (raw === null || raw === undefined || raw === '') return;
  acc.count += 1;
  const numeric = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(numeric)) return;
  acc.sum += numeric;
  acc.min = lower(acc.min, numeric);
  acc.max = higher(acc.max, numeric);
}

export function mergeAccumulator(
  target: Accumulator,
  source: Accumulator,
  custom?: PivotCustomSummary,
): void {
  target.sum += source.sum;
  target.count += source.count;
  target.min = lower(target.min, source.min);
  target.max = higher(target.max, source.max);
  if (custom && source.custom !== undefined) {
    target.custom =
      target.custom === undefined
        ? custom.merge(custom.init(), source.custom)
        : custom.merge(target.custom, source.custom);
  }
}

/** Reads what a remote source returned for one measure of one group. */
export function accumulatorFromRemote(
  value: number | null | PivotPartial | undefined,
  summaryType: PivotSummaryType,
): Accumulator {
  const acc = emptyAccumulator();
  if (value === null || value === undefined) return acc;
  if (typeof value === 'number') {
    if (summaryType === 'count') {
      acc.count = value;
    } else {
      acc.sum = value;
      acc.count = 1;
      acc.min = value;
      acc.max = value;
    }
    return acc;
  }
  acc.sum = value.sum ?? 0;
  acc.count = value.count ?? (value.sum !== undefined ? 1 : 0);
  acc.min = value.min ?? null;
  acc.max = value.max ?? null;
  return acc;
}

/** The finished number of a measure. `null` means "nothing to show", never zero. */
export function accumulatorResult(
  acc: Accumulator | undefined,
  summaryType: PivotSummaryType,
  custom?: PivotCustomSummary,
): number | null {
  if (!acc) return null;
  switch (summaryType) {
    case 'count':
      return acc.count > 0 ? acc.count : null;
    case 'sum':
      return acc.count > 0 ? acc.sum : null;
    case 'avg':
      return acc.count > 0 ? acc.sum / acc.count : null;
    case 'min':
      return acc.min;
    case 'max':
      return acc.max;
    case 'custom':
      return custom && acc.custom !== undefined ? custom.result(acc.custom) : null;
  }
}
