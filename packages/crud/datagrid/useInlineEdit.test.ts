import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { HydraAdapter } from '../adapter/HydraAdapter';
import { entityField, numberField, textField } from '../field/FieldBuilders';
import { FieldType } from '../field/FieldType';
import { canEditFieldInline, useInlineEdit, type InlineEditOptions } from './useInlineEdit';

const fields = [
  numberField().name('price').label('Precio').build(),
  textField().name('name').label('Nombre').build(),
];

describe('useInlineEdit dirty state', () => {
  it('marks a numeric cell dirty when the edited value differs from the original', () => {
    const { result } = renderHook(() =>
      useInlineEdit({
        mode: 'batch',
        url: '/api/items',
        idField: 'id',
        httpClient: { patch: vi.fn() } as never,
        fields,
      }),
    );

    const original = { id: 1, price: '55.0000', name: 'Widget' };

    act(() => {
      result.current.startCellEdit(original, 'price');
      result.current.updateDraft(1, 'price', 99);
    });

    expect(result.current.isCellDirty(1, 'price', original)).toBe(true);
    expect(result.current.hasDraftChanges(1, original)).toBe(true);
  });

  it('does not mark a cell dirty when only the editor was opened', () => {
    const { result } = renderHook(() =>
      useInlineEdit({
        mode: 'batch',
        url: '/api/items',
        idField: 'id',
        httpClient: { patch: vi.fn() } as never,
        fields,
      }),
    );

    const original = { id: 2, price: '11.0000', name: 'Gadget' };

    act(() => {
      result.current.startCellEdit(original, 'price');
    });

    expect(result.current.draftRows.has(2)).toBe(true);
    expect(result.current.isCellDirty(2, 'price', original)).toBe(false);
    expect(result.current.hasDraftChanges(2, original)).toBe(false);
  });
});

const requiredFields = [
  numberField().name('price').label('Precio').build(),
  { ...textField().name('name').label('Nombre').build(), required: true },
  { ...textField().name('id').label('Id').build(), isIdentity: true },
  { ...textField().name('createdBy').label('Creado por').build(), readonly: true, required: true },
];

const setup = (options: Partial<InlineEditOptions> = {}) => {
  const patch = vi.fn().mockResolvedValue({});
  const hook = renderHook(() =>
    useInlineEdit({
      mode: 'batch',
      url: '/api/items',
      idField: 'id',
      httpClient: { patch } as never,
      fields: requiredFields,
      ...options,
    }),
  );

  return { patch, result: hook.result };
};

describe('canEditFieldInline', () => {
  it('leaves out identity, read-only, file and grid-only fields', () => {
    const field = textField().name('name').build();

    expect(canEditFieldInline(field)).toBe(true);
    expect(canEditFieldInline({ ...field, isIdentity: true })).toBe(false);
    expect(canEditFieldInline({ ...field, readonly: true })).toBe(false);
    expect(canEditFieldInline({ ...field, type: FieldType.FILE })).toBe(false);
    expect(canEditFieldInline({ ...field, visibleOnForm: false })).toBe(false);
  });
});

describe('useInlineEdit — which rows are being edited', () => {
  it('keeps one row at a time in row mode and several in batch mode', () => {
    const row = setup({ mode: 'row' });
    act(() => {
      row.result.current.startEdit({ id: 1, name: 'A' });
      row.result.current.startEdit({ id: 2, name: 'B' });
    });
    expect([...row.result.current.draftRows.keys()]).toEqual([2]);

    const batch = setup({ mode: 'batch' });
    act(() => {
      batch.result.current.startEdit({ id: 1, name: 'A' });
      batch.result.current.startEdit({ id: 2, name: 'B' });
    });
    expect([...batch.result.current.draftRows.keys()]).toEqual([1, 2]);
    expect(batch.result.current.isEditing(1)).toBe(true);
    expect(batch.result.current.isEditing(3)).toBe(false);
  });

  // Opening another cell of a row being edited must not throw away what was typed in it.
  it('keeps what was typed in a row when another of its cells is opened', () => {
    const { result } = setup();
    const original = { id: 1, name: 'A', price: 5 };

    act(() => result.current.startCellEdit(original, 'name'));
    act(() => result.current.updateDraft(1, 'name', 'Changed'));
    act(() => result.current.startCellEdit(original, 'price'));

    expect(result.current.draftRows.get(1)).toMatchObject({ name: 'Changed', price: 5 });
    expect(result.current.isCellActive(1, 'price')).toBe(true);
    expect(result.current.isCellActive(1, 'name')).toBe(false);

    act(() => result.current.stopCellEdit());
    expect(result.current.activeCell).toBeNull();
    expect(result.current.isEditing(1)).toBe(true);
  });

  it('ignores a change to a row that is not being edited', () => {
    const { result } = setup();

    act(() => result.current.updateDraft(9, 'name', 'x'));

    expect(result.current.draftRows.size).toBe(0);
  });

  it('cancels one row, and discards them all', () => {
    const { result } = setup();

    act(() => {
      result.current.startEdit({ id: 1, name: 'A' });
      result.current.startCellEdit({ id: 2, name: 'B' }, 'name');
    });
    act(() => result.current.cancelEdit(2));

    expect([...result.current.draftRows.keys()]).toEqual([1]);
    expect(result.current.activeCell).toBeNull();

    act(() => result.current.discardAll());
    expect(result.current.draftRows.size).toBe(0);
  });

  it('compares what was typed with the original as a person would', () => {
    const { result } = setup();
    const original = { id: 1, name: null, price: '10.50' };

    act(() => result.current.startEdit(original));
    act(() => result.current.updateDraft(1, 'price', 10.5));
    expect(result.current.isCellDirty(1, 'price', original)).toBe(false);
    expect(result.current.isCellDirty(1, 'name', original)).toBe(false);
    expect(result.current.isCellDirty(2, 'name', original)).toBe(false);

    act(() => result.current.updateDraft(1, 'name', 'Now named'));
    expect(result.current.isCellDirty(1, 'name', original)).toBe(true);
    expect(result.current.hasDraftChanges(1, original)).toBe(true);
    expect(result.current.hasDraftChanges(2, original)).toBe(false);
  });
});

describe('useInlineEdit — saving a row', () => {
  it("sends only what a person can edit here, to the row's own address", async () => {
    const onSaveSuccess = vi.fn();
    const { result, patch } = setup({ onSaveSuccess });

    act(() =>
      result.current.startEdit({
        '@id': '/api/items/7',
        id: 7,
        name: 'A',
        price: 5,
        createdBy: 'ana',
        // Not a column of this grid: it came embedded with the row.
        warehouse: { '@id': '/api/warehouses/1', name: 'Principal' },
      }),
    );
    act(() => result.current.updateDraft(7, 'name', 'B'));

    let saved = false;
    await act(async () => {
      saved = await result.current.saveRow(7);
    });

    expect(saved).toBe(true);
    expect(patch).toHaveBeenCalledTimes(1);
    expect(patch.mock.calls[0]?.[0]).toBe('/api/items/7');
    // Identity, the read-only field and the embedded relation stay on the server as they are.
    expect(patch.mock.calls[0]?.[1]).toEqual({ name: 'B', price: 5 });
    expect(result.current.isEditing(7)).toBe(false);
    expect(result.current.savingRows.size).toBe(0);
    expect(onSaveSuccess).toHaveBeenCalledTimes(1);
  });

  it('writes a relation the way the adapter of the grid does', async () => {
    const adapter = {
      ...HydraAdapter,
      serializeEntityRef: vi.fn(() => 'ref:9'),
    };
    const { result, patch } = setup({
      adapter,
      fields: [
        entityField('/api/categories', 'id', 'name').name('category').label('Categoría').build(),
      ],
    });

    act(() => result.current.startEdit({ id: 7, category: 9 }));
    await act(async () => {
      await result.current.saveRow(7);
    });

    expect(adapter.serializeEntityRef).toHaveBeenCalled();
    expect(patch.mock.calls[0]?.[1]).toEqual({ category: 'ref:9' });
  });

  it('does not send a row with a required field left empty', async () => {
    const onSaveSuccess = vi.fn();
    const { result, patch } = setup({ onSaveSuccess });

    // createdBy is required too, but nobody can type it here: it must not block the save.
    act(() => result.current.startEdit({ id: 7, name: '', price: 5, createdBy: null }));

    let saved = true;
    await act(async () => {
      saved = await result.current.saveRow(7);
    });

    expect(saved).toBe(false);
    expect(patch).not.toHaveBeenCalled();
    expect(result.current.rowErrors.get(7)).toEqual({ name: 'required' });
    expect(result.current.isEditing(7)).toBe(true);
    expect(onSaveSuccess).not.toHaveBeenCalled();
  });

  it('has nothing to save for a row that is not being edited', async () => {
    const { result, patch } = setup();

    let saved = true;
    await act(async () => {
      saved = await result.current.saveRow(1);
    });

    expect(saved).toBe(false);
    expect(patch).not.toHaveBeenCalled();
  });

  it('puts what the server refused on the fields it names, and keeps the row open', async () => {
    const onSaveError = vi.fn();
    const refusal = {
      status: 422,
      data: { violations: [{ propertyPath: 'name', message: 'Ya existe.' }] },
    };
    const { result, patch } = setup({ onSaveError });
    patch.mockRejectedValue(refusal);

    act(() => result.current.startEdit({ id: 7, name: 'A', price: 5 }));

    let saved = true;
    await act(async () => {
      saved = await result.current.saveRow(7);
    });

    expect(saved).toBe(false);
    expect(result.current.rowErrors.get(7)).toEqual({ name: 'Ya existe.' });
    expect(result.current.isEditing(7)).toBe(true);
    expect(result.current.savingRows.size).toBe(0);
    expect(onSaveError).toHaveBeenCalledWith(7, refusal);
  });

  it('reports any other failure and keeps the row open without field errors', async () => {
    const onSaveError = vi.fn();
    const { result, patch } = setup({ onSaveError });
    patch.mockRejectedValue(new Error('offline'));

    act(() => result.current.startEdit({ id: 7, name: 'A', price: 5 }));
    await act(async () => {
      await result.current.saveRow(7);
    });

    expect(onSaveError).toHaveBeenCalledTimes(1);
    expect(result.current.rowErrors.has(7)).toBe(false);
    expect(result.current.isEditing(7)).toBe(true);
  });
});

describe('useInlineEdit — saving every row', () => {
  it('saves each row on its own and keeps open the ones that failed', async () => {
    const onSaveSuccess = vi.fn();
    const { result, patch } = setup({ onSaveSuccess });
    patch.mockImplementation((url: string) =>
      url.endsWith('/2') ? Promise.reject(new Error('offline')) : Promise.resolve({}),
    );

    act(() => {
      result.current.startEdit({ id: 1, name: 'A', price: 5 });
      result.current.startEdit({ id: 2, name: 'B', price: 6 });
    });

    let saved = false;
    await act(async () => {
      saved = await result.current.saveAll();
    });

    expect(saved).toBe(true);
    expect([...result.current.draftRows.keys()]).toEqual([2]);
    expect(onSaveSuccess).toHaveBeenCalledTimes(1);
  });

  it('says nothing was saved when every row failed', async () => {
    const onSaveSuccess = vi.fn();
    const { result, patch } = setup({ onSaveSuccess });
    patch.mockRejectedValue(new Error('offline'));

    act(() => result.current.startEdit({ id: 1, name: 'A', price: 5 }));

    let saved = true;
    await act(async () => {
      saved = await result.current.saveAll();
    });

    expect(saved).toBe(false);
    expect(onSaveSuccess).not.toHaveBeenCalled();
  });
});

describe('useInlineEdit — saving through the application', () => {
  it('hands every edited row to the application in one call and sends nothing itself', async () => {
    const onBatchSave = vi.fn().mockResolvedValue(undefined);
    const onSaveSuccess = vi.fn();
    const { result, patch } = setup({ onBatchSave, onSaveSuccess });

    act(() => {
      result.current.startEdit({ id: 1, name: 'A', price: 5 });
      result.current.startEdit({ id: 2, name: 'B', price: 6 });
    });

    let saved = false;
    await act(async () => {
      saved = await result.current.saveAll();
    });

    expect(saved).toBe(true);
    expect(onBatchSave).toHaveBeenCalledWith([
      { id: 1, name: 'A', price: 5 },
      { id: 2, name: 'B', price: 6 },
    ]);
    expect(patch).not.toHaveBeenCalled();
    expect(result.current.draftRows.size).toBe(0);
    expect(onSaveSuccess).toHaveBeenCalledTimes(1);
  });

  it('saves the whole batch when one row is saved', async () => {
    const onBatchSave = vi.fn().mockResolvedValue(undefined);
    const { result } = setup({ onBatchSave });

    act(() => {
      result.current.startEdit({ id: 1, name: 'A', price: 5 });
      result.current.startEdit({ id: 2, name: 'B', price: 6 });
    });
    await act(async () => {
      await result.current.saveRow(1);
    });

    expect(onBatchSave.mock.calls[0]?.[0]).toHaveLength(2);
  });

  it('hands over nothing while a row has a required field left empty', async () => {
    const onBatchSave = vi.fn();
    const { result } = setup({ onBatchSave });

    act(() => {
      result.current.startEdit({ id: 1, name: 'A', price: 5 });
      result.current.startEdit({ id: 2, name: '', price: 6 });
    });

    let saved = true;
    await act(async () => {
      saved = await result.current.saveAll();
    });

    expect(saved).toBe(false);
    expect(onBatchSave).not.toHaveBeenCalled();
    expect(result.current.rowErrors.get(2)).toEqual({ name: 'required' });
  });

  it('has nothing to hand over when no row is being edited', async () => {
    const onBatchSave = vi.fn();
    const { result } = setup({ onBatchSave });

    let saved = true;
    await act(async () => {
      saved = await result.current.saveAll();
    });

    expect(saved).toBe(false);
    expect(onBatchSave).not.toHaveBeenCalled();
  });

  it('keeps every row open and reports each one when the application fails', async () => {
    const failure = new Error('rejected');
    const onBatchSave = vi.fn().mockRejectedValue(failure);
    const onSaveError = vi.fn();
    const { result } = setup({ onBatchSave, onSaveError });

    act(() => {
      result.current.startEdit({ id: 1, name: 'A', price: 5 });
      result.current.startEdit({ id: 2, name: 'B', price: 6 });
    });

    let saved = true;
    await act(async () => {
      saved = await result.current.saveAll();
    });

    expect(saved).toBe(false);
    expect(result.current.draftRows.size).toBe(2);
    expect(result.current.savingRows.size).toBe(0);
    expect(onSaveError.mock.calls).toEqual([
      [1, failure],
      [2, failure],
    ]);
  });
});
