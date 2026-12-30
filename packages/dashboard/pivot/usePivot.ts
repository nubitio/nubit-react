import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { accumulatorFromRemote } from './engine/accumulator';
import { buildCube, type CubeBlock, type HeaderNode, type PivotCube } from './engine/cube';
import { expandableNodes } from './engine/layout';
import { compareValues, fieldValueText } from './engine/grouping';
import { drillLocal, fieldLookup, loadLocal, type GroupRecord } from './engine/local';
import {
  buildModel,
  DEFAULT_LAYOUT_OPTIONS,
  isNodeExpanded,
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
  setExpansion,
  storedMeasures,
  writeStoredState,
  type ResolvedField,
} from './state';
import { EN_PIVOT_STRINGS, type PivotStrings } from './strings';
import type {
  PivotCellInfo,
  PivotDataSource,
  PivotDrillPage,
  PivotField,
  PivotGroupRecord,
  PivotQuery,
  PivotRow,
  PivotState,
  PivotValue,
  PivotValuesPage,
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
  /** Every header is known. `false` while a lazy source has only loaded the open levels. */
  complete: boolean;
  /**
   * Opens or closes every header of the given axes (of one level, when given). With a lazy source
   * this loads everything first.
   */
  expandAll: (axes: Array<'row' | 'column'>, expanded: boolean, level?: number) => void;
  strings: PivotStrings;
  /** Distinct values of a field, ignoring the field's own filter. */
  filterOptions: (fieldId: string) => Promise<PivotFilterOption[]>;
  /**
   * Searches the values of a field on the server. `null` when the source cannot: `filterOptions`
   * then has them all.
   */
  searchFilterOptions:
    | ((
        fieldId: string,
        search: string,
        signal?: AbortSignal,
      ) => Promise<{ options: PivotFilterOption[]; hasMore: boolean }>)
    | null;
  /** `null` when the source cannot return fact rows. */
  drillDown: ((cell: PivotCellInfo) => Promise<Row[]>) | null;
  /** The same rows by pages. A source without pages answers with every row at once. */
  drillDownPage:
    | ((
        cell: PivotCellInfo,
        page: { offset: number; limit: number },
        signal?: AbortSignal,
      ) => Promise<PivotDrillPage<Row>>)
    | null;
}

interface RemoteResult {
  /** Attempt, source and query the blocks were loaded for. */
  key: string;
  queryKey: string;
  blocks: Record<string, CubeBlock>;
  /** The finest groups are in: nothing else to ask for. */
  full: boolean;
  error: unknown;
}

const NOTHING_LOADED: RemoteResult = {
  key: '',
  queryKey: '',
  blocks: {},
  full: false,
  error: null,
};

const sourceIds = new WeakMap<object, number>();
let lastSourceId = 0;
/** What tells one source from another: its own `key`, or the object itself. */
function sourceKey(source: { key?: string } | null): string {
  if (!source) return '';
  if (source.key !== undefined) return `key:${source.key}`;
  let id = sourceIds.get(source);
  if (id === undefined) {
    lastSourceId += 1;
    id = lastSourceId;
    sourceIds.set(source, id);
  }
  return `object:${id}`;
}

const ROOT_BLOCK = '[]|[]';
const FULL_BLOCK = 'full';
/** Blocks a lazy source is asked for at once before the grid asks for everything instead. */
const MAX_LAZY_REQUESTS = 24;
/** Values a searchable header filter asks for at once. */
const FILTER_PAGE = 200;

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
  const latestState = useRef(state);
  useEffect(() => {
    pending.current = null;
    latestState.current = state;
  });
  const update = useCallback(
    (change: (current: PivotState) => PivotState) => {
      // Read at call time: a change made when an answer arrives must not undo what the user did
      // while it was on its way.
      const current = pending.current ?? latestState.current;
      const next = change(current);
      if (next === current) return;
      pending.current = next;
      if (!controlled) {
        setOwnState(next);
        if (stateKey) writeStoredState(stateKey, next);
      }
      onStateChange?.(next);
    },
    [controlled, stateKey, onStateChange],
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

  const lazy = remote?.lazy === true;
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<RemoteResult>(NOTHING_LOADED);
  const remoteKey = `${attempt}|${sourceKey(remote)}|${queryKey}`;
  // The blocks asked for under the current key. Moving on to another key (or leaving the page)
  // cancels them: a server should not keep adding up a table nobody will see.
  const session = useRef({ asked: new Set<string>(), abort: new AbortController() });
  useEffect(() => {
    const current = { asked: new Set<string>(), abort: new AbortController() };
    session.current = current;
    return () => current.abort.abort();
  }, [remoteKey]);

  const rowFields = useMemo(() => areaFields(resolved, 'row'), [resolved]);
  const columnFields = useMemo(() => areaFields(resolved, 'column'), [resolved]);
  const rowIds = rowFields.map((field) => field.id).join('|');
  const columnIds = columnFields.map((field) => field.id).join('|');

  /** Asks the source for one block and files the answer under the current query. */
  const request = useCallback(
    (id: string, rowPath: PivotValue[], columnPath: PivotValue[], everything: boolean) => {
      if (!remote) return;
      const { asked, abort } = session.current;
      if (asked.has(id)) return;
      asked.add(id);
      const rowKeys = everything
        ? rowFields.length
        : Math.min(rowPath.length + 1, rowFields.length);
      const columnKeys = everything
        ? columnFields.length
        : Math.min(columnPath.length + 1, columnFields.length);
      const blockQuery: PivotQuery = everything
        ? query
        : {
            ...query,
            groupBy: [
              ...rowFields.slice(0, rowKeys).map(groupSpec),
              ...columnFields.slice(0, columnKeys).map(groupSpec),
            ],
            conditions: [
              ...rowPath.map((value, index) => ({ ...groupSpec(rowFields[index]!), value })),
              ...columnPath.map((value, index) => ({
                ...groupSpec(columnFields[index]!),
                value,
              })),
            ],
          };
      remote.load(blockQuery, abort.signal).then(
        (groups) => {
          if (abort.signal.aborted) return;
          const block: CubeBlock = {
            rowDepth: everything ? 0 : rowPath.length,
            columnDepth: everything ? 0 : columnPath.length,
            rowKeys,
            records: toRecords(groups, query),
          };
          setResult((current) => {
            const base =
              current.key === remoteKey ? current : { ...NOTHING_LOADED, key: remoteKey, queryKey };
            // Once everything is in, the partial blocks have nothing to add.
            return everything
              ? { key: remoteKey, queryKey, blocks: { [id]: block }, full: true, error: null }
              : base.full
                ? base
                : { ...base, blocks: { ...base.blocks, [id]: block } };
          });
        },
        (error: unknown) => {
          if (abort.signal.aborted) return;
          asked.delete(id);
          setResult((current) => ({
            ...(current.key === remoteKey ? current : NOTHING_LOADED),
            key: remoteKey,
            queryKey,
            error,
          }));
        },
      );
    },
    [remote, remoteKey, queryKey, query, rowFields, columnFields],
  );

  useEffect(() => {
    if (!remote) return;
    if (lazy) request(ROOT_BLOCK, [], [], false);
    else request(FULL_BLOCK, [], [], true);
    // `request` changes with the fields on every expansion; the first load only follows the query.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remote, lazy, remoteKey]);

  const loadedFor = local ? queryKey : result.queryKey;
  const blocks = useMemo<CubeBlock[] | null>(() => {
    if (local)
      return localRecords ? [{ rowDepth: 0, columnDepth: 0, records: localRecords }] : null;
    const loaded = Object.values(result.blocks);
    if (loaded.length === 0) return null;
    // Coarser blocks first, so the header tree grows from the top.
    return loaded.sort((a, b) => a.rowDepth + a.columnDepth - (b.rowDepth + b.columnDepth));
  }, [local, localRecords, result.blocks]);

  const order = sortKey(resolved);
  const cube = useMemo(() => {
    if (!blocks) return null;
    // Remote records belong to the query they were loaded for: never read them with other fields.
    if (loadedFor !== queryKey) return null;
    return buildCube({
      blocks,
      rowFields: areaFields(resolved, 'row'),
      columnFields: areaFields(resolved, 'column'),
      measures: areaFields(resolved, 'data'),
      stored: storedMeasures(resolved),
      emptyText: strings.emptyValue,
    });
    // Rebuilt when the data or anything that orders or computes it changes, not on expansion.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blocks, loadedFor, queryKey, rowIds, columnIds, strings.emptyValue, order, fields]);

  // A lazy source owes one block per open row header crossed with each open column header.
  const missing = useMemo(() => {
    // After a failure nothing is asked again until the user retries.
    if (!lazy || !cube || result.full || result.error || result.key !== remoteKey) return [];
    const open = (
      root: HeaderNode,
      axisFields: ResolvedField[],
      overrides: Record<string, boolean>,
    ) => {
      const parents = [root];
      const visit = (node: HeaderNode) => {
        for (const child of node.children) {
          if (child.level < axisFields.length && isNodeExpanded(child, axisFields, overrides)) {
            parents.push(child);
            visit(child);
          }
        }
      };
      visit(root);
      return parents;
    };
    const rowParents = open(cube.rowRoot, cube.rowFields, state.rowExpansion);
    const columnParents = open(cube.columnRoot, cube.columnFields, state.columnExpansion);
    const owed: Array<{ id: string; rowPath: PivotValue[]; columnPath: PivotValue[] }> = [];
    for (const row of rowParents) {
      for (const column of columnParents) {
        const id = `${row.key}|${column.key}`;
        if (!result.blocks[id]) owed.push({ id, rowPath: row.path, columnPath: column.path });
      }
    }
    return owed;
  }, [lazy, cube, result, remoteKey, state.rowExpansion, state.columnExpansion]);

  useEffect(() => {
    if (missing.length === 0) return;
    // Past a point, one request for everything is kinder to the server than dozens of small ones.
    if (missing.length > MAX_LAZY_REQUESTS) request(FULL_BLOCK, [], [], true);
    else for (const block of missing) request(block.id, block.rowPath, block.columnPath, false);
  }, [missing, request]);

  const expandAll = useCallback(
    (axes: Array<'row' | 'column'>, expanded: boolean, level?: number) => {
      if (!cube) return;
      const apply = (target: PivotCube) =>
        update((current) =>
          axes.reduce((next, axis) => {
            const entries: Record<string, boolean> = {};
            const root = axis === 'row' ? target.rowRoot : target.columnRoot;
            for (const node of expandableNodes(root, level)) entries[node.key] = expanded;
            return setExpansion(next, axis, entries);
          }, current),
        );
      if (!expanded || !lazy || !remote || result.full) {
        apply(cube);
        return;
      }
      // A lazy source has not told us which headers exist below the open ones: opening all of
      // them takes everything.
      const { signal } = session.current.abort;
      remote.load(query, signal).then(
        (groups) => {
          if (signal.aborted) return;
          const records = toRecords(groups, query);
          setResult({
            key: remoteKey,
            queryKey,
            blocks: { [FULL_BLOCK]: { rowDepth: 0, columnDepth: 0, records } },
            full: true,
            error: null,
          });
          apply(
            buildCube({
              records,
              rowFields,
              columnFields,
              measures: [],
              emptyText: strings.emptyValue,
            }),
          );
        },
        (error: unknown) => {
          if (signal.aborted) return;
          setResult((current) => ({ ...current, error }));
        },
      );
    },
    [
      cube,
      lazy,
      remote,
      result.full,
      query,
      queryKey,
      remoteKey,
      rowFields,
      columnFields,
      strings,
      update,
    ],
  );

  const loading = remote !== null && (result.key !== remoteKey || missing.length > 0);
  const error = remote !== null && result.key === remoteKey ? result.error : null;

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
    () => (cube ? buildModel(cube, state, layout, strings, lazy) : null),
    [cube, state, layout, strings, lazy],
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
          text: fieldValueText(field.field, value, strings.emptyValue),
        }));
    },
    [resolved, local, remote, lookup, strings.emptyValue],
  );

  const searchFilterOptions = useCallback(
    async (id: string, search: string, signal?: AbortSignal) => {
      const field = resolved.find((candidate) => candidate.id === id);
      if (!field || !remote?.values) return { options: [], hasMore: false };
      const page: PivotValuesPage = await remote.values(
        { field: groupSpec(field), filters: filterSpecs(resolved, id), search, limit: FILTER_PAGE },
        signal,
      );
      return {
        options: page.values.map((value) => ({
          value,
          text: fieldValueText(field.field, value, strings.emptyValue),
        })),
        hasMore: page.hasMore,
      };
    },
    [resolved, remote, strings.emptyValue],
  );

  const canDrill = local !== null || typeof remote?.drillDown === 'function';
  const drillPage = useCallback(
    async (
      cell: PivotCellInfo,
      page?: { offset: number; limit: number },
      signal?: AbortSignal,
    ): Promise<PivotDrillPage<Row>> => {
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
        ...page,
      };
      const answer = local
        ? (drillLocal(local, drillQuery, lookup) as unknown as Row[])
        : ((await remote?.drillDown?.(drillQuery, signal)) ?? []);
      return Array.isArray(answer) ? { rows: answer, total: answer.length } : answer;
    },
    [resolved, local, remote, lookup],
  );
  const drill = useCallback(
    async (cell: PivotCellInfo) => (await drillPage(cell)).rows,
    [drillPage],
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
    expandAll,
    complete: !lazy || result.full,
    strings,
    filterOptions,
    searchFilterOptions: remote?.values ? searchFilterOptions : null,
    drillDown: canDrill ? drill : null,
    drillDownPage: canDrill ? drillPage : null,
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
