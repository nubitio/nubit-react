import type { RefObject } from 'react';
import { IconButton } from '@nubitio/ui';
import { useCoreHttpClient, useCoreTranslation } from '@nubitio/core';
import type { DataRecord } from '@nubitio/core';
import type { Field } from '../field/Field';
import type { ResourceToolbarAction } from '../crud/ResourceConfig';
import type { DataGridViewOptions } from './DataGridViewOptions';
import { getCellText, renderCell } from './cellRendering';
import { DetailGridSection } from './DetailGridSection';
import { getColumnWidth, lockColumnWidth } from './gridLayoutUtils';
import { isToolbarActionVisible } from './gridToolbar';
import { InlineEditCell } from './InlineEditCell';
import {
  buildGroupBoundaryClassName,
  type resolveFieldGroupBoundaries,
} from './resolveColumnHeaders';
import { canEditFieldInline, type UseInlineEditResult } from './useInlineEdit';

/** What every row of one grid shares. */
interface GridRowSharedProps {
  options: DataGridViewOptions;
  rows: DataRecord[];
  idField: string;
  visibleFields: Field[];
  resolvedColWidths: Record<string, number>;
  fieldGroupBoundaries: ReturnType<typeof resolveFieldGroupBoundaries>;
  remoteOptions: Record<string, DataRecord[]>;
  hasCheckbox: boolean;
  hasRowActions: boolean;
  colSpan: number;
  inlineEdit: UseInlineEditResult;
  /** Double click or Enter turns the whole row into editors. */
  rowInlineMode: boolean;
  /** A click turns one cell into an editor. */
  cellEditMode: boolean;
  canInlineEditMode: boolean;
  /** The row shows its own save and cancel buttons while it is edited. */
  showRowInlineActions: boolean;
  rowEditable: (row: DataRecord) => boolean;
  buildRowActions: (row: DataRecord) => ResourceToolbarAction[];
  permissions: string[];
  selectRow: (row: DataRecord) => void;
  /** Opens the row in the edit form (callback or event, whichever the grid was given). */
  onEditRow: (row: DataRecord) => void;
  onRequestDelete: (row: DataRecord) => void;
  onToggleExpanded: (key: unknown) => void;
  onToggleRowMenu: (key: unknown, rect: DOMRect, actions: ResourceToolbarAction[]) => void;
}

interface GridTableRowProps extends GridRowSharedProps {
  row: DataRecord;
  rowIndex: number;
  selected: boolean;
  /** The row's detail grid is open. */
  expanded: boolean;
}

/** One data row, with its inline editors, keyboard handling, actions and optional detail row. */
function GridTableRow({
  row,
  rowIndex,
  selected,
  expanded,
  options,
  rows,
  idField,
  visibleFields,
  resolvedColWidths,
  fieldGroupBoundaries,
  remoteOptions,
  hasCheckbox,
  hasRowActions,
  colSpan,
  inlineEdit,
  rowInlineMode,
  cellEditMode,
  canInlineEditMode,
  showRowInlineActions,
  rowEditable,
  buildRowActions,
  permissions,
  selectRow,
  onEditRow,
  onRequestDelete,
  onToggleExpanded,
  onToggleRowMenu,
}: GridTableRowProps) {
  const { t } = useCoreTranslation();
  const httpClient = useCoreHttpClient();
  const key = row[idField] ?? rowIndex;
  const editing = inlineEdit.draftRows.has(key);
  const rowHasChanges = editing && inlineEdit.hasDraftChanges(key, row);
  const saving = inlineEdit.savingRows.has(key);
  const rowDraft = inlineEdit.draftRows.get(key) ?? row;
  const rowFieldErrors = inlineEdit.rowErrors.get(key);
  const rowInRowEdit = rowInlineMode && editing;
  const detailFields =
    typeof options.detailFields === 'function' ? options.detailFields(row) : options.detailFields;
  const detailUrl = options.detailUrl?.replace('{id}', String(key));
  const rowActions: ResourceToolbarAction[] = buildRowActions(row);

  return (
    <>
      <tr
        className={[
          'nb-datagrid__row',
          expanded ? 'nb-datagrid__row--expanded' : '',
          selected ? 'nb-datagrid__row--selected' : '',
          rowInRowEdit ? 'nb-datagrid__row--editing' : '',
          rowHasChanges ? 'nb-datagrid__row--dirty' : '',
          saving ? 'nb-datagrid__row--saving' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        tabIndex={0}
        aria-selected={selected}
        onClick={() => {
          if (rowInRowEdit) return;
          selectRow(row);
        }}
        onDoubleClick={() => {
          if (rowInRowEdit || inlineEdit.activeCell) return;
          if (options.allowEdit && rowEditable(row) && rowInlineMode && canInlineEditMode) {
            inlineEdit.startEdit(row);
            return;
          }
          if (options.allowEdit && (options.onEdit || options.events?.EDIT)) {
            onEditRow(row);
            return;
          }
          if (options.allowView && options.onView) {
            options.onView(row);
          }
        }}
        onKeyDown={(event) => {
          if (inlineEdit.activeCell && event.key === 'Escape') {
            inlineEdit.stopCellEdit();
          } else if (rowInRowEdit && event.key === 'Escape') {
            inlineEdit.cancelEdit(key);
          } else if (rowInRowEdit && event.key === 'Enter' && showRowInlineActions) {
            void inlineEdit.saveRow(key);
          } else if (
            !editing &&
            event.key === 'Enter' &&
            options.allowEdit &&
            rowInlineMode &&
            canInlineEditMode &&
            rowEditable(row)
          ) {
            inlineEdit.startEdit(row);
          } else if (
            !editing &&
            event.key === 'Enter' &&
            options.allowEdit &&
            (options.onEdit || options.events?.EDIT)
          ) {
            onEditRow(row);
          } else if (!editing && event.key === 'Enter' && options.allowView && options.onView) {
            options.onView(row);
          } else if (
            !editing &&
            event.key === 'Delete' &&
            options.allowDelete &&
            (options.onDelete || options.events?.DELETE)
          ) {
            onRequestDelete(row);
          } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault();
            const allRows = event.currentTarget
              .closest('tbody')
              ?.querySelectorAll<HTMLTableRowElement>('tr.nb-datagrid__row');
            if (!allRows) return;
            const idx = Array.from(allRows).indexOf(event.currentTarget);
            const target = event.key === 'ArrowUp' ? idx - 1 : idx + 1;
            const next = allRows[target];
            const nextRow = rows[target];
            if (next) {
              next.focus();
              if (nextRow) selectRow(nextRow);
            }
          }
        }}
      >
        {options.detailFields && (
          <td className="nb-datagrid__detail-cell">
            {detailUrl && detailFields && (
              <button
                type="button"
                className={`nb-datagrid__expand-button${expanded ? ' is-expanded' : ''}`}
                aria-label={expanded ? t('grid.collapseDetail') : t('grid.expandDetail')}
                onClick={(event) => {
                  event.stopPropagation();
                  onToggleExpanded(key);
                }}
              >
                <i
                  className={`ph ${expanded ? 'ph-caret-down' : 'ph-caret-right'}`}
                  aria-hidden="true"
                />
              </button>
            )}
          </td>
        )}
        {hasCheckbox && (
          <td className="nb-datagrid__select-cell">
            <input
              type="checkbox"
              checked={selected}
              onChange={() => selectRow(row)}
              onClick={(event) => event.stopPropagation()}
              aria-label={t('grid.selectRow')}
            />
          </td>
        )}
        {visibleFields.map((field, columnIndex) => {
          const width = getColumnWidth(field, resolvedColWidths);
          const editable =
            options.allowEdit &&
            !options.editDisabled &&
            rowEditable(row) &&
            canEditFieldInline(field);
          const cellActive = inlineEdit.isCellActive(key, field.name);
          const cellDirty = editing && inlineEdit.isCellDirty(key, field.name, row);
          const showCellEditor =
            editable && ((rowInRowEdit && editing) || (cellEditMode && cellActive));
          const displayRow = editing ? rowDraft : row;
          const cellClassName = [
            showCellEditor ? 'nb-datagrid__edit-cell' : 'nb-datagrid__data-cell',
            editable && canInlineEditMode ? 'nb-datagrid__cell--editable' : '',
            cellDirty ? 'nb-datagrid__cell--dirty' : '',
            cellActive ? 'nb-datagrid__cell--active' : '',
            buildGroupBoundaryClassName(fieldGroupBoundaries[field.name]),
          ]
            .filter(Boolean)
            .join(' ');

          const beginInlineEdit = () => {
            if (!editable) return;
            selectRow(row);
            if (cellEditMode) {
              inlineEdit.startCellEdit(row, field.name);
            } else if (rowInlineMode && !editing) {
              inlineEdit.startEdit(row);
            }
          };

          if (showCellEditor) {
            return (
              <td
                key={field.name}
                style={{ ...lockColumnWidth(width), textAlign: field.align }}
                className={cellClassName}
              >
                <InlineEditCell
                  field={field}
                  rowKey={key}
                  draft={rowDraft}
                  onChange={(name, value) => inlineEdit.updateDraft(key, name, value)}
                  errors={rowFieldErrors}
                  disabled={saving}
                  allRemoteOptions={remoteOptions}
                  httpClient={httpClient}
                  t={t}
                  autoFocus
                />
              </td>
            );
          }

          return (
            <td
              key={field.name}
              style={{ ...lockColumnWidth(width), textAlign: field.align }}
              className={cellClassName}
              title={getCellText(
                field,
                displayRow,
                remoteOptions[field.name],
                t('common.yes'),
                t('common.no'),
              )}
              onClick={(event) => {
                if (!editable || !canInlineEditMode) return;
                event.stopPropagation();
                beginInlineEdit();
              }}
            >
              {renderCell(
                field,
                displayRow,
                rowIndex,
                columnIndex,
                remoteOptions[field.name],
                t('common.yes'),
                t('common.no'),
              )}
            </td>
          );
        })}
        {hasRowActions && (
          <td className="nb-datagrid__actions-cell" onClick={(e) => e.stopPropagation()}>
            {rowInRowEdit && showRowInlineActions ? (
              <div className="nb-datagrid__inline-actions">
                <button
                  type="button"
                  className="nb-datagrid__inline-btn nb-datagrid__inline-btn--save"
                  disabled={saving}
                  aria-label={t('grid.inlineSaveRow')}
                  title={t('grid.inlineSaveRow')}
                  onClick={() => void inlineEdit.saveRow(key)}
                >
                  <i className="ph ph-check" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="nb-datagrid__inline-btn nb-datagrid__inline-btn--cancel"
                  disabled={saving}
                  aria-label={t('grid.inlineCancelRow')}
                  title={t('grid.inlineCancelRow')}
                  onClick={() => inlineEdit.cancelEdit(key)}
                >
                  <i className="ph ph-x" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <div className="nb-datagrid__row-actions">
                {rowActions.length > 0 && (
                  <IconButton
                    icon="ph ph-dots-three-vertical"
                    label={t('grid.buttonActions')}
                    onClick={(e) => {
                      e.stopPropagation();
                      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                      const rowKey = key;

                      // Resolve actions at click time (avoids fragile re-lookup later)
                      const actionsAtOpen: ResourceToolbarAction[] = buildRowActions(row).filter(
                        (a) => isToolbarActionVisible(a, permissions),
                      );

                      onToggleRowMenu(rowKey, rect, actionsAtOpen);
                    }}
                  />
                )}
              </div>
            )}
          </td>
        )}
      </tr>
      {expanded && detailUrl && detailFields && (
        <tr className="nb-datagrid__detail-row">
          <td colSpan={colSpan}>
            <DetailGridSection fields={detailFields} url={detailUrl} />
          </td>
        </tr>
      )}
    </>
  );
}

interface GridTableBodyProps extends GridRowSharedProps {
  tbodyRef: RefObject<HTMLTableSectionElement | null>;
  isLoading: boolean;
  hasDetail: boolean;
  selectedKeys: unknown[];
  getRowKey: (row: DataRecord, fallback?: string | number) => string | number;
  expandedKeys: Set<unknown>;
}

/** The table body: loading skeleton, the empty placeholder row, or the data rows. */
export function GridTableBody({
  tbodyRef,
  isLoading,
  hasDetail,
  selectedKeys,
  getRowKey,
  expandedKeys,
  ...rowProps
}: GridTableBodyProps) {
  const { rows, idField, visibleFields, hasCheckbox, hasRowActions, colSpan } = rowProps;
  return (
    <tbody ref={tbodyRef}>
      {rows.length === 0 && isLoading ? (
        Array.from({ length: 7 }, (_, i) => (
          <tr key={`skeleton-${i}`} className="nb-datagrid__skeleton-row">
            {hasDetail && <td className="nb-datagrid__detail-cell" />}
            {hasCheckbox && (
              <td className="nb-datagrid__select-cell">
                <div className="nb-datagrid__skeleton-cell" style={{ width: 16, height: 16 }} />
              </td>
            )}
            {visibleFields.map((field) => (
              <td key={field.name}>
                <div className="nb-datagrid__skeleton-cell" />
              </td>
            ))}
            {hasRowActions && <td className="nb-datagrid__actions-cell" />}
          </tr>
        ))
      ) : rows.length === 0 ? (
        <tr>
          <td colSpan={colSpan} className="nb-datagrid__empty-td" />
        </tr>
      ) : (
        rows.map((row, rowIndex) => {
          const key = row[idField] ?? rowIndex;
          return (
            <GridTableRow
              key={String(key)}
              {...rowProps}
              row={row}
              rowIndex={rowIndex}
              selected={selectedKeys.includes(getRowKey(row, rowIndex))}
              expanded={expandedKeys.has(key)}
            />
          );
        })
      )}
    </tbody>
  );
}
