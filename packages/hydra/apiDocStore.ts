import type { ApiDoc } from './types';

/**
 * The last API documentation this browser loaded, kept between page loads.
 *
 * Every grid that reads its fields from the documentation shows a skeleton until it arrives, and a page load
 * starts with an empty query cache: without a stored copy each reload waits for the whole document again. The
 * copy is shown at once and replaced by a fresh fetch in the background (stale-while-revalidate), so a deploy
 * that changes a resource is picked up on the same page load.
 *
 * Storage is per origin, so one tenant's host never reads another's; the language is part of the key because
 * labels are. Any storage failure (disabled, full, corrupt entry) only means waiting for the network.
 */
const KEY_PREFIX = 'nubit:api-doc:v1:';

function storage(): Storage | undefined {
  try {
    return typeof window !== 'undefined' ? window.localStorage : undefined;
  } catch {
    return undefined;
  }
}

function isApiDoc(value: unknown): value is ApiDoc {
  if (!value || typeof value !== 'object') return false;
  const { format, doc } = value as { format?: unknown; doc?: unknown };
  return (format === 'hydra' || format === 'openapi') && !!doc && typeof doc === 'object';
}

export function readStoredApiDoc(locale: string): ApiDoc | undefined {
  const store = storage();
  if (!store) return undefined;
  try {
    const raw = store.getItem(KEY_PREFIX + locale);
    if (!raw) return undefined;
    const parsed: unknown = JSON.parse(raw);
    return isApiDoc(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

export function storeApiDoc(locale: string, apiDoc: ApiDoc): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(KEY_PREFIX + locale, JSON.stringify(apiDoc));
  } catch {
    // Full or disabled: the next load fetches it, as before.
  }
}
