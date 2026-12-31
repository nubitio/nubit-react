import type {
  PivotArea,
  PivotDisplayMode,
  PivotField,
  PivotFieldState,
  PivotFilterBySummary,
  PivotFilterSpec,
  PivotGroupSpec,
  PivotMeasureSpec,
  PivotQuery,
  PivotSortBySummary,
  PivotSortOrder,
  PivotState,
  PivotSummaryType,
  PivotValue,
  PivotView,
} from './types';

export const EMPTY_PIVOT_STATE: PivotState = { fields: {}, rowExpansion: {}, columnExpansion: {} };

export function fieldId(field: PivotField<never>): string {
  if (field.id) return field.id;
  const base = field.dataField ?? field.caption;
  return field.groupInterval === undefined ? base : `${base}:${field.groupInterval}`;
}

/** A field with the user's changes applied on top of its definition. */
export interface ResolvedField {
  id: string;
  field: PivotField;
  /** `visible: false`: never offered to the user, but a calculated measure may still read it. */
  hidden: boolean;
  area: PivotArea | null;
  areaIndex: number;
  sortOrder: PivotSortOrder;
  sortBySummary: PivotSortBySummary | null;
  filterType: 'include' | 'exclude';
  filterValues: PivotValue[] | null;
  filterBySummary: PivotFilterBySummary | null;
  summaryType: PivotSummaryType;
  summaryDisplayMode: PivotDisplayMode;
  runningTotal: 'row' | 'column' | null;
}

const pick = <T>(stored: T | undefined, declared: T | undefined, fallback: T): T =>
  stored !== undefined ? stored : declared !== undefined ? declared : fallback;

function summaryTypeOf<Row>(field: PivotField<Row>, stored: PivotFieldState): PivotSummaryType {
  const declared =
    field.summaryType ??
    field.summaryTypes?.[0] ??
    (field.customSummary ? 'custom' : field.dataField ? 'sum' : 'count');
  const chosen = stored.summaryType;
  // A layout saved before the choices changed may ask for one that is no longer there.
  return chosen === undefined || field.summaryTypes?.includes(chosen) === false ? declared : chosen;
}

export function resolveFields<Row>(fields: PivotField<Row>[], state: PivotState): ResolvedField[] {
  return fields.map((field, order) => {
    const id = fieldId(field as PivotField<never>);
    const stored: PivotFieldState = state.fields[id] ?? {};
    const hidden = field.visible === false;
    const summaryType = summaryTypeOf(field, stored);
    return {
      id,
      field: field as unknown as PivotField,
      hidden,
      area: hidden ? null : pick<PivotArea | null>(stored.area, field.area, null),
      areaIndex: pick(stored.areaIndex, field.areaIndex, 1000 + order),
      sortOrder: pick<PivotSortOrder>(stored.sortOrder, field.sortOrder, 'asc'),
      sortBySummary: pick<PivotSortBySummary | null>(
        stored.sortBySummary,
        field.sortBySummary,
        null,
      ),
      filterType: pick<'include' | 'exclude'>(stored.filterType, field.filterType, 'include'),
      filterValues: pick<PivotValue[] | null>(stored.filterValues, field.filterValues, null),
      filterBySummary: pick<PivotFilterBySummary | null>(
        stored.filterBySummary,
        field.filterBySummary,
        null,
      ),
      summaryType,
      summaryDisplayMode: pick<PivotDisplayMode>(
        stored.summaryDisplayMode,
        field.summaryDisplayMode,
        'value',
      ),
      // Different values do not add up from one header to the next.
      runningTotal:
        summaryType === 'countDistinct'
          ? null
          : pick<'row' | 'column' | null>(stored.runningTotal, field.runningTotal, null),
    };
  });
}

export function areaFields(resolved: ResolvedField[], area: PivotArea): ResolvedField[] {
  return resolved.filter((field) => field.area === area).sort((a, b) => a.areaIndex - b.areaIndex);
}

export const groupSpec = (resolved: ResolvedField): PivotGroupSpec => ({
  id: resolved.id,
  dataField: resolved.field.dataField,
  dataType: resolved.field.dataType,
  groupInterval: resolved.field.groupInterval,
});

export const measureSpec = (resolved: ResolvedField): PivotMeasureSpec => ({
  id: resolved.id,
  dataField: resolved.field.dataField,
  summaryType: resolved.summaryType,
});

/** Whether a field is meant to be a value rather than a header. */
export function isMeasure({ field }: ResolvedField): boolean {
  return (
    field.calculate !== undefined ||
    field.customSummary !== undefined ||
    field.summaryType !== undefined ||
    field.format !== undefined ||
    (field.dataType === 'number' && field.groupInterval === undefined)
  );
}

export const isFiltered = (resolved: ResolvedField): boolean =>
  resolved.area !== null &&
  resolved.area !== 'data' &&
  resolved.filterValues !== null &&
  resolved.filterValues.length > 0;

export function filterSpecs(resolved: ResolvedField[], except?: string): PivotFilterSpec[] {
  return resolved
    .filter((field) => field.id !== except && isFiltered(field))
    .map((field) => ({
      ...groupSpec(field),
      type: field.filterType,
      values: field.filterValues ?? [],
    }));
}

/** The measure a field is filtered by, or `null` when it is not, or the measure is gone. */
export function rankedBy(resolved: ResolvedField[], field: ResolvedField): ResolvedField | null {
  const rule = field.filterBySummary;
  if (!rule || field.area === null || field.area === 'data') return null;
  if (rule.type === 'range' ? rule.from === undefined && rule.to === undefined : rule.count < 1) {
    return null;
  }
  return resolved.find((candidate) => candidate.id === rule.field) ?? null;
}

const dependencyCache = new WeakMap<object, string[]>();

/**
 * The measures a calculated measure reads, found by running it against a recorder (once with
 * numbers, once with nothing). A formula must therefore ask for its inputs before it branches on
 * them, which is how one is naturally written: `const sales = value('amount')`.
 */
function calculateDependencies(calculate: NonNullable<PivotField['calculate']>): string[] {
  const cached = dependencyCache.get(calculate);
  if (cached) return cached;
  const ids = new Set<string>();
  for (const sample of [1, null]) {
    const read = (id: string) => {
      ids.add(id);
      return sample;
    };
    try {
      calculate({ value: read, grandTotal: read, rowPath: [], columnPath: [] });
    } catch {
      // A formula that cannot cope with the sample still told us what it read before failing.
    }
  }
  const found = [...ids];
  dependencyCache.set(calculate, found);
  return found;
}

/**
 * The measures that need an aggregate: the plain ones in the data area, plus whatever the
 * calculated ones read, even when that field is not on screen (a margin needs the cost).
 */
export function storedMeasures(
  resolved: ResolvedField[],
  shown: ResolvedField[] = areaFields(resolved, 'data'),
): ResolvedField[] {
  const byId = new Map(resolved.map((field) => [field.id, field]));
  const stored = new Map<string, ResolvedField>();
  const seen = new Set<string>();
  const visit = (field: ResolvedField) => {
    if (seen.has(field.id)) return;
    seen.add(field.id);
    if (!field.field.calculate) {
      stored.set(field.id, field);
      return;
    }
    for (const id of calculateDependencies(field.field.calculate)) {
      const dependency = byId.get(id);
      if (dependency) visit(dependency);
    }
  };
  shown.forEach(visit);
  return [...stored.values()];
}

/** The request for the finest groups: every row and column field, every stored measure. */
export function buildQuery(resolved: ResolvedField[]): PivotQuery {
  return {
    groupBy: [...areaFields(resolved, 'row'), ...areaFields(resolved, 'column')].map(groupSpec),
    measures: storedMeasures(resolved).map(measureSpec),
    filters: filterSpecs(resolved),
  };
}

// ── changes ──────────────────────────────────────────────────────────────────

function patchField(state: PivotState, id: string, patch: PivotFieldState): PivotState {
  return { ...state, fields: { ...state.fields, [id]: { ...state.fields[id], ...patch } } };
}

export function canDrop(field: PivotField, area: PivotArea): boolean {
  if (field.allowedAreas) return field.allowedAreas.includes(area);
  // A calculated measure has no values to group by.
  if (field.calculate || field.customSummary) return area === 'data';
  return true;
}

/**
 * Puts a field in an area at a position (or takes it out with `null`) and renumbers the area, so
 * the stored order never depends on the declaration order.
 */
export function moveField<Row>(
  state: PivotState,
  fields: PivotField<Row>[],
  id: string,
  area: PivotArea | null,
  index?: number,
): PivotState {
  const resolved = resolveFields(fields, state);
  const moved = resolved.find((field) => field.id === id);
  if (!moved) return state;
  if (area !== null && !canDrop(moved.field, area)) return state;
  let next = state;
  const previousArea = moved.area;
  if (area !== null) {
    const target = areaFields(resolved, area).filter((field) => field.id !== id);
    const position =
      index === undefined ? target.length : Math.max(0, Math.min(index, target.length));
    target.splice(position, 0, moved);
    target.forEach((field, order) => {
      next = patchField(next, field.id, { area, areaIndex: order });
    });
  } else {
    next = patchField(next, id, { area: null });
  }
  if (
    previousArea !== area &&
    (previousArea === 'row' || previousArea === 'column' || area === 'row' || area === 'column')
  ) {
    // Header paths change meaning when the fields of an axis change.
    next = {
      ...next,
      rowExpansion: previousArea === 'row' || area === 'row' ? {} : next.rowExpansion,
      columnExpansion: previousArea === 'column' || area === 'column' ? {} : next.columnExpansion,
    };
  } else if (previousArea === area && (area === 'row' || area === 'column')) {
    next = {
      ...next,
      rowExpansion: area === 'row' ? {} : next.rowExpansion,
      columnExpansion: area === 'column' ? {} : next.columnExpansion,
    };
  }
  return next;
}

export const setSortOrder = (state: PivotState, id: string, sortOrder: PivotSortOrder) =>
  patchField(state, id, { sortOrder });

export const setSortBySummary = (
  state: PivotState,
  id: string,
  sortBySummary: PivotSortBySummary | null,
  sortOrder?: PivotSortOrder,
) => patchField(state, id, sortOrder ? { sortBySummary, sortOrder } : { sortBySummary });

export const setFilter = (
  state: PivotState,
  id: string,
  filterType: 'include' | 'exclude',
  filterValues: PivotValue[] | null,
) => patchField(state, id, { filterType, filterValues });

export const setFilterBySummary = (
  state: PivotState,
  id: string,
  filterBySummary: PivotFilterBySummary | null,
) => patchField(state, id, { filterBySummary });

export const setSummaryType = (state: PivotState, id: string, summaryType: PivotSummaryType) =>
  patchField(state, id, { summaryType });

export const setDisplayMode = (
  state: PivotState,
  id: string,
  summaryDisplayMode: PivotDisplayMode,
) => patchField(state, id, { summaryDisplayMode });

export const setRunningTotal = (
  state: PivotState,
  id: string,
  runningTotal: 'row' | 'column' | null,
) => patchField(state, id, { runningTotal });

export function setExpansion(
  state: PivotState,
  axis: 'row' | 'column',
  entries: Record<string, boolean>,
): PivotState {
  return axis === 'row'
    ? { ...state, rowExpansion: { ...state.rowExpansion, ...entries } }
    : { ...state, columnExpansion: { ...state.columnExpansion, ...entries } };
}

export function readStoredState(key: string): PivotState | null {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PivotState>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      fields: parsed.fields ?? {},
      rowExpansion: parsed.rowExpansion ?? {},
      columnExpansion: parsed.columnExpansion ?? {},
      ...(parsed.columnWidths ? { columnWidths: parsed.columnWidths } : null),
    };
  } catch {
    return null;
  }
}

export function writeStoredState(key: string, state: PivotState): void {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(state));
  } catch {
    // Storage full or blocked: the grid still works, it just forgets.
  }
}

/** Sets the width of a column by hand, or hands it back to the grid with `null`. */
export function setColumnWidth(state: PivotState, key: string, width: number | null): PivotState {
  const columnWidths = { ...state.columnWidths };
  if (width === null) delete columnWidths[key];
  else columnWidths[key] = Math.round(width);
  return { ...state, columnWidths };
}

export function readStoredViews(key: string): PivotView[] {
  try {
    const parsed = JSON.parse(globalThis.localStorage?.getItem(key) ?? '[]') as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (view): view is PivotView =>
        typeof view === 'object' &&
        view !== null &&
        typeof (view as PivotView).id === 'string' &&
        typeof (view as PivotView).name === 'string' &&
        typeof (view as PivotView).state === 'object',
    );
  } catch {
    return [];
  }
}

export function writeStoredViews(key: string, views: PivotView[]): void {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(views));
  } catch {
    // Storage full or blocked: the views live until the page is closed.
  }
}
