import { useCallback, useState } from 'react';
import type { Field } from '../field/Field';
import type { ResourceLoadOptions, ResourceStore } from '../data/ResourceStore';
import { buildFilterExpression } from './FilterRow';
import { downloadBlob } from './downloadBlob';
import type { GridSearchQuery } from './GridQuickSearch';

interface GridExportOptions {
  source: ResourceStore;
  fields: Field[];
  filters: Record<string, string>;
  filterOperators: Record<string, string>;
  sort: Array<{ selector: string; desc: boolean }>;
  search?: GridSearchQuery;
}

/**
 * Which message a failed export deserves. The server refuses an export past its row limit with
 * 413 Payload Too Large: retrying that cannot work, narrowing the list can, so it gets its own
 * message. Anything else stays the generic one.
 */
export function exportErrorKey(error: unknown): 'grid.exportTooLarge' | 'grid.exportError' {
  const status =
    typeof error === 'object' && error !== null ? (error as { status?: unknown }).status : null;
  return status === 413 ? 'grid.exportTooLarge' : 'grid.exportError';
}

/** Downloads every row matching the grid's current filters/sort (not just the current page). */
export function useGridExport({
  source,
  fields,
  filters,
  filterOperators,
  sort,
  search,
}: GridExportOptions) {
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<unknown>(null);

  const clearExportError = useCallback(() => setExportError(null), []);

  const runExport = useCallback(async () => {
    if (!source.export) return;

    setIsExporting(true);
    setExportError(null);
    const loadOptions: ResourceLoadOptions = {
      filter: buildFilterExpression(filters, filterOperators, fields),
      sort,
      ...search,
    };

    try {
      const { blob, filename } = await source.export(loadOptions);
      downloadBlob(blob, filename);
    } catch (error) {
      // The grid renders this through its own error row (`grid.exportError`);
      // the console line keeps the underlying cause, which that one-line
      // message deliberately doesn't expose, reachable while debugging.
      setExportError(error);
      console.error('Grid export failed', error);
    } finally {
      setIsExporting(false);
    }
  }, [fields, filterOperators, filters, search, sort, source]);

  return {
    isExporting,
    exportError,
    exportErrorKey: exportError === null ? null : exportErrorKey(exportError),
    clearExportError,
    runExport,
    canExport: Boolean(source.export),
  };
}
