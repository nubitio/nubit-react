import type { MouseEvent as ReactMouseEvent, RefObject } from 'react';
import { useCoreTranslation } from '@nubitio/core';
import type { DataRecord } from '@nubitio/core';
import type { Field } from '../field/Field';
import type { ColumnHeaderCell } from './ColumnGroup';
import { GridFilterCell, type GridFilterCellQuery } from './GridFilterCell';
import {
  CHECKBOX_COL_WIDTH,
  DETAIL_COL_WIDTH,
  getColumnWidth,
  lockColumnWidth,
} from './gridLayoutUtils';
import {
  buildGroupBoundaryClassName,
  type resolveColumnHeaders,
  type resolveFieldGroupBoundaries,
} from './resolveColumnHeaders';
import type { GridQueryState } from './useGridQueryState';

interface GridTableHeadProps {
  theadRef: RefObject<HTMLTableSectionElement | null>;
  visibleFields: Field[];
  columnHeaders: ReturnType<typeof resolveColumnHeaders>;
  fieldGroupBoundaries: ReturnType<typeof resolveFieldGroupBoundaries>;
  resolvedColWidths: Record<string, number>;
  query: GridFilterCellQuery & Pick<GridQueryState, 'sort' | 'toggleSort'>;
  remoteOptions: Record<string, DataRecord[]>;
  /** Whether the per-column filter row is shown. */
  filterRow: boolean;
  hasDetail: boolean;
  hasCheckbox: boolean;
  hasRowActions: boolean;
  actionsColWidth: number;
  colSpan: number;
  allPageSelected: boolean;
  somePageSelected: boolean;
  onToggleSelectAll: () => void;
  onResizeMouseDown: (fieldName: string) => (event: ReactMouseEvent) => void;
  errorRowMessage?: string | null;
  onDismissError?: () => void;
}

/** The table header: grouped bands, sortable column headers, the filter row and the error row. */
export function GridTableHead({
  theadRef,
  visibleFields,
  columnHeaders,
  fieldGroupBoundaries,
  resolvedColWidths,
  query,
  remoteOptions,
  filterRow,
  hasDetail,
  hasCheckbox,
  hasRowActions,
  actionsColWidth,
  colSpan,
  allPageSelected,
  somePageSelected,
  onToggleSelectAll: toggleSelectAll,
  onResizeMouseDown,
  errorRowMessage,
  onDismissError: dismissErrorRow,
}: GridTableHeadProps) {
  const { t } = useCoreTranslation();
  const { sort, toggleSort, filterInputs } = query;
  const hasGroupedHeaders = columnHeaders.groupDepth > 0;
  const headerRowCount = hasGroupedHeaders ? columnHeaders.groupDepth + 1 : 1;

  const renderSelectAllCheckbox = () => (
    <input
      type="checkbox"
      className="nb-datagrid__select-all"
      checked={allPageSelected}
      ref={(element) => {
        if (element) element.indeterminate = somePageSelected;
      }}
      onChange={toggleSelectAll}
      onClick={(event) => event.stopPropagation()}
      aria-label={t('grid.selectAll')}
    />
  );

  const renderFieldHeader = (
    field: Field,
    headerOptions?: { rowSpan?: number; stickyTop?: string },
  ) => {
    const sortRule = sort.find((rule) => rule.selector === field.name);
    const width = getColumnWidth(field, resolvedColWidths);
    const headerJustification =
      field.align === 'right' ? 'flex-end' : field.align === 'center' ? 'center' : 'flex-start';
    const hasActiveFilter = Boolean((filterInputs[field.name] ?? '').trim());
    const headerClassName = [
      `nb-datagrid__header-cell--align-${field.align ?? 'left'}`,
      sortRule ? 'nb-datagrid__header-cell--sorted' : '',
      hasActiveFilter ? 'nb-datagrid__header-cell--filtered' : '',
      buildGroupBoundaryClassName(fieldGroupBoundaries[field.name]),
    ]
      .filter(Boolean)
      .join(' ');

    return (
      <th
        key={field.name}
        rowSpan={headerOptions?.rowSpan}
        className={headerClassName || undefined}
        title={field.label}
        style={{
          ...lockColumnWidth(width),
          textAlign: field.align,
          ...(headerOptions?.stickyTop ? { top: headerOptions.stickyTop } : {}),
        }}
        aria-sort={sortRule ? (sortRule.desc ? 'descending' : 'ascending') : undefined}
      >
        {field.sortable ? (
          <button
            type="button"
            className="nb-datagrid__sort-button"
            style={{ justifyContent: headerJustification }}
            aria-label={t('grid.sortColumn', { column: field.label })}
            onClick={() => toggleSort(field)}
          >
            <span>{field.label}</span>
            {sortRule ? (
              <i
                className={`ph ${sortRule.desc ? 'ph-caret-down' : 'ph-caret-up'} nb-datagrid__sort-icon`}
                aria-hidden="true"
              />
            ) : (
              <i className="ph ph-caret-up-down nb-datagrid__sort-hint" aria-hidden="true" />
            )}
          </button>
        ) : (
          <span
            className="nb-datagrid__column-label"
            style={{ justifyContent: headerJustification }}
          >
            {field.label}
          </span>
        )}
        <span
          className="nb-datagrid__col-resize"
          onMouseDown={onResizeMouseDown(field.name)}
          onClick={(event) => event.stopPropagation()}
          title={t('grid.resizeColumn')}
        />
      </th>
    );
  };

  const getGroupHeaderWidth = (cell: ColumnHeaderCell, leafOffset: number): number | undefined => {
    if (cell.kind !== 'group') return undefined;
    return visibleFields
      .slice(leafOffset, leafOffset + cell.colSpan)
      .reduce((sum, field) => sum + getColumnWidth(field, resolvedColWidths), 0);
  };

  const renderGroupHeaderCell = (
    cell: ColumnHeaderCell,
    cellIndex: number,
    bandRowIndex: number,
    bandRow: ColumnHeaderCell[],
    leafOffset: number,
  ) => {
    if (cell.kind === 'ungrouped') {
      const width = getColumnWidth(cell.field, resolvedColWidths);
      return (
        <th
          key={`band-spacer-${cell.field.name}`}
          className="nb-datagrid__header-band-spacer"
          style={{
            ...lockColumnWidth(width),
            top: `calc(var(--nb-datagrid-header-height) * ${bandRowIndex})`,
          }}
          aria-hidden="true"
        />
      );
    }

    if (cell.kind !== 'group') return null;

    const hasFollowingGroup = bandRow
      .slice(cellIndex + 1)
      .some((nextCell) => nextCell.kind === 'group');
    const groupWidth = getGroupHeaderWidth(cell, leafOffset);

    return (
      <th
        key={`${cell.key}-${cellIndex}`}
        colSpan={cell.colSpan}
        className={
          [
            'nb-datagrid__header-group-cell',
            cell.className,
            hasFollowingGroup ? 'nb-datagrid__col-group-divider' : '',
          ]
            .filter(Boolean)
            .join(' ') || undefined
        }
        style={{
          textAlign: cell.align,
          top: `calc(var(--nb-datagrid-header-height) * ${bandRowIndex})`,
          ...(groupWidth ? lockColumnWidth(groupWidth) : {}),
        }}
      >
        {cell.label}
      </th>
    );
  };

  return (
    <thead ref={theadRef}>
      {hasGroupedHeaders ? (
        <>
          {columnHeaders.bandRows.map((bandRow, bandRowIndex) => (
            <tr key={`band-${bandRowIndex}`} className="nb-datagrid__header-band-row">
              {bandRowIndex === 0 && hasDetail && (
                <th
                  rowSpan={headerRowCount}
                  className="nb-datagrid__detail-cell"
                  style={{ top: 0 }}
                />
              )}
              {bandRowIndex === 0 && hasCheckbox && (
                <th
                  rowSpan={headerRowCount}
                  className="nb-datagrid__select-cell"
                  style={{ top: 0 }}
                >
                  {renderSelectAllCheckbox()}
                </th>
              )}
              {(() => {
                let leafOffset = 0;
                return bandRow.map((cell, cellIndex) => {
                  const rendered = renderGroupHeaderCell(
                    cell,
                    cellIndex,
                    bandRowIndex,
                    bandRow,
                    leafOffset,
                  );
                  if (cell.kind === 'group') {
                    leafOffset += cell.colSpan;
                  }
                  return rendered;
                });
              })()}
              {bandRowIndex === 0 && hasRowActions && (
                <th
                  rowSpan={headerRowCount}
                  className="nb-datagrid__actions-cell"
                  style={{ top: 0 }}
                />
              )}
            </tr>
          ))}
          <tr className="nb-datagrid__header-leaf-row">
            {hasDetail && (
              <th
                className="nb-datagrid__detail-cell"
                style={{
                  ...lockColumnWidth(DETAIL_COL_WIDTH),
                  top: `calc(var(--nb-datagrid-header-height) * ${columnHeaders.groupDepth})`,
                }}
              />
            )}
            {hasCheckbox && (
              <th
                className="nb-datagrid__select-cell"
                style={{
                  ...lockColumnWidth(CHECKBOX_COL_WIDTH),
                  top: `calc(var(--nb-datagrid-header-height) * ${columnHeaders.groupDepth})`,
                }}
              />
            )}
            {visibleFields.map((field) =>
              renderFieldHeader(field, {
                stickyTop: `calc(var(--nb-datagrid-header-height) * ${columnHeaders.groupDepth})`,
              }),
            )}
            {hasRowActions && (
              <th
                className="nb-datagrid__actions-cell"
                style={{
                  ...lockColumnWidth(actionsColWidth),
                  top: `calc(var(--nb-datagrid-header-height) * ${columnHeaders.groupDepth})`,
                }}
              />
            )}
          </tr>
        </>
      ) : (
        <tr>
          {hasDetail && <th className="nb-datagrid__detail-cell" />}
          {hasCheckbox && <th className="nb-datagrid__select-cell">{renderSelectAllCheckbox()}</th>}
          {visibleFields.map((field) => renderFieldHeader(field))}
          {hasRowActions && <th className="nb-datagrid__actions-cell" />}
        </tr>
      )}
      {filterRow && (
        <tr className="nb-datagrid__filter-row">
          {hasDetail && <td className="nb-datagrid__detail-cell" />}
          {hasCheckbox && <td className="nb-datagrid__select-cell" />}
          {visibleFields.map((field) => {
            const filterCellWidth = getColumnWidth(field, resolvedColWidths);
            return (
              <td
                key={field.name}
                style={lockColumnWidth(filterCellWidth)}
                className={
                  [
                    field.filterable === false ? 'nb-datagrid__filter-cell--noop' : '',
                    (filterInputs[field.name] ?? '').trim()
                      ? 'nb-datagrid__filter-cell--active'
                      : '',
                    buildGroupBoundaryClassName(fieldGroupBoundaries[field.name]),
                  ]
                    .filter(Boolean)
                    .join(' ') || undefined
                }
              >
                {field.filterable ? (
                  <GridFilterCell
                    field={field}
                    idScope="row"
                    query={query}
                    remoteOptions={remoteOptions[field.name]}
                  />
                ) : null}
              </td>
            );
          })}
          {hasRowActions && <td className="nb-datagrid__actions-cell" />}
        </tr>
      )}
      {errorRowMessage && (
        <tr className="nb-datagrid__error-row">
          <td colSpan={colSpan}>
            <div className="nb-datagrid__error-message" role="alert">
              <i className="ph ph-warning-circle" aria-hidden="true" />
              <span>{errorRowMessage}</span>
              {dismissErrorRow && (
                <button
                  type="button"
                  className="nb-datagrid__error-close"
                  aria-label={t('dialog.close')}
                  onClick={dismissErrorRow}
                >
                  <i className="ph ph-x" aria-hidden="true" />
                </button>
              )}
            </div>
          </td>
        </tr>
      )}
    </thead>
  );
}
