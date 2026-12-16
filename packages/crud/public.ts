/**
 * @nubitio/crud — CRUD engine, field DSL, form/grid views.
 *
 * Core entry point for building admin CRUD pages against any REST or Hydra backend.
 *
 * Quick start:
 *   const resource = defineResource('/api/products', { title: 'Products' });
 *   export const ProductPage = () => <SchemaCrudPage resource={resource} />;
 *
 * defineResource(apiUrl, overrides?) is the only call form — the legacy object overload is gone.
 */

// ── CRUD engine ───────────────────────────────────────────────────────────────
export {
  CrudPage,
  crudRoute,
  SchemaCrudPage,
  SmartCrudPage,
  SmartCrudRolesProvider,
  useSmartCrudRoles,
  defineFieldContract,
  defineFields,
  defineResource,
  defineResourceGrouped,
  flattenResourceGroups,
  embeddedLinesUrl,
  validateFieldContract,
  createCrudEvents,
  AuditTrailPanel,
} from './crud';
export type {
  SchemaCrudPageProps,
  SmartCrudPageProps,
  AuditEntry,
  AuditTrailConfig,
  AuditFieldLabelResolver,
  AuditTrailPanelProps,
  BulkAction,
  ColumnPreset,
  FormLayout,
  FormSection,
  FormTab,
  ResourceConfig,
  ResourceFormDetail,
  ResourceGridDetail,
  ResourcePermissions,
  ResourceRowActions,
  ResourceRouting,
  ResourceEmptyState,
  ResourceToolbar,
  ResourceToolbarAction,
  ResourceToolbarActionVariant,
  ResourceToolbarContext,
  ResourceToolbarItems,
  CrudGridSlotContext,
  SmartCrudFieldContract,
  SmartCrudFieldOperation,
  SmartCrudFieldPatch,
  SmartCrudHydraFieldContract,
  SmartCrudHydraFieldDirective,
  SmartCrudManualField,
  SmartCrudManualFieldContract,
  SmartCrudOperation,
  ResourceConfigGroups,
  ResourceDisplayGroup,
  ResourceAccessGroup,
  ResourceFormGroup,
  ResourceGridGroup,
} from './crud';

// ── Grid scale ────────────────────────────────────────────────────────────────
export { inferPermissionPrefix } from './crud/inferPermissionPrefix';
export { useCursorPagination } from './datagrid/useCursorPagination';
export type { CursorPaginationState } from './datagrid/useCursorPagination';

// ── Session permissions ───────────────────────────────────────────────────────
export {
  SessionPermissionsProvider,
  useSessionPermissions,
  useHasPermission,
} from './crud/SessionPermissionsContext';
export type { PermissionLimit, SessionPermissions } from './crud/SessionPermissionsContext';

// ── Issued documents ──────────────────────────────────────────────────────────
export { PrintButton } from './document/PrintButton';
export type { PrintButtonProps } from './document/PrintButton';
export { DocumentHistoryPanel } from './document/DocumentHistoryPanel';
export type { DocumentHistoryPanelProps } from './document/DocumentHistoryPanel';
export { useIssuedDocument } from './document/useIssuedDocument';
export type { DocumentState, IssuedDocument } from './document/useIssuedDocument';

// ── Spreadsheet import ────────────────────────────────────────────────────────
export { ImportPanel } from './import/ImportPanel';
export type { ImportPanelProps } from './import/ImportPanel';
export { useSpreadsheetImport } from './import/useSpreadsheetImport';
export type {
  ImportError,
  ImportReport,
  ImportSession,
  ImportState,
} from './import/useSpreadsheetImport';

// ── Field DSL ─────────────────────────────────────────────────────────────────
export {
  currencyField,
  dateField,
  datetimeField,
  entityField,
  tagsField,
  enumField,
  checkboxField,
  identityField,
  fileField,
  imageField,
  moneyField,
  noneField,
  numberField,
  passwordField,
  selectField,
  switchField,
  textField,
  textareaField,
} from './field/FieldBuilders';
export type { EnumOption } from './field/FieldBuilders';
export { buildFields } from './field/buildFields';
export type { FieldInput } from './field/buildFields';
export { FieldBuilder } from './field/FieldBuilder';
export { FieldType } from './field/FieldType';
export {
  registerFieldType,
  listRegisteredFieldTypes,
  getFieldTypeModule,
} from './field/registry/registry';
export type {
  FieldControlKind,
  FieldFormWidth,
  FieldTypeModule,
} from './field/registry/FieldTypeModule';
export { BETWEEN_VALUE_SEPARATOR } from './field/registry/shared';
export type { Field, FieldDef, FieldButton, FieldButtonFeedback, LoadOption } from './field/Field';
export type {
  FormatterFn,
  FormOnChangeFn,
  GridCellContext,
  GridOnChangeFn,
  ItemFormatterFn,
  OnChangeFn,
} from './field/FieldCallbacks';
export type { FilterRule } from './field/FilterRule';
export type { ValidationRule } from './field/ValidationRule';

// ── Views ─────────────────────────────────────────────────────────────────────
export { NativeDataGridView as DataGridView } from './datagrid/NativeDataGridView';
export { DATA_GRID_EVENTS } from './datagrid/DataGridEvents';
export {
  GridPreferencesProvider,
  useGridPreferences,
  resolveHeaderFilterRow,
} from './datagrid/GridPreferences';
export type { GridPreferences } from './datagrid/GridPreferences';
export { CrudDialogView as DialogView } from './dialog/CrudDialogView';
export type { CrudDialogViewEvents, CrudDialogViewOptions } from './dialog/CrudDialogView';
export { CrudDrawerView as DrawerView } from './view/CrudDrawerView';
export type { CrudDrawerViewEvents, CrudDrawerViewOptions } from './view/CrudDrawerView';
export { CrudPageView as PageView } from './view/CrudPageView';
export type { CrudPageViewEvents, CrudPageViewOptions } from './view/CrudPageView';
export { NativeFormView as FormView } from './form/NativeFormView';
export { FORM_EVENTS } from './form/FormEvents';
export { FORM_ERRORS_EVENT } from './form/FormEvents';
export { buildEmptyRow, normalizeFormData } from './form/FormDataTransform';
export { loadDetailRows } from './form/loadDetailRows';
export { mapApiViolations } from './form/FormApiViolations';
export { EntityDropdown } from './form/EntityDropdown';
export type { EntityDropdownProps } from './form/EntityDropdown';
export {
  CrudFormShell,
  CrudDialogShell,
  CrudDrawerShell,
  CrudPageShell,
  CrudViewProvider,
  useCrudViews,
  resolveViewMode,
} from './view';
export type {
  CrudDataGridView,
  CrudDataGridView as CrudTreeListView,
  CrudFormView,
  CrudFormShellProps,
  CrudViewComponents,
  CrudViewProviderProps,
} from './view';
export type { ResolvedViewMode, CrudDrawerSize } from './view';
export {
  DRAWER_WIDTHS,
  DEFAULT_DRAWER_SIZE,
  DEFAULT_DRAWER_WIDTH,
  resolveDrawerWidth,
  resolveDrawerLayoutBucket,
  parseDrawerWidthPx,
} from './view';
export type { CrudViewMode, CrudViewModeConfig } from './crud/ResourceConfig';
export { ToolbarSelect } from './crud/ToolbarSelect';
export type { ToolbarSelectOption, ToolbarSelectProps } from './crud/ToolbarSelect';
export { ColumnChooserButton } from './crud/ColumnChooserButton';
export type { ColumnChooserButtonProps } from './crud/ColumnChooserButton';
export { useColumnChooser } from './crud/useColumnChooser';
export type { ColumnChooserState } from './crud/useColumnChooser';

// ── Handles & options ─────────────────────────────────────────────────────────
export type { FormHandle } from './form/FormHandle';
export type { FormViewOptions } from './form/FormViewOptions';
export { useFormState } from './form/useFormState';
export type { FieldState, FormStateAccessors, UseFormStateOptions } from './form/useFormState';
export { useFormSubmit } from './form/useFormSubmit';
export type { UseFormSubmitAccessors, UseFormSubmitOptions } from './form/useFormSubmit';
export { useFormValidation } from './form/useFormValidation';
export { getIdField } from './datagrid/cellRendering';
export { canEditFieldInline } from './datagrid/useInlineEdit';
export { resolveInlineEditToolbar } from './datagrid/gridFieldUtils';
export { serializeFormFields } from './form/serializeFormData';
export { FileUploadField } from './form/FileUploadField';
export {
  buildFieldColSpanContext,
  isLongTextField,
  isShortField,
  resolveDrawerSize,
  resolveFieldColSpan,
  resolveFieldsColSpans,
} from './form/resolveFieldColSpan';
export type {
  ColSpan,
  DrawerSize,
  FieldColSpanContext,
  FormLayoutHint,
  FormPresentationContext,
  FormPresentationMode,
} from './form/resolveFieldColSpan';
export type { GridHandle } from './datagrid/GridHandle';
export type {
  DataGridSelectionChangedEvent,
  DataGridSummaryItem,
  DataGridViewOptions,
  TreeListViewConfig,
} from './datagrid/DataGridViewOptions';
export type {
  ColumnGroupDef,
  ColumnHeaderCell,
  ResolvedColumnHeaders,
} from './datagrid/ColumnGroup';
export {
  buildGroupBoundaryClassName,
  resolveColumnHeaders,
  resolveFieldGroupClassName,
  resolveFieldGroupBoundaries,
} from './datagrid/resolveColumnHeaders';
export type { FieldGroupBoundary } from './datagrid/resolveColumnHeaders';
export type {
  DetailSummaryOptions,
  SummaryCalculateContext,
  SummaryFormat,
  SummaryItem,
  SummaryTextContext,
  SummaryType,
} from './summary';
export { computeSummaryValue, formatSummaryValue, resolveSummaryText } from './summary';
export { buildWorkflowRowActions } from './workflow/buildWorkflowRowActions';

// ── Backend adapters ──────────────────────────────────────────────────────────
export type { BackendAdapter } from './adapter/BackendAdapter';
export { HydraAdapter } from './adapter/HydraAdapter';
export { RestAdapter } from './adapter/RestAdapter';

// ── Extension points (for @nubitio/hydra and adapter implementors) ──────────────
export { ResourceSchemaProvider } from './schema/ResourceSchema';
export type {
  ResourceSchemaProviderProps,
  ResourceSchemaResolution,
  ResourceSchemaResolver,
  EmbeddedLinesSchema,
  WorkflowSchema,
  WorkflowTransitionSchema,
} from './schema/ResourceSchema';
export { ResourceStoreProvider } from './data/ResourceStore';
export { createRestResourceStore } from './data/restResourceStore';
export type { RestQueryDialect } from './data/restResourceStore';
export type { FieldOverride } from './crud/resolveSmartCrudFields';
export { DevToolsProvider, useDevTools, isDevEnvironment } from './crud';
export type {
  DevToolsContextValue,
  ResourceDiagnostics,
  FieldResolutionSource,
  FormDetailDiagnostics,
  FormDetailFieldSource,
} from './crud';
export { useResourceStoreFactory } from './data/ResourceStore';
export type { FormDataRecord } from './form/FormDataSnapshot';
export type {
  ResourceExportResult,
  ResourceFilterDescriptor,
  ResourceFilterRule,
  ResourceLoadOption,
  ResourceLoadOptions,
  ResourceSortDescriptor,
  ResourceStore,
  ResourceStoreFactory,
  ResourceStoreOptions,
  ResourceStoreProviderProps,
} from './data/ResourceStore';

// ── Base data types (convenience re-exports from @nubitio/core) ─────────────────
export type { DataRecord } from '@nubitio/core';
export type { GridData } from '@nubitio/core';
export type { CardViewConfig, CardViewContext } from './datagrid/CardView';
export type { GridQuickSearchConfig } from './datagrid/GridQuickSearch';
