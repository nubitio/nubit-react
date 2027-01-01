import { createRef, type ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DataRecord } from '@nubitio/core';
import {
  entityField,
  numberField,
  ResourceStoreProvider,
  textField,
  type DataGridViewOptions,
  type Field,
  type GridHandle,
} from '@nubitio/crud';

import { DevExtremeDataGridView } from './DevExtremeDataGridView';
import { DevExtremeDetailGridSection } from './DevExtremeDetailGridSection';
import { DevExtremeFormDetailGrid } from './DevExtremeFormDetailGrid';

/**
 * DevExtreme is a peer dependency and is not installed here, so its grid is replaced by one that
 * records what it was given. What is under test is the wiring: what this package asks the server
 * for, and what it does with the events the grid raises.
 */
interface StoreOptions {
  key?: string;
  load: (options: Record<string, unknown>) => Promise<{ data: DataRecord[]; totalCount: number }>;
  update: (key: unknown, values: DataRecord) => Promise<void>;
}

const dx = vi.hoisted(() => ({
  /** Props of every grid on screen, outermost first. */
  grids: [] as Array<Record<string, any>>,
  /** Props of the parts declared inside the grids, by part name. */
  parts: {} as Record<string, Array<Record<string, any>>>,
  /** The row the grid hands to cell and detail renderers. */
  row: { id: 7, name: 'Martillo', price: 12.5 } as Record<string, unknown>,
  instance: {
    refresh: vi.fn(),
    filter: vi.fn(),
    cancelEditData: vi.fn(),
    saveEditData: vi.fn(async () => undefined),
    hasEditData: vi.fn(() => false),
    beginCustomLoading: vi.fn(),
    endCustomLoading: vi.fn(),
    getSelectedRowsData: vi.fn(() => [] as Array<Record<string, unknown>>),
  },
}));

vi.mock('devextreme/data/custom_store', () => ({
  default: class CustomStore {
    constructor(public options: unknown) {}
  },
}));

vi.mock('devextreme-react/data-grid', async () => {
  const React = await import('react');

  const part = (name: string) => {
    const Part = (props: Record<string, any>) => {
      (dx.parts[name] ??= []).push(props);
      if (name === 'Column' && typeof props.cellRender === 'function') {
        return React.createElement('div', null, props.cellRender({ data: dx.row }));
      }
      if (name === 'MasterDetail' && typeof props.render === 'function') {
        return React.createElement('div', null, props.render({ data: dx.row }));
      }
      return null;
    };
    Part.displayName = name;
    return Part;
  };

  const DataGrid = React.forwardRef((props: Record<string, any>, ref) => {
    dx.grids.push(props);
    React.useImperativeHandle(ref, () => ({ instance: () => dx.instance }));
    return React.createElement('div', { 'data-testid': 'dx-grid' }, props.children);
  });
  DataGrid.displayName = 'DataGrid';

  return {
    default: DataGrid,
    Column: part('Column'),
    Editing: part('Editing'),
    FilterRow: part('FilterRow'),
    HeaderFilter: part('HeaderFilter'),
    Item: part('Item'),
    LoadPanel: part('LoadPanel'),
    MasterDetail: part('MasterDetail'),
    Pager: part('Pager'),
    Paging: part('Paging'),
    RemoteOperations: part('RemoteOperations'),
    Selection: part('Selection'),
    Sorting: part('Sorting'),
    Toolbar: part('Toolbar'),
  };
});

const http = vi.hoisted(() => ({ patch: vi.fn(async () => ({})) }));

vi.mock('@nubitio/core', async (original) => ({
  ...(await original<typeof import('@nubitio/core')>()),
  useCoreHttpClient: () => http,
  useCoreTranslation: () => ({ t: (key: string) => key }),
}));

const fields: Field[] = [
  { ...numberField().name('id').label('Id').build(), isIdentity: true },
  textField().name('name').label('Nombre').build(),
  numberField().name('price').label('Precio').build(),
  entityField('/api/categories', 'id', 'name').name('category').label('Categoría').build(),
];

const load = vi.fn(async (_options: Record<string, unknown>) => ({
  data: [{ id: 7, name: 'Martillo' }] as DataRecord[],
  totalCount: 41,
}));
const storeFactory = vi.fn((_options: { url: string }) => ({ load }));

const withStore = (children: ReactNode) => (
  <ResourceStoreProvider factory={storeFactory as never}>{children}</ResourceStoreProvider>
);

/** The grid as last rendered: its props, its store and the parts declared inside it. */
const grid = () => {
  const props = dx.grids[dx.grids.length - 1]!;
  return { props, store: props.dataSource.options as StoreOptions };
};

const lastPart = (name: string) => {
  const list = dx.parts[name] ?? [];
  return list[list.length - 1];
};

const renderGrid = (options: Partial<DataGridViewOptions> = {}) => {
  const handle = createRef<GridHandle>();
  const props = { url: '/api/products', fields, ...options } as DataGridViewOptions;
  const view = render(withStore(<DevExtremeDataGridView ref={handle} {...props} />));
  return { handle, ...view };
};

beforeEach(() => {
  dx.grids.length = 0;
  dx.parts = {};
  dx.row = { id: 7, name: 'Martillo', price: 12.5 };
  vi.clearAllMocks();
  dx.instance.hasEditData.mockReturnValue(false);
});

afterEach(cleanup);

describe('DevExtremeDataGridView: what it asks the server for', () => {
  it('asks for the page the grid is on, and hands back rows and total', async () => {
    const onContentReady = vi.fn();
    renderGrid({ onContentReady });

    const result = await grid().store.load({ skip: 20, take: 20 });

    expect(storeFactory).toHaveBeenCalledWith({
      url: '/api/products',
      idField: 'id',
      byKeyUrl: null,
    });
    expect(load).toHaveBeenCalledWith({ skip: 20, take: 20 });
    expect(result).toEqual({ data: [{ id: 7, name: 'Martillo' }], totalCount: 41 });
    expect(onContentReady).toHaveBeenCalledTimes(1);
    expect(grid().store.key).toBe('id');
  });

  it('sorts by what the person clicked, and by the screen default until then', async () => {
    renderGrid({ sort: [{ selector: 'name', desc: false }] });

    await grid().store.load({ sort: [{ selector: 'price', desc: true }] });
    await grid().store.load({ sort: [] });

    expect(load.mock.calls[0]?.[0]).toMatchObject({ sort: [{ selector: 'price', desc: true }] });
    expect(load.mock.calls[1]?.[0]).toMatchObject({ sort: [{ selector: 'name', desc: false }] });
  });

  it('adds the filter the screen imposes to the one typed in the grid', async () => {
    renderGrid({ filter: [{ field: 'active', operator: '=', value: true }] as never });

    await grid().store.load({ filter: ['name', 'contains', 'mar'] });

    expect(load.mock.calls[0]?.[0].filter).toEqual([
      ['active', '=', 'true'],
      ['name', 'contains', 'mar'],
    ]);
  });

  it('sends no filter at all when there is none', async () => {
    renderGrid();

    await grid().store.load({ skip: 0, take: 20 });

    expect(load.mock.calls[0]?.[0]).not.toHaveProperty('filter');
  });

  it('passes the search box through', async () => {
    renderGrid();

    await grid().store.load({ searchExpr: ['name'], searchValue: 'mar' });

    expect(load.mock.calls[0]?.[0]).toMatchObject({ searchExpr: ['name'], searchValue: 'mar' });
  });

  it('serves the whole collection when the header filter asks for the distinct values', async () => {
    renderGrid();

    await grid().store.load({ skip: 40, take: 20, group: [{ selector: 'name' }] });

    expect(load.mock.calls[0]?.[0]).toMatchObject({ skip: 0, take: 1000 });
  });

  it('asks for nothing while the screen loads by hand', async () => {
    renderGrid({ manualLoad: true });

    expect(await grid().store.load({ skip: 0, take: 20 })).toEqual({ data: [], totalCount: 0 });
    expect(load).not.toHaveBeenCalled();
  });

  it('shows the rows it is given without a store', () => {
    const data = [{ id: 1, name: 'Clavo' }];
    renderGrid({ data });

    expect(grid().props.dataSource).toBe(data);
    expect(grid().props.remoteOperations).toBe(false);
  });
});

describe('DevExtremeDataGridView: saving a row edited in place', () => {
  it('sends only the cells that changed, to the address of the row', async () => {
    const onContentReady = vi.fn();
    renderGrid({ editMode: 'row', onContentReady });

    // DevExtreme hands the store the changed values, not the row.
    await grid().store.update(7, { name: 'Martillo grande' });

    expect(http.patch).toHaveBeenCalledWith('/api/products/7', { name: 'Martillo grande' });
    expect(onContentReady).toHaveBeenCalledTimes(1);
  });

  it('writes a relation as a reference to it', async () => {
    renderGrid({ editMode: 'row' });

    await grid().store.update(7, { category: 3 });

    expect(http.patch).toHaveBeenCalledWith('/api/products/7', { category: '/api/categories/3' });
  });

  it('lets only the editable columns be edited', () => {
    renderGrid({ editMode: 'cell' });

    const editable = (dx.parts.Column ?? [])
      .filter((column) => column.allowEditing)
      .map((column) => column.dataField);

    expect(editable).toEqual(['name', 'price', 'category']);
    expect(lastPart('Editing')).toMatchObject({ mode: 'cell', allowUpdating: true });
  });

  it('has no editing and shows the row buttons when rows are edited in a form', () => {
    renderGrid({ allowEdit: true, allowDelete: true });

    expect(dx.parts.Editing).toBeUndefined();
    expect(screen.getByLabelText('grid.buttonEdit')).toBeTruthy();
    expect(screen.getByLabelText('grid.buttonDelete')).toBeTruthy();
  });
});

describe('DevExtremeDataGridView: the handle a screen holds', () => {
  it('refreshes, and shows and hides the loading panel', () => {
    const { handle } = renderGrid();

    handle.current?.refresh();
    handle.current?.showLoading();
    handle.current?.hideLoading();

    expect(dx.instance.refresh).toHaveBeenCalledTimes(1);
    expect(dx.instance.beginCustomLoading).toHaveBeenCalledWith('grid.loading');
    expect(dx.instance.endCustomLoading).toHaveBeenCalledTimes(1);
  });

  it('applies a filter, reports it, and clears it on reset', () => {
    const { handle } = renderGrid();

    act(() => handle.current?.filter({ field: 'name', operator: 'contains', value: 'mar' }));

    expect(dx.instance.filter).toHaveBeenLastCalledWith(['name', 'contains', 'mar']);
    expect(handle.current?.getFilter()).toEqual([['name', 'contains', 'mar']]);

    act(() => handle.current?.reset());

    expect(dx.instance.filter).toHaveBeenLastCalledWith(null);
    expect(handle.current?.getFilter()).toEqual([]);
    expect(dx.instance.refresh).toHaveBeenCalledTimes(2);
  });

  it('removes the filter when given none', () => {
    const { handle } = renderGrid();

    act(() => handle.current?.filter(null));

    expect(dx.instance.filter).toHaveBeenLastCalledWith(null);
  });

  it('loads the rows on request', async () => {
    const { handle } = renderGrid();

    expect(await handle.current?.loadData()).toEqual([{ id: 7, name: 'Martillo' }]);
  });

  it('knows what is selected', () => {
    const onSelectionChanged = vi.fn();
    const { handle } = renderGrid({ onSelectionChanged });
    const rows = [
      { id: 7, name: 'Martillo' },
      { id: 9, name: 'Clavo' },
    ];

    act(() => grid().props.onSelectionChanged({ selectedRowsData: rows, selectedRowKeys: [7, 9] }));

    expect(handle.current?.getSelectedRowKey()).toBe(7);
    expect(handle.current?.getSelectedRow()).toEqual(rows[0]);
    expect(handle.current?.getSelectedRowKeys()).toEqual([7, 9]);
    expect(handle.current?.getSelectedRows()).toEqual(rows);
    expect(onSelectionChanged).toHaveBeenCalledWith({ selectedRowsData: rows });
  });

  it('reads the keys from the rows when the grid does not give them', () => {
    const { handle } = renderGrid();

    act(() => grid().props.onSelectionChanged({ selectedRowsData: [{ id: 9 }] }));

    expect(handle.current?.getSelectedRowKeys()).toEqual([9]);
  });

  it('has no selected key when nothing is selected', () => {
    const { handle } = renderGrid();

    act(() => grid().props.onSelectionChanged({}));

    expect(handle.current?.getSelectedRowKey()).toBeUndefined();
    expect(handle.current?.getSelectedRow()).toBeUndefined();
  });

  it('says there are unsaved edits from the first keystroke until they are cancelled', () => {
    const { handle } = renderGrid({ editMode: 'batch' });

    expect(handle.current?.hasEditData()).toBe(false);

    act(() => grid().props.onEditingChange());
    expect(handle.current?.hasEditData()).toBe(true);

    act(() => grid().props.onEditCanceled());
    expect(handle.current?.hasEditData()).toBe(false);

    dx.instance.hasEditData.mockReturnValue(true);
    expect(handle.current?.hasEditData()).toBe(true);
  });

  it('saves through the grid when the screen does not save the batch itself', async () => {
    const { handle } = renderGrid({ editMode: 'batch' });
    act(() => grid().props.onEditingChange());

    expect(await handle.current?.saveChanges()).toBe(true);

    expect(dx.instance.saveEditData).toHaveBeenCalledTimes(1);
    expect(dx.instance.refresh).toHaveBeenCalledTimes(1);
    expect(handle.current?.hasEditData()).toBe(false);
  });

  it('hands the rows to the screen when it saves the batch itself', async () => {
    const onBatchSave = vi.fn(async () => undefined);
    const rows = [{ id: 7, name: 'Martillo grande' }];
    dx.instance.getSelectedRowsData.mockReturnValue(rows);
    const { handle } = renderGrid({ editMode: 'batch', onBatchSave });

    expect(await handle.current?.saveChanges()).toBe(true);

    expect(onBatchSave).toHaveBeenCalledWith(rows);
    expect(dx.instance.saveEditData).not.toHaveBeenCalled();
    expect(dx.instance.cancelEditData).toHaveBeenCalledTimes(1);
  });
});

describe('DevExtremeDataGridView: what the grid raises', () => {
  it('opens a row for viewing on double click when the screen can view', () => {
    const onView = vi.fn();
    const onEdit = vi.fn();
    renderGrid({ allowView: true, allowEdit: true, onView, onEdit });

    grid().props.onRowDblClick({ data: dx.row });

    expect(onView).toHaveBeenCalledWith(dx.row);
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('opens a row for editing on double click when it can only edit', () => {
    const onEdit = vi.fn();
    renderGrid({ allowEdit: true, onEdit });

    grid().props.onRowDblClick({ data: dx.row });
    grid().props.onRowDblClick({});

    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it('does not open a row that may not be edited, nor one being edited in place', () => {
    const onEdit = vi.fn();
    renderGrid({ allowEdit: true, onEdit, canEditRow: () => false });
    grid().props.onRowDblClick({ data: dx.row });

    cleanup();
    renderGrid({ allowEdit: true, onEdit, editMode: 'row' });
    grid().props.onRowDblClick({ data: dx.row });

    expect(onEdit).not.toHaveBeenCalled();
  });

  it('puts the New button first in the toolbar', () => {
    const onAdd = vi.fn();
    renderGrid({ allowAdd: true, addDisabled: true, onAdd });
    const event = {
      toolbarOptions: { items: [{ name: 'searchPanel' }] as Array<Record<string, any>> },
    };

    grid().props.onToolbarPreparing(event);
    event.toolbarOptions.items[0]?.options.onClick();

    expect(event.toolbarOptions.items).toHaveLength(2);
    expect(event.toolbarOptions.items[0]?.options).toMatchObject({
      text: 'grid.buttonNew',
      disabled: true,
    });
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  it('adds Save and Revert when cells are edited in a batch', () => {
    renderGrid({ editMode: 'batch' });
    const event = { toolbarOptions: { items: [] as Array<Record<string, any>> } };

    grid().props.onToolbarPreparing(event);
    const byText = (text: string) =>
      event.toolbarOptions.items.find((item) => item.options.text === text);
    byText('grid.inlineSaveChanges')?.options.onClick();
    byText('grid.inlineRevertChanges')?.options.onClick();

    expect(dx.instance.saveEditData).toHaveBeenCalledTimes(1);
    expect(dx.instance.cancelEditData).toHaveBeenCalledTimes(1);
  });

  it('adds neither when a row is edited at a time', () => {
    renderGrid({ editMode: 'row' });
    const event = { toolbarOptions: { items: [] as Array<Record<string, any>> } };

    grid().props.onToolbarPreparing(event);

    expect(event.toolbarOptions.items).toEqual([]);
  });

  it('has no toolbar when the screen hides it', () => {
    renderGrid({ toolbarVisible: false, title: 'Productos' });

    expect(grid().props.onToolbarPreparing).toBeUndefined();
    expect(dx.parts.Toolbar).toBeUndefined();
    expect(screen.queryByText('Productos')).toBeNull();
  });

  it('gives the screen the changed rows of a batch and stops the grid from saving them', async () => {
    const onBatchSave = vi.fn(async () => undefined);
    renderGrid({ editMode: 'batch', onBatchSave });
    const event = {
      cancel: false,
      changes: [
        { type: 'update', data: { id: 7, name: 'Martillo grande' }, key: 7 },
        { type: 'remove', key: 9 },
      ],
    };

    await grid().props.onSaving(event);

    expect(event.cancel).toBe(true);
    expect(onBatchSave).toHaveBeenCalledWith([{ id: 7, name: 'Martillo grande' }]);
    expect(dx.instance.refresh).toHaveBeenCalledTimes(1);
  });

  it('does not call the screen for a batch with nothing changed', async () => {
    const onBatchSave = vi.fn(async () => undefined);
    renderGrid({ editMode: 'batch', onBatchSave });

    await grid().props.onSaving({ changes: [] });

    expect(onBatchSave).not.toHaveBeenCalled();
  });

  it('leaves saving to the grid when the screen does not save the batch', () => {
    renderGrid({ editMode: 'batch' });

    expect(grid().props.onSaving).toBeUndefined();
  });
});

describe('DevExtremeDataGridView: row buttons', () => {
  it('edits the row', () => {
    const onEdit = vi.fn();
    renderGrid({ allowEdit: true, onEdit });

    fireEvent.click(screen.getByLabelText('grid.buttonEdit'));

    expect(onEdit).toHaveBeenCalledWith(dx.row);
  });

  it('deletes the row only after the person confirms', async () => {
    const onDelete = vi.fn();
    renderGrid({ allowDelete: true, onDelete });

    fireEvent.click(screen.getByLabelText('grid.buttonDelete'));
    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.getByText('dialog.confirmDelete')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'grid.buttonDelete' }));

    expect(onDelete).toHaveBeenCalledWith(dx.row);
    await waitFor(() => expect(screen.queryByText('dialog.confirmDelete')).toBeNull());
  });

  it('deletes nothing when the person cancels', async () => {
    const onDelete = vi.fn();
    renderGrid({ allowDelete: true, onDelete });

    fireEvent.click(screen.getByLabelText('grid.buttonDelete'));
    fireEvent.click(screen.getByRole('button', { name: 'dialog.buttonCancel' }));

    await waitFor(() => expect(screen.queryByText('dialog.confirmDelete')).toBeNull());
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('shows no button for a row that may be neither edited nor deleted', () => {
    renderGrid({
      allowEdit: true,
      allowDelete: true,
      canEditRow: () => false,
      canDeleteRow: () => false,
    });

    expect(screen.queryByLabelText('grid.buttonEdit')).toBeNull();
    expect(screen.queryByLabelText('grid.buttonDelete')).toBeNull();
  });
});

describe('DevExtremeDataGridView: what is declared in the grid', () => {
  it('pages twenty rows, filters by row and selects one row unless told otherwise', () => {
    renderGrid({
      title: 'Productos',
      aboveGrid: <p>Resumen</p>,
      beforeToolbar: () => <p>Antes</p>,
    });

    expect(lastPart('Paging')).toMatchObject({ enabled: true, pageSize: 20 });
    expect(lastPart('Selection')).toMatchObject({ mode: 'single' });
    expect(lastPart('FilterRow')).toMatchObject({ visible: true });
    expect(dx.parts.HeaderFilter).toBeUndefined();
    expect(lastPart('RemoteOperations')).toMatchObject({ paging: true, sorting: true });
    expect(screen.getByText('Productos')).toBeTruthy();
    expect(screen.getByText('Resumen')).toBeTruthy();
    expect(screen.getByText('Antes')).toBeTruthy();
  });

  it('follows what the screen asks for', () => {
    renderGrid({
      selectionMode: 'multiple',
      paging: false,
      filterRow: false,
      headerFilter: true,
      pageSize: 50,
    });

    expect(lastPart('Selection')).toMatchObject({ mode: 'multiple' });
    expect(lastPart('Paging')).toMatchObject({ enabled: false });
    expect(dx.parts.Pager).toBeUndefined();
    expect(dx.parts.FilterRow).toBeUndefined();
    expect(lastPart('HeaderFilter')).toMatchObject({ visible: true });
  });

  it('shows the rows under a row, read from the address of that row', async () => {
    const detailFields = [textField().name('lot').label('Lote').build()];
    renderGrid({ detailFields, detailUrl: '/api/products/{id}/lots' });

    await waitFor(() =>
      expect(storeFactory).toHaveBeenCalledWith({ url: '/api/products/7/lots', idField: 'id' }),
    );
  });

  it('shows nothing under a row that has no detail columns', () => {
    renderGrid({ detailFields: () => [], detailUrl: '/api/products/{id}/lots' });

    expect(storeFactory).not.toHaveBeenCalledWith(
      expect.objectContaining({ url: '/api/products/7/lots' }),
    );
  });
});

describe('DevExtremeDetailGridSection', () => {
  const detailFields = [textField().name('lot').label('Lote').build()];

  it('says it is loading, then shows the rows without editing', async () => {
    load.mockResolvedValueOnce({
      data: [
        { id: 1, lot: 'L-1' },
        { id: 2, lot: 'L-2' },
      ],
      totalCount: 2,
    });
    render(withStore(<DevExtremeDetailGridSection fields={detailFields} url="/api/lots" />));

    expect(screen.getByText('grid.loading')).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('dx-grid')).toBeTruthy());

    expect(grid().props.dataSource).toEqual([
      { id: 1, lot: 'L-1' },
      { id: 2, lot: 'L-2' },
    ]);
    expect(grid().props.height).toBe(56 + 2 * 36);
    expect((dx.parts.Column ?? []).every((column) => column.allowEditing === false)).toBe(true);
  });

  it('says there are no records when there are none', async () => {
    load.mockResolvedValueOnce({ data: [], totalCount: 0 });
    render(withStore(<DevExtremeDetailGridSection fields={detailFields} url="/api/lots" />));

    await waitFor(() => expect(screen.getByText('grid.noRecords')).toBeTruthy());
    expect(screen.queryByTestId('dx-grid')).toBeNull();
  });

  it('never grows past what fits on screen', async () => {
    const many = Array.from({ length: 40 }, (_, index) => ({ id: index, lot: `L-${index}` }));
    load.mockResolvedValueOnce({ data: many, totalCount: 40 });
    render(withStore(<DevExtremeDetailGridSection fields={detailFields} url="/api/lots" />));

    await waitFor(() => expect(screen.getByTestId('dx-grid')).toBeTruthy());
    expect(grid().props.height).toBe(360);
  });
});

describe('DevExtremeFormDetailGrid', () => {
  const lineFields = [
    textField().name('product').label('Producto').build(),
    numberField().name('quantity').label('Cantidad').build(),
  ];
  const rows = [
    { __rowKey: 'a', product: 'Martillo', quantity: 1 },
    { __rowKey: 'b', product: 'Clavo', quantity: 50 },
  ];

  const renderLines = (props: Partial<Parameters<typeof DevExtremeFormDetailGrid>[0]> = {}) => {
    const onRowsChange = vi.fn();
    render(
      <DevExtremeFormDetailGrid
        fields={lineFields}
        rows={rows}
        onRowsChange={onRowsChange}
        {...props}
      />,
    );
    return onRowsChange;
  };

  it('lets nothing be changed unless told', () => {
    renderLines();

    expect(lastPart('Editing')).toMatchObject({
      mode: 'row',
      allowAdding: false,
      allowUpdating: false,
      allowDeleting: false,
    });
    expect(screen.getByText('form.detailTitle')).toBeTruthy();
  });

  it('allows what the form allows', () => {
    renderLines({ allowAdding: true, allowUpdating: true, allowDeleting: true });

    expect(lastPart('Editing')).toMatchObject({
      allowAdding: true,
      allowUpdating: true,
      allowDeleting: true,
    });
  });

  it('starts a new line empty and with a key of its own', () => {
    renderLines({ allowAdding: true });
    const first: Record<string, unknown> = {};
    const second: Record<string, unknown> = {};

    grid().props.onInitNewRow({ data: first });
    grid().props.onInitNewRow({ data: second });

    expect(Object.keys(first).sort()).toEqual(['__rowKey', 'product', 'quantity']);
    expect(first.__rowKey).not.toBe(second.__rowKey);
  });

  it('adds the inserted line at the end', () => {
    const onRowsChange = renderLines({ allowAdding: true });
    const added = { __rowKey: 'c', product: 'Tornillo', quantity: 10 };

    grid().props.onRowInserted({ data: added });

    expect(onRowsChange).toHaveBeenCalledWith([...rows, added]);
  });

  it('replaces the line that was edited and leaves the others', () => {
    const onRowsChange = renderLines({ allowUpdating: true });
    const edited = { __rowKey: 'b', product: 'Clavo', quantity: 75 };

    grid().props.onRowUpdated({ data: edited });

    expect(onRowsChange).toHaveBeenCalledWith([rows[0], edited]);
  });

  it('drops the line that was removed', () => {
    const onRowsChange = renderLines({ allowDeleting: true });

    grid().props.onRowRemoved({ data: rows[0] });

    expect(onRowsChange).toHaveBeenCalledWith([rows[1]]);
  });
});
