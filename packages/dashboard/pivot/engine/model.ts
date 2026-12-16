import type { PivotCellInfo, PivotState } from '../types';
import type { ResolvedField } from '../state';
import type { PivotStrings } from '../strings';
import { isPercentMode, type HeaderNode, type PivotCube } from './cube';
import { formatPivotNumber } from './format';
import { buildAxis, type AxisLayout } from './layout';

export interface PivotLayoutOptions {
  showRowTotals: boolean;
  showColumnTotals: boolean;
  showRowGrandTotals: boolean;
  showColumnGrandTotals: boolean;
  /** Which axes put totals before their details. */
  showTotalsPrior: 'none' | 'rows' | 'columns' | 'both';
  rowHeaderLayout: 'standard' | 'tree';
  /** Axis the measures run along when there is more than one. */
  dataFieldArea: 'column' | 'row';
}

export const DEFAULT_LAYOUT_OPTIONS: PivotLayoutOptions = {
  showRowTotals: true,
  showColumnTotals: true,
  showRowGrandTotals: true,
  showColumnGrandTotals: true,
  showTotalsPrior: 'none',
  rowHeaderLayout: 'standard',
  dataFieldArea: 'column',
};

/** Everything a view needs to draw the grid: both axes flattened and a way to read any cell. */
export interface PivotModel {
  cube: PivotCube;
  rows: AxisLayout;
  columns: AxisLayout;
  measures: ResolvedField[];
  options: PivotLayoutOptions;
  cell: (rowIndex: number, columnIndex: number) => PivotCellInfo | null;
  /** Measure index of a cell, or -1. */
  measureAt: (rowIndex: number, columnIndex: number) => number;
}

export function isNodeExpanded(
  node: HeaderNode,
  fields: ResolvedField[],
  overrides: Record<string, boolean>,
): boolean {
  const stored = overrides[node.key];
  if (stored !== undefined) return stored;
  return fields[node.level - 1]?.field.expanded === true;
}

export function buildModel(
  cube: PivotCube,
  state: PivotState,
  options: PivotLayoutOptions,
  strings: PivotStrings,
  /** A lazy source: every header above the last level can open, loaded or not. */
  lazy = false,
): PivotModel {
  const measures = cube.measures;
  const captions = measures.map((measure) => measure.field.caption);
  const dataOnRows = options.dataFieldArea === 'row';
  const rows = buildAxis(cube.rowRoot, {
    fieldCount: cube.rowFields.length,
    isExpanded: (node) => isNodeExpanded(node, cube.rowFields, state.rowExpansion),
    canExpand: lazy ? (node) => node.level < cube.rowFields.length : undefined,
    showTotals: (level) =>
      options.showRowTotals && cube.rowFields[level - 1]?.field.showTotals !== false,
    showGrandTotal: options.showRowGrandTotals,
    totalsFirst: options.showTotalsPrior === 'rows' || options.showTotalsPrior === 'both',
    tree: options.rowHeaderLayout === 'tree',
    measureCaptions: dataOnRows ? captions : null,
    totalText: strings.total,
    grandTotalText: strings.grandTotal,
  });
  const columns = buildAxis(cube.columnRoot, {
    fieldCount: cube.columnFields.length,
    isExpanded: (node) => isNodeExpanded(node, cube.columnFields, state.columnExpansion),
    canExpand: lazy ? (node) => node.level < cube.columnFields.length : undefined,
    showTotals: (level) =>
      options.showColumnTotals && cube.columnFields[level - 1]?.field.showTotals !== false,
    showGrandTotal: options.showColumnGrandTotals,
    totalsFirst: options.showTotalsPrior === 'columns' || options.showTotalsPrior === 'both',
    tree: false,
    measureCaptions: dataOnRows ? null : captions,
    totalText: strings.total,
    grandTotalText: strings.grandTotal,
  });

  const measureAt = (rowIndex: number, columnIndex: number): number => {
    const row = rows.leaves[rowIndex];
    const column = columns.leaves[columnIndex];
    if (!row || !column) return -1;
    return dataOnRows ? row.measure : column.measure;
  };

  const cell = (rowIndex: number, columnIndex: number): PivotCellInfo | null => {
    const row = rows.leaves[rowIndex];
    const column = columns.leaves[columnIndex];
    const index = measureAt(rowIndex, columnIndex);
    const measure = measures[index];
    if (!row || !column || !measure) return null;
    const value = cube.value(row.node, column.node, index);
    return {
      rowPath: row.node.path,
      columnPath: column.node.path,
      rowKind: row.kind,
      columnKind: column.kind,
      measure: measure.id,
      value,
      text: formatPivotNumber(
        value,
        measure.field.format,
        isPercentMode(measure.summaryDisplayMode),
      ),
    };
  };

  return { cube, rows, columns, measures, options, cell, measureAt };
}
