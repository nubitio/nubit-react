import type { PivotCustomSummary, PivotPartial, PivotSummaryType } from '../types';

/** Running aggregate of one measure in one cell. Mergeable, so totals come from their parts. */
export interface Accumulator {
  sum: number;
  /** What rounding took from `sum` so far: 200,000 times 0.10 is 20,000, not 20,000.00000002. */
  carry?: number;
  count: number;
  min: number | null;
  max: number | null;
  custom?: unknown;
  /** Local data only: the different values seen, so that totals count each one once. */
  distinct?: Set<unknown>;
}

export const emptyAccumulator = (): Accumulator => ({ sum: 0, count: 0, min: null, max: null });

const lower = (a: number | null, b: number | null) =>
  a === null ? b : b === null ? a : Math.min(a, b);
const higher = (a: number | null, b: number | null) =>
  a === null ? b : b === null ? a : Math.max(a, b);

/** Neumaier's compensated sum: money keeps its cents however many rows are added. */
function addTo(acc: Accumulator, value: number, carry = 0): void {
  const total = acc.sum + value;
  const lost =
    Math.abs(acc.sum) >= Math.abs(value) ? acc.sum - total + value : value - total + acc.sum;
  acc.carry = (acc.carry ?? 0) + lost + carry;
  acc.sum = total;
}

/** A number as a server writes it: databases return decimals as text (`"123.45"`). */
function toNumber(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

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
  addTo(acc, numeric);
  acc.min = lower(acc.min, numeric);
  acc.max = higher(acc.max, numeric);
}

/** Notes one more value to tell apart. Nothing is not a value. */
export function stepDistinct(acc: Accumulator, raw: unknown): void {
  acc.distinct ??= new Set();
  if (raw === null || raw === undefined || raw === '') return;
  acc.distinct.add(raw instanceof Date ? raw.getTime() : raw);
}

export function mergeAccumulator(
  target: Accumulator,
  source: Accumulator,
  custom?: PivotCustomSummary,
): void {
  addTo(target, source.sum, source.carry);
  target.count += source.count;
  target.min = lower(target.min, source.min);
  target.max = higher(target.max, source.max);
  if (source.distinct) {
    target.distinct ??= new Set();
    for (const value of source.distinct) target.distinct.add(value);
  }
  if (custom && source.custom !== undefined) {
    target.custom =
      target.custom === undefined
        ? custom.merge(custom.init(), source.custom)
        : custom.merge(target.custom, source.custom);
  }
}

/** Reads what a remote source returned for one measure of one group. */
export function accumulatorFromRemote(
  value: number | string | null | PivotPartial | undefined,
  summaryType: PivotSummaryType,
): Accumulator {
  const acc = emptyAccumulator();
  if (value === null || value === undefined) return acc;
  if (typeof value === 'number' || typeof value === 'string') {
    const numeric = toNumber(value);
    if (numeric === null) return acc;
    if (summaryType === 'count' || summaryType === 'countDistinct') {
      acc.count = numeric;
    } else {
      acc.sum = numeric;
      acc.count = 1;
      acc.min = numeric;
      acc.max = numeric;
    }
    return acc;
  }
  const sum = toNumber(value.sum);
  acc.sum = sum ?? 0;
  acc.count = toNumber(value.count) ?? (sum !== null ? 1 : 0);
  acc.min = toNumber(value.min);
  acc.max = toNumber(value.max);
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
    case 'countDistinct': {
      const count = acc.distinct ? acc.distinct.size : acc.count;
      return count > 0 ? count : null;
    }
    case 'sum':
      return acc.count > 0 ? acc.sum + (acc.carry ?? 0) : null;
    case 'avg':
      return acc.count > 0 ? (acc.sum + (acc.carry ?? 0)) / acc.count : null;
    case 'min':
      return acc.min;
    case 'max':
      return acc.max;
    case 'custom':
      return custom && acc.custom !== undefined ? custom.result(acc.custom) : null;
  }
}
