import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { DataRecord } from '@nubitio/core';
import type { ResourceLoadResult, ResourceStore } from '../data/ResourceStore';
import type { Field } from '../field/Field';
import { useGridDataLoader } from './useGridDataLoader';
import { textField } from '../field/FieldBuilders';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const result = (id: number): ResourceLoadResult<DataRecord> => ({
  data: [{ id }],
  totalCount: 1,
  summary: null,
  gridSummary: null,
});

describe('useGridDataLoader', () => {
  it('sends multi-field quick search alongside column filters and pagination', async () => {
    const load = vi.fn().mockResolvedValue(result(1));
    const source = { load } as ResourceStore;
    const search = { searchExpr: ['name', 'code'], searchValue: 'acme' };
    const fields = [textField().name('status').build()];
    const filters = { status: 'active' };
    const filterOperators = { status: '=' };
    const sort: Array<{ selector: string; desc: boolean }> = [];
    const onContentReady = () => {};

    renderHook(() =>
      useGridDataLoader({
        source,
        fields,
        filters,
        filterOperators,
        sort,
        page: 1,
        pageSize: 20,
        paging: true,
        manualLoad: false,
        search,
        onContentReady,
      }),
    );

    await waitFor(() =>
      expect(load).toHaveBeenCalledWith({
        filter: [['status', '=', 'active']],
        sort: [],
        skip: 20,
        take: 20,
        searchExpr: ['name', 'code'],
        searchValue: 'acme',
      }),
    );
  });

  it('keeps the newest response when an older request finishes last', async () => {
    const first = deferred<ResourceLoadResult>();
    const second = deferred<ResourceLoadResult>();
    const load = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const source = { load } as ResourceStore;
    const fields: Field[] = [];
    const filters = {};
    const filterOperators = {};
    const sort: Array<{ selector: string; desc: boolean }> = [];
    const onContentReady = vi.fn();

    const { result: hook, rerender } = renderHook(
      ({ page }) =>
        useGridDataLoader({
          source,
          fields,
          filters,
          filterOperators,
          sort,
          page,
          pageSize: 20,
          paging: true,
          manualLoad: false,
          onContentReady,
        }),
      { initialProps: { page: 0 } },
    );

    await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    rerender({ page: 1 });
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));

    await act(async () => second.resolve(result(2)));
    await waitFor(() => expect(hook.current.rows).toEqual([{ id: 2 }]));
    await act(async () => first.resolve(result(1)));

    expect(hook.current.rows).toEqual([{ id: 2 }]);
    expect(onContentReady).toHaveBeenCalledTimes(1);
  });

  it('uses supplied rows without crossing the ResourceStore seam', async () => {
    const load = vi.fn();
    const source = { load } as ResourceStore;
    const data = [{ id: 7 }];
    const fields: Field[] = [];
    const filters = {};
    const filterOperators = {};
    const sort: Array<{ selector: string; desc: boolean }> = [];
    const onContentReady = () => {};
    const suppliedGridSummary = { amount: 10 };

    const { result: hook } = renderHook(() =>
      useGridDataLoader({
        source,
        fields,
        filters,
        filterOperators,
        sort,
        page: 0,
        pageSize: 20,
        paging: true,
        manualLoad: false,
        data,
        suppliedGridSummary,
        onContentReady,
      }),
    );

    await waitFor(() => expect(hook.current.rows).toEqual(data));
    expect(hook.current.gridSummary).toEqual({ amount: 10 });
    expect(load).not.toHaveBeenCalled();
  });

  it('appends hierarchy root terms to the active server filters', async () => {
    const load = vi.fn().mockResolvedValue(result(1));
    const source = { load } as ResourceStore;
    const fields: Field[] = [];

    renderHook(() =>
      useGridDataLoader({
        source,
        fields,
        filters: {},
        filterOperators: {},
        sort: [],
        page: 0,
        pageSize: 20,
        paging: true,
        manualLoad: false,
        extraFilter: [['parentId', '=', null]],
        onContentReady: () => {},
      }),
    );

    await waitFor(() => expect(load).toHaveBeenCalledOnce());
    expect(load.mock.calls[0]?.[0].filter).toEqual([['parentId', '=', null]]);
  });

  it('does not ask the server again when a re-render brings equal fields and filters', async () => {
    const load = vi.fn().mockResolvedValue(result(1));
    const source = { load } as ResourceStore;
    const onContentReady = () => {};

    const { result: hook, rerender } = renderHook(
      ({ page }) =>
        useGridDataLoader({
          source,
          // New objects on every render, with the same content, as an inline page definition gives.
          fields: [textField().name('status').build()],
          filters: { status: 'active' },
          filterOperators: { status: '=' },
          sort: [{ selector: 'createdAt', desc: true }],
          page,
          pageSize: 20,
          paging: true,
          manualLoad: false,
          onContentReady,
        }),
      { initialProps: { page: 0 } },
    );

    await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    rerender({ page: 0 });
    rerender({ page: 0 });
    await waitFor(() => expect(hook.current.isLoading).toBe(false));
    expect(load).toHaveBeenCalledTimes(1);

    rerender({ page: 1 });
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
    expect(load).toHaveBeenLastCalledWith(expect.objectContaining({ skip: 20, take: 20 }));

    await act(async () => {
      await hook.current.loadRows();
    });
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('asks again for the same page when the data source changes', async () => {
    const first = { load: vi.fn().mockResolvedValue(result(1)) } as ResourceStore;
    const second = { load: vi.fn().mockResolvedValue(result(2)) } as ResourceStore;
    const fields: Field[] = [];
    const filters = {};
    const filterOperators = {};
    const sort: Array<{ selector: string; desc: boolean }> = [];
    const onContentReady = () => {};

    const { result: hook, rerender } = renderHook(
      ({ source }) =>
        useGridDataLoader({
          source,
          fields,
          filters,
          filterOperators,
          sort,
          page: 0,
          pageSize: 20,
          paging: true,
          manualLoad: false,
          onContentReady,
        }),
      { initialProps: { source: first } },
    );

    await waitFor(() => expect(first.load).toHaveBeenCalledTimes(1));
    rerender({ source: second });
    await waitFor(() => expect(hook.current.rows).toEqual([{ id: 2 }]));
    expect(second.load).toHaveBeenCalledTimes(1);
  });
});
