import type { ReactNode } from 'react';
import { getCoreTimezone, type CoreHttpClient, type DataRecord } from '@nubitio/core';
import { Field } from '../field/Field';
import { type ResourceStore, type ResourceStoreFactory } from '../data/ResourceStore';
import type { FormDataRecord } from './FormDataSnapshot';
import type { NormalizeFieldContext } from '../field/registry/FieldTypeModule';

/** Register labels and normalize relation keys, including synthesized Hydra IRIs. */
export function normalizeRelationOption(
  field: Field,
  rawValue: unknown,
  ctx: NormalizeFieldContext,
): unknown {
  let value = rawValue;
  if (typeof rawValue === 'object' && rawValue !== null && !Array.isArray(rawValue)) {
    const record = { ...(rawValue as FormDataRecord) };
    if (
      field.valueField === '_iri' &&
      typeof record['_iri'] !== 'string' &&
      typeof record['@id'] !== 'string'
    ) {
      const iri = ctx.adapter.synthesizeEntityKey(field, record);
      if (iri) record['_iri'] = iri;
    }
    ctx.prependEntityOption(field, record);
    value = record;
  }
  return ctx.adapter.normalizeEntityValue(value, field);
}

export function createRemoteSource(
  field: Field,
  httpClient: CoreHttpClient,
  resourceStoreFactory: ResourceStoreFactory,
  prependData?: FormDataRecord[],
): ResourceStore {
  const options = prependData?.length ? [{ prependData }, ...field.loadOptions] : field.loadOptions;
  return resourceStoreFactory({
    url: field.url ?? '',
    idField: field.valueField,
    byKeyUrl: field.byKeyUrl,
    defaultFilterRules: fieldFilters(field),
    options,
    iriMode: field.valueField === '_iri',
    httpClient,
  });
}

/**
 * What createRemoteSource would ask the server for, as text: two fields with the same key
 * load the same options. Null when part of it cannot be written as JSON.
 */
export function optionSourceKey(field: Field, prependData?: FormDataRecord[]): string | null {
  try {
    return JSON.stringify([
      field.url ?? '',
      field.valueField,
      field.byKeyUrl ?? null,
      fieldFilters(field) ?? null,
      field.loadOptions,
      prependData ?? null,
    ]);
  } catch {
    return null;
  }
}

export function fieldKeyValue(field: Field, item: DataRecord): unknown {
  if (field.valueField === '_iri') return item['_iri'] ?? item['@id'] ?? item['id'];
  return item[field.valueField] ?? item['value'] ?? item['id'] ?? item['@id'];
}

export function fieldTextValue(field: Field, item: DataRecord): string {
  const value = item[field.textField] ?? item['text'] ?? item['name'] ?? item['businessName'];
  return value == null ? '' : String(value);
}

/**
 * Rich display node for a dropdown option row. Unlike fieldTextValue (which
 * must stay a plain string since it also feeds the input's query/selected
 * text), this renders itemFormatter's ReactNode output when present.
 */
export function fieldOptionNode(field: Field, item: DataRecord): ReactNode {
  if (field.itemFormatter) return field.itemFormatter(item);
  return fieldTextValue(field, item);
}

export function fieldFilters(field: Field): unknown[][] | undefined {
  if (field.filters.length === 0) return undefined;
  return field.filters.map((filter) => [filter.field, filter.operator, filter.value]);
}

export function fieldSearchExpr(field: Field): string[] {
  if (field.searchExpr && field.searchExpr.length > 0) return field.searchExpr;
  return [field.textField].filter(Boolean);
}

export function inputValue(value: unknown): string | number | readonly string[] | undefined {
  if (value instanceof Date)
    return value.toLocaleDateString('en-CA', { timeZone: getCoreTimezone() });
  if (typeof value === 'string' || typeof value === 'number') return value;
  return value == null ? '' : String(value);
}
