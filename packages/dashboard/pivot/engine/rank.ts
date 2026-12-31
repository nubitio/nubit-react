import type { PivotFilterBySummary, PivotValue } from '../types';
import { storedMeasures, type ResolvedField } from '../state';
import { buildCube } from './cube';
import type { GroupRecord } from './local';

/**
 * The headers of `field` that pass a filter by a value. `records` are its groups alone, with the
 * aggregates `measure` needs.
 */
export function rankedValues(
  records: GroupRecord[],
  resolved: ResolvedField[],
  field: ResolvedField,
  measure: ResolvedField,
  rule: PivotFilterBySummary,
): PivotValue[] {
  const cube = buildCube({
    records,
    // Ties keep the order of the headers, so the same data always gives the same ten.
    rowFields: [{ ...field, sortBySummary: null, sortOrder: 'asc' }],
    columnFields: [],
    measures: [measure],
    stored: storedMeasures(resolved, [measure]),
    emptyText: '',
  });
  // A header without the value (a margin without a known cost) is neither high nor low.
  const headers = cube.rowRoot.children.flatMap((node) => {
    const amount = cube.baseValue(node, cube.columnRoot, 0);
    return amount === null ? [] : [{ value: node.value, amount }];
  });
  if (rule.type === 'range') {
    const { from = -Infinity, to = Infinity } = rule;
    return headers.filter(({ amount }) => amount >= from && amount <= to).map(({ value }) => value);
  }
  const direction = rule.type === 'top' ? -1 : 1;
  return headers
    .sort((a, b) => (a.amount - b.amount) * direction)
    .slice(0, rule.count)
    .map(({ value }) => value);
}
