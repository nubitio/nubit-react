import { describe, expect, it } from 'vitest';
import { FieldType } from '../field/FieldType';
import { yesNoFilterLabel } from './yesNoFilterLabel';

const t = (key: 'common.yes' | 'common.no') => ({ 'common.yes': 'Sí', 'common.no': 'No' })[key];

describe('yesNoFilterLabel', () => {
  it('says Sí or No for a switch or checkbox column', () => {
    expect(yesNoFilterLabel({ type: FieldType.SWITCH }, 'true', t)).toBe('Sí');
    expect(yesNoFilterLabel({ type: FieldType.CHECKBOX }, 'false', t)).toBe('No');
  });

  it('leaves other columns and values alone', () => {
    expect(yesNoFilterLabel({ type: FieldType.TEXT }, 'true', t)).toBeUndefined();
    expect(yesNoFilterLabel({ type: FieldType.SWITCH }, 'maybe', t)).toBeUndefined();
  });
});
