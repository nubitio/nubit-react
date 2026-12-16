import React from 'react';
import type { Field } from '../../Field';
import type { FieldTypeModule, FilterCellProps } from '../FieldTypeModule';
import { FilterValueDropdown, filterControlId } from '../filterHelpers';

/**
 * Filter for a yes/no column (switch, checkbox). A field with its own `data` keeps its labels; any other one
 * offers Yes and No. The query carries a real boolean: a string "true" never matches a boolean column.
 */
export const BooleanFilterCellRender = (cell: FilterCellProps) => {
  const { field, value, t, onSelectChange } = cell;
  const options = field.data?.length
    ? field.data.map((item) => ({
        value: String(item['value'] ?? ''),
        label: String(item['text'] ?? item['value'] ?? ''),
      }))
    : [
        { value: 'true', label: t('common.yes') },
        { value: 'false', label: t('common.no') },
      ];

  return (
    <FilterValueDropdown
      id={filterControlId(cell)}
      ariaLabel={t('grid.filterColumn', { column: field.label })}
      value={value}
      className="nb-datagrid__filter-select"
      placeholder={t('grid.allFilter')}
      options={options}
      onChange={onSelectChange}
    />
  );
};

export const buildBooleanFilterTerms: FieldTypeModule['buildFilterTerms'] = (
  field: Field,
  operator: string,
  value: string,
) => {
  const parsed = value === 'true' ? true : value === 'false' ? false : value;
  return [[field.name, operator, parsed]];
};
