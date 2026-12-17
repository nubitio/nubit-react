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

  describe('appending pages (infinite scroll)', () => {
    const pageOf = (ids: number[], totalCount: number): ResourceLoadResult<DataRecord> => ({
      data: ids.map((id) => ({ id })),
      totalCount,
      summary: null,
      gridSummary: null,
    });
    const fields: Field[] = [];
    const filters = {};
    const filterOperators = {};
    const sort: Array<{ selector: string; desc: boolean }> = [];
    const onContentReady = () => {};
    const getRowKey = (row: DataRecord) => row.id;

    const renderAppending = (source: ResourceStore) =>
      renderHook(
        ({ page, append }) =>
          useGridDataLoader({
            source,
            fields,
            filters,
            filterOperators,
            sort,
            page,
            pageSize: 2,
            paging: true,
            manualLoad: false,
            append,
            getRowKey,
            onContentReady,
          }),
        { initialProps: { page: 0, append: true } },
      );

    it('adds the next page under the rows already loaded, without repeating a row', async () => {
      const load = vi
        .fn()
        .mockResolvedValueOnce(pageOf([1, 2], 5))
        // A row created meanwhile shifted the offsets: 2 comes back with the second page.
        .mockResolvedValueOnce(pageOf([2, 3], 5));
      const { result: hook, rerender } = renderAppending({ load } as ResourceStore);

      await waitFor(() => expect(hook.current.rows).toEqual([{ id: 1 }, { id: 2 }]));
      rerender({ page: 1, append: true });

      await waitFor(() => expect(hook.current.rows).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }]));
      expect(load).toHaveBeenLastCalledWith({ filter: [], sort: [], skip: 2, take: 2 });
      expect(hook.current.isLoading).toBe(false);
      expect(hook.current.isLoadingMore).toBe(false);
    });

    it('refreshes everything loaded so far in one request', async () => {
      const load = vi
        .fn()
        .mockResolvedValueOnce(pageOf([1, 2], 5))
        .mockResolvedValueOnce(pageOf([3, 4], 5))
        .mockResolvedValueOnce(pageOf([1, 2, 3, 9], 5));
      const { result: hook, rerender } = renderAppending({ load } as ResourceStore);

      await waitFor(() => expect(hook.current.rows).toHaveLength(2));
      rerender({ page: 1, append: true });
      await waitFor(() => expect(hook.current.rows).toHaveLength(4));

      await act(async () => {
        await hook.current.loadRows();
      });

      expect(load).toHaveBeenLastCalledWith({ filter: [], sort: [], skip: 0, take: 4 });
      expect(hook.current.rows).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }, { id: 9 }]);
    });

    it('keeps the loaded rows when the next page fails, and loads it on retry', async () => {
      const load = vi
        .fn()
        .mockResolvedValueOnce(pageOf([1, 2], 5))
        .mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValueOnce(pageOf([3, 4], 5));
      const { result: hook, rerender } = renderAppending({ load } as ResourceStore);

      await waitFor(() => expect(hook.current.rows).toHaveLength(2));
      rerender({ page: 1, append: true });

      await waitFor(() => expect(hook.current.loadMoreError).toBe(true));
      expect(hook.current.rows).toEqual([{ id: 1 }, { id: 2 }]);
      expect(hook.current.loadError).toBeNull();

      await act(async () => {
        await hook.current.loadRows();
      });

      expect(load).toHaveBeenLastCalledWith({ filter: [], sort: [], skip: 2, take: 2 });
      expect(hook.current.loadMoreError).toBe(false);
      expect(hook.current.rows).toHaveLength(4);
    });

    it('continues from what the server returned when a refresh is capped', async () => {
      const load = vi
        .fn()
        .mockResolvedValueOnce(pageOf([1, 2], 9))
        .mockResolvedValueOnce(pageOf([3, 4], 9))
        .mockResolvedValueOnce(pageOf([5, 6], 9))
        // Six rows asked for; the server's maximum is five.
        .mockResolvedValueOnce(pageOf([1, 2, 3, 4, 5], 9))
        .mockResolvedValueOnce(pageOf([5, 6], 9));
      const onPagesTrimmed = vi.fn();
      const source = { load } as ResourceStore;
      const { result: hook, rerender } = renderHook(
        ({ page }) =>
          useGridDataLoader({
            source,
            fields,
            filters,
            filterOperators,
            sort,
            page,
            pageSize: 2,
            paging: true,
            manualLoad: false,
            append: true,
            getRowKey,
            onPagesTrimmed,
            onContentReady,
          }),
        { initialProps: { page: 0 } },
      );

      await waitFor(() => expect(hook.current.rows).toHaveLength(2));
      rerender({ page: 1 });
      await waitFor(() => expect(hook.current.rows).toHaveLength(4));
      rerender({ page: 2 });
      await waitFor(() => expect(hook.current.rows).toHaveLength(6));

      await act(async () => {
        await hook.current.loadRows();
      });

      // Two whole pages are kept, and the grid is told to continue from the second.
      expect(hook.current.rows).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }]);
      expect(onPagesTrimmed).toHaveBeenCalledWith(1);
      rerender({ page: 1 });
      expect(load).toHaveBeenCalledTimes(4);

      rerender({ page: 2 });
      await waitFor(() => expect(hook.current.rows).toHaveLength(6));
      expect(load).toHaveBeenLastCalledWith({ filter: [], sort: [], skip: 4, take: 2 });
    });

    it('goes back to one page of rows when the grid stops appending', async () => {
      const load = vi
        .fn()
        .mockResolvedValueOnce(pageOf([1, 2], 5))
        .mockResolvedValueOnce(pageOf([3, 4], 5))
        .mockResolvedValueOnce(pageOf([3, 4], 5));
      const { result: hook, rerender } = renderAppending({ load } as ResourceStore);

      await waitFor(() => expect(hook.current.rows).toHaveLength(2));
      rerender({ page: 1, append: true });
      await waitFor(() => expect(hook.current.rows).toHaveLength(4));
      rerender({ page: 1, append: false });

      await waitFor(() => expect(hook.current.rows).toEqual([{ id: 3 }, { id: 4 }]));
      expect(load).toHaveBeenLastCalledWith({ filter: [], sort: [], skip: 2, take: 2 });
    });
  });
});
