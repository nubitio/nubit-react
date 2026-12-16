import React from 'react';
import type { FieldTypeModule } from '../FieldTypeModule';
import { EQUALITY_OPERATORS, getPrimitiveDisplay, KEEP } from '../shared';
import { BooleanFilterCellRender, buildBooleanFilterTerms } from './booleanFilter';

export const checkboxTypeModule: FieldTypeModule = {
  controlKind: 'checkbox',
  formWidth: () => 'compact',
  defaultFilterOperator: '=',
  filterOperators: EQUALITY_OPERATORS,
  buildFilterTerms: buildBooleanFilterTerms,
  // Booleans render through the primitive display (Yes/No labels).
  cellText: (_field, value, ctx) => getPrimitiveDisplay(value, ctx.yesLabel, ctx.noLabel),
  serializeFormValue: () => KEEP,
  serializeDetailValue: () => KEEP,
  rendersOwnLabel: true,
  ControlRender: ({ field, value, disabled, readOnly, setFieldValue }) => (
    <label className="nb-form__checkbox">
      <input
        type="checkbox"
        checked={Boolean(value)}
        disabled={disabled || readOnly}
        onChange={(event) => setFieldValue(field.name, event.target.checked)}
      />
      <span>{field.label}</span>
    </label>
  ),
  FilterCellRender: BooleanFilterCellRender,
};
