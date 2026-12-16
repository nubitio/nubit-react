import { useCallback, useMemo } from 'react';
import { TreeList } from '@nubitio/ui';
import type { ContextMenuItem } from '@nubitio/ui';
import { useCoreTranslation } from '@nubitio/core';
import type { DataRecord } from '@nubitio/core';
import type { Field } from '../field/Field';
import type { ResourceToolbarAction } from '../crud/ResourceConfig';
import type { ResourceStore } from '../data/ResourceStore';
import type { DataGridViewOptions } from './DataGridViewOptions';
import { renderCell } from './cellRendering';
import { buildFilterExpression } from './FilterRow';
import { isToolbarActionVisible } from './gridToolbar';
import type { GridQueryState } from './useGridQueryState';

interface GridTreeListProps {
  options: DataGridViewOptions;
  rows: DataRecord[];
  source: ResourceStore;
  query: Pick<GridQueryState, 'filters' | 'filterOperators' | 'sort'>;
  getRowKey: (row: DataRecord, fallback?: string | number) => string | number;
  visibleFields: Field[];
  selectedKeys: (string | number)[];
  replaceSelection: (rows: DataRecord[]) => void;
  buildRowActions: (row: DataRecord) => ResourceToolbarAction[];
  permissions: string[];
  openRow: (row: DataRecord) => void;
  onReload: () => Promise<unknown>;
  isLoading: boolean;
  loadError: unknown;
}

/** The grid's rows as a tree: root nodes come from the grid's page, children load per node. */
export function GridTreeList({
  options,
  rows,
  source,
  query,
  getRowKey,
  visibleFields,
  selectedKeys,
  replaceSelection,
  buildRowActions,
  permissions,
  openRow,
  onReload,
  isLoading,
  loadError,
}: GridTreeListProps) {
  const { t } = useCoreTranslation();
  const { filters, filterOperators, sort } = query;
  const loadTreeChildren = useCallback(
    async (parent: DataRecord, { signal }: { signal: AbortSignal }): Promise<DataRecord[]> => {
      const treeConfig = options.treeList;
      if (!treeConfig) return [];
      const parentId = getRowKey(parent);
      const take = Math.max(1, Math.floor(treeConfig.childrenPageSize ?? 500));
      const maxChildren = Math.max(1, Math.floor(treeConfig.maxChildren ?? 10_000));
      const children: DataRecord[] = [];
      for (let skip = 0; skip <= maxChildren; skip += take) {
        if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
        const requested = Math.min(take, maxChildren + 1 - skip);
        const result = await source.load({
          filter: [
            ...buildFilterExpression(filters, filterOperators, options.fields),
            [treeConfig.parentIdField, '=', parentId],
          ],
          sort,
          skip,
          take: requested,
          signal,
        });
        children.push(...result.data);
        if (children.length > maxChildren) {
          throw new Error(
            `TreeList node exceeds the configured maxChildren limit (${maxChildren}).`,
          );
        }
        if (result.data.length < requested) return children;
      }
      return children;
    },
    [filterOperators, filters, getRowKey, options.fields, options.treeList, sort, source],
  );

  const treeListColumns = useMemo(
    () =>
      visibleFields.map((field) => ({
        id: field.name,
        header: field.label,
        sortable: field.sortable,
        value: (row: DataRecord) => row[field.name],
        render: (row: DataRecord) => renderCell(field, row, 0, 0),
      })),
    [visibleFields],
  );
  const treeSelectedIds = useMemo(() => new Set(selectedKeys), [selectedKeys]);
  const treeRowActions = (row: DataRecord): ContextMenuItem[] =>
    buildRowActions(row)
      .filter((action) => isToolbarActionVisible(action, permissions))
      .map((action) => ({
        label: action.text,
        icon: action.icon,
        danger: action.type === 'danger',
        disabled: action.disabled,
        onClick: action.onClick,
      }));

  if (!options.treeList) return null;

  return (
    <TreeList
      ariaLabel={options.title}
      items={rows}
      getId={(row) => getRowKey(row)}
      getParentId={(row) => {
        const parent = row[options.treeList!.parentIdField];
        return parent == null || parent === options.treeList!.rootValue
          ? null
          : (parent as string | number);
      }}
      getChildren={
        options.treeList.childrenField
          ? (row) => {
              const children = row[options.treeList!.childrenField!];
              return Array.isArray(children) ? (children as DataRecord[]) : [];
            }
          : undefined
      }
      hasChildren={
        options.treeList.hasChildrenField
          ? (row) => Boolean(row[options.treeList!.hasChildrenField!])
          : undefined
      }
      loadChildren={options.treeList.childrenField ? undefined : loadTreeChildren}
      withParent={(child, parent) => ({
        ...child,
        [options.treeList!.parentIdField]: getRowKey(parent),
      })}
      columns={treeListColumns}
      filterable={false}
      selectionMode={options.selectionMode === 'multiple' ? 'multiple' : 'none'}
      selectedIds={treeSelectedIds}
      onSelectedItemsChange={(records) => replaceSelection([...records])}
      rowActions={treeRowActions}
      onRowActivate={(row) => openRow(row)}
      onMove={
        options.treeList.onMove
          ? async (event) => {
              await options.treeList!.onMove?.(event);
              await onReload();
            }
          : undefined
      }
      loading={isLoading}
      error={loadError ? t('grid.loadErrorDescription') : undefined}
      emptyState={t('grid.noRecords')}
      testId={`${options.id}-tree-list`}
    />
  );
}
