import type { CSSProperties, ReactNode } from 'react';

/** One fact row of a local pivot source. */
export type PivotRow = Record<string, unknown>;

/** A value a header can take. `null` is the "no value" group. */
export type PivotValue = string | number | boolean | null;

export type PivotArea = 'row' | 'column' | 'data' | 'filter';

export type PivotDataType = 'string' | 'number' | 'date';

/**
 * How a field's raw value becomes a header value.
 * Date parts need `dataType: 'date'`; a number buckets a numeric field (`100` → 0-99, 100-199…).
 */
export type PivotGroupInterval =
  'year' | 'quarter' | 'month' | 'yearMonth' | 'day' | 'date' | 'dayOfWeek' | number;

/**
 * `countDistinct` counts different values (customers, tickets). It does not add up: a customer who
 * bought in January and in March is one, so a remote source is asked for each level of totals.
 */
export type PivotSummaryType = 'sum' | 'count' | 'countDistinct' | 'min' | 'max' | 'avg' | 'custom';

export type PivotDisplayMode =
  | 'value'
  | 'absoluteVariation'
  | 'percentVariation'
  | 'percentOfColumnTotal'
  | 'percentOfRowTotal'
  | 'percentOfColumnGrandTotal'
  | 'percentOfRowGrandTotal'
  | 'percentOfGrandTotal';

export type PivotSortOrder = 'asc' | 'desc';

export type PivotNumberFormat =
  | 'number'
  | 'integer'
  | 'currency'
  | 'percent'
  | Intl.NumberFormatOptions
  | ((value: number) => string);

/** A mergeable aggregate: what a remote source may return instead of a finished number. */
export interface PivotPartial {
  sum?: number | string;
  count?: number | string;
  min?: number | string | null;
  max?: number | string | null;
}

/**
 * A custom aggregate for local data. It must be mergeable, because every subtotal and grand total
 * is built by merging the aggregates of the finest groups.
 */
export interface PivotCustomSummary<Row = PivotRow, Acc = unknown> {
  init: () => Acc;
  step: (acc: Acc, row: Row) => Acc;
  merge: (a: Acc, b: Acc) => Acc;
  result: (acc: Acc) => number | null;
}

/** What a calculated measure may read: the other measures of the same cell and of its totals. */
export interface PivotCalculateContext {
  /** Value of another measure in this same cell. */
  value: (measureId: string) => number | null;
  /** Value of a measure in the grand total cell. */
  grandTotal: (measureId: string) => number | null;
  rowPath: PivotValue[];
  columnPath: PivotValue[];
}

export interface PivotSortBySummary {
  /** Id of the measure whose value orders the headers. */
  field: string;
  /** Header path on the other axis to read the value from. Empty or missing: the grand total. */
  path?: PivotValue[];
}

/**
 * Keeps the headers of a field by one of the values: the 10 with the highest sales, or the ones that
 * sold between two amounts. Headers are compared by their total under the other filters, and the
 * ones left out do not count in any total.
 */
export type PivotFilterBySummary =
  /** `field` is the id of the value to compare by, on screen or not. */
  | { field: string; type: 'top' | 'bottom'; count: number }
  /** Both ends are included; a missing one is open. */
  | { field: string; type: 'range'; from?: number; to?: number };

export interface PivotField<Row = PivotRow> {
  /** Unique id. Defaults to `dataField`, plus the group interval when there is one. */
  id?: string;
  /** Property of the row. Optional for `count` measures and for fields with a `selector`. */
  dataField?: string;
  /** Reads the raw value from a row (local data only). Wins over `dataField`. */
  selector?: (row: Row) => unknown;
  caption: string;
  /** Section the field is listed under in the field chooser. */
  group?: string;
  dataType?: PivotDataType;
  groupInterval?: PivotGroupInterval;
  /** Where the field starts. Missing: only offered in the field chooser. */
  area?: PivotArea;
  areaIndex?: number;
  /** Areas the user may drop the field into. Defaults to every area. */
  allowedAreas?: PivotArea[];
  /** `false` hides the field from the field chooser too. */
  visible?: boolean;

  // ── headers (row / column / filter areas) ─────────────────────────────────
  sortOrder?: PivotSortOrder;
  /** Orders the headers by a measure instead of by their own value. */
  sortBySummary?: PivotSortBySummary;
  /** Custom order of two header values. */
  compare?: (a: PivotValue, b: PivotValue) => number;
  filterType?: 'include' | 'exclude';
  filterValues?: PivotValue[];
  /** Keeps only the headers that stand out by a value. Works together with `filterValues`. */
  filterBySummary?: PivotFilterBySummary;
  /** Whether the headers of this field start expanded. */
  expanded?: boolean;
  /** `false` drops the subtotal of this field's headers. */
  showTotals?: boolean;
  /** Text of a header value. */
  customizeText?: (value: PivotValue) => string;
  /** Width in px of this field's row header column (standard layout). */
  width?: number;

  // ── measures (data area) ──────────────────────────────────────────────────
  summaryType?: PivotSummaryType;
  /**
   * The summaries the user may choose from. `countDistinct` is only offered when it is listed here,
   * because a remote source has to know it.
   */
  summaryTypes?: PivotSummaryType[];
  customSummary?: PivotCustomSummary<Row>;
  /** A measure computed from other measures at every level (margin % = profit / sales). */
  calculate?: (context: PivotCalculateContext) => number | null;
  summaryDisplayMode?: PivotDisplayMode;
  /** Accumulate along the row (left to right) or along the column (top to bottom). */
  runningTotal?: 'row' | 'column';
  /** Let variations and running totals continue across the parent header's border. */
  allowCrossGroupCalculation?: boolean;
  format?: PivotNumberFormat;
}

/** The part of a field the user can change, and the part that is stored. */
export interface PivotFieldState {
  area?: PivotArea | null;
  areaIndex?: number;
  sortOrder?: PivotSortOrder;
  sortBySummary?: PivotSortBySummary | null;
  filterType?: 'include' | 'exclude';
  filterValues?: PivotValue[] | null;
  filterBySummary?: PivotFilterBySummary | null;
  summaryType?: PivotSummaryType;
  summaryDisplayMode?: PivotDisplayMode;
  runningTotal?: 'row' | 'column' | null;
}

/** Serializable state of a pivot grid: safe to keep in localStorage or on the server. */
export interface PivotState {
  fields: Record<string, PivotFieldState>;
  /** Expansion overrides by header path key (see `pathKey`). */
  rowExpansion: Record<string, boolean>;
  columnExpansion: Record<string, boolean>;
  /**
   * Widths in px the user set by hand: `row:<field id>` for a row header column (`row:tree` in
   * the tree layout, `row:measures` for the value captions), `data:<measure id>` for every column
   * of a value (`data` when the values run down the rows).
   */
  columnWidths?: Record<string, number>;
}

/** A named layout the user saved to come back to. */
export interface PivotView {
  id: string;
  name: string;
  state: PivotState;
}

// ── data source ──────────────────────────────────────────────────────────────

export interface PivotGroupSpec {
  id: string;
  dataField?: string;
  dataType?: PivotDataType;
  groupInterval?: PivotGroupInterval;
}

export interface PivotMeasureSpec {
  id: string;
  dataField?: string;
  summaryType: PivotSummaryType;
}

export interface PivotFilterSpec extends PivotGroupSpec {
  type: 'include' | 'exclude';
  values: PivotValue[];
}

/** What the grid asks a source for: `GROUP BY groupBy` with `measures`, `WHERE filters`. */
export interface PivotQuery {
  groupBy: PivotGroupSpec[];
  measures: PivotMeasureSpec[];
  filters: PivotFilterSpec[];
  /**
   * Only sent to a `lazy` source: equality conditions that pin the headers whose children are
   * being asked for (`WHERE region = 'North'`).
   */
  conditions?: Array<PivotGroupSpec & { value: PivotValue }>;
}

/**
 * One group: a key per `groupBy` entry and a value per measure, both in query order. Numbers may
 * come as decimal text, which is how databases return money.
 */
export interface PivotGroupRecord {
  keys: PivotValue[];
  values: Array<number | string | null | PivotPartial>;
}

export interface PivotDrillQuery {
  /** Equality conditions that pin the cell: one per header value of its row and column paths. */
  conditions: Array<PivotGroupSpec & { value: PivotValue }>;
  filters: PivotFilterSpec[];
  measure?: PivotMeasureSpec;
  /** First row wanted and how many. A source that ignores them returns every row. */
  offset?: number;
  limit?: number;
}

/** Some of the rows behind a cell, and how many there are in all. */
export interface PivotDrillPage<Row = PivotRow> {
  rows: Row[];
  total: number;
}

/** What a header filter asks a source that searches its own values. */
export interface PivotValuesQuery {
  field: PivotGroupSpec;
  /** The filters of the other fields. */
  filters: PivotFilterSpec[];
  /** What the user typed; empty at first. */
  search: string;
  limit: number;
}

export interface PivotValuesPage {
  values: PivotValue[];
  /** There are more values than these: the user has to search to reach them. */
  hasMore: boolean;
}

/**
 * A remote pivot source. `load` returns the finest groups (one per combination of the fields in
 * the row and column areas); the grid builds every subtotal from them, so `avg` measures must come
 * back as `{ sum, count }` and never as a finished average. With a `countDistinct` measure the grid
 * also asks for each level of totals, with shorter `groupBy`s.
 */
export interface PivotDataSource<Row = PivotRow> {
  /**
   * Names the data the source answers with (`"sales:2026-01-01:2026-03-31"`). The grid loads again
   * when it changes. Without it a new source object is new data, so keep the object in a `useMemo`
   * that depends on what the source closes over.
   */
  key?: string;
  load: (query: PivotQuery, signal?: AbortSignal) => Promise<PivotGroupRecord[]>;
  /**
   * Load level by level: the grid first asks for the top level only, and for the children of a
   * header when it is expanded (`query.conditions` names the header). Worth it when a field has
   * thousands of values; the source must honour `conditions`.
   */
  lazy?: boolean;
  /**
   * The values of a header filter that match a search. Worth it for a field with thousands of
   * values; without it the filter asks `load` for all of them.
   */
  values?: (query: PivotValuesQuery, signal?: AbortSignal) => Promise<PivotValuesPage>;
  /**
   * The fact rows behind one cell: all of them, or the page `offset` / `limit` ask for with the
   * total. Without it the grid offers no drill-down.
   */
  drillDown?: (
    query: PivotDrillQuery,
    signal?: AbortSignal,
  ) => Promise<Row[] | PivotDrillPage<Row>>;
}

// ── what the grid hands to callbacks ─────────────────────────────────────────

export type PivotCellKind = 'value' | 'total' | 'grandTotal';

export interface PivotCellInfo {
  rowPath: PivotValue[];
  columnPath: PivotValue[];
  rowKind: PivotCellKind;
  columnKind: PivotCellKind;
  /** Id of the measure. */
  measure: string;
  value: number | null;
  text: string;
}

export interface PivotDrillDownColumn<Row = PivotRow> {
  key: string;
  caption: string;
  render?: (row: Row) => ReactNode;
  align?: 'left' | 'right';
}

export type PivotCellStyle = (cell: PivotCellInfo) => CSSProperties | undefined;
