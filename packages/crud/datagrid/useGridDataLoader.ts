import { useCallback, useEffect, useRef, useState } from 'react';
import type { DataRecord } from '@nubitio/core';
import type { Field } from '../field/Field';
import type { ResourceLoadOptions, ResourceStore } from '../data/ResourceStore';
import { buildFilterExpression } from './FilterRow';
import { matchesQuickSearch, type GridSearchQuery } from './GridQuickSearch';

interface GridDataLoaderOptions {
  source: ResourceStore;
  fields: Field[];
  filters: Record<string, string>;
  filterOperators: Record<string, string>;
  sort: Array<{ selector: string; desc: boolean }>;
  page: number;
  pageSize: number;
  paging: boolean;
  manualLoad: boolean;
  data?: DataRecord[];
  suppliedGridSummary?: Record<string, unknown> | null;
  extraFilter?: unknown[][];
  search?: GridSearchQuery;
  /**
   * Infinite scroll: each page after the first is added under the rows already loaded,
   * instead of replacing them.
   */
  append?: boolean;
  /** Identifies a row, so a page that repeats one already loaded does not show it twice. */
  getRowKey?: (row: DataRecord) => unknown;
  /**
   * A refresh of an appending grid got fewer pages than were on screen, because the server
   * caps how many rows one request may bring. The grid continues from this page.
   */
  onPagesTrimmed?: (lastPage: number) => void;
  onContentReady: () => void;
}

/** The request a load would send, as text; null when it cannot be written as JSON. */
function serializeLoadOptions(options: ResourceLoadOptions): string | null {
  try {
    return JSON.stringify(options);
  } catch {
    return null;
  }
}

/**
 * Owns the remote-data state machine for the native grid. Rendering adapters
 * consume this state; stale-response handling and load transitions stay here.
 */
export function useGridDataLoader({
  source,
  fields,
  filters,
  filterOperators,
  sort,
  page,
  pageSize,
  paging,
  manualLoad,
  data,
  suppliedGridSummary,
  extraFilter,
  search,
  append = false,
  getRowKey,
  onPagesTrimmed,
  onContentReady,
}: GridDataLoaderOptions) {
  const [rows, setRows] = useState<DataRecord[]>([]);
  const rowsRef = useRef<DataRecord[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [gridSummary, setGridSummary] = useState<Record<string, unknown> | null>(null);
  const [isLoading, setIsLoading] = useState(!manualLoad);
  const [loadError, setLoadError] = useState<{ status?: number } | null>(null);
  // Counts the times the rows were replaced, as opposed to added to. A store may answer a
  // refresh with the same row objects, changed in place: the count tells a view that keeps
  // what it rendered for each row that those rows are to be read again.
  const [rowsGeneration, setRowsGeneration] = useState(0);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const loadSequence = useRef(0);
  // How many pages `rows` holds, counted from the first one.
  const loadedPages = useRef(0);
  const getRowKeyRef = useRef(getRowKey);
  const onPagesTrimmedRef = useRef(onPagesTrimmed);
  // The page a capped refresh left the grid on: its rows are loaded already.
  const trimmedToPage = useRef<number | null>(null);
  useEffect(() => {
    getRowKeyRef.current = getRowKey;
    onPagesTrimmedRef.current = onPagesTrimmed;
  }, [getRowKey, onPagesTrimmed]);
  const lastAutoLoad = useRef<{ source: ResourceStore; options: string } | null>(null);

  const buildLoadOptions = useCallback((): ResourceLoadOptions => {
    const loadOptions: ResourceLoadOptions = {
      filter: [...buildFilterExpression(filters, filterOperators, fields), ...(extraFilter ?? [])],
      sort,
      ...search,
    };
    if (paging) {
      loadOptions.skip = page * pageSize;
      loadOptions.take = pageSize;
    }
    return loadOptions;
  }, [extraFilter, fields, filterOperators, filters, page, pageSize, paging, search, sort]);

  const appending = append && paging;

  const loadRows = useCallback(async () => {
    if (data) {
      const result = search ? data.filter((row) => matchesQuickSearch(row, search)) : data;
      rowsRef.current = result;
      setRows(result);
      setRowsGeneration((generation) => generation + 1);
      setTotalCount(result.length);
      setGridSummary(search ? null : (suppliedGridSummary ?? null));
      setIsLoading(false);
      onContentReady();
      return result;
    }
    if (manualLoad) return rowsRef.current;

    const sequence = ++loadSequence.current;
    const loadOptions = buildLoadOptions();
    // The page right after the ones on screen is added to them. Anything else in an
    // appending grid (a refresh, a save) asks again for everything loaded so far, so the
    // reader keeps their place in the list.
    const loadsNextPage = appending && page > 0 && page === loadedPages.current;
    const everyLoadedPage = (page + 1) * pageSize;
    if (appending && !loadsNextPage) {
      loadOptions.skip = 0;
      loadOptions.take = everyLoadedPage;
    }

    if (loadsNextPage) {
      setIsLoadingMore(true);
      setLoadMoreError(false);
      try {
        const result = await source.load(loadOptions);
        if (sequence !== loadSequence.current) return rowsRef.current;
        const rowKey = getRowKeyRef.current;
        const known = rowKey ? new Set(rowsRef.current.map(rowKey)) : null;
        // Rows created or deleted meanwhile shift the offsets, so a page can bring back a
        // row that is already on screen.
        const fresh = known ? result.data.filter((row) => !known.has(rowKey!(row))) : result.data;
        const next = [...rowsRef.current, ...fresh];
        loadedPages.current = page + 1;
        rowsRef.current = next;
        setRows(next);
        setTotalCount(result.totalCount);
        setGridSummary(result.gridSummary ?? null);
        setIsLoadingMore(false);
        onContentReady();
        return next;
      } catch {
        if (sequence !== loadSequence.current) return rowsRef.current;
        // The rows already on screen stay; only the page that failed is offered again.
        setIsLoadingMore(false);
        setLoadMoreError(true);
        return rowsRef.current;
      }
    }

    setIsLoading(true);
    setIsLoadingMore(false);
    setLoadMoreError(false);

    try {
      const result = await source.load(loadOptions);
      if (sequence !== loadSequence.current) return rowsRef.current;
      let loaded = result.data;
      loadedPages.current = page + 1;
      const expected = Math.min(everyLoadedPage, result.totalCount);
      if (appending && page > 0 && loaded.length < expected) {
        // The server answered with its own maximum instead of every page asked for. Whole
        // pages are kept, so the next one continues exactly where these end.
        const pagesKept = Math.max(1, Math.floor(loaded.length / pageSize));
        loaded = loaded.slice(0, pagesKept * pageSize);
        loadedPages.current = pagesKept;
        trimmedToPage.current = pagesKept - 1;
        onPagesTrimmedRef.current?.(pagesKept - 1);
      }
      rowsRef.current = loaded;
      setRows(loaded);
      setRowsGeneration((generation) => generation + 1);
      setTotalCount(result.totalCount);
      setGridSummary(result.gridSummary ?? null);
      setLoadError(null);
      setIsLoading(false);
      onContentReady();
      return loaded;
    } catch (error) {
      if (sequence !== loadSequence.current) return rowsRef.current;
      loadedPages.current = 0;
      rowsRef.current = [];
      setRows([]);
      setTotalCount(0);
      setGridSummary(null);
      setLoadError({ status: (error as { status?: number } | null)?.status });
      setIsLoading(false);
      return [];
    }
  }, [
    appending,
    buildLoadOptions,
    data,
    manualLoad,
    onContentReady,
    page,
    pageSize,
    search,
    source,
    suppliedGridSummary,
  ]);

  useEffect(() => {
    // A parent that re-renders hands the grid new field and filter objects with the same
    // content. Asking the server again for the same page would only repeat the request and
    // flash the loading state, so an automatic load runs when the request itself changes.
    // An explicit loadRows() (refresh, after a save) always reaches the server.
    if (!data && !manualLoad) {
      const options = serializeLoadOptions(buildLoadOptions());
      const last = lastAutoLoad.current;
      const request = options === null ? null : `${appending ? 'append' : 'page'}:${options}`;
      if (request !== null && last?.source === source && last.options === request) return;
      lastAutoLoad.current = request === null ? null : { source, options: request };
      const trimmedTo = trimmedToPage.current;
      trimmedToPage.current = null;
      if (appending && trimmedTo === page) return;
    } else {
      lastAutoLoad.current = null;
    }
    void loadRows();
  }, [appending, buildLoadOptions, data, loadRows, manualLoad, page, source]);

  return {
    rows,
    rowsGeneration,
    rowsRef,
    totalCount,
    gridSummary,
    isLoading,
    setIsLoading,
    loadError,
    isLoadingMore,
    loadMoreError,
    loadRows,
  };
}
