import type { ResourceConfig } from './ResourceConfig';
import type { ResourceConfigGroups } from './ResourceConfigGroups';
import { flattenResourceGroups } from './ResourceConfigGroups';
import type { DataRecord } from '@nubitio/core';

interface CachedResource {
  overrides: unknown;
  resource: ResourceConfig;
}

const stringResourceCache = new Map<string, CachedResource>();

/**
 * Whether two override objects are the same configuration. The cache key is the JSON of the
 * overrides, which drops functions and flattens React elements: two calls with different
 * handlers share a key. Data is compared by value; functions, elements and any other
 * non-plain object by reference, so a handler that closes over a newer render is never
 * answered with the resource of an older one.
 */
function sameOverrides(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;

  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((item, index) => sameOverrides(item, b[index]))
    );
  }

  const plain = (value: object) => Object.getPrototypeOf(value) === Object.prototype;
  if (!plain(a) || !plain(b) || '$$typeof' in a || '$$typeof' in b) return false;

  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);

  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => key in right && sameOverrides(left[key], right[key]))
  );
}

function cacheKey(apiUrl: string, overrides?: DataRecord): string | null {
  if (!overrides) return apiUrl;

  try {
    return `${apiUrl}::${JSON.stringify(overrides)}`;
  } catch {
    return null;
  }
}

/**
 * Derives the resource `id` from a URL string.
 * '/api/products'         → 'products'
 * '/api/voucher-series'   → 'voucher-series'
 * 'http://host/a/b/items' → 'items'
 */
function deriveId(apiUrl: string): string {
  const stripped = apiUrl.replace(/\/+$/, '');
  const last = stripped.split('/').pop() ?? stripped;
  return last.split('?')[0] ?? last;
}

/** Zero config — `id` and `title` derived from the URL. */
export function defineResource(apiUrl: string): ResourceConfig;

/**
 * URL + partial overrides (canonical form).
 * Pass `mercure: false` to disable the real-time Mercure subscription.
 */
export function defineResource<T extends DataRecord>(
  apiUrl: string,
  overrides: Partial<Omit<ResourceConfig<T>, 'apiUrl'>> & { id?: string },
): ResourceConfig<T>;

export function defineResource<T extends DataRecord = DataRecord>(
  apiUrl: string,
  overrides?: Partial<Omit<ResourceConfig<T>, 'apiUrl'>> & { id?: string },
): ResourceConfig<T> {
  const key = cacheKey(apiUrl, overrides as DataRecord | undefined);
  const cached = key === null ? undefined : stringResourceCache.get(key);
  if (cached && sameOverrides(cached.overrides, overrides)) {
    return cached.resource as ResourceConfig<T>;
  }

  const id = overrides?.id ?? deriveId(apiUrl);
  const resource = {
    id,
    title: '',
    ...overrides,
    apiUrl,
  } as ResourceConfig<T>;

  if (key !== null) {
    stringResourceCache.set(key, { overrides, resource: resource as ResourceConfig });
  }

  return resource;
}

/** Grouped config variant — same as defineResource but accepts nested display/access/form/grid. */
export function defineResourceGrouped<T extends DataRecord = DataRecord>(
  apiUrl: string,
  config: ResourceConfigGroups & Partial<Omit<ResourceConfig<T>, 'apiUrl'>> & { id?: string },
): ResourceConfig<T> {
  const { display, access, form, grid, routing, ...rest } = config;
  return defineResource(apiUrl, {
    ...flattenResourceGroups({ display, access, form, grid, routing }),
    ...rest,
  } as Partial<Omit<ResourceConfig<T>, 'apiUrl'>> & { id?: string });
}
