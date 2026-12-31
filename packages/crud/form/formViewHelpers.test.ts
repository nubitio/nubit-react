import { describe, expect, it, vi } from 'vitest';
import type { Field } from '../field/Field';
import type { ValidationRule } from '../field/ValidationRule';
import { isEmptyValue, validateField, type Translator } from './formViewHelpers';

/** Answers the key, so a test reads which message was chosen. */
const t: Translator = (key, options) =>
  options?.label === undefined ? key : `${key}:${String(options.label)}`;

const field = (validators: ValidationRule[], extra: Partial<Field> = {}): Field =>
  ({ name: 'value', label: 'Value', validators, ...extra }) as Field;

const check = (rule: ValidationRule, value: unknown, data: Record<string, unknown> = {}) =>
  validateField(field([rule]), value, data, t);

describe('isEmptyValue', () => {
  it('takes null, undefined, empty text and an empty list as empty', () => {
    for (const value of [null, undefined, '', []]) expect(isEmptyValue(value)).toBe(true);
  });

  // Zero and false are answers a person gave.
  it('takes zero, false and blank text as values', () => {
    for (const value of [0, false, ' ', [0], {}]) expect(isEmptyValue(value)).toBe(false);
  });
});

describe('validateField', () => {
  it('has nothing to say about a field without rules', () => {
    expect(validateField(field([]), '', {}, t)).toBeNull();
    expect(validateField({ name: 'value', label: 'Value' } as Field, 'x', {}, t)).toBeNull();
  });

  it('asks for a required field by its label, and accepts zero as an answer', () => {
    const required = field([], { required: true });

    expect(validateField(required, '', {}, t)).toBe('form.fieldRequired:Value');
    expect(validateField(required, [], {}, t)).toBe('form.fieldRequired:Value');
    expect(validateField(required, 0, {}, t)).toBeNull();
  });

  it('prefers the message a rule brings over the default one', () => {
    expect(check({ type: 'required', options: {} }, null)).toBe('form.fieldRequired:Value');
    expect(check({ type: 'required', options: { message: 'Falta el RUC' } }, null)).toBe(
      'Falta el RUC',
    );
    expect(check({ type: 'email', options: { message: 'Correo inválido' } }, 'nope')).toBe(
      'Correo inválido',
    );
  });

  it('checks an e-mail only when one was written', () => {
    const rule: ValidationRule = { type: 'email', options: {} };

    expect(check(rule, 'ana@example.com')).toBeNull();
    expect(check(rule, '')).toBeNull();
    expect(check(rule, null)).toBeNull();
    expect(check(rule, 'ana@example')).toBe('form.invalidEmail');
    expect(check(rule, 'ana example@x.com')).toBe('form.invalidEmail');
  });

  it('checks that a value is a number, written as text or not', () => {
    const rule: ValidationRule = { type: 'numeric', options: {} };

    expect(check(rule, '12.5')).toBeNull();
    expect(check(rule, 7)).toBeNull();
    expect(check(rule, '')).toBeNull();
    expect(check(rule, null)).toBeNull();
    expect(check(rule, '12,5')).toBe('form.invalidNumeric');
  });

  it('checks text against a pattern', () => {
    const rule: ValidationRule = { type: 'pattern', options: { pattern: '^\\d{11}$' } };

    expect(check(rule, '20123456789')).toBeNull();
    expect(check(rule, '2012345678')).toBe('form.invalidPattern');
    expect(check(rule, 20123456789)).toBeNull();
  });

  it('checks the length of text at both ends', () => {
    const rule: ValidationRule = { type: 'stringLength', options: { min: 2, max: 4 } };

    expect(check(rule, 'ab')).toBeNull();
    expect(check(rule, 'abcd')).toBeNull();
    expect(check(rule, 'a')).toBe('form.stringTooShort');
    expect(check(rule, 'abcde')).toBe('form.stringTooLong');
    expect(check({ type: 'stringLength', options: {} }, '')).toBeNull();
  });

  it('checks a number against a range, and leaves an empty field to the required rule', () => {
    const rule: ValidationRule = { type: 'range', options: { min: 1, max: 10 } };

    expect(check(rule, 1)).toBeNull();
    expect(check(rule, '10')).toBeNull();
    expect(check(rule, 0)).toBe('form.outOfRange');
    expect(check(rule, 11)).toBe('form.outOfRange');
    expect(check(rule, '')).toBeNull();
    expect(check(rule, null)).toBeNull();
  });

  it.each([
    ['==', 5, 5, 6],
    ['!=', 5, 6, 5],
    ['>', 5, 6, 5],
    ['<', 5, 4, 5],
    ['>=', 5, 5, 4],
    ['<=', 5, 5, 6],
  ] as const)('compares with %s', (comparisonType, target, passes, fails) => {
    const rule: ValidationRule = {
      type: 'compare',
      options: { comparisonTarget: () => target, comparisonType },
    };

    expect(check(rule, passes)).toBeNull();
    expect(check(rule, fails)).toBe('validation.defaultError');
  });

  it('compares for equality when no comparison is named', () => {
    const rule: ValidationRule = { type: 'compare', options: { comparisonTarget: () => 'abc' } };

    expect(check(rule, 'abc')).toBeNull();
    expect(check(rule, 'abd')).toBe('validation.defaultError');
  });

  it('hands a custom rule the value and the whole form', () => {
    const validationCallback = vi.fn(
      ({ value, data }: { value: unknown; data: Record<string, unknown> }) =>
        Number(value) <= Number(data.stock),
    );
    const rule: ValidationRule = { type: 'custom', options: { validationCallback } };

    expect(check(rule, 3, { stock: 5 })).toBeNull();
    expect(check(rule, 8, { stock: 5 })).toBe('validation.defaultError');
    expect(validationCallback).toHaveBeenLastCalledWith({ value: 8, data: { stock: 5 } });
  });

  it('stops at the first rule that fails', () => {
    const later = vi.fn(() => true);
    const result = validateField(
      field([
        { type: 'stringLength', options: { min: 3 } },
        { type: 'custom', options: { validationCallback: later } },
      ]),
      'ab',
      {},
      t,
    );

    expect(result).toBe('form.stringTooShort');
    expect(later).not.toHaveBeenCalled();
  });
});
