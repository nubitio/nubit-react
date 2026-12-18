import './NativeDataGridView.scss';
import React, { forwardRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConfirmDialog } from '@nubitio/ui';
import { useResourceStoreFactory } from '../data/ResourceStore';
import type { DataRecord } from '@nubitio/core';
import type { Field } from '../field/Field';
import { FieldType } from '../field/FieldType';
import type { ResourceToolbarAction } from '../crud/ResourceConfig';

import { useEvents, useCoreHttpClient, useCoreTranslation } from '@nubitio/core';
import { DATA_GRID_EVENTS } from './DataGridEvents';
import type { DataGridViewOptions } from './DataGridViewOptions';
import type { GridHandle } from './GridHandle';

import { useSmartCrudRoles } from '../crud/SmartCrudRolesContext';
import { computeDefaultOperators, getDefaultFilterOperator } from './FilterRow';
import { useGridQueryState } from './useGridQueryState';
import { resolveQuickSearch } from './GridQuickSearch';
import { getIdField } from './cellRendering';
import { useInlineEdit } from './useInlineEdit';
import { INLINE_EDIT_PORTAL_SELECTOR } from './InlineEditCell';
import { GridEmptyStateView } from './GridEmptyStateView';

import { useIsMobile } from './useIsMobile';
import { resolveColumnHeaders, resolveFieldGroupBoundaries } from './resolveColumnHeaders';
import { GridColumnGroup } from './GridColumnGroup';
import { SummaryFooter } from './SummaryFooter';
import { ACTIONS_COL_WIDTH, computeLayoutWidth, INLINE_ACTIONS_COL_WIDTH } from './gridLayoutUtils';
import { isCellEditMode, resolveInlineEditToolbar, toggleSetKey } from './gridFieldUtils';
import { useGridDataLoader } from './useGridDataLoader';
import { useGridExport } from './useGridExport';
import { useSynchronizedGridScroll } from './useSynchronizedGridScroll';
import { useAutoColumnWidths } from './useAutoColumnWidths';
import { useGridSelection } from './useGridSelection';
import { useColumnResize } from './useColumnResize';
import { buildNativeRowActions } from './nativeRowActions';
import { useFilterRemoteOptions } from './useFilterRemoteOptions';
import { useContainerWidth, useResolvedColumnWidths } from './useResolvedColumnWidths';
import { useGridHandle } from './useGridHandle';
import { GridToolbarView } from './GridToolbarView';
import { GridFilterBar } from './GridFilterBar';
import { GridFilterSheet } from './GridFilterSheet';
import { resolveHeaderFilterRow, useGridPreferences } from './GridPreferences';
import { GridTreeList } from './GridTreeList';
import { GridCards, GridCardSummary } from './GridCards';
import { GridTableHead } from './GridTableHead';
import { GridTableBody } from './GridTableBody';
import { GridPager } from './GridPager';
import { GridCardsFooter } from './GridCardsFooter';
import { GridRowMenu, type OpenRowMenu } from './GridRowMenu';
import { userNarrowedRows } from './userNarrowedRows';

export const NativeDataGridView = forwardRef<GridHandle, DataGridViewOptions>((options, ref) => {
  const { t } = useCoreTranslation();
  const gridPreferences = useGridPreferences();
  const httpClient = useCoreHttpClient();
  const resourceStoreFactory = useResourceStoreFactory();
  const toolbarPermissions = useSmartCrudRoles();
  const [on, emit] = useEvents();
  const idField = useMemo(() => getIdField(options.fields), [options.fields]);
  const getRowKey = useCallback(
    (row: DataRecord, fallback?: string | number): string | number => {
      const value = row[idField];
      if (typeof value === 'string' || typeof value === 'number') return value;
      return fallback ?? (value as string | number);
    },
    [idField],
  );
  const visibleFields = useMemo(
    () =>
      options.fields
        .filter((field) => field.visible && !field.hidden)
        .filter(
          (field) => options.visibleColumns == null || options.visibleColumns.includes(field.name),
        )
        .sort(
          (a, b) => (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER),
        ),
    [options.fields, options.visibleColumns],
  );
  const query = useGridQueryState({
    fields: options.fields,
    initialSort: options.sort,
    initialPageSize: options.pageSize,
    onFilterChange: options.onFilterChange,
  });
  const {
    filters,
    filterInputs,
    filterOperators,
    searchValue,
    sort,
    page,
    pageSize,
    setPage,
    replaceFilters,
  } = query;
  const filterRemoteOptions = useFilterRemoteOptions({
    fields: options.fields,
    visibleFields,
    filterToolbarFields: options.filterToolbarFields,
  });

  const [confirmRow, setConfirmRow] = useState<DataRecord | null>(null);
  const [expandedKeys, setExpandedKeys] = useState<Set<unknown>>(() => new Set());
  const [loadingMessage, setLoadingMessage] = useState('');
  const isMobile = useIsMobile();
  const [desktopView, setDesktopView] = useState<'table' | 'cards'>(
    options.cardView?.defaultView ?? 'table',
  );
  const canShowDesktopCards =
    !options.treeList && !!options.cardView && (!options.editMode || options.editMode === 'popup');
  const showCards =
    !options.treeList && (isMobile || (canShowDesktopCards && desktopView === 'cards'));
  const pageAppearance = options.appearance === 'page';
  const controlsInOneRow = gridPreferences.controlsInOneRow === true && !isMobile;
  // A phone reads a list by scrolling it, so its cards load the next page at the end of the
  // list instead of asking for a page number.
  const infiniteScroll = isMobile && showCards && (options.paging ?? true);
  const quickSearch = options.treeList
    ? undefined
    : resolveQuickSearch(options.quickSearch, showCards);
  const searchExpr = quickSearch?.searchExpr;
  const search = useMemo(
    () => (searchExpr && searchValue ? { searchExpr, searchValue } : undefined),
    [searchExpr, searchValue],
  );
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [expandedCardKeys, setExpandedCardKeys] = useState<Set<unknown>>(() => new Set());
  const [openRowMenu, setOpenRowMenu] = useState<OpenRowMenu | null>(null);
  const onContentReadyRef = useRef(options.onContentReady);
  const onRowPreparedRef = useRef(options.onRowPrepared);
  const tableWrapRef = useRef<HTMLDivElement>(null);
  const cardsRef = useRef<HTMLUListElement>(null);
  const theadRef = useRef<HTMLTableSectionElement>(null);
  const tbodyRef = useRef<HTMLTableSectionElement>(null);
  const tfootRef = useRef<HTMLTableSectionElement>(null);
  const hScrollRef = useRef<HTMLDivElement>(null);
  const syncHorizontalScrollRef = useRef<() => void>(() => {});
  const containerWidth = useContainerWidth(tableWrapRef);
  const [colWidths, setColWidths] = useState<Record<string, number>>({});

  useEffect(() => {
    onContentReadyRef.current = options.onContentReady;
  }, [options.onContentReady]);

  useEffect(() => {
    onRowPreparedRef.current = options.onRowPrepared;
  }, [options.onRowPrepared]);

  // Pages usually build the resource's fixed filter inline, so each render brings a new array
  // with the same rules. The store, and with it a request to the server, changes only when the
  // rules do.
  const filterKey = JSON.stringify(options.filter ?? null);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the rules, not the array.
  const defaultFilterRules = useMemo(() => options.filter as unknown[][] | undefined, [filterKey]);
  const source = useMemo(
    () =>
      resourceStoreFactory({
        url: options.url,
        idField,
        defaultFilterRules,
        defaultSortRules: sort,
        httpClient,
      }),
    [defaultFilterRules, httpClient, idField, options.url, resourceStoreFactory, sort],
  );

  const notifyContentReady = useCallback(() => onContentReadyRef.current?.(), []);
  const {
    rows,
    rowsGeneration,
    rowsRef,
    totalCount,
    gridSummary,
    isLoading: isGridLoading,
    setIsLoading: setIsGridLoading,
    loadError,
    isLoadingMore,
    loadMoreError,
    loadRows,
  } = useGridDataLoader({
    source,
    fields: options.fields,
    filters,
    filterOperators,
    sort,
    page,
    pageSize,
    paging: options.paging ?? true,
    search,
    manualLoad: options.manualLoad ?? false,
    extraFilter: options.treeList
      ? [[options.treeList.parentIdField, '=', options.treeList.rootValue ?? null]]
      : undefined,
    data: options.data,
    suppliedGridSummary: options.gridSummary,
    append: infiniteScroll,
    getRowKey,
    onPagesTrimmed: setPage,
    onContentReady: notifyContentReady,
  });

  const { isExporting, runExport, canExport, exportError, exportErrorKey, clearExportError } =
    useGridExport({
      source,
      fields: options.fields,
      filters,
      filterOperators,
      sort,
      search,
    });

  const notifySelectionChanged = useCallback(
    (nextRows: DataRecord[]) => {
      options.onSelectionChanged?.({ selectedRowsData: nextRows });
      emit(DATA_GRID_EVENTS.SELECTION_CHANGED, nextRows);
    },
    [emit, options],
  );
  const {
    selectedKeys,
    selectedRows,
    selectRow,
    allPageSelected,
    somePageSelected,
    toggleSelectAll,
    resetSelection,
    replaceSelection,
  } = useGridSelection({
    rows,
    getRowKey,
    multiple: options.selectionMode === 'multiple',
    onChange: notifySelectionChanged,
  });

  // Row actions menu: close on outside click, Escape, or when rows change
  const closeRowMenu = useCallback(() => {
    setOpenRowMenu(null);
  }, []);

  useSynchronizedGridScroll(
    { theadRef, tbodyRef, tfootRef, hScrollRef, syncRef: syncHorizontalScrollRef },
    {
      rowsLength: rows.length,
      visibleFieldCount: visibleFields.length,
      colWidths,
      containerWidth,
      summaryFieldCount: options.summaryFields?.length ?? 0,
      presentationKey: showCards,
    },
  );

  const autoColWidths = useAutoColumnWidths({
    theadRef,
    tbodyRef,
    fields: visibleFields,
    rows,
    remoteOptions: filterRemoteOptions,
    yesLabel: t('common.yes'),
    noLabel: t('common.no'),
    presentationKey: showCards,
  });

  // Card list keeps its own scroll position — reset it when the page changes. An infinitely
  // scrolled list only starts over with its first page: the others are added under it.
  useEffect(() => {
    if (infiniteScroll && page > 0) return;
    cardsRef.current?.scrollTo({ top: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a layout change keeps the place.
  }, [page]);

  // Close row menu if the underlying rows change (defensive)
  useEffect(() => {
    if (openRowMenu) closeRowMenu();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows.length]);

  // Close row menu when delete confirm dialog opens
  useEffect(() => {
    if (confirmRow && openRowMenu) {
      closeRowMenu();
    }
  }, [confirmRow, openRowMenu, closeRowMenu]);

  useEffect(() => {
    rows.forEach((row, rowIndex) => onRowPreparedRef.current?.({ data: row, rowIndex }));
  }, [rows]);

  useEffect(() => {
    if (!options.events?.SUCCESS) return;
    const sub = on(options.events.SUCCESS, () => void loadRows());
    return () => sub.unsubscribe();
  }, [loadRows, on, options.events]);

  const canInlineEditMode =
    !options.treeList &&
    (options.editMode === 'row' || options.editMode === 'cell' || options.editMode === 'batch');
  const cellEditMode = !options.treeList && isCellEditMode(options.editMode);
  const rowInlineMode = !options.treeList && options.editMode === 'row';
  const inlineEditToolbar = options.treeList
    ? { save: false, revert: false }
    : resolveInlineEditToolbar(options.editMode, options.inlineEditToolbar);
  const showRowInlineActions = !options.treeList && (options.inlineRowActions ?? rowInlineMode);

  const inlineEdit = useInlineEdit({
    mode: cellEditMode ? 'batch' : 'row',
    url: options.url,
    idField,
    adapter: options.adapter,
    httpClient,
    fields: options.fields,
    onSaveSuccess: () => void loadRows(),
    onSaveError: () => {},
    onBatchSave: options.onBatchSave,
  });

  const dirtyRowCount = rows.filter((row) => {
    const key = row[idField] ?? row;
    return inlineEdit.draftRows.has(key) && inlineEdit.hasDraftChanges(key, row);
  }).length;
  const hasPendingInlineEdits = dirtyRowCount > 0;
  const { activeCell, stopCellEdit } = inlineEdit;

  // Close the active cell editor when clicking outside the grid or its popovers.
  useEffect(() => {
    if (!activeCell) return;
    const handler = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest('.nb-datagrid__edit-cell')) return;
      if (target.closest(INLINE_EDIT_PORTAL_SELECTOR)) return;
      stopCellEdit();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [activeCell, stopCellEdit]);
  useGridHandle(ref, {
    fields: options.fields,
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
  });

  const toggleExpandedRow = useCallback(
    (key: unknown) => setExpandedKeys((current) => toggleSetKey(current, key)),
    [],
  );
  const toggleExpandedCard = useCallback(
    (key: unknown) => setExpandedCardKeys((current) => toggleSetKey(current, key)),
    [],
  );
  const toggleRowMenu = useCallback(
    (key: unknown, rect: DOMRect, actions: ResourceToolbarAction[]) =>
      setOpenRowMenu((current) => (current && current.key === key ? null : { key, rect, actions })),
    [],
  );
  const clearFilters = () => replaceFilters({}, computeDefaultOperators(options.fields));
  const openFilterSheet = () => setFilterSheetOpen(true);

  const rowEditable = (row: DataRecord): boolean => options.canEditRow?.(row) !== false;
  const rowDeletable = (row: DataRecord): boolean => options.canDeleteRow?.(row) !== false;

  const buildRowActions = (row: DataRecord): ResourceToolbarAction[] =>
    buildNativeRowActions({
      row,
      options,
      labels: {
        inlineEdit: t('grid.inlineEditRow'),
        edit: t('grid.buttonEdit'),
        view: t('grid.buttonView'),
        delete: t('grid.buttonDelete'),
      },
      editable: rowEditable(row),
      deletable: rowDeletable(row),
      rowInlineMode,
      canInlineEditMode,
      inlineEditing: inlineEdit.isEditing(row[idField]),
      startInlineEdit: () => inlineEdit.startEdit(row),
      emitEdit: () => emit(options.events!.EDIT!, { row }),
      requestDelete: () => setConfirmRow(row),
    });

  const editRow = (row: DataRecord) => {
    if (options.onEdit) options.onEdit(row);
    else emit(options.events!.EDIT!, { row });
  };

  const openRow = (row: DataRecord) => {
    if (
      !options.treeList &&
      options.allowEdit &&
      rowEditable(row) &&
      rowInlineMode &&
      canInlineEditMode
    ) {
      inlineEdit.startEdit(row);
      return;
    }
    if (options.allowEdit && rowEditable(row) && (options.onEdit || options.events?.EDIT)) {
      editRow(row);
      return;
    }
    if (options.allowView && options.onView) {
      options.onView(row);
    }
  };

  const onAddClick = () => {
    if (options.onAdd) {
      options.onAdd();
      return;
    }
    if (options.events?.ADD) emit(options.events.ADD);
  };
  const confirmDelete = () => {
    if (confirmRow) {
      if (options.onDelete) {
        options.onDelete(confirmRow);
      } else if (options.events?.DELETE) {
        emit(options.events.DELETE, { row: confirmRow });
      }
    }
    setConfirmRow(null);
  };

  const handleResizeMouseDown = useColumnResize({ setColWidths, syncHorizontalScrollRef });

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const hasCheckbox = options.selectionMode === 'multiple';

  const hasBuiltInRowActions = Boolean(
    (options.allowEdit &&
      ((rowInlineMode && showRowInlineActions) || options.onEdit || options.events?.EDIT)) ||
    (options.allowView && options.onView) ||
    (options.allowDelete && (options.onDelete || options.events?.DELETE)),
  );
  const hasRowActions = Boolean(
    options.mode !== 'minimal' && (hasBuiltInRowActions || options.rowActions),
  );
  const colSpan =
    visibleFields.length +
    (hasCheckbox ? 1 : 0) +
    (options.detailFields ? 1 : 0) +
    (hasRowActions ? 1 : 0);
  const hasDetail = Boolean(options.detailFields);
  const actionsColWidth = canInlineEditMode ? INLINE_ACTIONS_COL_WIDTH : ACTIONS_COL_WIDTH;
  const layoutWidth = computeLayoutWidth({
    visibleFields,
    colWidths,
    autoWidths: autoColWidths,
    hasCheckbox,
    hasDetail,
    hasRowActions,
    containerWidth,
    actionsColWidth,
  });

  const resolvedColWidths = useResolvedColumnWidths({
    visibleFields,
    colWidths,
    autoColWidths,
    hasCheckbox,
    hasDetail,
    hasRowActions,
    containerWidth,
    actionsColWidth,
  });

  const columnHeaders = useMemo(
    () => resolveColumnHeaders(visibleFields, options.columnGroupDefs),
    [visibleFields, options.columnGroupDefs],
  );
  const fieldGroupBoundaries = useMemo(
    () => resolveFieldGroupBoundaries(visibleFields, options.columnGroupDefs),
    [visibleFields, options.columnGroupDefs],
  );
  const hasGroupedHeaders = columnHeaders.groupDepth > 0;
  const headerRowCount = hasGroupedHeaders ? columnHeaders.groupDepth + 1 : 1;

  const tableLayoutStyle = {
    '--nb-datagrid-layout-width': `${layoutWidth}px`,
    '--nb-datagrid-header-row-count': headerRowCount,
  } as React.CSSProperties;

  // Mobile card layout: first visible column becomes the card title, the next
  // few become labelled meta rows. Filtering/sorting move to a bottom sheet.
  const filterableFields = options.fields.filter(
    (field) =>
      field.filterable &&
      (visibleFields.includes(field) || options.filterToolbarFields?.includes(field.name)),
  );
  // The listed fields lead the filter sheet, in the order given.
  const toolbarFilterFields = (options.filterToolbarFields ?? [])
    .map((name) => filterableFields.find((field) => field.name === name))
    .filter((field): field is Field => !!field);
  const sortableFields = visibleFields.filter((field) => field.sortable);
  const activeFilterCount = Object.values(filterInputs).filter(
    (value) => value.trim() !== '',
  ).length;
  // With the header filter row on desktop, a lone "Filters" button only repeats it. Keep the bar
  // where it adds something: preset chips, the mobile sheet, active filters to clear, or grids
  // without a header row.
  const hasFilterPresets = (options.filterPresets?.length ?? 0) > 0;
  // The person may hide the header row (their preference); the sheet then is where they filter. When they can
  // switch it, the button stays, since the switch lives in the sheet.
  const headerFilterRow = resolveHeaderFilterRow(options.filterRow, gridPreferences);
  const canSwitchFilterRow =
    options.filterRow !== false && !!gridPreferences.onFilterRowChange && !isMobile && !showCards;
  // A desktop table without the header row (or whose row the person may switch) filters from the sheet, so
  // it gets the Filters button even when the resource configured no shortcut bar.
  const filtersButtonOnItsOwn =
    !isMobile &&
    !showCards &&
    filterableFields.length > 0 &&
    ((!headerFilterRow && options.filterRow !== false) || canSwitchFilterRow);
  const showFiltersButton =
    !headerFilterRow || isMobile || hasFilterPresets || filtersButtonOnItsOwn;
  const showShortcutBar = showFiltersButton || activeFilterCount > 0;
  const isFullMode = options.mode === 'full' || !options.mode;
  // On full-mode mobile grids the primary "New" action becomes a FAB so the
  // toolbar stays a single compact row.
  const showFab = Boolean(
    isMobile && isFullMode && options.allowAdd && (options.toolbarVisible ?? true),
  );
  // A failed export reuses the grid's own error row rather than inventing a
  // second surface; a caller-supplied errorMessage still wins, since it is
  // about the data the user is looking at.
  const errorRowMessage = options.errorMessage || (exportErrorKey ? t(exportErrorKey) : null);
  const dismissErrorRow = options.errorMessage
    ? options.onDismissError
    : exportError
      ? clearExportError
      : undefined;
  // Keep the existing single-column search in cards for resources that have
  // not configured a multi-field search. On tables the filter row is enough.
  const automaticSearchField =
    options.quickSearch === undefined && showCards && (options.filterRow ?? true)
      ? filterableFields.find(
          (field) => getDefaultFilterOperator(field) === 'contains' && !field.formatter,
        )
      : undefined;
  const quickFilterColumns =
    (showCards || pageAppearance) && (options.filterRow ?? true)
      ? filterableFields.filter(
          (field) =>
            options.quickFilterFields?.includes(field.name) &&
            (field.type === FieldType.ENTITY || field.type === FieldType.ENUM),
        )
      : [];

  const hasMoreRows = infiniteScroll && (page + 1) * pageSize < totalCount;
  const loadMoreRows = () => {
    if (hasMoreRows && !isGridLoading && !isLoadingMore) setPage(page + 1);
  };
  const pageStart = totalCount > 0 ? page * pageSize + 1 : 0;
  const pageEnd = totalCount > 0 ? Math.min((page + 1) * pageSize, totalCount) : 0;
  const recordRangeLabel =
    totalCount > 0
      ? t('grid.recordRange', { start: pageStart, end: pageEnd, total: totalCount })
      : t('grid.noRecordCount');
  const selectedCount = options.treeList ? selectedKeys.length : selectedRows.length;
  const selectedCountLabel =
    selectedCount > 0 ? t('grid.selectedCount', { count: selectedCount }) : null;
  const pageStatusLabel =
    totalPages > 0 ? t('grid.pageStatus', { page: page + 1, total: totalPages }) : null;
  return (
    <div className="view datagrid-list">
      <div className={`view-wrapper ${isFullMode ? 'view-wrapper-datagrid-list list-page' : ''}`}>
        <div
          aria-busy={isGridLoading}
          className={`grid theme-dependent nb-datagrid${options.zebraRows ? ' nb-datagrid--zebra' : ''}${showCards ? ' nb-datagrid--cards' : ''}${showCards && options.cardView?.density === 'compact' ? ' nb-datagrid--cards-compact' : ''}${pageAppearance ? ' nb-datagrid--page' : ''}${infiniteScroll ? ' nb-datagrid--infinite' : ''}`}
        >
          {options.aboveGrid ? (
            <div className="nb-datagrid__above-grid">{options.aboveGrid}</div>
          ) : null}
          <div
            className={`nb-datagrid__controls${controlsInOneRow ? ' nb-datagrid__controls--one-row' : ''}`}
          >
            {(options.toolbarVisible ?? true) && options.mode !== 'minimal' && (
              <GridToolbarView
                options={options}
                isMobile={isMobile}
                pageAppearance={pageAppearance}
                headingForScreenReadersOnly={controlsInOneRow}
                recordRangeLabel={recordRangeLabel}
                canShowDesktopCards={canShowDesktopCards}
                desktopView={desktopView}
                onDesktopViewChange={(value) => {
                  closeRowMenu();
                  if (searchValue && options.quickSearch) setPage(0);
                  setDesktopView(value);
                }}
                permissions={toolbarPermissions}
                onAdd={onAddClick}
                showAddButton={!showFab}
                exportAction={{ onClick: runExport, canExport, isExporting }}
                selectedCount={selectedCount}
                showFilterButton={
                  showCards && (options.filterRow ?? true) && filterableFields.length > 0
                }
                activeFilterCount={activeFilterCount}
                onOpenFilters={openFilterSheet}
                inlineEditToolbar={inlineEditToolbar}
                hasPendingInlineEdits={hasPendingInlineEdits}
                inlineEdit={inlineEdit}
                onRefresh={() => void loadRows()}
              />
            )}
            <GridFilterBar
              options={options}
              query={query}
              remoteOptions={filterRemoteOptions}
              quickSearch={quickSearch}
              automaticSearchField={automaticSearchField}
              quickFilterColumns={quickFilterColumns}
              showShortcutBar={showShortcutBar}
              showFiltersButton={showFiltersButton}
              filtersButtonOnItsOwn={filtersButtonOnItsOwn}
              activeFilterCount={activeFilterCount}
              onOpenFilters={openFilterSheet}
              onClearFilters={clearFilters}
            />
          </div>
          {cellEditMode && hasPendingInlineEdits && !inlineEditToolbar && (
            <div className="nb-datagrid__batch-bar nb-datagrid__batch-bar--compact" role="status">
              <span className="nb-datagrid__batch-bar-label">
                {t('grid.inlineUnsavedRows', { count: dirtyRowCount })}
              </span>
            </div>
          )}
          <div className="nb-datagrid__table-wrap" ref={tableWrapRef}>
            {options.treeList ? (
              <GridTreeList
                options={options}
                rows={rows}
                source={source}
                query={query}
                getRowKey={getRowKey}
                visibleFields={visibleFields}
                selectedKeys={selectedKeys}
                replaceSelection={replaceSelection}
                buildRowActions={buildRowActions}
                permissions={toolbarPermissions}
                openRow={openRow}
                onReload={loadRows}
                isLoading={isGridLoading}
                loadError={loadError}
              />
            ) : showCards ? (
              <GridCards
                options={options}
                rows={rows}
                rowsGeneration={rowsGeneration}
                isLoading={isGridLoading}
                idField={idField}
                getRowKey={getRowKey}
                selectedKeys={selectedKeys}
                selectRow={selectRow}
                openRow={openRow}
                buildRowActions={buildRowActions}
                permissions={toolbarPermissions}
                visibleFields={visibleFields}
                remoteOptions={filterRemoteOptions}
                hasCheckbox={hasCheckbox}
                expandedKeys={expandedKeys}
                onToggleExpanded={toggleExpandedRow}
                expandedCardKeys={expandedCardKeys}
                onToggleCardExpanded={toggleExpandedCard}
                onToggleRowMenu={toggleRowMenu}
                cardsRef={cardsRef}
                footer={
                  infiniteScroll ? (
                    <GridCardsFooter
                      loadedCount={rows.length}
                      totalCount={totalCount}
                      hasMore={hasMoreRows}
                      isLoadingMore={isLoadingMore}
                      loadMoreError={loadMoreError}
                      onLoadMore={loadMoreRows}
                      onRetry={() => void loadRows()}
                      showRefresh={options.refreshPlacement === 'footer'}
                      onRefresh={() => void loadRows()}
                      listRef={cardsRef}
                    />
                  ) : undefined
                }
              />
            ) : (
              <table
                className={[
                  'nb-datagrid__table',
                  hasGroupedHeaders ? 'nb-datagrid__table--grouped-headers' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                style={tableLayoutStyle}
                aria-label={options.title}
                aria-rowcount={totalCount || rows.length}
              >
                <GridColumnGroup
                  fields={visibleFields}
                  colWidths={resolvedColWidths}
                  hasCheckbox={hasCheckbox}
                  hasDetail={hasDetail}
                  hasRowActions={hasRowActions}
                />
                <GridTableHead
                  theadRef={theadRef}
                  visibleFields={visibleFields}
                  columnHeaders={columnHeaders}
                  fieldGroupBoundaries={fieldGroupBoundaries}
                  resolvedColWidths={resolvedColWidths}
                  query={query}
                  remoteOptions={filterRemoteOptions}
                  filterRow={headerFilterRow}
                  hasDetail={hasDetail}
                  hasCheckbox={hasCheckbox}
                  hasRowActions={hasRowActions}
                  actionsColWidth={actionsColWidth}
                  colSpan={colSpan}
                  allPageSelected={allPageSelected}
                  somePageSelected={somePageSelected}
                  onToggleSelectAll={toggleSelectAll}
                  onResizeMouseDown={handleResizeMouseDown}
                  errorRowMessage={errorRowMessage}
                  onDismissError={dismissErrorRow}
                />
                <GridTableBody
                  tbodyRef={tbodyRef}
                  isLoading={isGridLoading}
                  hasDetail={hasDetail}
                  selectedKeys={selectedKeys}
                  getRowKey={getRowKey}
                  expandedKeys={expandedKeys}
                  options={options}
                  rows={rows}
                  idField={idField}
                  visibleFields={visibleFields}
                  resolvedColWidths={resolvedColWidths}
                  fieldGroupBoundaries={fieldGroupBoundaries}
                  remoteOptions={filterRemoteOptions}
                  hasCheckbox={hasCheckbox}
                  hasRowActions={hasRowActions}
                  colSpan={colSpan}
                  inlineEdit={inlineEdit}
                  rowInlineMode={rowInlineMode}
                  cellEditMode={cellEditMode}
                  canInlineEditMode={canInlineEditMode}
                  showRowInlineActions={showRowInlineActions}
                  rowEditable={rowEditable}
                  buildRowActions={buildRowActions}
                  permissions={toolbarPermissions}
                  selectRow={selectRow}
                  onEditRow={editRow}
                  onRequestDelete={setConfirmRow}
                  onToggleExpanded={toggleExpandedRow}
                  onToggleRowMenu={toggleRowMenu}
                />
                <SummaryFooter
                  fields={visibleFields}
                  hasCheckbox={hasCheckbox}
                  hasDetail={hasDetail}
                  hasRowActions={hasRowActions}
                  rows={rows}
                  summaryFields={options.summaryFields}
                  gridSummary={gridSummary}
                  footerRef={tfootRef}
                  colWidths={resolvedColWidths}
                />
              </table>
            )}
            {!options.treeList && rows.length === 0 && !isGridLoading && (
              <GridEmptyStateView
                emptyState={options.emptyState}
                error={loadError}
                filtered={userNarrowedRows(activeFilterCount, searchValue)}
                onClearFilters={activeFilterCount > 0 ? clearFilters : undefined}
                onRetry={() => void loadRows()}
                onAdd={options.allowAdd && !options.addDisabled ? onAddClick : undefined}
                fallbackTitle={t('grid.noRecords')}
              />
            )}
            {!showCards && !options.treeList && (
              <div
                ref={hScrollRef}
                className={`nb-datagrid__hscroll${layoutWidth > containerWidth ? '' : ' nb-datagrid__hscroll--hidden'}`}
                aria-hidden="true"
                tabIndex={-1}
              >
                <div className="nb-datagrid__hscroll-inner" style={{ width: layoutWidth }} />
              </div>
            )}
            {isGridLoading && rows.length > 0 && (
              <div className="nb-datagrid__loading-overlay" aria-live="polite">
                <div className="nb-datagrid__loading-card">
                  {loadingMessage || t('grid.loading')}
                </div>
              </div>
            )}
          </div>
          {showCards && (options.summaryFields?.length ?? 0) > 0 && rows.length > 0 && (
            <GridCardSummary
              summaryFields={options.summaryFields!}
              gridSummary={gridSummary}
              rows={rows}
            />
          )}
          {showFab && (
            <button
              type="button"
              className="nb-datagrid__fab"
              aria-label={t('grid.buttonNew')}
              disabled={options.addDisabled}
              onClick={onAddClick}
            >
              <i className="ph ph-plus" aria-hidden="true" />
            </button>
          )}
          {(options.paging ?? true) && !infiniteScroll && (
            <GridPager
              query={query}
              totalPages={totalPages}
              recordRangeLabel={recordRangeLabel}
              selectedCountLabel={selectedCountLabel}
              pageStatusLabel={pageStatusLabel}
              refreshInFooter={options.refreshPlacement === 'footer'}
              onRefresh={() => void loadRows()}
            />
          )}
          <ConfirmDialog
            open={Boolean(confirmRow)}
            title={t('dialog.confirmDeleteTitle')}
            message={t('dialog.confirmDelete')}
            variant="danger"
            cancelLabel={t('dialog.buttonCancel')}
            confirmLabel={t('grid.buttonDelete')}
            onCancel={() => setConfirmRow(null)}
            onConfirm={confirmDelete}
          />
          {openRowMenu && (
            <GridRowMenu
              menu={openRowMenu}
              isMobile={isMobile}
              permissions={toolbarPermissions}
              onClose={closeRowMenu}
              scrollContainerRef={tbodyRef}
            />
          )}
          <GridFilterSheet
            open={filterSheetOpen}
            onClose={() => setFilterSheetOpen(false)}
            query={query}
            fields={[
              ...toolbarFilterFields,
              ...filterableFields.filter((field) => !toolbarFilterFields.includes(field)),
            ]}
            sortableFields={sortableFields}
            remoteOptions={filterRemoteOptions}
            activeFilterCount={activeFilterCount}
            onClearFilters={clearFilters}
            beforeToolbar={options.beforeToolbar}
            filterRow={
              canSwitchFilterRow && gridPreferences.onFilterRowChange
                ? { checked: headerFilterRow, onChange: gridPreferences.onFilterRowChange }
                : undefined
            }
          />
        </div>
      </div>
    </div>
  );
});

NativeDataGridView.displayName = 'NativeDataGridView';
