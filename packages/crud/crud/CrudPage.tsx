import React, { useCallback, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { FORM_EVENTS } from '../form/FormEvents';
import { CrudFormShell } from '../view/CrudFormShell';
import { useCrudViews } from '../view/CrudViewContext';
import { resolveViewMode } from '../view/viewMode';
import { useCrudPage } from './useCrudPage';
import { useCoreTranslation, useEvents, useCoreHttpClient } from '@nubitio/core';
import { useResourceStoreFactory } from '../data/ResourceStore';
import { useFormSubmit } from '../form/useFormSubmit';
import type { UseFormSubmitAccessors } from '../form/FormSubmitAccessors';
import { HydraAdapter } from '../adapter/HydraAdapter';
import type { ResourceConfig, ResourceRowActions, ResourceToolbarAction } from './ResourceConfig';
import type { BulkAction } from './BulkAction';
import type { Field } from '../field/Field';
import { AuditTrailPanel } from './AuditTrailPanel';
import { createAuditFieldLabelResolver } from './AuditTrail';
import { DialogStoreProvider } from './DialogStoreProvider';
import { useCrudDialogStore } from './useCrudDialogStore';
import type { DialogMode } from './dialogStore';
import { Button, ConfirmDialog, EmptyState } from '@nubitio/ui';
import { resolveCrudResource } from './resolveCrudResource';
import type { FormDataRecord } from '../form/FormDataSnapshot';
import type { FormHandle } from '../form/FormHandle';
import type { DataRecord } from '@nubitio/core';
import type { GridHandle } from '../datagrid/GridHandle';
import { resolveResourceDetails } from './resolveResourceDetails';
import { resolveResourceToolbar } from './resolveResourceToolbar';
import type { SmartCrudOperation } from './fieldOperationSemantics';
import { ColumnChooserButton } from './ColumnChooserButton';
import { useColumnChooser } from './useColumnChooser';

const DETACHED_ACCESSORS: UseFormSubmitAccessors = {
  getDetailRows: () => [],
  getFieldValue: () => undefined,
  getFormData: () => ({}),
  getUploadedFiles: () => [],
  isEditMode: () => false,
};

type GridSelectionChange = {
  selectedRowsData?: unknown[];
};

interface CrudPageProps<T extends DataRecord = DataRecord> {
  resource: ResourceConfig<T>;
  /**
   * Called whenever any form field value changes.
   * Receives a snapshot of the full current form data object.
   * Wire this to SmartCrudPage's formData state for reactive rule evaluation.
   */
  onFormDataChange?: (data: FormDataRecord) => void;
  /**
   * When provided, open the edit dialog for this record on mount.
   * Enables URL deep-linking (e.g. /products/42 → edit record 42).
   * Defaults to null — existing behaviour unchanged when omitted.
   */
  initialRecordId?: string | number | null;
  /**
   * When true, open the add dialog on mount.
   * Enables URL deep-linking (e.g. /products/new → open add dialog).
   * Defaults to false — existing behaviour unchanged when omitted.
   */
  initialIsNew?: boolean;
  computedValues?: FormDataRecord;
  initialFilters?: Record<string, string>;
  onFiltersChange?: (filters: Record<string, string>) => void;
  /**
   * Optional external form ref. When provided, CrudPage uses it instead of
   * creating an internal one — allows the parent to call setFieldValue /
   * getFieldValue on the active dialog form (e.g. for field observers).
   */
  formRef?: React.RefObject<FormHandle | null>;
  /**
   * Called whenever grid row selection changes, after internal selection state
   * is updated. Receives the full selected row objects.
   */
  onSelectionChanged?: (rows: DataRecord[]) => void;
  /** Disables the edit action on every grid row (passed through to DataGridView). */
  editDisabled?: boolean;
  /** Disables the delete action on every grid row (passed through to DataGridView). */
  deleteDisabled?: boolean;
  /** External ref forwarded to the DataGridView — allows the parent to call
   *  showLoading / hideLoading / refresh / getSelectedRow imperatively. */
  gridRef?: React.RefObject<GridHandle | null>;
  /** Overrides `resource.aboveGrid` — KPI cards, banners, etc. */
  aboveGrid?: ResourceConfig<T>['aboveGrid'];
  onOperationChange?: (operation: SmartCrudOperation | null) => void;
}

// Stable defaults — inline `{}` fallbacks would change identity on every
// render and cascade into grid data reloads via the filter memos below.
const EMPTY_INITIAL_FILTERS: Record<string, string> = {};
const EMPTY_COMPUTED_VALUES: Record<string, unknown> = {};

function inferFilterOperator(field: Field): NonNullable<Field['selectedFilterOperation']> {
  if (field.selectedFilterOperation) {
    return field.selectedFilterOperation;
  }

  return field.valueType === 'string' ? 'contains' : '=';
}

function buildRoutingFilterRules(
  fields: Field[],
  initialFilters: Record<string, string>,
): Array<{ field: string; operator: string; value: string | number | boolean }> {
  return Object.entries(initialFilters).flatMap(([name, value]) => {
    const field = fields.find(
      (candidate) => candidate.name === name && candidate.filterable !== false,
    );
    if (!field || value === '') {
      return [];
    }

    return [
      {
        field: name,
        operator: inferFilterOperator(field),
        value,
      },
    ];
  });
}

/**
 * Public export — wraps CrudPageInner in its own DialogStoreProvider so that
 * existing pages do not need to add a provider themselves.
 */
export const CrudPage = <T extends DataRecord = DataRecord>({
  resource,
  onFormDataChange,
  initialRecordId,
  initialIsNew,
  computedValues,
  initialFilters,
  onFiltersChange,
  formRef,
  onSelectionChanged,
  editDisabled,
  deleteDisabled,
  gridRef,
  aboveGrid,
  onOperationChange,
}: CrudPageProps<T>) => (
  <DialogStoreProvider>
    <CrudPageInner
      resource={resource}
      onFormDataChange={onFormDataChange}
      initialRecordId={initialRecordId}
      initialIsNew={initialIsNew}
      computedValues={computedValues}
      initialFilters={initialFilters}
      onFiltersChange={onFiltersChange}
      formRef={formRef}
      onSelectionChanged={onSelectionChanged}
      editDisabled={editDisabled}
      deleteDisabled={deleteDisabled}
      gridRef={gridRef}
      aboveGrid={aboveGrid}
      onOperationChange={onOperationChange}
    />
  </DialogStoreProvider>
);

const CrudPageInner = <T extends DataRecord = DataRecord>({
  resource,
  onFormDataChange,
  initialRecordId = null,
  initialIsNew = false,
  computedValues = EMPTY_COMPUTED_VALUES as FormDataRecord,
  initialFilters = EMPTY_INITIAL_FILTERS,
  onFiltersChange,
  formRef: externalFormRef,
  onSelectionChanged: externalOnSelectionChanged,
  editDisabled,
  deleteDisabled,
  gridRef: externalGridRef,
  aboveGrid: aboveGridOverride,
  onOperationChange,
}: CrudPageProps<T>) => {
  const { t } = useCoreTranslation();
  const resolvedInputResource = useMemo(() => resolveCrudResource(resource), [resource]);
  const {
    events,
    resource: resolvedResource,
    fields,
    formFields,
    formRef,
    permissions,
    selectionState,
  } = useCrudPage(resolvedInputResource, externalFormRef);
  const { DataGridView, TreeListView, FormView } = useCrudViews();
  const ActiveDataGridView = resolvedResource.treeList ? TreeListView : DataGridView;
  const httpClient = useCoreHttpClient();
  const storeFactory = useResourceStoreFactory();
  const [formBusy, setFormBusy] = useState(false);
  const [routeError, setRouteError] = useState<{ status?: number } | null>(null);
  const [routeAttempt, setRouteAttempt] = useState(0);
  const identityFieldName = fields.find((field) => field.isIdentity)?.name ?? 'id';
  const datagridFields = useMemo(
    () => fields.filter((field) => field.isIdentity || field.visible !== false),
    [fields],
  );
  const columnChooserFields = useMemo(
    () => datagridFields.filter((field) => !field.isIdentity),
    [datagridFields],
  );
  const columnChooserState = useColumnChooser(
    resolvedResource as ResourceConfig,
    columnChooserFields,
  );
  // Per-row gates are taken from the raw resource permissions: they are
  // predicates, not booleans, so they bypass the boolean resolution above.
  const rawPermissions =
    typeof resolvedResource.permissions === 'function' ? undefined : resolvedResource.permissions;
  const canEditRecord = rawPermissions?.canEditRow;
  const routeAwareGridFields = useMemo(
    () =>
      datagridFields.map((field) => {
        const routeFilterValue = initialFilters[field.name];
        if (routeFilterValue === undefined) {
          // The field's own filterValue is the grid's starting filter.
          return field;
        }

        return {
          ...field,
          filterValue: routeFilterValue,
          selectedFilterOperation: inferFilterOperator(field),
        };
      }),
    [datagridFields, initialFilters],
  );
  const routeAwareFilters = useMemo(
    () => [
      ...(resolvedResource.filter ?? []),
      ...buildRoutingFilterRules(routeAwareGridFields, initialFilters),
    ],
    [initialFilters, resolvedResource.filter, routeAwareGridFields],
  );

  // Only 'row' edit mode has a real inline replacement for the dialog
  // (NativeDataGridView's openRow() calls inlineEdit.startEdit() and returns
  // early, without ever reaching onEdit). 'cell' and 'batch' modes have no
  // inline "add new record" path at all, and openRow() falls through to
  // onEdit(row) for them exactly like non-inline grids — so hiding the
  // dialog for those two modes left both "Nuevo" and clicking a row to edit
  // silently doing nothing (the dialog they both need was never rendered).
  const hasInlineReplacementForDialog =
    !resolvedResource.treeList && resolvedResource.editMode === 'row';

  const viewMode = useMemo(
    () => resolveViewMode(resolvedResource.viewMode),
    [resolvedResource.viewMode],
  );
  const navigate = useNavigate();
  const location = useLocation();

  const hasMultipleSelection = (resolvedResource.bulkActions?.length ?? 0) > 0;
  const hasAuditTrail = resolvedResource.auditTrail?.enabled === true;
  const { gridDetail, formDetail } = resolveResourceDetails(resolvedResource);

  const internalGridRef = React.useRef<GridHandle | null>(null);
  const gridRef = externalGridRef ?? internalGridRef;
  const [selectedRows, setSelectedRows] = useState<T[]>([]);
  const [selectedRowId, setSelectedRowId] = useState<string | number | null>(null);
  const [auditOpen, setAuditOpen] = useState(false);
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    action: BulkAction | null;
  }>({ open: false, action: null });

  const {
    isOpen: dialogIsOpen,
    mode: dialogMode,
    rowData: dialogRowData,
    openDialog,
    closeDialog,
  } = useCrudDialogStore(resolvedResource.id);

  const [on, emit] = useEvents();
  const [operationVersion, setOperationVersion] = useState(0);

  // eslint-disable-next-line react-hooks/preserve-manual-memoization
  const refreshGrid = useCallback(() => {
    gridRef.current?.refresh();
  }, [gridRef]);

  // In `page` view mode the form shell unmounts while the list is showing, so
  // `formRef.current` is null and a grid delete would silently do nothing. This
  // detached submitter performs the same DELETE (same confirmation-free path,
  // notifications and callbacks as FormView) without needing the form mounted.
  const { handleDelete: deleteWithoutForm } = useFormSubmit(
    {
      url: resolvedResource.apiUrl,
      fields: formFields,
      detailPropertyName: '',
      events,
      httpClient,
      adapter: resolvedResource.adapter,
      onDeleteSuccess: (response) => {
        resolvedResource.onDeleteSuccess?.(response as T);
        refreshGrid();
      },
      onDeleteError: resolvedResource.onDeleteError,
    },
    DETACHED_ACCESSORS,
    emit,
    () => true,
  );

  const resetDialogOperation = useCallback(() => {
    closeDialog();
    onOperationChange?.(null);
  }, [closeDialog, onOperationChange]);

  const openAddDialog = useCallback(
    (rowData: DataRecord | null = null) => {
      setOperationVersion((current) => current + 1);
      openDialog('add', rowData);
      onOperationChange?.('create');
    },
    [onOperationChange, openDialog],
  );

  const openEditDialog = useCallback(
    (row: DataRecord) => {
      setOperationVersion((current) => current + 1);
      openDialog('edit', row);
      onOperationChange?.('edit');
    },
    [onOperationChange, openDialog],
  );

  const openViewDialog = useCallback(
    (row: DataRecord) => {
      setOperationVersion((current) => current + 1);
      openDialog('view', row);
      onOperationChange?.('edit');
    },
    [onOperationChange, openDialog],
  );

  // Page-mode: derive the bare list URL by stripping the trailing /:id or /new
  // segment from the current path. Used as the navigation target for the
  // shell's Back/Cancel/Save buttons and the grid's New/Edit row actions.
  const listUrl = useMemo(() => {
    const path = location.pathname;
    if (initialRecordId != null) {
      return path.replace(new RegExp(`/${initialRecordId}$`), '') || path;
    }
    if (initialIsNew) {
      return path.replace(/\/new$/, '') || path;
    }
    return path;
  }, [location.pathname, initialRecordId, initialIsNew]);

  // User-initiated open/close requests. In dialog/drawer modes they dispatch
  // directly to the store; in page mode they navigate and the deep-link
  // effect below handles the store update.
  const requestNew = useCallback(() => {
    if (viewMode.mode === 'page') {
      navigate(`${listUrl}/new`);
    } else {
      openAddDialog(null);
    }
  }, [viewMode.mode, navigate, listUrl, openAddDialog]);

  const requestEdit = useCallback(
    (row: DataRecord) => {
      if (viewMode.mode === 'page') {
        const id = row['id'] ?? row['ID'];
        if (id == null) {
          openEditDialog(row);
          return;
        }
        navigate(`${listUrl}/${id}`);
      } else {
        openEditDialog(row);
      }
    },
    [viewMode.mode, navigate, listUrl, openEditDialog],
  );

  const requestView = useCallback(
    (row: DataRecord) => {
      if (viewMode.mode === 'page') {
        const id = row['id'] ?? row['ID'];
        if (id == null) {
          openViewDialog(row);
          return;
        }
        navigate(`${listUrl}/${id}`);
      } else {
        openViewDialog(row);
      }
    },
    [viewMode.mode, navigate, listUrl, openViewDialog],
  );

  const requestClose = useCallback(() => {
    if (viewMode.mode === 'page') {
      navigate(listUrl);
    } else {
      resetDialogOperation();
    }
  }, [viewMode.mode, navigate, listUrl, resetDialogOperation]);

  const routingActionsRef = React.useRef({
    openAddDialog,
    openEditDialog,
    openViewDialog,
    resetDialogOperation,
  });
  React.useLayoutEffect(() => {
    routingActionsRef.current = {
      openAddDialog,
      openEditDialog,
      openViewDialog,
      resetDialogOperation,
    };
  }, [openAddDialog, openEditDialog, openViewDialog, resetDialogOperation]);

  // Deep-link: open the appropriate dialog on mount when routing props are provided.
  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- route changes reset the remote state
    setRouteError(null);
    if (initialRecordId != null) {
      if (viewMode.mode !== 'page') {
        routingActionsRef.current.openEditDialog({ id: initialRecordId });
        return undefined;
      }
      let active = true;
      const controller = new AbortController();
      const source = storeFactory({
        url: resolvedResource.apiUrl,
        idField: identityFieldName,
        httpClient,
      });
      setFormBusy(true);
      routingActionsRef.current.resetDialogOperation();
      const loadRecord = async () => {
        try {
          const row = source.byKey
            ? await source.byKey(initialRecordId)
            : (
                await httpClient.get<DataRecord>(
                  (resolvedResource.adapter ?? HydraAdapter).buildItemUrl(
                    resolvedResource.apiUrl,
                    initialRecordId,
                  ),
                  { signal: controller.signal },
                )
              ).data;
          if (!row) throw Object.assign(new Error('Record not found'), { status: 404 });
          if (!active) return;
          if (permissions.canEdit && (canEditRecord?.(row) ?? true)) {
            routingActionsRef.current.openEditDialog(row);
          } else if (permissions.canView) {
            routingActionsRef.current.openViewDialog(row);
          } else {
            throw Object.assign(new Error('Record access denied'), { status: 403 });
          }
        } catch (error) {
          if (active) setRouteError({ status: (error as { status?: number } | null)?.status });
        } finally {
          if (active) setFormBusy(false);
        }
      };
      void loadRecord();
      return () => {
        active = false;
        controller.abort();
      };
    }

    setFormBusy(false);
    if (initialIsNew) {
      if (viewMode.mode === 'page' && !permissions.canAdd) {
        routingActionsRef.current.resetDialogOperation();
        setRouteError({ status: 403 });
        return undefined;
      }
      routingActionsRef.current.openAddDialog(null);
      return undefined;
    }

    routingActionsRef.current.resetDialogOperation();
    return undefined;
  }, [
    initialIsNew,
    initialRecordId,
    viewMode.mode,
    resolvedResource.apiUrl,
    resolvedResource.adapter,
    identityFieldName,
    httpClient,
    storeFactory,
    permissions.canEdit,
    permissions.canView,
    canEditRecord,
    permissions.canAdd,
    routeAttempt,
  ]);

  // Subscribe to detail-grid row mutation events and call onDetailRowsChanged when defined.
  // The callback receives `formRef` so it can imperatively update header-form fields
  // (e.g. recalculate a `total` from line items).
  // Cleanup is handled automatically by useEvents' own unmount effect.
  const onDetailRowsChangedRef = React.useRef(resolvedResource.onDetailRowsChanged);
  // Event subscriptions must retain their identity while invoking the latest callback.
  // eslint-disable-next-line react-hooks/refs
  onDetailRowsChangedRef.current = resolvedResource.onDetailRowsChanged;

  React.useEffect(() => {
    if (!onDetailRowsChangedRef.current) return;
    const handler = () => onDetailRowsChangedRef.current?.(formRef);
    const subs = [
      on(FORM_EVENTS.ROW_ADDED, handler),
      on(FORM_EVENTS.ROW_UPDATED, handler),
      on(FORM_EVENTS.ROW_REMOVED, handler),
    ];
    return () => subs.forEach((sub) => sub.unsubscribe());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dialogTitle = useMemo((): string => {
    const modeMap: Record<DialogMode, string> = {
      add: t('crudPage.dialogTitleAdd'),
      edit: t('crudPage.dialogTitleEdit'),
      view: t('crudPage.dialogTitleView'),
    };
    return modeMap[dialogMode] ?? t('crudPage.dialogTitleAdd');
  }, [dialogMode, t]);

  /** Bridge between the grid renderer's selection event and our selection state.
   * Also captures the selected row ID for the audit trail. */
  const handleSelectionChanged = (e: GridSelectionChange) => {
    const rows = (e.selectedRowsData ?? []) as DataRecord[];
    setSelectedRows(rows as T[]);
    selectionState.onSelectionChanged(rows);
    externalOnSelectionChanged?.(rows);
    if (hasAuditTrail) {
      const first = rows[0];
      if (first != null) {
        const id = (first['id'] ?? first['ID'] ?? null) as string | number | null;
        setSelectedRowId(id);
      } else {
        setSelectedRowId(null);
      }
    }
  };

  const selectedRow = selectedRows[0] ?? null;

  const auditUrl = useMemo(() => {
    if (!resolvedResource.auditTrail?.enabled || selectedRowId == null) return null;
    const { apiUrl } = resolvedResource.auditTrail;
    return typeof apiUrl === 'function' ? apiUrl(selectedRowId) : `${apiUrl}${selectedRowId}`;
  }, [resolvedResource.auditTrail, selectedRowId]);

  const resolveAuditFieldLabel = useMemo(
    () => createAuditFieldLabelResolver(resolvedResource.auditTrail, routeAwareGridFields),
    [resolvedResource.auditTrail, routeAwareGridFields],
  );

  const auditRecordSubtitle = useMemo(() => {
    if (!resolvedResource.auditTrail?.recordSubtitle || selectedRow == null) return undefined;
    return resolvedResource.auditTrail.recordSubtitle(selectedRow);
  }, [resolvedResource.auditTrail, selectedRow]);

  const openAuditTrail = useCallback((row?: T) => {
    if (row != null) {
      const id = (row['id'] ?? row['ID'] ?? null) as string | number | null;
      if (id != null) {
        setSelectedRowId(id);
        setSelectedRows([row]);
      }
    }
    setAuditOpen(true);
  }, []);

  const executeBulkAction = useCallback(
    async (action: BulkAction) => {
      await action.onAction(selectionState.selectedIds);
      selectionState.clearSelection();
      refreshGrid();
    },
    [refreshGrid, selectionState],
  );

  const handleBulkAction = useCallback(
    (action: BulkAction) => {
      if (action.confirmMessage) {
        setConfirmState({ open: true, action });
      } else {
        void executeBulkAction(action);
      }
    },
    [executeBulkAction],
  );

  const toolbar = useMemo(() => {
    const base =
      // Toolbar extension callbacks deliberately receive imperative handles.
      // eslint-disable-next-line react-hooks/refs
      resolveResourceToolbar(resolvedResource, {
        resource: resolvedResource,
        selectedRow: selectedRows[0],
        selectedRows,
        gridRef,
        formRef,
        events,
        emit,
      }) ?? {};

    if (!hasAuditTrail || resolvedResource.auditTrail?.toolbarButton === false) return base;

    return {
      ...base,
      utility: [
        ...(base.utility ?? []),
        {
          key: 'audit-trail',
          text: t('crudPage.auditTrailButton'),
          icon: 'ph-clock-counter-clockwise',
          hint: t('auditTrail.toolbarHint'),
          disabled: selectedRowId == null,
          onClick: () => openAuditTrail(),
        },
      ],
    };
  }, [
    emit,
    events,
    formRef,
    gridRef,
    hasAuditTrail,
    openAuditTrail,
    resolvedResource,
    selectedRowId,
    selectedRows,
    t,
  ]);

  const rowActions = useMemo((): ResourceRowActions<T> | undefined => {
    const base = resolvedResource.rowActions;
    if (!hasAuditTrail || resolvedResource.auditTrail?.rowAction === false) {
      return base;
    }

    const auditAction = (row: T): ResourceToolbarAction => ({
      key: 'audit-trail',
      text: t('auditTrail.rowAction'),
      icon: 'ph-clock-counter-clockwise',
      onClick: () => openAuditTrail(row),
    });

    if (typeof base === 'function') {
      return (row) => [...base(row), auditAction(row)];
    }

    return (row) => [...(base ?? []), auditAction(row)];
  }, [
    hasAuditTrail,
    openAuditTrail,
    resolvedResource.auditTrail?.rowAction,
    resolvedResource.rowActions,
    t,
  ]);

  const aboveGridSlot = aboveGridOverride ?? resolvedResource.aboveGrid;
  const aboveGridContent = (() => {
    if (!aboveGridSlot) {
      return undefined;
    }
    if (typeof aboveGridSlot === 'function') {
      // The public slot contract deliberately exposes the grid's imperative handle.
      // eslint-disable-next-line react-hooks/refs
      return aboveGridSlot({
        resource: resolvedResource,
        gridRef,
        refresh: () => gridRef.current?.refresh(),
      });
    }
    return aboveGridSlot;
  })();

  /** Column chooser rendered as a toolbar slot via `beforeToolbar`. */
  const renderColumnChooser =
    columnChooserState.fields.length > 0
      ? () => (
          <ColumnChooserButton
            state={columnChooserState}
            triggerLabel={t('crudPage.columnChooserLabel')}
            selectAllLabel={t('crudPage.columnChooserSelectAll')}
            resetLabel={t('crudPage.columnChooserReset')}
          />
        )
      : undefined;

  return (
    <div
      id="wrapper"
      aria-busy={formBusy}
      className={
        [
          viewMode.mode === 'page' &&
            (dialogIsOpen || routeError || (formBusy && initialRecordId != null)) &&
            'wrapper--with-page',
        ]
          .filter(Boolean)
          .join(' ') || undefined
      }
    >
      {formBusy && !dialogIsOpen && <div role="status">{t('grid.loading')}</div>}
      {routeError && (
        <section className="nb-crud-page-route-state">
          <EmptyState
            size="lg"
            title={t(
              routeError.status === 403
                ? 'grid.accessDeniedTitle'
                : routeError.status === 404
                  ? 'grid.recordNotFoundTitle'
                  : 'grid.loadErrorTitle',
            )}
            description={t(
              routeError.status === 403
                ? 'grid.accessDeniedDescription'
                : routeError.status === 404
                  ? 'grid.recordNotFoundDescription'
                  : 'grid.loadErrorDescription',
            )}
            icon={routeError.status === 403 ? 'lock' : 'warning-circle'}
            variant="danger"
            action={
              <>
                <Button variant="secondary" onClick={requestClose}>
                  {t('grid.back')}
                </Button>
                {routeError.status !== 403 && routeError.status !== 404 && (
                  <Button
                    variant="primary"
                    onClick={() => setRouteAttempt((attempt) => attempt + 1)}
                  >
                    {t('grid.retry')}
                  </Button>
                )}
              </>
            }
          />
        </section>
      )}
      <ActiveDataGridView
        ref={gridRef}
        id={resolvedResource.id}
        title={resolvedResource.title}
        url={resolvedResource.apiUrl}
        fields={routeAwareGridFields}
        events={events}
        allowAdd={permissions.canAdd}
        allowEdit={permissions.canEdit}
        allowView={permissions.canView}
        allowDelete={permissions.canDelete}
        allowExport={permissions.canExport}
        editDisabled={editDisabled}
        deleteDisabled={deleteDisabled}
        canEditRow={rawPermissions?.canEditRow}
        canDeleteRow={rawPermissions?.canDeleteRow}
        summaryFields={resolvedResource.summaryFields}
        sort={resolvedResource.sort}
        filter={routeAwareFilters}
        paging={resolvedResource.paging}
        headerFilter={resolvedResource.headerFilter}
        mode={resolvedResource.mode}
        stateStoringEnabled={resolvedResource.stateStoring}
        toolbar={toolbar}
        rowActions={rowActions as ResourceRowActions | undefined}
        onAdd={requestNew}
        onEdit={requestEdit}
        onView={requestView}
        onDelete={(row) =>
          formRef.current ? formRef.current.deleteRow(row) : deleteWithoutForm({ row })
        }
        selectionMode={hasMultipleSelection ? 'multiple' : 'single'}
        onSelectionChanged={handleSelectionChanged}
        editMode={resolvedResource.editMode}
        inlineEditToolbar={resolvedResource.inlineEditToolbar}
        inlineRowActions={resolvedResource.inlineRowActions}
        visibleColumns={columnChooserState.visibleColumns}
        columnGroupDefs={resolvedResource.columnGroupDefs}
        beforeToolbar={
          resolvedResource.toolbarStart
            ? () => (
                <>
                  {resolvedResource.toolbarStart}
                  {renderColumnChooser?.()}
                </>
              )
            : renderColumnChooser
        }
        bulkActions={resolvedResource.bulkActions}
        onBulkAction={handleBulkAction}
        aboveGrid={aboveGridContent}
        detailUrl={gridDetail?.url}
        detailFields={gridDetail?.fields}
        onFilterChange={onFiltersChange}
        adapter={resolvedResource.adapter}
        emptyState={resolvedResource.emptyState}
        cardView={resolvedResource.cardView}
        appearance={resolvedResource.gridAppearance}
        quickFilterFields={resolvedResource.quickFilterFields}
        filterRow={resolvedResource.filterRow}
        quickSearch={resolvedResource.quickSearch}
        filterToolbarFields={resolvedResource.filterToolbarFields}
        filterPresets={resolvedResource.filterPresets}
        treeList={resolvedResource.treeList}
      />
      {!hasInlineReplacementForDialog && (
        <CrudFormShell
          viewMode={viewMode}
          events={events}
          width={resolvedResource.dialogWidth}
          height={resolvedResource.dialogHeight}
          title={resolvedResource.formPage?.titles?.[dialogMode] ?? dialogTitle}
          subtitle={resolvedResource.formPage?.subtitle}
          isOpen={dialogIsOpen}
          mode={dialogMode}
          onClose={requestClose}
          onCancel={requestClose}
          onSave={() => formRef.current?.save()}
          busy={formBusy}
          saveLabel={resolvedResource.formPage?.saveLabel}
          footerContent={resolvedResource.formPage?.footerContent}
        >
          <FormView
            ref={formRef}
            url={resolvedResource.apiUrl}
            fields={formFields}
            events={events}
            detailFields={formDetail?.fields}
            detailUrl={formDetail?.url}
            detailSummary={formDetail?.summary}
            detailPropertyName={formDetail?.propertyName}
            allowAdding={dialogMode !== 'view' && formDetail?.allowAdding}
            allowDeleting={dialogMode !== 'view' && formDetail?.allowDeleting}
            allowUpdating={dialogMode !== 'view' && formDetail?.allowUpdating}
            editable={dialogMode !== 'view'}
            requiredDetail={formDetail?.required}
            format={resolvedResource.format}
            onSaveSuccess={(response) => {
              resolvedResource.onSaveSuccess?.(response as T);
              requestClose();
              refreshGrid();
            }}
            onSaveError={resolvedResource.onSaveError}
            onLoadingChange={setFormBusy}
            onDeleteSuccess={(response) => {
              resolvedResource.onDeleteSuccess?.(response as T);
              refreshGrid();
            }}
            onDeleteError={resolvedResource.onDeleteError}
            formLayout={resolvedResource.formLayout}
            presentationContext={{
              presentationMode: viewMode.mode,
              drawerWidth: viewMode.drawerWidth,
              dialogWidth: resolvedResource.dialogWidth,
              hasTabs: resolvedResource.formLayout?.type === 'tabs',
              hasMasterDetail: !!formDetail?.fields,
            }}
            computedValues={computedValues}
            onFieldDataChanged={onFormDataChange}
            adapter={resolvedResource.adapter}
            operation={
              dialogIsOpen
                ? dialogMode === 'add'
                  ? 'add'
                  : dialogMode === 'edit' || dialogMode === 'view'
                    ? 'edit'
                    : null
                : null
            }
            rowData={dialogRowData}
            operationVersion={operationVersion}
          />
        </CrudFormShell>
      )}
      {hasAuditTrail && (
        <AuditTrailPanel
          url={auditUrl}
          renderEntry={resolvedResource.auditTrail!.renderEntry}
          visible={auditOpen}
          onClose={() => setAuditOpen(false)}
          recordSubtitle={auditRecordSubtitle}
          resolveFieldLabel={resolveAuditFieldLabel}
          drawerSize={resolvedResource.auditTrail?.drawerSize}
        />
      )}
      <ConfirmDialog
        open={confirmState.open}
        title={t('crudPage.confirmActionTitle')}
        message={confirmState.action?.confirmMessage ?? ''}
        variant="warning"
        onConfirm={() => {
          const action = confirmState.action;
          setConfirmState({ open: false, action: null });
          if (action) void executeBulkAction(action);
        }}
        onCancel={() => setConfirmState({ open: false, action: null })}
      />
    </div>
  );
};
