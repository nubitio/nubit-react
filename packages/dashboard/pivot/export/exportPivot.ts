import { isPercentMode } from '../engine/cube';
import { excelNumberFormat, formatPivotNumber } from '../engine/format';
import type { AxisHeaderCell } from '../engine/layout';
import type { PivotModel } from '../engine/model';
import { fieldValueText } from '../engine/grouping';
import { isFiltered, rankedBy, type ResolvedField } from '../state';
import type { PivotStrings } from '../strings';
import { writeXlsx, type Sheet, type SheetCell, type SheetStyle } from './xlsx';

export interface PivotExportOptions {
  /** File name without extension. */
  fileName?: string;
  sheetName?: string;
  /** Captions of the row fields, written in the top-left corner. */
  cornerText?: string;
  /**
   * What the numbers cover (period, branch, filters), written above the table of the workbook. The
   * CSV leaves them out: it is for machines.
   */
  details?: PivotExportDetail[];
}

export interface PivotExportDetail {
  label: string;
  value: string;
}

const FILTER_VALUES = 20;

/** The filters in force, spelled for a reader of the exported file. */
export function filterDetails(resolved: ResolvedField[], strings: PivotStrings) {
  const ranked = resolved.flatMap((field): PivotExportDetail[] => {
    const measure = rankedBy(resolved, field);
    const rule = field.filterBySummary;
    if (!measure || !rule) return [];
    const number = (value: number | undefined) =>
      value === undefined ? '' : formatPivotNumber(value, measure.field.format, false);
    return [
      {
        label: field.field.caption,
        value:
          rule.type === 'range'
            ? strings.rangeOf(measure.field.caption, number(rule.from), number(rule.to))
            : strings.rankOf(rule.type, rule.count, measure.field.caption),
      },
    ];
  });
  const listedFilters = resolved.filter(isFiltered).map((field): PivotExportDetail => {
    const values = field.filterValues ?? [];
    const listed = values
      .slice(0, FILTER_VALUES)
      .map((value) => fieldValueText(field.field, value, strings.emptyValue))
      .join(', ');
    const rest = values.length - FILTER_VALUES;
    const text = rest > 0 ? `${listed} (+${rest})` : listed;
    return {
      label: field.field.caption,
      value: field.filterType === 'include' ? text : strings.allExcept(text),
    };
  });
  return [...listedFilters, ...ranked];
}

const kindStyle = (cell: AxisHeaderCell): SheetStyle =>
  cell.kind === 'total' || cell.kind === 'grandTotal'
    ? { bold: true, fill: 'total' }
    : { bold: true, fill: 'header' };

/** The grid as it is on screen (same expansion, same totals) as a sheet. */
export function pivotSheet(model: PivotModel, options: PivotExportOptions = {}): Sheet {
  const headerRows = model.columns.depth;
  const headerColumns = model.rows.depth;
  const rows: Array<Array<SheetCell | undefined>> = [];
  const merges: Sheet['merges'] = [];
  const width = headerColumns + model.columns.leaves.length;
  const height = headerRows + model.rows.leaves.length;
  for (let index = 0; index < height; index += 1) rows.push(new Array(width).fill(undefined));
  const widths = new Array<number>(width).fill(12);
  const note = (column: number, text: string) => {
    widths[column] = Math.min(60, Math.max(widths[column] ?? 12, text.length + 2));
  };
  const put = (
    row: number,
    column: number,
    rowSpan: number,
    columnSpan: number,
    cell: SheetCell,
  ) => {
    for (let r = row; r < row + rowSpan; r += 1) {
      for (let c = column; c < column + columnSpan; c += 1) {
        rows[r]![c] = r === row && c === column ? cell : { value: null, style: cell.style };
      }
    }
    if (rowSpan > 1 || columnSpan > 1) {
      merges.push([row, column, row + rowSpan - 1, column + columnSpan - 1]);
    }
  };

  put(0, 0, headerRows, headerColumns, {
    value: options.cornerText ?? '',
    style: { bold: true, fill: 'header', wrap: true },
  });
  for (const header of model.columns.headers) {
    put(header.level, headerColumns + header.start, header.depthSpan, header.span, {
      value: header.text,
      style: { ...kindStyle(header), align: 'center' },
    });
    if (header.span === 1) note(headerColumns + header.start, header.text);
  }
  for (const header of model.rows.headers) {
    put(headerRows + header.start, header.level, header.span, header.depthSpan, {
      value: header.text,
      style: { ...kindStyle(header), indent: header.indent || undefined },
    });
    if (header.depthSpan === 1) note(header.level, header.text + '  '.repeat(header.indent));
  }
  model.rows.leaves.forEach((rowLeaf, rowIndex) => {
    model.columns.leaves.forEach((columnLeaf, columnIndex) => {
      const cell = model.cell(rowIndex, columnIndex);
      const measure = model.measures[model.measureAt(rowIndex, columnIndex)];
      const total = rowLeaf.kind !== 'value' || columnLeaf.kind !== 'value';
      rows[headerRows + rowIndex]![headerColumns + columnIndex] = {
        value: cell?.value ?? null,
        style: {
          bold: total || undefined,
          fill: total ? 'total' : undefined,
          numberFormat: measure
            ? excelNumberFormat(measure.field.format, isPercentMode(measure.summaryDisplayMode))
            : undefined,
        },
      };
      if (cell) note(headerColumns + columnIndex, cell.text);
    });
  });
  const details = options.details ?? [];
  // A blank row sets the details apart from the table.
  const top = details.length > 0 ? details.length + 1 : 0;
  const heading = Array.from({ length: top }, (_, index): Array<SheetCell | undefined> => {
    const detail = details[index];
    return detail ? [{ value: detail.label, style: { bold: true } }, { value: detail.value }] : [];
  });
  return {
    name: options.sheetName ?? 'Pivot',
    rows: [...heading, ...rows],
    merges: merges.map(([r1, c1, r2, c2]) => [r1 + top, c1, r2 + top, c2]),
    columnWidths: widths,
    frozenRows: headerRows + top,
    frozenColumns: headerColumns,
  };
}

const csvCell = (value: string | number | null | undefined) => {
  if (value === null || value === undefined) return '';
  const text = String(value);
  // A leading = + - @ would run as a formula when the file is opened in a spreadsheet.
  const safe = typeof value === 'string' && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** CSV of the same sheet: merged headers repeat their text so every line stands by itself. */
export function pivotCsv(model: PivotModel, options: PivotExportOptions = {}): string {
  const sheet = pivotSheet(model, { ...options, details: undefined });
  const grid = sheet.rows.map((row) => row.map((cell) => cell?.value ?? null));
  for (const [r1, c1, r2, c2] of sheet.merges) {
    const value = grid[r1]![c1] ?? null;
    for (let r = r1; r <= r2; r += 1) for (let c = c1; c <= c2; c += 1) grid[r]![c] = value;
  }
  return grid.map((row) => row.map(csvCell).join(',')).join('\r\n');
}

export function downloadBytes(data: Uint8Array | string, fileName: string, type: string): void {
  const blob = new Blob([data as BlobPart], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportPivotToXlsx(model: PivotModel, options: PivotExportOptions = {}): void {
  downloadBytes(
    writeXlsx(pivotSheet(model, options)),
    `${options.fileName ?? 'pivot'}.xlsx`,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
}

export function exportPivotToCsv(model: PivotModel, options: PivotExportOptions = {}): void {
  // The BOM makes Excel read the file as UTF-8.
  downloadBytes(
    `${String.fromCharCode(0xfeff)}${pivotCsv(model, options)}`,
    `${options.fileName ?? 'pivot'}.csv`,
    'text/csv;charset=utf-8',
  );
}
