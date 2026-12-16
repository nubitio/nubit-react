import React, { useLayoutEffect, useRef, useState } from 'react';
import { IconButton } from '@nubitio/ui';
import { useCoreTranslation, type CoreHttpClient } from '@nubitio/core';
import type { DataRecord } from '@nubitio/core';
import { Field } from '../field/Field';
import { FieldType } from '../field/FieldType';
import { renderDefaultDetailCell } from '../field/registry/controlHelpers';
import type { DetailCellProps } from '../field/registry/FieldTypeModule';
import { getFieldTypeModule } from '../field/registry/registry';
import { resolveSummaryText, type DetailSummaryOptions } from '../summary';
import type { DetailFieldErrors } from './FormApiViolations';
import type { FormDataRecord } from './FormDataSnapshot';
import { buildEmptyRow, type PrependDataMap } from './FormDataTransform';
import { safeRandomId } from './safeRandomId';

const DETAIL_CURRENCY_COL_WIDTH = 112;
const DETAIL_NUMBER_COL_WIDTH = 96;

function resolveDetailColWidth(
  field: Field,
  colWidths: Record<string, number>,
): number | undefined {
  if (colWidths[field.name] !== undefined) return colWidths[field.name];
  if (field.width !== undefined) {
    const parsed =
      typeof field.width === 'number' ? field.width : Number.parseInt(String(field.width), 10);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  if (field.type === FieldType.CURRENCY) return DETAIL_CURRENCY_COL_WIDTH;
  if (field.type === FieldType.NUMBER) return DETAIL_NUMBER_COL_WIDTH;
  return undefined;
}

function DetailColumnGroup({
  allowDeleting,
  fields,
  colWidths,
}: {
  allowDeleting?: boolean;
  fields: Field[];
  colWidths: Record<string, number>;
}) {
  return (
    <colgroup>
      {fields.map((field) => {
        const width = resolveDetailColWidth(field, colWidths);
        return <col key={field.name} style={width ? { width } : undefined} />;
      })}
      {allowDeleting && <col className="nb-form__col-actions-col" />}
    </colgroup>
  );
}

function DetailSummaryFooter({
  allowDeleting,
  colWidths,
  fields,
  rows,
  scrollRef,
  summary,
}: {
  allowDeleting?: boolean;
  colWidths: Record<string, number>;
  fields: Field[];
  rows: FormDataRecord[];
  scrollRef: React.RefObject<HTMLDivElement | null>;
  summary?: DetailSummaryOptions;
}) {
  if (!summary?.items.length || summary.visible === false) return null;

  const itemsByColumn = new Map(
    summary.items.filter((item) => item.column).map((item) => [item.column, item]),
  );

  return (
    <div ref={scrollRef} className="nb-form__detail-summary-wrap">
      <table className="nb-form__detail-table nb-form__detail-summary-table">
        <DetailColumnGroup allowDeleting={allowDeleting} colWidths={colWidths} fields={fields} />
        <tbody className="nb-form__detail-summary">
          <tr>
            {fields.map((field) => {
              const item = itemsByColumn.get(field.name);
              const align = item?.align ?? field.align;
              const alignItems =
                align === 'center' ? 'center' : align === 'right' ? 'flex-end' : 'flex-start';
              const colWidth = item ? resolveDetailColWidth(field, colWidths) : undefined;
              return (
                <td
                  key={field.name}
                  style={{
                    ...(align ? { textAlign: align } : undefined),
                    ...(colWidth ? { minWidth: colWidth } : undefined),
                  }}
                >
                  {item && (
                    <div className="nb-form__detail-summary-cell" style={{ alignItems }}>
                      {item.label && (
                        <span className="nb-form__detail-summary-label">{item.label}</span>
                      )}
                      <span className="nb-form__detail-summary-value">
                        {resolveSummaryText(rows, item)}
                      </span>
                    </div>
                  )}
                </td>
              );
            })}
            {allowDeleting && <td className="nb-form__col-actions" />}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** The editable lines of a master-detail form: one row per detail record, with a totals footer. */
export function NativeDetailGrid({
  allowAdding = true,
  allowDeleting = true,
  allowUpdating = true,
  detailFields,
  httpClient,
  detailErrors = {},
  onClearCellError,
  onRowsChange,
  onRowsMutated,
  prependData,
  remoteOptions,
  rows,
  summary,
}: {
  allowAdding?: boolean;
  allowDeleting?: boolean;
  allowUpdating?: boolean;
  detailFields: Field[];
  httpClient: CoreHttpClient;
  detailErrors?: DetailFieldErrors;
  onClearCellError?: (rowIndex: number, fieldName: string) => void;
  onRowsChange: (rows: FormDataRecord[]) => void;
  onRowsMutated: () => void;
  prependData?: PrependDataMap;
  remoteOptions: Record<string, DataRecord[]>;
  rows: FormDataRecord[];
  summary?: DetailSummaryOptions;
}) {
  const { t } = useCoreTranslation();
  const visibleFields = detailFields.filter((field) => field.visible && !field.hidden);
  const rowKeysRef = useRef<string[]>(rows.map(() => safeRandomId()));
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const summaryWrapRef = useRef<HTMLDivElement>(null);

  // Re-generate keys when the parent resets rows to a different-length array
  // (e.g. switching between edit records). addRow/removeRow keep rowKeysRef
  // in sync before their onRowsChange fires, so this guard only triggers on a
  // true external reset. Reading/writing the ref here is intentional.
  // eslint-disable-next-line react-hooks/refs
  if (rowKeysRef.current.length !== rows.length) {
    rowKeysRef.current = rows.map(() => safeRandomId()); // eslint-disable-line react-hooks/refs
  }

  // ── Column resize ────────────────────────────────────────────────────────────
  // Tracks user-overridden column widths. Falls back to field.width when not set.
  const [colWidths, setColWidths] = useState<Record<string, number>>({});
  const resizingRef = useRef<{ name: string; startX: number; startWidth: number } | null>(null);

  const handleResizeMouseDown = (fieldName: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const th = (e.currentTarget as HTMLElement).closest('th') as HTMLTableCellElement | null;
    if (!th) return;
    resizingRef.current = { name: fieldName, startX: e.clientX, startWidth: th.offsetWidth };

    const onMouseMove = (ev: MouseEvent) => {
      if (!resizingRef.current) return;
      const next = Math.max(
        36,
        resizingRef.current.startWidth + (ev.clientX - resizingRef.current.startX),
      );
      setColWidths((prev) => ({ ...prev, [resizingRef.current!.name]: next }));
    };
    const onMouseUp = () => {
      resizingRef.current = null;
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  useLayoutEffect(() => {
    const tableScroll = tableScrollRef.current;
    const summaryWrap = summaryWrapRef.current;
    if (!tableScroll || !summaryWrap) return;

    const syncSummaryScroll = () => {
      summaryWrap.scrollLeft = tableScroll.scrollLeft;
    };

    syncSummaryScroll();
    tableScroll.addEventListener('scroll', syncSummaryScroll, { passive: true });
    return () => tableScroll.removeEventListener('scroll', syncSummaryScroll);
  }, [colWidths]);

  const updateCell = async (rowIndex: number, field: Field, value: unknown) => {
    onClearCellError?.(rowIndex, field.name);
    let nextRow = { ...rows[rowIndex], [field.name]: value };
    if (field.onChange) {
      const draft = { ...rows[rowIndex] };
      const fieldContext = {
        defaultSetCellValue: (row: FormDataRecord, nextValue: unknown) => {
          row[field.name] = nextValue;
        },
      };
      await (field.onChange as (...args: unknown[]) => void | Promise<void>).call(
        fieldContext,
        draft,
        value,
        rows[rowIndex],
      );
      nextRow = { ...nextRow, ...draft };
    }
    const nextRows = rows.map((row, index) => (index === rowIndex ? nextRow : row));
    onRowsChange(nextRows);
    onRowsMutated();
  };

  const addRow = () => {
    rowKeysRef.current.push(safeRandomId());
    onRowsChange([...rows, buildEmptyRow(detailFields)]);
    onRowsMutated();
  };

  const removeRow = (rowIndex: number) => {
    rowKeysRef.current.splice(rowIndex, 1);
    onRowsChange(rows.filter((_, index) => index !== rowIndex));
    onRowsMutated();
  };

  const renderDetailControl = (row: FormDataRecord, rowIndex: number, field: Field) => {
    const value = row[field.name];
    const error = detailErrors[rowIndex]?.[field.name];
    const errorClass = error ? ' is-error' : '';
    if (field.formatter && field.type === FieldType.NONE) {
      return field.formatter({ value, data: row, rowIndex, columnIndex: 0 });
    }
    const typeModule = getFieldTypeModule(field.type);
    const cell: DetailCellProps = {
      field,
      value,
      errorClass,
      allowUpdating,
      httpClient,
      remoteOptions,
      getPrependData: (name) => prependData?.get(name),
      onChange: (nextValue) => void updateCell(rowIndex, field, nextValue),
    };
    return typeModule.DetailCellRender
      ? typeModule.DetailCellRender(cell)
      : renderDefaultDetailCell(cell);
  };

  return (
    <div className="nb-form__detail">
      <div className="nb-form__detail-heading">
        <h3 className="nb-form__detail-title">{t('form.detailTitle')}</h3>
        {allowAdding && (
          <IconButton icon="ph ph-plus" label={t('form.detailAdd')} onClick={addRow} />
        )}
      </div>
      <div className="nb-form__detail-table-wrap">
        <div ref={tableScrollRef} className="nb-form__detail-table-scroll">
          <table className="nb-form__detail-table">
            <DetailColumnGroup
              allowDeleting={allowDeleting}
              colWidths={colWidths}
              fields={visibleFields}
            />
            <thead>
              <tr>
                {visibleFields.map((field) => (
                  <th key={field.name} style={field.align ? { textAlign: field.align } : undefined}>
                    <span className="nb-form__col-header-text">{field.label}</span>
                    <span
                      className="nb-form__col-resize"
                      onMouseDown={handleResizeMouseDown(field.name)}
                      title={t('grid.resizeColumn')}
                    />
                  </th>
                ))}
                {allowDeleting && <th className="nb-form__col-actions" />}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td
                    colSpan={visibleFields.length + (allowDeleting ? 1 : 0)}
                    className="nb-form__detail-empty"
                  >
                    <i className="ph ph-package nb-form__detail-empty-icon" aria-hidden="true" />
                    <span className="nb-form__detail-empty-text">{t('form.detailEmpty')}</span>
                    {allowAdding && (
                      <span className="nb-form__detail-empty-hint">
                        {t('form.detailEmptyHint')}
                      </span>
                    )}
                  </td>
                </tr>
              )}
              {/* eslint-disable react-hooks/refs -- rowKeysRef is updated synchronously by addRow/removeRow before onRowsChange fires, so it is always in sync with rows here */}
              {rows.map((row, rowIndex) => {
                const rowKey = rowKeysRef.current[rowIndex];
                return (
                  <tr key={rowKey}>
                    {visibleFields.map((field) => (
                      <td
                        key={field.name}
                        style={field.align ? { textAlign: field.align } : undefined}
                      >
                        {renderDetailControl(row, rowIndex, field)}
                        {detailErrors[rowIndex]?.[field.name] && (
                          <span className="nb-form__error" id={`nb-form-${field.name}-error`}>
                            <i className="ph ph-warning-circle" aria-hidden="true" />
                            {detailErrors[rowIndex][field.name]}
                          </span>
                        )}
                      </td>
                    ))}
                    {allowDeleting && (
                      <td className="nb-form__col-actions">
                        <IconButton
                          icon="ph ph-trash"
                          label={t('form.detailRemove')}
                          onClick={() => removeRow(rowIndex)}
                        />
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <DetailSummaryFooter
          allowDeleting={allowDeleting}
          colWidths={colWidths}
          fields={visibleFields}
          rows={rows}
          scrollRef={summaryWrapRef}
          summary={summary}
        />
      </div>
    </div>
  );
}
