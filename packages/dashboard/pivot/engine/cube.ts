import type { PivotDisplayMode, PivotValue } from '../types';
import type { ResolvedField } from '../state';
import {
  accumulatorResult,
  emptyAccumulator,
  mergeAccumulator,
  type Accumulator,
} from './accumulator';
import { compareValues, fieldValueText, pathKey, previousPeriod } from './grouping';
import type { GroupRecord } from './local';

export interface HeaderNode {
  id: number;
  /** `pathKey(path)`: stable across reloads. */
  key: string;
  path: PivotValue[];
  value: PivotValue;
  text: string;
  /** 0 for the root (the grand total), 1 for the first field of the axis. */
  level: number;
  parent: HeaderNode | null;
  children: HeaderNode[];
}

export interface PivotCube {
  rowRoot: HeaderNode;
  columnRoot: HeaderNode;
  rowFields: ResolvedField[];
  columnFields: ResolvedField[];
  measures: ResolvedField[];
  /** The number a cell shows for a measure, after running totals and the display mode. */
  value: (row: HeaderNode, column: HeaderNode, measure: number) => number | null;
  /** The plain aggregate, before running totals and display modes. */
  baseValue: (row: HeaderNode, column: HeaderNode, measure: number) => number | null;
  findRow: (path: readonly PivotValue[]) => HeaderNode | null;
  findColumn: (path: readonly PivotValue[]) => HeaderNode | null;
}

/**
 * Group records of one request. A lazy source answers in blocks: the children of one row header
 * crossed with the children of one column header. A block is exact for the cells at or below its
 * two headers and says nothing about the ones above, which other blocks own.
 */
export interface CubeBlock {
  /** Level of the row header the block hangs from: 0 for the whole axis. */
  rowDepth: number;
  columnDepth: number;
  /** How many of each record's keys are row keys. Defaults to every row field. */
  rowKeys?: number;
  records: GroupRecord[];
  /**
   * The levels above the records, for the measures that do not add up. Their accumulators are the
   * `countDistinct` ones alone, in the order of the query.
   */
  totals?: Array<{ rowKeys: number; records: GroupRecord[] }>;
}

export interface CubeInput {
  /** Everything at once: the finest groups. */
  records?: GroupRecord[];
  /** Or the blocks loaded so far, coarser ones first. */
  blocks?: CubeBlock[];
  rowFields: ResolvedField[];
  columnFields: ResolvedField[];
  /** Every field of the data area, calculated ones included, in display order. */
  measures: ResolvedField[];
  /**
   * The measures the records carry an aggregate for, in the order of the query (see
   * `storedMeasures`). Defaults to the plain measures of the data area.
   */
  stored?: ResolvedField[];
  emptyText: string;
}

const PERCENT_MODES: ReadonlySet<PivotDisplayMode> = new Set([
  'percentVariation',
  'percentOfColumnTotal',
  'percentOfRowTotal',
  'percentOfColumnGrandTotal',
  'percentOfRowGrandTotal',
  'percentOfGrandTotal',
]);

export const isPercentMode = (mode: PivotDisplayMode): boolean => PERCENT_MODES.has(mode);

class Axis {
  readonly root: HeaderNode;
  private readonly byKey = new Map<string, HeaderNode>();
  private readonly childIndex = new Map<number, Map<string, HeaderNode>>();
  private nextId: number;

  constructor(
    private readonly fields: ResolvedField[],
    private readonly emptyText: string,
    firstId: number,
  ) {
    this.nextId = firstId;
    this.root = this.create(null, null, []);
  }

  get lastId(): number {
    return this.nextId;
  }

  private create(parent: HeaderNode | null, value: PivotValue, path: PivotValue[]): HeaderNode {
    const level = path.length;
    const resolved = level > 0 ? this.fields[level - 1] : undefined;
    const text =
      !resolved || level === 0 ? '' : fieldValueText(resolved.field, value, this.emptyText);
    const node: HeaderNode = {
      id: this.nextId++,
      key: pathKey(path),
      path,
      value,
      text,
      level,
      parent,
      children: [],
    };
    this.byKey.set(node.key, node);
    parent?.children.push(node);
    return node;
  }

  /** The nodes of a path, from the root down to the deepest one. */
  chain(values: PivotValue[]): HeaderNode[] {
    const chain = [this.root];
    let node = this.root;
    for (let level = 0; level < values.length; level += 1) {
      const value = values[level]!;
      let index = this.childIndex.get(node.id);
      if (!index) {
        index = new Map();
        this.childIndex.set(node.id, index);
      }
      const key = pathKey([value]);
      let child = index.get(key);
      if (!child) {
        child = this.create(node, value, [...node.path, value]);
        index.set(key, child);
      }
      chain.push(child);
      node = child;
    }
    return chain;
  }

  find(path: readonly PivotValue[]): HeaderNode | null {
    return this.byKey.get(pathKey(path)) ?? null;
  }

  sort(compare: (level: number, a: HeaderNode, b: HeaderNode) => number): void {
    const visit = (node: HeaderNode) => {
      if (node.children.length > 1) node.children.sort((a, b) => compare(a.level, a, b));
      node.children.forEach(visit);
    };
    visit(this.root);
  }
}

/** The header before this one at its level; with `cross`, the last one of the previous parent. */
function previousNode(node: HeaderNode, cross: boolean): HeaderNode | null {
  const parent = node.parent;
  if (!parent) return null;
  const index = parent.children.indexOf(node);
  if (index > 0) return parent.children[index - 1] ?? null;
  if (!cross) return null;
  let uncle = previousNode(parent, true);
  while (uncle && uncle.children.length === 0) uncle = previousNode(uncle, true);
  return uncle ? (uncle.children[uncle.children.length - 1] ?? null) : null;
}

/**
 * The header a variation compares with. For a date field it is the period right before, wherever
 * the sort order put it, and nothing when that period has no data: April is never compared with
 * January because February and March are empty.
 */
function baselineNode(
  node: HeaderNode,
  fields: ResolvedField[],
  cross: boolean,
): HeaderNode | null {
  const field = fields[node.level - 1]?.field;
  const period = field ? previousPeriod(node.value, field.groupInterval, field.dataType) : null;
  const { parent } = node;
  if (!field || !period || !parent) return previousNode(node, cross);
  const find = (owner: HeaderNode | null) =>
    owner?.children.find((child) => child.value === period.value) ?? null;
  const above = fields[parent.level - 1]?.field;
  // April hangs from the second quarter and March from the first.
  const opensQuarter =
    field.groupInterval === 'month' &&
    above?.groupInterval === 'quarter' &&
    Number(node.value) % 3 === 1;
  const inParent = period.inPreviousParent || opensQuarter ? null : find(parent);
  if (inParent || !cross || above?.dataType !== 'date') return inParent;
  // Only a value that names its period by itself (2026-03, not "March") may be looked up in the
  // previous parent without having to be the first of its own.
  return period.inPreviousParent || opensQuarter || period.absolute
    ? find(baselineNode(parent, fields, true))
    : null;
}

/**
 * Builds the cube: both header trees and every subtotal, by merging each finest group into all the
 * (row prefix × column prefix) cells it belongs to.
 */
export function buildCube(input: CubeInput): PivotCube {
  const { rowFields, columnFields, measures, emptyText } = input;
  const blocks: CubeBlock[] = input.blocks ?? [
    { rowDepth: 0, columnDepth: 0, records: input.records ?? [] },
  ];
  const rows = new Axis(rowFields, emptyText, 0);
  const columns = new Axis(columnFields, emptyText, rows.lastId);
  // Calculated measures hold no aggregate: they read the stored ones, shown or not.
  const stored = input.stored ?? measures.filter((measure) => !measure.field.calculate);
  const storedIndex = new Map(stored.map((measure, index) => [measure.id, index]));
  const measureIndex = new Map(measures.map((measure, index) => [measure.id, index]));
  const byId = new Map([...stored, ...measures].map((measure) => [measure.id, measure]));
  const customs = stored.map((measure) =>
    measure.summaryType === 'custom' ? measure.field.customSummary : undefined,
  );
  const cells = new Map<string, Accumulator[]>();
  // A count of different values as the source gave it, for its own cell and no other.
  const exact = new Map<string, Accumulator>();
  const distinct = stored.flatMap((measure, index) =>
    measure.summaryType === 'countDistinct' ? [index] : [],
  );
  const cellKey = (row: HeaderNode, column: HeaderNode) => `${row.id}|${column.id}`;
  const rowCount = rowFields.length;

  for (const block of blocks) {
    // A block's records are as deep as its request went, not always as deep as the axis.
    // Each block adds up by itself and then replaces what was known for its cells: two blocks
    // that cover the same cell hold the same number, and adding them would double it.
    const own = new Map<string, Accumulator[]>();
    for (const record of block.records) {
      const rowKeys = block.rowKeys ?? rowCount;
      const rowChain = rows.chain(record.keys.slice(0, rowKeys));
      const columnChain = columns.chain(record.keys.slice(rowKeys, rowKeys + columnFields.length));
      for (const index of distinct) {
        const source = record.accumulators[index];
        if (source && !source.distinct) {
          exact.set(`${cellKey(rowChain.at(-1)!, columnChain.at(-1)!)}|${index}`, source);
        }
      }
      for (const row of rowChain) {
        if (row.level < block.rowDepth) continue;
        for (const column of columnChain) {
          if (column.level < block.columnDepth) continue;
          const key = cellKey(row, column);
          let cell = own.get(key);
          if (!cell) {
            cell = stored.map(emptyAccumulator);
            own.set(key, cell);
          }
          for (let index = 0; index < stored.length; index += 1) {
            const source = record.accumulators[index];
            if (source) mergeAccumulator(cell[index]!, source, customs[index]);
          }
        }
      }
    }
    for (const [key, cell] of own) cells.set(key, cell);
    for (const { rowKeys, records } of block.totals ?? []) {
      for (const record of records) {
        const row = rows.chain(record.keys.slice(0, rowKeys)).at(-1)!;
        const column = columns.chain(record.keys.slice(rowKeys)).at(-1)!;
        distinct.forEach((index, order) => {
          const source = record.accumulators[order];
          if (source) exact.set(`${cellKey(row, column)}|${index}`, source);
        });
      }
    }
  }

  const baseCache = new Map<string, number | null>();
  const computing = new Set<string>();
  const baseById = (row: HeaderNode, column: HeaderNode, id: string): number | null => {
    const resolved = byId.get(id);
    if (!resolved) return null;
    const key = `${row.id}|${column.id}|${id}`;
    const cached = baseCache.get(key);
    if (cached !== undefined) return cached;
    let result: number | null;
    if (resolved.field.calculate) {
      // A measure that reads itself, directly or through another one, has no value.
      if (computing.has(key)) return null;
      computing.add(key);
      try {
        result = resolved.field.calculate({
          value: (other) => baseById(row, column, other),
          grandTotal: (other) => baseById(rows.root, columns.root, other),
          rowPath: row.path,
          columnPath: column.path,
        });
      } finally {
        computing.delete(key);
      }
      if (result !== null && !Number.isFinite(result)) result = null;
    } else {
      const index = storedIndex.get(id);
      const at = cellKey(row, column);
      const own = index === undefined ? undefined : cells.get(at)?.[index];
      // Without the source's own number for this cell there is none: adding the parts would be wrong.
      const known =
        resolved.summaryType === 'countDistinct' && !own?.distinct
          ? exact.get(`${at}|${index}`)
          : own;
      result =
        index === undefined ? null : accumulatorResult(known, resolved.summaryType, customs[index]);
    }
    baseCache.set(key, result);
    return result;
  };
  const baseValue = (row: HeaderNode, column: HeaderNode, measure: number): number | null => {
    const resolved = measures[measure];
    return resolved ? baseById(row, column, resolved.id) : null;
  };

  const runningCache = new Map<string, number | null>();
  const runningValue = (row: HeaderNode, column: HeaderNode, measure: number): number | null => {
    const resolved = measures[measure];
    if (!resolved?.runningTotal) return baseValue(row, column, measure);
    const alongRow = resolved.runningTotal === 'row';
    const cross = resolved.field.allowCrossGroupCalculation === true;
    const key = (r: HeaderNode, c: HeaderNode) => `${r.id}|${c.id}|${measure}`;
    // Walk back to the first cell that is already known, then add forward: no deep recursion on
    // an axis with thousands of headers.
    const pending: Array<[HeaderNode, HeaderNode]> = [];
    let r: HeaderNode | null = row;
    let c: HeaderNode | null = column;
    let total: number | null = null;
    while (r && c) {
      const known = runningCache.get(key(r, c));
      if (known !== undefined) {
        total = known;
        break;
      }
      pending.push([r, c]);
      if (alongRow) c = previousNode(c, cross);
      else r = previousNode(r, cross);
    }
    for (let index = pending.length - 1; index >= 0; index -= 1) {
      const [pr, pc] = pending[index]!;
      const own = baseValue(pr, pc, measure);
      total = own === null ? total : (total ?? 0) + own;
      runningCache.set(key(pr, pc), total);
    }
    return total;
  };

  const ratio = (value: number | null, base: number | null) =>
    value === null || base === null || base === 0 ? null : value / base;

  const value = (row: HeaderNode, column: HeaderNode, measure: number): number | null => {
    const resolved = measures[measure];
    if (!resolved) return null;
    const current = runningValue(row, column, measure);
    const cross = resolved.field.allowCrossGroupCalculation === true;
    switch (resolved.summaryDisplayMode) {
      case 'value':
        return current;
      case 'absoluteVariation':
      case 'percentVariation': {
        const previous = baselineNode(column, columnFields, cross);
        const before = previous ? runningValue(row, previous, measure) : null;
        if (current === null || before === null) return null;
        return resolved.summaryDisplayMode === 'absoluteVariation'
          ? current - before
          : ratio(current - before, Math.abs(before));
      }
      case 'percentOfColumnTotal':
        return ratio(current, runningValue(row.parent ?? row, column, measure));
      case 'percentOfRowTotal':
        return ratio(current, runningValue(row, column.parent ?? column, measure));
      case 'percentOfColumnGrandTotal':
        return ratio(current, runningValue(rows.root, column, measure));
      case 'percentOfRowGrandTotal':
        return ratio(current, runningValue(row, columns.root, measure));
      case 'percentOfGrandTotal':
        return ratio(current, runningValue(rows.root, columns.root, measure));
    }
  };

  const sorter =
    (fields: ResolvedField[], other: Axis, isRowAxis: boolean) =>
    (level: number, a: HeaderNode, b: HeaderNode): number => {
      const resolved = fields[level - 1];
      if (!resolved) return 0;
      const direction = resolved.sortOrder === 'desc' ? -1 : 1;
      const bySummary = resolved.sortBySummary;
      const measure = bySummary ? measureIndex.get(bySummary.field) : undefined;
      if (bySummary && measure !== undefined) {
        const cross = other.find(bySummary.path ?? []) ?? other.root;
        const read = (node: HeaderNode) =>
          isRowAxis ? baseValue(node, cross, measure) : baseValue(cross, node, measure);
        const left = read(a);
        const right = read(b);
        // Headers with nothing to compare go last in both directions.
        if (left === null || right === null) {
          if (left !== right) return left === null ? 1 : -1;
        } else if (left !== right) {
          return (left - right) * direction;
        }
      }
      const compare = resolved.field.compare ?? compareValues;
      if (a.value === null || b.value === null) {
        return a.value === b.value ? 0 : a.value === null ? 1 : -1;
      }
      return compare(a.value, b.value) * direction;
    };
  rows.sort(sorter(rowFields, columns, true));
  columns.sort(sorter(columnFields, rows, false));

  return {
    rowRoot: rows.root,
    columnRoot: columns.root,
    rowFields,
    columnFields,
    measures,
    value,
    baseValue,
    findRow: (path) => rows.find(path),
    findColumn: (path) => columns.find(path),
  };
}
