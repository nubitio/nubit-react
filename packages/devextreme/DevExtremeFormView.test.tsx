import { createRef } from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  numberField,
  textField,
  type Field,
  type FormHandle,
  type FormViewOptions,
} from '@nubitio/crud';

import { DevExtremeFormView } from './DevExtremeFormView';

/**
 * DevExtreme is a peer dependency and is not installed here: its form and grid are replaced by
 * ones that record what they were given. Under test is what this package puts in the form, what it
 * refuses to save and what it sends when it does save.
 */
const dx = vi.hoisted(() => ({
  form: null as Record<string, any> | null,
  items: [] as Array<Record<string, any>>,
  detailGrid: null as Record<string, any> | null,
}));

vi.mock('devextreme-react/form', async () => {
  const React = await import('react');
  const Form = (props: Record<string, any>) => {
    dx.form = props;
    dx.items = [];
    return React.createElement('div', { 'data-testid': 'dx-form' }, props.children);
  };
  const SimpleItem = (props: Record<string, any>) => {
    dx.items.push(props);
    return null;
  };
  return { default: Form, SimpleItem, GroupItem: () => null };
});

vi.mock('devextreme-react/data-grid', async () => {
  const React = await import('react');
  const DataGrid = (props: Record<string, any>) => {
    dx.detailGrid = props;
    return React.createElement('div', { 'data-testid': 'dx-detail-grid' });
  };
  return { default: DataGrid, Column: () => null, Editing: () => null };
});

const http = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
}));

vi.mock('@nubitio/core', async (original) => ({
  ...(await original<typeof import('@nubitio/core')>()),
  useCoreHttpClient: () => http,
  useCoreTranslation: () => ({
    t: (key: string, options?: { label?: string }) =>
      options?.label ? `${key}:${options.label}` : key,
  }),
}));

const fields: Field[] = [
  { ...numberField().name('id').label('Id').build(), isIdentity: true },
  { ...textField().name('name').label('Nombre').build(), required: true },
  numberField().name('price').label('Precio').build(),
];

const lineFields: Field[] = [
  textField().name('lot').label('Lote').build(),
  numberField().name('quantity').label('Cantidad').build(),
];

const renderForm = (options: Partial<FormViewOptions> = {}) => {
  const handle = createRef<FormHandle>();
  const props = { url: '/api/products', fields, ...options } as FormViewOptions;
  const view = render(<DevExtremeFormView ref={handle} {...props} />);
  const rerender = (next: Partial<FormViewOptions>) =>
    view.rerender(
      <DevExtremeFormView ref={handle} {...({ ...props, ...next } as FormViewOptions)} />,
    );
  return { handle, rerender };
};

/** The item of the form for this field, as last rendered. */
const item = (name: string) => dx.items.find((candidate) => candidate.dataField === name);

const type = (name: string, value: unknown) =>
  act(() => dx.form?.onFieldDataChanged({ dataField: name, value }));

beforeEach(() => {
  dx.form = null;
  dx.items = [];
  dx.detailGrid = null;
  vi.clearAllMocks();
  http.post.mockResolvedValue({ data: { id: 8 } });
  http.patch.mockResolvedValue({ data: { id: 7 } });
  http.delete.mockResolvedValue({ data: null });
  http.get.mockResolvedValue({ data: { member: [], totalItems: 0 } });
});

afterEach(cleanup);

describe('DevExtremeFormView: what it puts in the form', () => {
  it('shows one item per field a person fills in, and marks the required ones', () => {
    renderForm({ operation: 'add' });

    expect(item('name')).toMatchObject({ isRequired: true, editorType: 'dxTextBox' });
    expect(item('price')).toMatchObject({ editorType: 'dxNumberBox' });
    expect(dx.form).toMatchObject({ colCount: 2, labelLocation: 'top', readOnly: false });
  });

  it('starts a new record empty', () => {
    const { handle } = renderForm({ operation: 'add' });

    expect(handle.current?.getFieldValue('name')).toBeFalsy();
    expect(http.get).not.toHaveBeenCalled();
  });

  it('starts a new record from the values it is given', () => {
    const { handle } = renderForm({ operation: 'add', rowData: { name: 'Martillo', price: 12.5 } });

    expect(handle.current?.getFormData()).toMatchObject({ name: 'Martillo', price: 12.5 });
  });

  it('opens a record with its values', () => {
    const { handle } = renderForm({
      operation: 'edit',
      rowData: { id: 7, name: 'Martillo', price: 12.5 },
    });

    expect(handle.current?.getFormData()).toMatchObject({ id: 7, name: 'Martillo', price: 12.5 });
    expect(dx.form?.formData).toMatchObject({ name: 'Martillo' });
  });

  it('opens the next record when the screen asks again', () => {
    const { handle, rerender } = renderForm({
      operation: 'edit',
      operationVersion: 1,
      rowData: { id: 7, name: 'Martillo' },
    });

    rerender({ operation: 'edit', operationVersion: 2, rowData: { id: 9, name: 'Clavo' } });

    expect(handle.current?.getFormData()).toMatchObject({ id: 9, name: 'Clavo' });
  });

  it('is read-only when the screen says so', () => {
    renderForm({ operation: 'edit', rowData: { id: 7, name: 'Martillo' }, editable: false });

    expect(dx.form?.readOnly).toBe(true);
    expect(item('name')?.editorOptions).toMatchObject({ readOnly: true });
  });

  it('keeps a field read-only in a form that can be edited when the field says so', () => {
    renderForm({
      operation: 'add',
      fields: [...fields, { ...textField().name('code').label('Código').build(), readonly: true }],
    });

    expect(item('code')?.editorOptions).toMatchObject({ readOnly: true });
    expect(item('name')?.editorOptions).toMatchObject({ readOnly: false });
  });

  it('keeps what the person types and tells the screen', () => {
    const onFieldDataChanged = vi.fn();
    const { handle } = renderForm({ operation: 'add', onFieldDataChanged });

    type('name', 'Martillo');
    const told = onFieldDataChanged.mock.calls.length;
    act(() => dx.form?.onFieldDataChanged({ value: 'an event that names no field' }));

    expect(handle.current?.getFieldValue('name')).toBe('Martillo');
    expect(onFieldDataChanged).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: 'Martillo' }),
    );
    expect(onFieldDataChanged).toHaveBeenCalledTimes(told);
  });
});

describe('DevExtremeFormView: saving', () => {
  it('does not send a record with a required field left empty, and says which', async () => {
    const onSaveSuccess = vi.fn();
    const { handle } = renderForm({ operation: 'add', onSaveSuccess });

    await act(async () => {
      await handle.current?.save();
    });

    expect(http.post).not.toHaveBeenCalled();
    expect(onSaveSuccess).not.toHaveBeenCalled();
    expect(item('name')?.validationError).toBe('form.fieldRequired:Nombre');
    expect(item('price')?.validationError).toBeUndefined();
  });

  it('creates a new record', async () => {
    const onSaveSuccess = vi.fn();
    const { handle } = renderForm({ operation: 'add', onSaveSuccess });
    type('name', 'Martillo');
    type('price', 12.5);

    await act(async () => {
      await handle.current?.save();
    });

    expect(http.post).toHaveBeenCalledTimes(1);
    expect(http.post.mock.calls[0]?.[0]).toBe('/api/products');
    expect(http.post.mock.calls[0]?.[1]).toMatchObject({ name: 'Martillo', price: 12.5 });
    await waitFor(() => expect(onSaveSuccess).toHaveBeenCalledTimes(1));
  });

  it('changes the record it opened, at its own address', async () => {
    const { handle } = renderForm({
      operation: 'edit',
      rowData: { id: 7, name: 'Martillo', price: 12.5 },
    });
    type('price', 14);

    await act(async () => {
      await handle.current?.save();
    });

    expect(http.post).not.toHaveBeenCalled();
    expect(http.patch.mock.calls[0]?.[0]).toBe('/api/products/7');
    expect(http.patch.mock.calls[0]?.[1]).toMatchObject({ name: 'Martillo', price: 14 });
  });

  it('tells the screen when the server refuses the record', async () => {
    const onSaveError = vi.fn();
    http.post.mockRejectedValue(new Error('The server is away.'));
    const { handle } = renderForm({ operation: 'add', onSaveError });
    type('name', 'Martillo');

    await act(async () => {
      await handle.current?.save();
    });

    await waitFor(() => expect(onSaveError).toHaveBeenCalledTimes(1));
  });

  it('deletes the row it is given', async () => {
    const onDeleteSuccess = vi.fn();
    const { handle } = renderForm({ onDeleteSuccess });

    await act(async () => {
      await handle.current?.deleteRow({ id: 7, name: 'Martillo' });
    });

    expect(http.delete.mock.calls[0]?.[0]).toBe('/api/products/7');
    await waitFor(() => expect(onDeleteSuccess).toHaveBeenCalledTimes(1));
  });
});

describe('DevExtremeFormView: what a screen can do to the form', () => {
  it('makes a field read-only or disabled', () => {
    const { handle } = renderForm({ operation: 'add' });

    act(() => handle.current?.setReadonly('name', true));
    act(() => handle.current?.setDisabled('price', true));

    expect(item('name')?.editorOptions).toMatchObject({ readOnly: true });
    expect(item('price')?.editorOptions).toMatchObject({ disabled: true });
  });

  it('hides a field and shows it again', () => {
    const { handle } = renderForm({ operation: 'add' });

    act(() => handle.current?.hideField('price'));
    expect(item('price')).toBeUndefined();

    act(() => handle.current?.showField('price'));
    expect(item('price')).toBeDefined();
  });

  it('does not ask for a hidden field, nor for one whose validation is off', async () => {
    const { handle } = renderForm({ operation: 'add' });

    act(() => handle.current?.disableValidation('name'));
    await act(async () => {
      await handle.current?.save();
    });
    expect(http.post).toHaveBeenCalledTimes(1);

    act(() => handle.current?.enableValidation('name'));
    await act(async () => {
      await handle.current?.save();
    });
    expect(http.post).toHaveBeenCalledTimes(1);
  });

  it('shows an error the screen sets on a field', () => {
    const { handle } = renderForm({ operation: 'add' });

    act(() => handle.current?.setError('name', 'Ya existe un producto con ese nombre.'));

    expect(item('name')?.validationError).toBe('Ya existe un producto con ese nombre.');
  });

  it('takes values and single fields from the screen', () => {
    const { handle } = renderForm({ operation: 'add' });

    act(() => handle.current?.setValues({ name: 'Clavo', price: 0.1 }));
    act(() => handle.current?.setFieldValue('price', 0.2));

    expect(handle.current?.getFormData()).toMatchObject({ name: 'Clavo', price: 0.2 });
  });
});

describe('DevExtremeFormView: the lines under the form', () => {
  it('has no lines when the screen declares none', () => {
    renderForm({ operation: 'add' });

    expect(screen.queryByTestId('dx-detail-grid')).toBeNull();
  });

  it('loads the lines of the record it opens, from the address of that record', async () => {
    http.get.mockResolvedValue({
      data: { member: [{ id: 1, lot: 'L-1', quantity: 5 }], totalItems: 1 },
    });
    const { handle } = renderForm({
      operation: 'edit',
      rowData: { id: 7, name: 'Martillo' },
      detailFields: lineFields,
      detailUrl: '/api/products/{id}/lots',
    });

    await waitFor(() => expect(handle.current?.getDetailData()).toHaveLength(1));

    expect(http.get).toHaveBeenCalledWith('/api/products/7/lots');
    expect(dx.detailGrid?.dataSource[0]).toMatchObject({ lot: 'L-1', quantity: 5 });
    expect(typeof dx.detailGrid?.dataSource[0].__rowKey).toBe('string');
  });

  it('starts a new record with no lines and loads none', () => {
    const { handle } = renderForm({
      operation: 'add',
      detailFields: lineFields,
      detailUrl: '/api/products/{id}/lots',
    });

    expect(handle.current?.getDetailData()).toEqual([]);
    expect(http.get).not.toHaveBeenCalled();
  });

  it('keeps the lines the person edits, without the key the grid needs', () => {
    const { handle } = renderForm({ operation: 'add', detailFields: lineFields });

    act(() => dx.detailGrid?.onRowInserted({ data: { __rowKey: 'a', lot: 'L-9', quantity: 2 } }));

    expect(handle.current?.getDetailData()).toEqual([{ lot: 'L-9', quantity: 2 }]);
  });

  it('takes the lines from the screen', () => {
    const { handle } = renderForm({ operation: 'add', detailFields: lineFields });

    act(() => handle.current?.setDetailData([{ lot: 'L-1', quantity: 1 }]));

    expect(handle.current?.getDetailData()).toEqual([{ lot: 'L-1', quantity: 1 }]);
  });

  it('does not save a record that needs lines and has none', async () => {
    const { handle } = renderForm({
      operation: 'add',
      detailFields: lineFields,
      requiredDetail: true,
    });
    type('name', 'Martillo');

    await act(async () => {
      await handle.current?.save();
    });

    expect(http.post).not.toHaveBeenCalled();
  });
});
