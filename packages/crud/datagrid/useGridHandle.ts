import {
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  type Dispatch,
  type ForwardedRef,
  type RefObject,
  type SetStateAction,
} from 'react';
import { useCoreTranslation } from '@nubitio/core';
import type { DataRecord } from '@nubitio/core';
import type { Field } from '../field/Field';
import type { FilterRule } from '../field/FilterRule';
import {
  buildFilterExpression,
  computeDefaultOperators,
  getDefaultFilterOperator,
} from './FilterRow';
import type { GridHandle } from './GridHandle';
import type { GridQueryState } from './useGridQueryState';
import type { UseInlineEditResult } from './useInlineEdit';

interface GridHandleOptions {
  fields: Field[];
  idField: string;
  getRowKey: (row: DataRecord, fallback?: string | number) => string | number;
  rowsRef: RefObject<DataRecord[]>;
  loadRows: () => Promise<unknown> | void;
  selectedKeys: (string | number)[];
  resetSelection: () => void;
  query: Pick<GridQueryState, 'filters' | 'filterOperators' | 'replaceFilters' | 'resetQuery'>;
  inlineEdit: UseInlineEditResult;
  setIsGridLoading: (loading: boolean) => void;
  setLoadingMessage: (message: string) => void;
  setExpandedKeys: Dispatch<SetStateAction<Set<unknown>>>;
}

/** The imperative API a page gets through the grid's ref: refresh, selection, filters, edits. */
export function useGridHandle(
  ref: ForwardedRef<GridHandle>,
  {
    fields,
    idField,
    getRowKey,
    rowsRef,
    loadRows,
    selectedKeys,
    resetSelection,
    query,
    inlineEdit,
    setIsGridLoading,
    setLoadingMessage,
    setExpandedKeys,
  }: GridHandleOptions,
): void {
  const { t } = useCoreTranslation();
  const { filters, filterOperators, replaceFilters, resetQuery } = query;

  // Snapshot of mutable state read by the imperative handle. Updated after every render
  // so handle methods always see current values without the handle itself being rebuilt.
  const handleStateRef = useRef({
    selectedKeys,
    filters,
    filterOperators,
    loadRows,
    idField,
    inlineEdit,
  });
  useLayoutEffect(() => {
    handleStateRef.current = {
      selectedKeys,
      filters,
      filterOperators,
      loadRows,
      idField,
      inlineEdit,
    };
  }, [filterOperators, filters, idField, inlineEdit, loadRows, selectedKeys]);

  useImperativeHandle(
    ref,
    () => ({
      showLoading: (message) => {
        setLoadingMessage(message ?? t('grid.loading'));
        setIsGridLoading(true);
      },
      hideLoading: () => setIsGridLoading(false),
      refresh: () => void handleStateRef.current.loadRows(),
      reset: () => {
        resetSelection();
        resetQuery();
        setExpandedKeys(new Set());
      },
      loadData: () => Promise.resolve(rowsRef.current),
      getSelectedRowKey: () => {
        const key = handleStateRef.current.selectedKeys[0];
        return typeof key === 'string' || typeof key === 'number' ? key : undefined;
      },
      getSelectedRow: () =>
        rowsRef.current.find(
          (row) => row[handleStateRef.current.idField] === handleStateRef.current.selectedKeys[0],
        ),
      getSelectedRowKeys: () => handleStateRef.current.selectedKeys,
      getSelectedRows: () =>
        rowsRef.current.filter((row) =>
          handleStateRef.current.selectedKeys.includes(getRowKey(row)),
        ),
      getFilter: () =>
        buildFilterExpression(
          handleStateRef.current.filters,
          handleStateRef.current.filterOperators,
          fields,
        ),
      filter: (filterRule: FilterRule | null) => {
        const { filterOperators: currentOps } = handleStateRef.current;
        const ruleField = filterRule
          ? (fields.find((f) => f.name === filterRule.field) ?? fields[0])
          : undefined;
        const nextFilters = filterRule
          ? { [filterRule.field]: String(filterRule.value ?? '') }
          : {};
        const nextOperators = filterRule
          ? {
              ...currentOps,
              [filterRule.field]:
                filterRule.operator || (ruleField ? getDefaultFilterOperator(ruleField) : '='),
            }
          : computeDefaultOperators(fields);
        replaceFilters(nextFilters, nextOperators);
      },
      hasEditData: () => handleStateRef.current.inlineEdit.draftRows.size > 0,
      saveChanges: () => handleStateRef.current.inlineEdit.saveAll(),
    }),
    [
      fields,
      getRowKey,
      replaceFilters,
      resetQuery,
      resetSelection,
      rowsRef,
      setExpandedKeys,
      setIsGridLoading,
      setLoadingMessage,
      t,
    ],
  );
}
