import type {
  PivotCustomSummary,
  PivotDrillQuery,
  PivotField,
  PivotFilterSpec,
  PivotQuery,
  PivotRow,
  PivotValue,
} from '../types';
import { emptyAccumulator, stepAccumulator, stepDistinct, type Accumulator } from './accumulator';
import { pathKey, rowGroupValue } from './grouping';

/** One finest group with its running aggregates, the common currency of local and remote data. */
export interface GroupRecord {
  keys: PivotValue[];
  accumulators: Accumulator[];
}

type Selectors = Map<string, ((row: PivotRow) => unknown) | undefined>;
type Customs = Map<string, PivotCustomSummary | undefined>;

export interface FieldLookup {
  selectors: Selectors;
  customs: Customs;
}

export function fieldLookup(fields: Array<{ id: string; field: PivotField }>): FieldLookup {
  const selectors: Selectors = new Map();
  const customs: Customs = new Map();
  for (const { id, field } of fields) {
    selectors.set(id, field.selector);
    customs.set(id, field.customSummary);
  }
  return { selectors, customs };
}

function rowFilter(filters: PivotFilterSpec[], selectors: Selectors) {
  const tests = filters.map((filter) => {
    const values = new Set(filter.values.map((value) => pathKey([value])));
    const include = filter.type === 'include';
    const selector = selectors.get(filter.id);
    return (row: PivotRow) =>
      values.has(pathKey([rowGroupValue(row, filter, selector)])) === include;
  });
  return (row: PivotRow) => tests.every((test) => test(row));
}

/** Groups local rows into the finest groups a query asks for. */
export function loadLocal(rows: PivotRow[], query: PivotQuery, lookup: FieldLookup): GroupRecord[] {
  const passes = rowFilter(query.filters, lookup.selectors);
  const groups = new Map<string, GroupRecord>();
  const groupSelectors = query.groupBy.map((spec) => lookup.selectors.get(spec.id));
  const measureSelectors = query.measures.map((spec) => lookup.selectors.get(spec.id));
  const measureCustoms = query.measures.map((spec) =>
    spec.summaryType === 'custom' ? lookup.customs.get(spec.id) : undefined,
  );
  for (const row of rows) {
    if (!passes(row)) continue;
    const keys = query.groupBy.map((spec, index) =>
      rowGroupValue(row, spec, groupSelectors[index]),
    );
    const key = pathKey(keys);
    let group = groups.get(key);
    if (!group) {
      group = { keys, accumulators: query.measures.map(emptyAccumulator) };
      groups.set(key, group);
    }
    for (let index = 0; index < query.measures.length; index += 1) {
      const spec = query.measures[index]!;
      const acc = group.accumulators[index]!;
      const custom = measureCustoms[index];
      if (custom) {
        acc.count += 1;
        acc.custom = custom.step(acc.custom === undefined ? custom.init() : acc.custom, row);
        continue;
      }
      const selector = measureSelectors[index];
      const countsRows = !selector && !spec.dataField;
      const raw = selector ? selector(row) : spec.dataField ? row[spec.dataField] : undefined;
      if (spec.summaryType === 'countDistinct') stepDistinct(acc, raw);
      else stepAccumulator(acc, raw, countsRows);
    }
  }
  return [...groups.values()];
}

/** The local rows behind one cell. */
export function drillLocal(rows: PivotRow[], query: PivotDrillQuery, lookup: FieldLookup) {
  const passes = rowFilter(query.filters, lookup.selectors);
  const conditions = query.conditions.map((condition) => {
    const selector = lookup.selectors.get(condition.id);
    const expected = pathKey([condition.value]);
    return (row: PivotRow) => pathKey([rowGroupValue(row, condition, selector)]) === expected;
  });
  return rows.filter((row) => passes(row) && conditions.every((test) => test(row)));
}
