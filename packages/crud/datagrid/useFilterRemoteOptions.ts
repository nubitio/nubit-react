import { useEffect, useRef, useState } from 'react';
import { useCoreHttpClient } from '@nubitio/core';
import type { DataRecord } from '@nubitio/core';
import { useResourceStoreFactory } from '../data/ResourceStore';
import type { Field } from '../field/Field';
import { FieldType } from '../field/FieldType';

interface FilterRemoteOptionsInput {
  fields: Field[];
  visibleFields: Field[];
  filterToolbarFields?: string[];
}

/**
 * Options of the entity fields the grid shows or filters by, keyed by field name. Each field's
 * list is loaded once; cells, filter editors and inline editors all read from it.
 */
export function useFilterRemoteOptions({
  fields,
  visibleFields,
  filterToolbarFields,
}: FilterRemoteOptionsInput): Record<string, DataRecord[]> {
  const httpClient = useCoreHttpClient();
  const resourceStoreFactory = useResourceStoreFactory();
  const [filterRemoteOptions, setFilterRemoteOptions] = useState<Record<string, DataRecord[]>>({});
  const loadedFilterOptionsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    fields
      .filter((field) => visibleFields.includes(field) || filterToolbarFields?.includes(field.name))
      .filter(
        (f) => f.type === FieldType.ENTITY && f.url && !loadedFilterOptionsRef.current.has(f.name),
      )
      .forEach((f) => {
        loadedFilterOptionsRef.current.add(f.name);
        resourceStoreFactory({ url: f.url!, idField: f.valueField, httpClient, iriMode: true })
          .load({ take: 500 })
          .then((result) => setFilterRemoteOptions((prev) => ({ ...prev, [f.name]: result.data })))
          .catch(() => {});
      });
  }, [httpClient, resourceStoreFactory, visibleFields, fields, filterToolbarFields]);

  return filterRemoteOptions;
}
