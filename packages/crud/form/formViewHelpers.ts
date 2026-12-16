import { useEffect, useState } from 'react';
import type { CoreTranslationKeys, DataRecord } from '@nubitio/core';
import { Field } from '../field/Field';
import type { FormDataRecord } from './FormDataSnapshot';

export function isEmptyValue(value: unknown): boolean {
  return (
    value === null ||
    value === undefined ||
    value === '' ||
    (Array.isArray(value) && value.length === 0)
  );
}

export function useViewportWidth(): number | undefined {
  const [width, setWidth] = useState<number | undefined>(() =>
    typeof window !== 'undefined' ? window.innerWidth : undefined,
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return width;
}

export type Translator = (key: keyof CoreTranslationKeys, options?: DataRecord) => string;

export function validateField(
  field: Field,
  value: unknown,
  formData: FormDataRecord,
  t: Translator,
): string | null {
  if (field.required && isEmptyValue(value)) return t('form.fieldRequired', { label: field.label });

  for (const rule of field.validators ?? []) {
    if (rule.type === 'required' && isEmptyValue(value))
      return rule.options.message ?? t('form.fieldRequired', { label: field.label });
    if (
      rule.type === 'email' &&
      typeof value === 'string' &&
      value !== '' &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
    ) {
      return rule.options.message ?? t('form.invalidEmail');
    }
    if (rule.type === 'numeric' && value !== '' && value != null && Number.isNaN(Number(value))) {
      return rule.options.message ?? t('form.invalidNumeric');
    }
    if (
      rule.type === 'pattern' &&
      typeof value === 'string' &&
      !new RegExp(rule.options.pattern).test(value)
    ) {
      return rule.options.message ?? t('form.invalidPattern');
    }
    if (rule.type === 'stringLength' && typeof value === 'string') {
      if (rule.options.min !== undefined && value.length < rule.options.min)
        return rule.options.message ?? t('form.stringTooShort');
      if (rule.options.max !== undefined && value.length > rule.options.max)
        return rule.options.message ?? t('form.stringTooLong');
    }
    if (rule.type === 'range' && value !== '' && value != null) {
      const numericValue = Number(value);
      if (rule.options.min !== undefined && numericValue < rule.options.min)
        return rule.options.message ?? t('form.outOfRange');
      if (rule.options.max !== undefined && numericValue > rule.options.max)
        return rule.options.message ?? t('form.outOfRange');
    }
    if (rule.type === 'compare') {
      const target = rule.options.comparisonTarget();
      const comparison = rule.options.comparisonType ?? '==';
      const valid =
        comparison === '=='
          ? value === target
          : comparison === '!='
            ? value !== target
            : comparison === '>'
              ? Number(value) > Number(target)
              : comparison === '<'
                ? Number(value) < Number(target)
                : comparison === '>='
                  ? Number(value) >= Number(target)
                  : Number(value) <= Number(target);
      if (!valid) return rule.options.message ?? t('validation.defaultError');
    }
    if (rule.type === 'custom' && !rule.options.validationCallback({ value, data: formData })) {
      return rule.options.message ?? t('validation.defaultError');
    }
  }

  return null;
}
