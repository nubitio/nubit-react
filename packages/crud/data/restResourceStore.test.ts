import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRestResourceStore } from './restResourceStore';

function stubFetch(
  handler: (url: string) => { status?: number; body?: unknown; headers?: Record<string, string> },
) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    calls.push(url);
    const { status = 200, body = [], headers = {} } = handler(url);
    return {
      ok: status >= 200 && status < 300,
      status,
      headers: new Headers(headers),
      json: async () => body,
    };
  });
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe('createRestResourceStore', () => {
  it('passes cancellation to fetch without serializing the signal into the URL', async () => {
    const controller = new AbortController();
    const fetch = vi
      .fn()
      .mockResolvedValue({ ok: true, headers: new Headers(), json: async () => [] });
    vi.stubGlobal('fetch', fetch);
    const store = createRestResourceStore()({ url: '/api/things', idField: 'id' });
    await store.load({ signal: controller.signal, searchValue: 'foo' });
    expect(fetch).toHaveBeenCalledWith('/api/things?q=foo', { signal: controller.signal });
  });
  it('translates take/skip/sort/search into the default dialect params', async () => {
    const calls = stubFetch(() => ({ body: [] }));
    const store = createRestResourceStore()({ url: '/api/things', idField: 'id' });

    await store.load({
      take: 20,
      skip: 40,
      sort: [{ selector: 'name', desc: true }],
      searchValue: 'foo',
    });

    const url = new URL(calls[0]!, 'http://test');
    expect(url.searchParams.get('page')).toBe('3');
    expect(url.searchParams.get('pageSize')).toBe('20');
    expect(url.searchParams.get('sort')).toBe('-name');
    expect(url.searchParams.get('q')).toBe('foo');
  });

  it('serializes TreeList root/child filters when the REST dialect configures it', async () => {
    const calls = stubFetch(() => ({ body: { items: [], total: 0 } }));
    const store = createRestResourceStore({
      serializeFilter: (filter) => ({
        filter: JSON.stringify(filter),
      }),
    })({ url: '/api/accounts', idField: 'id' });

    await store.load({
      filter: [['parentId', '=', null]],
      sort: [{ selector: 'code', desc: false }],
      skip: 0,
      take: 500,
    });
    await store.load({
      filter: [['parentId', '=', 42]],
      sort: [{ selector: 'code', desc: false }],
      skip: 500,
      take: 500,
    });

    const root = new URL(calls[0]!, 'http://test');
    expect(JSON.parse(root.searchParams.get('filter')!)).toEqual([['parentId', '=', null]]);
    expect(root.searchParams.get('page')).toBe('1');
    expect(root.searchParams.get('pageSize')).toBe('500');

    const children = new URL(calls[1]!, 'http://test');
    expect(JSON.parse(children.searchParams.get('filter')!)).toEqual([['parentId', '=', 42]]);
    expect(children.searchParams.get('page')).toBe('2');
    expect(children.searchParams.get('sort')).toBe('code');
  });

  it('reads totals from arrays, X-Total-Count and enveloped bodies', async () => {
    const factory = createRestResourceStore();

    stubFetch(() => ({ body: [{ id: 1 }, { id: 2 }] }));
    expect((await factory({ url: '/a', idField: 'id' }).load({})).totalCount).toBe(2);

    stubFetch(() => ({ body: [{ id: 1 }], headers: { 'x-total-count': '57' } }));
    expect((await factory({ url: '/a', idField: 'id' }).load({})).totalCount).toBe(57);

    stubFetch(() => ({ body: { items: [{ id: 1 }], total: 9 } }));
    const enveloped = await factory({ url: '/a', idField: 'id' }).load({});
    expect(enveloped.totalCount).toBe(9);
    expect(enveloped.data).toEqual([{ id: 1 }]);
  });

  it('renames and disables params through the dialect', async () => {
    const calls = stubFetch(() => ({ body: [] }));
    const store = createRestResourceStore({
      pageParam: '_page',
      pageSizeParam: '_limit',
      sortParam: null,
      searchParam: null,
    })({ url: '/api/things', idField: 'id' });

    await store.load({ take: 10, skip: 0, sort: [{ selector: 'name' }], searchValue: 'x' });

    const url = new URL(calls[0]!, 'http://test');
    expect(url.searchParams.get('_page')).toBe('1');
    expect(url.searchParams.get('_limit')).toBe('10');
    expect(url.searchParams.get('sort')).toBeNull();
    expect(url.searchParams.get('q')).toBeNull();
  });

  it('resolves byKey against {url}/{key} and returns null on 404', async () => {
    stubFetch((url) => (url.endsWith('/things/7') ? { body: { id: 7 } } : { status: 404 }));
    const store = createRestResourceStore()({ url: '/things', idField: 'id' });

    expect(await store.byKey?.(7)).toEqual({ id: 7 });
    expect(await store.byKey?.(99)).toBeNull();
  });

  it('honors the byKeyUrl template', async () => {
    const calls = stubFetch(() => ({ body: { id: 5 } }));
    const store = createRestResourceStore()({
      url: '/things',
      byKeyUrl: '/things/detail/{id}',
      idField: 'id',
    });

    await store.byKey?.(5);

    expect(calls[0]).toBe('/things/detail/5');
  });
});
