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
  onContentReady,
}: GridDataLoaderOptions) {
  const [rows, setRows] = useState<DataRecord[]>([]);
  const rowsRef = useRef<DataRecord[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [gridSummary, setGridSummary] = useState<Record<string, unknown> | null>(null);
  const [isLoading, setIsLoading] = useState(!manualLoad);
  const [loadError, setLoadError] = useState<{ status?: number } | null>(null);
  const loadSequence = useRef(0);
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

  const loadRows = useCallback(async () => {
    if (data) {
      const result = search ? data.filter((row) => matchesQuickSearch(row, search)) : data;
      rowsRef.current = result;
      setRows(result);
      setTotalCount(result.length);
      setGridSummary(search ? null : (suppliedGridSummary ?? null));
      setIsLoading(false);
      onContentReady();
      return result;
    }
    if (manualLoad) return rowsRef.current;

    setIsLoading(true);
    const sequence = ++loadSequence.current;
    const loadOptions = buildLoadOptions();

    try {
      const result = await source.load(loadOptions);
      if (sequence !== loadSequence.current) return rowsRef.current;
      rowsRef.current = result.data;
      setRows(result.data);
      setTotalCount(result.totalCount);
      setGridSummary(result.gridSummary ?? null);
      setLoadError(null);
      setIsLoading(false);
      onContentReady();
      return result.data;
    } catch (error) {
      if (sequence !== loadSequence.current) return rowsRef.current;
      rowsRef.current = [];
      setRows([]);
      setTotalCount(0);
      setGridSummary(null);
      setLoadError({ status: (error as { status?: number } | null)?.status });
      setIsLoading(false);
      return [];
    }
  }, [buildLoadOptions, data, manualLoad, onContentReady, search, source, suppliedGridSummary]);

  useEffect(() => {
    // A parent that re-renders hands the grid new field and filter objects with the same
    // content. Asking the server again for the same page would only repeat the request and
    // flash the loading state, so an automatic load runs when the request itself changes.
    // An explicit loadRows() (refresh, after a save) always reaches the server.
    if (!data && !manualLoad) {
      const options = serializeLoadOptions(buildLoadOptions());
      const last = lastAutoLoad.current;
      if (options !== null && last?.source === source && last.options === options) return;
      lastAutoLoad.current = options === null ? null : { source, options };
    } else {
      lastAutoLoad.current = null;
    }
    void loadRows();
  }, [buildLoadOptions, data, loadRows, manualLoad, source]);

  return {
    rows,
    rowsRef,
    totalCount,
    gridSummary,
    isLoading,
    setIsLoading,
    loadError,
    loadRows,
  };
}
