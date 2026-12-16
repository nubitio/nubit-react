import { getCoreCurrency, getCoreLocale } from '@nubitio/core';
import type { PivotNumberFormat } from '../types';

const cache = new Map<string, Intl.NumberFormat>();

function formatter(locale: string, options: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  let found = cache.get(key);
  if (!found) {
    found = new Intl.NumberFormat(locale, options);
    cache.set(key, found);
  }
  return found;
}

function optionsOf(format: Exclude<PivotNumberFormat, (value: number) => string> | undefined) {
  if (format === 'integer') return { maximumFractionDigits: 0 };
  if (format === 'percent') {
    return { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 } as const;
  }
  if (format === 'currency') {
    const currency = getCoreCurrency();
    return currency
      ? ({ style: 'currency', currency } as const)
      : { minimumFractionDigits: 2, maximumFractionDigits: 2 };
  }
  if (format === undefined || format === 'number') return { maximumFractionDigits: 2 };
  return format;
}

/** Text of a cell value. Percent display modes always read as a percentage. */
export function formatPivotNumber(
  value: number | null,
  format: PivotNumberFormat | undefined,
  percent: boolean,
): string {
  if (value === null) return '';
  if (percent) return formatter(getCoreLocale(), optionsOf('percent')).format(value);
  if (typeof format === 'function') return format(value);
  return formatter(getCoreLocale(), optionsOf(format)).format(value);
}

/** Excel number format that shows a value the way the grid does. */
export function excelNumberFormat(format: PivotNumberFormat | undefined, percent: boolean): string {
  if (percent || format === 'percent') return '0.0%';
  if (format === 'integer') return '#,##0';
  if (format === 'currency') return '#,##0.00';
  if (typeof format === 'object') {
    const digits = format.maximumFractionDigits ?? format.minimumFractionDigits ?? 2;
    if (format.style === 'percent') return digits > 0 ? `0.${'0'.repeat(digits)}%` : '0%';
    return digits > 0 ? `#,##0.${'0'.repeat(digits)}` : '#,##0';
  }
  return '#,##0.##';
}
