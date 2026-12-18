import type { Field } from '../field/Field';
import { FieldType } from '../field/FieldType';

/**
 * A yes/no column filters on the text "true" or "false"; the active-filter chip says "Sí" or
 * "No" instead of "Activo: true". Any other column, or another value, is not its business.
 */
export function yesNoFilterLabel(
  field: Pick<Field, 'type'>,
  value: string,
  t: (key: 'common.yes' | 'common.no') => string,
): string | undefined {
  if (field.type !== FieldType.SWITCH && field.type !== FieldType.CHECKBOX) return undefined;
  if (value === 'true') return t('common.yes');
  if (value === 'false') return t('common.no');
  return undefined;
}
