import { getCoreLocale } from '@nubitio/core';
import type {
  PivotField,
  PivotGroupInterval,
  PivotGroupSpec,
  PivotRow,
  PivotValue,
} from '../types';

interface DateParts {
  year: number;
  /** 1-12 */
  month: number;
  day: number;
  /** 0 (Sunday) - 6 */
  weekday: number;
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})/;

/**
 * Calendar parts of a value. An ISO string keeps the date it spells, whatever the browser's time
 * zone: `2026-03-01T00:00:00Z` is March 1st for everybody.
 */
export function dateParts(value: unknown): DateParts | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'string') {
    const match = ISO_DATE.exec(value);
    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      return { year, month, day, weekday: new Date(Date.UTC(year, month - 1, day)).getUTCDay() };
    }
  }
  const date = value instanceof Date ? value : new Date(value as string | number);
  if (Number.isNaN(date.getTime())) return null;
  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
    weekday: date.getDay(),
  };
}

const pad = (value: number) => String(value).padStart(2, '0');

function toScalar(value: unknown): PivotValue {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

/** The header value of a raw field value. */
export function groupValue(raw: unknown, spec: PivotGroupSpec): PivotValue {
  const interval = spec.groupInterval;
  if (interval === undefined) {
    if (spec.dataType === 'date') {
      const parts = dateParts(raw);
      return parts ? `${parts.year}-${pad(parts.month)}-${pad(parts.day)}` : null;
    }
    if (spec.dataType === 'number') {
      const scalar = toScalar(raw);
      if (scalar === null) return null;
      const numeric = Number(scalar);
      return Number.isFinite(numeric) ? numeric : null;
    }
    return toScalar(raw);
  }
  if (typeof interval === 'number') {
    const scalar = toScalar(raw);
    const numeric = scalar === null ? Number.NaN : Number(scalar);
    if (!Number.isFinite(numeric) || interval <= 0) return null;
    return Math.floor(numeric / interval) * interval;
  }
  const parts = dateParts(raw);
  if (!parts) return null;
  switch (interval) {
    case 'year':
      return parts.year;
    case 'quarter':
      return Math.ceil(parts.month / 3);
    case 'month':
      return parts.month;
    case 'yearMonth':
      return `${parts.year}-${pad(parts.month)}`;
    case 'day':
      return parts.day;
    case 'date':
      return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
    case 'dayOfWeek':
      return parts.weekday;
  }
}

/** Reads the header value of a field from a local row. */
export function rowGroupValue(
  row: PivotRow,
  spec: PivotGroupSpec,
  selector?: (row: PivotRow) => unknown,
): PivotValue {
  const raw = selector ? selector(row) : spec.dataField ? row[spec.dataField] : undefined;
  return groupValue(raw, spec);
}

const capitalize = (text: string) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : text);

const formatters = new Map<string, Intl.DateTimeFormat>();
function dateFormatter(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' });
    formatters.set(key, formatter);
  }
  return formatter;
}

/** Default text of a header value. `emptyText` stands for the "no value" group. */
export function groupText(
  value: PivotValue,
  interval: PivotGroupInterval | undefined,
  dataType: string | undefined,
  emptyText: string,
  locale: string = getCoreLocale(),
): string {
  if (value === null) return emptyText;
  if (typeof interval === 'number' && typeof value === 'number') {
    return `${value} - ${value + interval - 1}`;
  }
  switch (interval) {
    case 'quarter':
      return `Q${value}`;
    case 'month':
      return capitalize(
        dateFormatter(locale, { month: 'long' }).format(
          new Date(Date.UTC(2024, Number(value) - 1, 1)),
        ),
      );
    case 'dayOfWeek':
      // 2024-09-01 was a Sunday.
      return capitalize(
        dateFormatter(locale, { weekday: 'long' }).format(
          new Date(Date.UTC(2024, 8, 1 + Number(value))),
        ),
      );
    case 'yearMonth': {
      const [year, month] = String(value).split('-').map(Number);
      return capitalize(
        dateFormatter(locale, { month: 'short', year: 'numeric' }).format(
          new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, 1)),
        ),
      );
    }
    case 'date':
      return formatDay(String(value), locale);
    default:
      if (dataType === 'date' && interval === undefined) return formatDay(String(value), locale);
      if (typeof value === 'boolean') return value ? '✓' : '✗';
      return String(value);
  }
}

function formatDay(value: string, locale: string): string {
  const parts = dateParts(value);
  if (!parts) return value;
  return dateFormatter(locale, { dateStyle: 'medium' }).format(
    new Date(Date.UTC(parts.year, parts.month - 1, parts.day)),
  );
}

/** Natural order of two header values: numbers by size, text by locale, "no value" last. */
export function compareValues(a: PivotValue, b: PivotValue): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'boolean' && typeof b === 'boolean') return a === b ? 0 : a ? 1 : -1;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}

/** Text of a field's header value: its own `customizeText`, or the default one. */
export function fieldValueText(field: PivotField, value: PivotValue, emptyText: string): string {
  return field.customizeText && value !== null
    ? field.customizeText(value)
    : groupText(value, field.groupInterval, field.dataType, emptyText);
}

/** The period right before a header value, for a date field. */
export interface PreviousPeriod {
  value: PivotValue;
  /** It belongs to the previous parent header: December, seen from January. */
  inPreviousParent: boolean;
  /** The value names one period of the calendar (2026-03), not one of every year (March). */
  absolute: boolean;
}

const PERIODS_PER_PARENT = { quarter: [1, 4], month: [1, 12], dayOfWeek: [0, 6] } as const;

/** `null` when the field has no calendar order of its own (text, numbers). */
export function previousPeriod(
  value: PivotValue,
  interval: PivotGroupInterval | undefined,
  dataType: string | undefined,
): PreviousPeriod | null {
  if (value === null) return null;
  const unit = interval ?? (dataType === 'date' ? 'date' : undefined);
  const within = (previous: PivotValue, absolute: boolean) => ({
    value: previous,
    inPreviousParent: false,
    absolute,
  });
  switch (unit) {
    case 'year':
      return within(Number(value) - 1, true);
    case 'quarter':
    case 'month':
    case 'dayOfWeek': {
      const [first, last] = PERIODS_PER_PARENT[unit];
      return Number(value) === first
        ? { value: last, inPreviousParent: true, absolute: false }
        : within(Number(value) - 1, false);
    }
    case 'yearMonth': {
      const [year, month] = String(value).split('-').map(Number);
      const before = new Date(Date.UTC(year ?? 0, (month ?? 1) - 2, 1));
      return within(`${before.getUTCFullYear()}-${pad(before.getUTCMonth() + 1)}`, true);
    }
    case 'date': {
      const parts = dateParts(value);
      if (!parts) return null;
      const before = new Date(Date.UTC(parts.year, parts.month - 1, parts.day - 1));
      return within(before.toISOString().slice(0, 10), true);
    }
    default:
      // A day of the month does not say how long the month before it was.
      return null;
  }
}

/** Stable key of a header path, used for expansion state and cell lookups. */
export function pathKey(path: readonly PivotValue[]): string {
  return JSON.stringify(path);
}
