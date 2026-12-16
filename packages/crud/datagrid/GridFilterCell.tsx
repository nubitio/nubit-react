import type { DataRecord } from '@nubitio/core';
import type { Field } from '../field/Field';
import { FilterCell, joinBetweenValue } from './FilterRow';
import type { GridQueryState } from './useGridQueryState';

export type GridFilterCellQuery = Pick<
  GridQueryState,
  | 'operatorFor'
  | 'filterInputs'
  | 'applyFilterInputDebounced'
  | 'applyFilterInputsImmediate'
  | 'applyFilterOperator'
  | 'clearFilter'
>;

interface GridFilterCellProps {
  field: Field;
  /** Keeps element ids unique when the same field has an editor in the header row and the sheet. */
  idScope?: string;
  query: GridFilterCellQuery;
  remoteOptions: DataRecord[] | undefined;
}

/** One field's filter editor, wired to the grid's query state. */
export function GridFilterCell({ field, idScope, query, remoteOptions }: GridFilterCellProps) {
  const {
    operatorFor,
    filterInputs,
    applyFilterInputDebounced,
    applyFilterInputsImmediate,
    applyFilterOperator,
    clearFilter,
  } = query;
  return (
    <FilterCell
      field={field}
      idScope={idScope}
      operator={operatorFor(field)}
      remoteOptions={remoteOptions ?? []}
      value={filterInputs[field.name] ?? ''}
      onInputChange={(nextValue) => applyFilterInputDebounced(field, nextValue)}
      onBetweenInputChange={(start, end) => {
        const nextValue = joinBetweenValue(start, end);
        const nextInputs = { ...filterInputs, [field.name]: nextValue };
        if (nextValue === '') delete nextInputs[field.name];
        applyFilterInputsImmediate(nextInputs);
      }}
      onSelectChange={(nextValue) => {
        const nextInputs = { ...filterInputs, [field.name]: nextValue };
        if (nextValue === '') delete nextInputs[field.name];
        applyFilterInputsImmediate(nextInputs);
      }}
      onOperatorChange={(nextOperator) => applyFilterOperator(field, nextOperator)}
      onClear={() => clearFilter(field)}
    />
  );
}
