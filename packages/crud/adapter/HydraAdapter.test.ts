import { describe, expect, it } from 'vitest';
import type { Field } from '../field/Field';
import { HydraAdapter } from './HydraAdapter';

describe('HydraAdapter.buildItemUrl', () => {
  it('uses an IRI id as the item URL', () => {
    expect(HydraAdapter.buildItemUrl('/api/products', '/api/products/5')).toBe('/api/products/5');
  });

  it('falls back to the collection URL for scalar ids', () => {
    expect(HydraAdapter.buildItemUrl('/api/cash-movements', 52)).toBe('/api/cash-movements/52');
  });

  it('normalizes trailing slashes when appending scalar ids', () => {
    expect(HydraAdapter.buildItemUrl('/api/cash-movements/', 52)).toBe('/api/cash-movements/52');
  });
});

const entityField = (extra: Partial<Field> = {}): Field =>
  ({ name: 'customer', url: '/api/customers', valueField: 'id', ...extra }) as Field;

describe('HydraAdapter.getRowId', () => {
  it('takes the identity field, then the IRI, then id', () => {
    expect(HydraAdapter.getRowId({ code: 'A-1', '@id': '/api/items/5', id: 5 }, 'code')).toBe(
      'A-1',
    );
    expect(HydraAdapter.getRowId({ '@id': '/api/items/5', id: 5 }, 'code')).toBe('/api/items/5');
    expect(HydraAdapter.getRowId({ _iri: '/api/items/6' }, 'code')).toBe('/api/items/6');
    expect(HydraAdapter.getRowId({ id: 7 }, 'code')).toBe('7');
    expect(HydraAdapter.getRowId({}, 'code')).toBe('');
  });

  // Zero is an identifier.
  it('keeps an identifier of zero', () => {
    expect(HydraAdapter.getRowId({ code: 0, id: 9 }, 'code')).toBe('0');
  });
});

describe('HydraAdapter.serializeEntityRef', () => {
  it('sends nothing for an empty choice', () => {
    for (const empty of [null, undefined, '', -999]) {
      expect(HydraAdapter.serializeEntityRef(entityField(), empty)).toBeUndefined();
    }
  });

  it('writes a scalar as an IRI under the field URL, and leaves an IRI as it is', () => {
    expect(HydraAdapter.serializeEntityRef(entityField(), 5)).toBe('/api/customers/5');
    expect(HydraAdapter.serializeEntityRef(entityField(), '/api/customers/5')).toBe(
      '/api/customers/5',
    );
  });

  it('reads the reference out of an embedded object', () => {
    const field = entityField({ valueField: 'code' });

    expect(HydraAdapter.serializeEntityRef(field, { '@id': '/api/customers/5', id: 5 })).toBe(
      '/api/customers/5',
    );
    expect(HydraAdapter.serializeEntityRef(field, { id: 5, code: 'ACME' })).toBe(
      '/api/customers/5',
    );
    expect(HydraAdapter.serializeEntityRef(field, { code: 'ACME' })).toBe('/api/customers/ACME');
  });
});

describe('HydraAdapter.normalizeEntityValue', () => {
  it('turns an IRI into the identifier the field works with', () => {
    expect(HydraAdapter.normalizeEntityValue('/api/customers/5', entityField())).toBe('5');
    expect(
      HydraAdapter.normalizeEntityValue('/api/customers/5', entityField({ valueField: '_iri' })),
    ).toBe('/api/customers/5');
  });

  it('reads an embedded object by its IRI or by the value field', () => {
    expect(
      HydraAdapter.normalizeEntityValue({ '@id': '/api/customers/5', name: 'Acme' }, entityField()),
    ).toBe('5');
    expect(
      HydraAdapter.normalizeEntityValue(
        { '@id': '/api/customers/5' },
        entityField({ valueField: '_iri' }),
      ),
    ).toBe('/api/customers/5');
    expect(
      HydraAdapter.normalizeEntityValue({ code: 'ACME' }, entityField({ valueField: 'code' })),
    ).toBe('ACME');
  });

  it('leaves alone what it cannot read', () => {
    const unknown = { name: 'Acme' };

    expect(HydraAdapter.normalizeEntityValue(unknown, entityField())).toBe(unknown);
    expect(HydraAdapter.normalizeEntityValue(5, entityField())).toBe(5);
    expect(HydraAdapter.normalizeEntityValue(null, entityField())).toBeNull();
  });
});

describe('HydraAdapter.getEntityOptionKey', () => {
  it('uses the IRI for a field that works with IRIs', () => {
    const field = entityField({ valueField: '_iri' });

    expect(HydraAdapter.getEntityOptionKey({ _iri: '/a/1', '@id': '/a/2', id: 3 }, field)).toBe(
      '/a/1',
    );
    expect(HydraAdapter.getEntityOptionKey({ '@id': '/a/2', id: 3 }, field)).toBe('/a/2');
    expect(HydraAdapter.getEntityOptionKey({ id: 3 }, field)).toBe(3);
  });

  it('uses the value field, then value, id and the IRI', () => {
    const field = entityField({ valueField: 'code' });

    expect(HydraAdapter.getEntityOptionKey({ code: 'A', value: 'B', id: 3 }, field)).toBe('A');
    expect(HydraAdapter.getEntityOptionKey({ value: 'B', id: 3 }, field)).toBe('B');
    expect(HydraAdapter.getEntityOptionKey({ id: 3, '@id': '/a/3' }, field)).toBe(3);
    expect(HydraAdapter.getEntityOptionKey({ '@id': '/a/3' }, field)).toBe('/a/3');
  });
});

describe('HydraAdapter.parseListResponse', () => {
  it('reads a Hydra collection and its total', () => {
    expect(
      HydraAdapter.parseListResponse({ 'hydra:member': [{ id: 1 }], 'hydra:totalItems': 40 }),
    ).toEqual({ items: [{ id: 1 }], total: 40 });
  });

  // API Platform drops the prefix when `hydra_prefix` is off.
  it('reads the same collection without the hydra prefix', () => {
    expect(HydraAdapter.parseListResponse({ member: [{ id: 1 }], totalItems: 40 })).toEqual({
      items: [{ id: 1 }],
      total: 40,
    });
  });

  it('counts the members when the collection does not say how many there are', () => {
    expect(HydraAdapter.parseListResponse({ 'hydra:member': [{ id: 1 }, { id: 2 }] }).total).toBe(
      2,
    );
  });

  it('reads a plain list, and anything else as an empty one', () => {
    expect(HydraAdapter.parseListResponse([{ id: 1 }, { id: 2 }])).toEqual({
      items: [{ id: 1 }, { id: 2 }],
      total: 2,
    });
    expect(HydraAdapter.parseListResponse({ detail: 'Not Found' })).toEqual({
      items: [],
      total: 0,
    });
    expect(HydraAdapter.parseListResponse(null)).toEqual({ items: [], total: 0 });
  });
});

describe('HydraAdapter.synthesizeEntityKey', () => {
  const synthesize = HydraAdapter.synthesizeEntityKey;

  it('has no key for a field that does not say where its entities live', () => {
    expect(synthesize(entityField({ url: undefined }), { id: 5 })).toBeUndefined();
  });

  it('builds the IRI from the id, the value field or a well-known key', () => {
    const field = entityField({ url: '/api/customers/', valueField: 'ruc' });

    expect(synthesize(field, { id: 5, ruc: '20123456789' })).toBe('/api/customers/5');
    expect(synthesize(field, { ruc: '20123456789' })).toBe('/api/customers/20123456789');
    expect(synthesize(field, { uuid: 'abc-1' })).toBe('/api/customers/abc-1');
    expect(synthesize(field, { name: 'Acme' })).toBeUndefined();
  });

  // The value of an IRI field is the IRI itself: appending it to the URL would double it.
  it('does not build a key out of the IRI of an IRI field', () => {
    const field = entityField({ valueField: '_iri' });

    expect(synthesize(field, { _iri: '/api/customers/5' })).toBeUndefined();
  });
});
