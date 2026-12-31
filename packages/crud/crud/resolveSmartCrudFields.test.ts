import { describe, expect, it } from 'vitest';
import type { Field } from '../field/Field';
import { SmartCrudFieldContractError } from './fieldValidation';
import { mergeOverrides, resolveSmartCrudFields } from './resolveSmartCrudFields';

const field = (name: string, extra: Partial<Field> = {}): Field =>
  ({ name, label: name, ...extra }) as Field;

const baseline = [field('code'), field('name'), field('secret')];

const names = (fields: Field[]) => fields.map((item) => item.name);

describe('resolveSmartCrudFields — no contract', () => {
  it('hands back copies of what the API described', () => {
    const resolved = resolveSmartCrudFields({ baselineFields: baseline });

    expect(resolved).toEqual(baseline);
    expect(resolved[0]).not.toBe(baseline[0]);
    expect(resolveSmartCrudFields({})).toEqual([]);
  });

  it('lays the old-style overrides over the fields they name', () => {
    const resolved = resolveSmartCrudFields({
      baselineFields: baseline,
      legacyOverrides: [
        { key: 'name', label: 'Razón social', required: true },
        { key: 'nobody', label: 'ignored' },
      ],
    });

    expect(names(resolved)).toEqual(['code', 'name', 'secret']);
    expect(resolved[1]).toMatchObject({ name: 'name', label: 'Razón social', required: true });
    expect(resolved[1]).not.toHaveProperty('key');
    expect(baseline[1]?.label).toBe('name');
  });
});

describe('mergeOverrides', () => {
  it('copies a field no override names', () => {
    const merged = mergeOverrides(baseline, [{ key: 'code', label: 'Código' }]);

    expect(merged[0]?.label).toBe('Código');
    expect(merged[1]).toEqual(baseline[1]);
    expect(merged[1]).not.toBe(baseline[1]);
  });
});

describe('resolveSmartCrudFields — manual contract', () => {
  it('uses the fields of the contract and nothing of what the API described', () => {
    const resolved = resolveSmartCrudFields({
      baselineFields: baseline,
      contract: {
        source: 'manual',
        strategy: 'replace',
        fields: [field('total'), field('customer')],
      } as never,
    });

    expect(names(resolved)).toEqual(['total', 'customer']);
  });
});

describe('resolveSmartCrudFields — hydra contract', () => {
  const hydra = (directives: unknown[]) =>
    ({ source: 'hydra', strategy: 'augment', directives }) as never;

  it('patches, removes and adds around what the API described', () => {
    const resolved = resolveSmartCrudFields({
      baselineFields: baseline,
      contract: hydra([
        { kind: 'override', key: 'name', patch: { label: 'Nombre' } },
        { kind: 'remove', key: 'secret' },
        { kind: 'prepend', field: field('first') },
        { kind: 'append', field: field('last') },
      ]),
    });

    expect(names(resolved)).toEqual(['first', 'code', 'name', 'last']);
    expect(resolved[2]?.label).toBe('Nombre');
    // The described fields are copied, never changed in place.
    expect(baseline[1]?.label).toBe('name');
    expect(resolved[1]).not.toBe(baseline[0]);
  });

  it('refuses a field added under a name the API already described', () => {
    expect(() =>
      resolveSmartCrudFields({
        baselineFields: baseline,
        contract: hydra([{ kind: 'append', field: field('code') }]),
      }),
    ).toThrow(SmartCrudFieldContractError);
  });

  it('refuses a contract that is not one before resolving anything', () => {
    expect(() =>
      resolveSmartCrudFields({
        baselineFields: baseline,
        contract: {
          source: 'hydra',
          strategy: 'augment',
          directives: [{ kind: 'paint' }],
        } as never,
      }),
    ).toThrow(SmartCrudFieldContractError);
  });
});
