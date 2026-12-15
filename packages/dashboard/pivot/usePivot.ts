import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { accumulatorFromRemote } from './engine/accumulator';
import { buildCube } from './engine/cube';
import { compareValues, groupText } from './engine/grouping';
import { drillLocal, fieldLookup, loadLocal, type GroupRecord } from './engine/local';
import {
  buildModel,
  DEFAULT_LAYOUT_OPTIONS,
  type PivotLayoutOptions,
  type PivotModel,
} from './engine/model';
import {
  EMPTY_PIVOT_STATE,
  areaFields,
  buildQuery,
  filterSpecs,
  groupSpec,
  measureSpec,
  readStoredState,
  resolveFields,
  storedMeasures,
  writeStoredState,
  type ResolvedField,
} from './state';
import { EN_PIVOT_STRINGS, type PivotStrings } from './strings';
import type {
  PivotCellInfo,
  PivotDataSource,
  PivotField,
  PivotGroupRecord,
  PivotQuery,
  PivotRow,
  PivotState,
  PivotValue,
} from './types';

export interface UsePivotOptions<Row = PivotRow> extends Partial<PivotLayoutOptions> {
  fields: PivotField<Row>[];
  /** Local rows, or a remote source that aggregates on the server. */
  dataSource: Row[] | PivotDataSource<Row>;
  /** Controlled state. Leave it out to let the grid keep its own. */
  state?: PivotState;
  defaultState?: PivotState;
  onStateChange?: (state: PivotState) => void;
  /** localStorage key that remembers the layout between visits (uncontrolled only). */
  stateKey?: string;
  strings?: Partial<PivotStrings>;
}

export interface PivotFilterOption {
  value: PivotValue;
  text: string;
}

export interface PivotController<Row = PivotRow> {
  fields: PivotField<Row>[];
  resolved: ResolvedField[];
  state: PivotState;
  /** Applies a change to the state (and stores it when there is a `stateKey`). */
  update: (change: (state: PivotState) => PivotState) => void;
  reset: () => void;
  model: PivotModel | null;
  loading: boolean;
  error: unknown;
  reload: () => void;
  strings: PivotStrings;
  /** Distinct values of a field, ignoring the field's own filter. */
  filterOptions: (fieldId: string) => Promise<PivotFilterOption[]>;
  /** `null` when the source cannot return fact rows. */
  drillDown: ((cell: PivotCellInfo) => Promise<Row[]>) | null;
}

interface RemoteResult {
  key: string;
  records: GroupRecord[] | null;
  error: unknown;
}

const toRecords = (groups: PivotGroupRecord[], query: PivotQuery): GroupRecord[] =>
  groups.map((group) => ({
    keys: group.keys,
    accumulators: query.measures.map((measure, index) =>
      accumulatorFromRemote(group.values[index], measure.summaryType),
    ),
  }));

/** The pivot grid without its view: state, data loading and the model to draw. */
export function usePivot<Row = PivotRow>(options: UsePivotOptions<Row>): PivotController<Row> {
  const { fields, dataSource, stateKey, onStateChange, defaultState } = options;
  const [ownState, setOwnState] = useState<PivotState>(
    () => (stateKey ? readStoredState(stateKey) : null) ?? defaultState ?? EMPTY_PIVOT_STATE,
  );
  const state = options.state ?? ownState;
  const controlled = options.state !== undefined;

  // Two changes made in the same event (expand the rows, then the columns) must add up: the second
  // starts from the result of the first, not from the state of the last render.
  const pending = useRef<PivotState | null>(null);
  useEffect(() => {
    pending.current = null;
  });
  const update = useCallback(
    (change: (current: PivotState) => PivotState) => {
      const current = pending.current ?? state;
      const next = change(current);
      if (next === current) return;
      pending.current = next;
      if (!controlled) {
        setOwnState(next);
        if (stateKey) writeStoredState(stateKey, next);
      }
      onStateChange?.(next);
    },
    [state, controlled, stateKey, onStateChange],
  );
  const reset = useCallback(
    () => update(() => defaultState ?? EMPTY_PIVOT_STATE),
    [update, defaultState],
  );

  const strings = useMemo<PivotStrings>(
    () => ({ ...EN_PIVOT_STRINGS, ...options.strings }),
    [options.strings],
  );
  const resolved = useMemo(() => resolveFields(fields, state), [fields, state]);
  const lookup = useMemo(() => fieldLookup(resolved), [resolved]);
  // The query only changes when the fields in use, the measures or the filters change: expanding
  // or sorting never asks the source again.
  const queryKey = JSON.stringify(buildQuery(resolved));
  const query = useMemo<PivotQuery>(() => JSON.parse(queryKey) as PivotQuery, [queryKey]);

  const local = Array.isArray(dataSource) ? (dataSource as unknown as PivotRow[]) : null;
  const remote = Array.isArray(dataSource) ? null : dataSource;

  const localRecords = useMemo(
    () => (local ? loadLocal(local, query, lookup) : null),
    // `lookup` follows `resolved`, which changes on every expansion; the grouping only depends on
    // the query and on the field definitions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [local, query, fields],
  );

  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<RemoteResult>({ key: '', records: null, error: null });
  const remoteKey = `${attempt}|${queryKey}`;
  useEffect(() => {
    if (!remote) return undefined;
    const abort = new AbortController();
    remote.load(query, abort.signal).then(
      (groups) => {
        if (!abort.signal.aborted) {
          setResult({ key: remoteKey, records: toRecords(groups, query), error: null });
        }
      },
      (error: unknown) => {
        if (!abort.signal.aborted) setResult({ key: remoteKey, records: null, error });
      },
    );
    return () => abort.abort();
  }, [remote, query, remoteKey]);

  const records = local ? localRecords : result.records;
  const loading = remote !== null && result.key !== remoteKey;
  const error = remote !== null && result.key === remoteKey ? result.error : null;

  const rowIds = areaFields(resolved, 'row')
    .map((field) => field.id)
    .join('|');
  const columnIds = areaFields(resolved, 'column')
    .map((field) => field.id)
    .join('|');
  const loadedFor = local ? queryKey : result.key.slice(result.key.indexOf('|') + 1);
  const order = sortKey(resolved);
  const cube = useMemo(() => {
    if (!records) return null;
    // Remote records belong to the query they were loaded for: never read them with other fields.
    if (loadedFor !== queryKey) return null;
    return buildCube({
      records,
      rowFields: areaFields(resolved, 'row'),
      columnFields: areaFields(resolved, 'column'),
      measures: areaFields(resolved, 'data'),
      stored: storedMeasures(resolved),
      emptyText: strings.emptyValue,
    });
    // Rebuilt when the data or anything that orders or computes it changes, not on expansion.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [records, loadedFor, queryKey, rowIds, columnIds, strings.emptyValue, order, fields]);

  const layout = useMemo<PivotLayoutOptions>(
    () => ({
      showRowTotals: options.showRowTotals ?? DEFAULT_LAYOUT_OPTIONS.showRowTotals,
      showColumnTotals: options.showColumnTotals ?? DEFAULT_LAYOUT_OPTIONS.showColumnTotals,
      showRowGrandTotals: options.showRowGrandTotals ?? DEFAULT_LAYOUT_OPTIONS.showRowGrandTotals,
      showColumnGrandTotals:
        options.showColumnGrandTotals ?? DEFAULT_LAYOUT_OPTIONS.showColumnGrandTotals,
      showTotalsPrior: options.showTotalsPrior ?? DEFAULT_LAYOUT_OPTIONS.showTotalsPrior,
      rowHeaderLayout: options.rowHeaderLayout ?? DEFAULT_LAYOUT_OPTIONS.rowHeaderLayout,
      dataFieldArea: options.dataFieldArea ?? DEFAULT_LAYOUT_OPTIONS.dataFieldArea,
    }),
    [
      options.showRowTotals,
      options.showColumnTotals,
      options.showRowGrandTotals,
      options.showColumnGrandTotals,
      options.showTotalsPrior,
      options.rowHeaderLayout,
      options.dataFieldArea,
    ],
  );

  const fresh = useMemo(
    () => (cube ? buildModel(cube, state, layout, strings) : null),
    [cube, state, layout, strings],
  );
  // While a remote query is on its way the last table stays on screen (the view dims it) instead
  // of blinking empty on every field move.
  const [lastModel, setLastModel] = useState<PivotModel | null>(fresh);
  if (fresh && fresh !== lastModel) setLastModel(fresh);
  const model = fresh ?? (loading ? lastModel : null);

  const filterOptions = useCallback(
    async (id: string): Promise<PivotFilterOption[]> => {
      const field = resolved.find((candidate) => candidate.id === id);
      if (!field) return [];
      const valuesQuery: PivotQuery = {
        groupBy: [groupSpec(field)],
        measures: [],
        filters: filterSpecs(resolved, id),
      };
      const groups = local
        ? loadLocal(local, valuesQuery, lookup)
        : await (remote as PivotDataSource<Row>).load(valuesQuery);
      const compare = field.field.compare ?? compareValues;
      return groups
        .map((group) => group.keys[0] ?? null)
        .sort((a, b) => (a === null || b === null ? compareValues(a, b) : compare(a, b)))
        .map((value) => ({
          value,
          text:
            field.field.customizeText && value !== null
              ? field.field.customizeText(value)
              : groupText(
                  value,
                  field.field.groupInterval,
                  field.field.dataType,
                  strings.emptyValue,
                ),
        }));
    },
    [resolved, local, remote, lookup, strings.emptyValue],
  );

  const canDrill = local !== null || typeof remote?.drillDown === 'function';
  const drill = useCallback(
    async (cell: PivotCellInfo): Promise<Row[]> => {
      const rowFields = areaFields(resolved, 'row');
      const columnFields = areaFields(resolved, 'column');
      const measure = resolved.find((field) => field.id === cell.measure);
      const drillQuery = {
        conditions: [
          ...cell.rowPath.map((value, index) => ({ ...groupSpec(rowFields[index]!), value })),
          ...cell.columnPath.map((value, index) => ({ ...groupSpec(columnFields[index]!), value })),
        ],
        filters: filterSpecs(resolved),
        measure: measure ? measureSpec(measure) : undefined,
      };
      if (local) return drillLocal(local, drillQuery, lookup) as unknown as Row[];
      return (await remote?.drillDown?.(drillQuery)) ?? [];
    },
    [resolved, local, remote, lookup],
  );

  return {
    fields,
    resolved,
    state,
    update,
    reset,
    model,
    loading,
    error,
    reload: useCallback(() => setAttempt((current) => current + 1), []),
    strings,
    filterOptions,
    drillDown: canDrill ? drill : null,
  };
}

/** Everything about the fields that changes the cube without changing the query. */
function sortKey(resolved: ResolvedField[]): string {
  return JSON.stringify(
    resolved
      .filter((field) => field.area !== null)
      .map((field) => [
        field.id,
        field.sortOrder,
        field.sortBySummary,
        field.summaryDisplayMode,
        field.runningTotal,
        field.areaIndex,
      ]),
  );
}
