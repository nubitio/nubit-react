import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { CoreHttpClient, DataRecord } from '@nubitio/core';
import type { Field } from '../field/Field';
import type { BackendAdapter } from '../adapter/BackendAdapter';
import { HydraAdapter } from '../adapter/HydraAdapter';
import { FieldType } from '../field/FieldType';
import { serializeFormFields } from '../form/serializeFormData';

/** Fields that are safe to edit inline (identity/readonly/file types are excluded). */
export function canEditFieldInline(field: Field): boolean {
  return (
    !field.isIdentity &&
    !field.readonly &&
    field.type !== FieldType.FILE &&
    field.visibleOnForm !== false
  );
}

export interface InlineEditOptions {
  /** 'row' = single row at a time; 'batch' = multiple rows simultaneously. */
  mode: 'row' | 'batch';
  url: string;
  idField: string;
  adapter?: BackendAdapter;
  httpClient: CoreHttpClient;
  fields: Field[];
  onSaveSuccess?: () => void;
  onSaveError?: (key: unknown, err: unknown) => void;
  onBatchSave?: (rows: DataRecord[]) => void | Promise<void>;
}

export interface ActiveCell {
  key: unknown;
  fieldName: string;
}

export interface UseInlineEditResult {
  draftRows: Map<unknown, DataRecord>;
  savingRows: Set<unknown>;
  rowErrors: Map<unknown, Record<string, string>>;
  activeCell: ActiveCell | null;
  isEditing: (key: unknown) => boolean;
  isCellActive: (key: unknown, fieldName: string) => boolean;
  isCellDirty: (key: unknown, fieldName: string, original: DataRecord) => boolean;
  hasDraftChanges: (key: unknown, original: DataRecord) => boolean;
  startEdit: (row: DataRecord) => void;
  startCellEdit: (row: DataRecord, fieldName: string) => void;
  stopCellEdit: () => void;
  cancelEdit: (key: unknown) => void;
  discardAll: () => void;
  updateDraft: (key: unknown, fieldName: string, value: unknown) => void;
  saveRow: (key: unknown) => Promise<boolean>;
  saveAll: () => Promise<boolean>;
}

function valuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null && b == null) return true;
  if (a == null || b == null) return false;
  const numA = Number(a);
  const numB = Number(b);
  if (!Number.isNaN(numA) && !Number.isNaN(numB)) {
    return numA === numB;
  }
  return String(a) === String(b);
}

export function useInlineEdit({
  mode,
  url,
  idField,
  adapter = HydraAdapter,
  httpClient,
  fields,
  onSaveSuccess,
  onSaveError,
  onBatchSave,
}: InlineEditOptions): UseInlineEditResult {
  const [draftRows, setDraftRows] = useState<Map<unknown, DataRecord>>(new Map());
  const [savingRows, setSavingRows] = useState<Set<unknown>>(new Set());
  const [rowErrors, setRowErrors] = useState<Map<unknown, Record<string, string>>>(new Map());
  const [activeCell, setActiveCell] = useState<ActiveCell | null>(null);

  // Stable refs so async callbacks always see the latest values without
  // needing to be recreated on every render.
  const draftRowsRef = useRef(draftRows);
  useLayoutEffect(() => {
    draftRowsRef.current = draftRows;
  }, [draftRows]);

  const optsRef = useRef({
    url,
    idField,
    adapter,
    httpClient,
    fields,
    onSaveSuccess,
    onSaveError,
    onBatchSave,
  });
  useLayoutEffect(() => {
    optsRef.current = {
      url,
      idField,
      adapter,
      httpClient,
      fields,
      onSaveSuccess,
      onSaveError,
      onBatchSave,
    };
  }, [adapter, fields, httpClient, idField, onBatchSave, onSaveError, onSaveSuccess, url]);

  const isEditing = useCallback((key: unknown) => draftRows.has(key), [draftRows]);

  const isCellActive = useCallback(
    (key: unknown, fieldName: string) =>
      activeCell != null && activeCell.key === key && activeCell.fieldName === fieldName,
    [activeCell],
  );

  const isCellDirty = useCallback(
    (key: unknown, fieldName: string, original: DataRecord) => {
      const draft = draftRows.get(key);
      if (!draft) return false;
      return !valuesEqual(draft[fieldName], original[fieldName]);
    },
    [draftRows],
  );

  const hasDraftChanges = useCallback(
    (key: unknown, original: DataRecord) => {
      const draft = draftRows.get(key);
      if (!draft) return false;
      return optsRef.current.fields.some(
        (field) =>
          canEditFieldInline(field) && !valuesEqual(draft[field.name], original[field.name]),
      );
    },
    [draftRows],
  );

  const startEdit = useCallback(
    (row: DataRecord) => {
      const key = row[optsRef.current.idField];
      setDraftRows((prev) => {
        // 'row' mode: replace all; 'batch' mode: accumulate
        const base: [unknown, DataRecord][] = mode === 'row' ? [] : Array.from(prev.entries());
        return new Map([...base, [key, { ...row }]]);
      });
      setRowErrors((prev) => {
        const next = new Map(prev);
        next.delete(key);
        return next;
      });
      setActiveCell(null);
    },
    [mode],
  );

  const startCellEdit = useCallback(
    (row: DataRecord, fieldName: string) => {
      const key = row[optsRef.current.idField];
      setDraftRows((prev) => {
        const existing = prev.get(key);
        const base: [unknown, DataRecord][] = mode === 'row' ? [] : Array.from(prev.entries());
        const withoutKey = base.filter(([entryKey]) => entryKey !== key);
        return new Map([...withoutKey, [key, existing ? { ...existing } : { ...row }]]);
      });
      setRowErrors((prev) => {
        const next = new Map(prev);
        next.delete(key);
        return next;
      });
      setActiveCell({ key, fieldName });
    },
    [mode],
  );

  const stopCellEdit = useCallback(() => {
    setActiveCell(null);
  }, []);

  const cancelEdit = useCallback((key: unknown) => {
    setDraftRows((prev) => {
      const next = new Map(prev);
      next.delete(key);
      return next;
    });
    setRowErrors((prev) => {
      const next = new Map(prev);
      next.delete(key);
      return next;
    });
    setActiveCell((current) => (current?.key === key ? null : current));
  }, []);

  const discardAll = useCallback(() => {
    setDraftRows(new Map());
    setRowErrors(new Map());
    setActiveCell(null);
  }, []);

  const updateDraft = useCallback((key: unknown, fieldName: string, value: unknown) => {
    setDraftRows((prev) => {
      const current = prev.get(key);
      if (!current) return prev;
      const next = new Map(prev);
      next.set(key, { ...current, [fieldName]: value });
      return next;
    });
  }, []);

  // Returns true on success so saveAll can count successes.
  const doSaveRow = useCallback(async (key: unknown): Promise<boolean> => {
    const {
      url: u,
      adapter: a,
      httpClient: http,
      fields: fs,
      onSaveError: onErr,
    } = optsRef.current;
    const draft = draftRowsRef.current.get(key);
    if (!draft) return false;

    // Required-field validation
    const errors: Record<string, string> = {};
    fs.forEach((field) => {
      if (!canEditFieldInline(field)) return;
      if (field.required && (draft[field.name] == null || draft[field.name] === '')) {
        errors[field.name] = 'required';
      }
    });
    if (Object.keys(errors).length > 0) {
      setRowErrors((prev) => new Map(prev).set(key, errors));
      return false;
    }

    setSavingRows((prev) => new Set([...prev, key]));

    const editableFields = fs.filter(canEditFieldInline);
    const serialized = serializeFormFields(draft, editableFields, {
      uploadedFiles: [],
      adapter: a,
      getFieldValue: (name) => draft[name],
    });
    // A PATCH carries what a person could change here and nothing else. The draft is the whole row
    // as it was loaded: its identity, read-only values and relations that arrived as embedded
    // objects. Sent back untouched, such a relation is refused by API Platform as a nested document,
    // and a value somebody else changed meanwhile would be written over with the old one.
    const body: DataRecord = {};
    editableFields.forEach((field) => {
      if (field.name in serialized) body[field.name] = serialized[field.name];
    });

    try {
      await http.patch(a.buildItemUrl(u, key as string | number), body);
      setDraftRows((prev) => {
        const next = new Map(prev);
        next.delete(key);
        return next;
      });
      setRowErrors((prev) => {
        const next = new Map(prev);
        next.delete(key);
        return next;
      });
      return true;
    } catch (err: unknown) {
      onErr?.(key, err);
      // Map 422 violations onto field-level errors
      if (
        typeof err === 'object' &&
        err !== null &&
        'status' in err &&
        (err as { status: number }).status === 422 &&
        'data' in err
      ) {
        const data = (err as { data: unknown }).data;
        if (typeof data === 'object' && data !== null && 'violations' in data) {
          const violations =
            (data as { violations: Array<{ propertyPath: string; message: string }> }).violations ??
            [];
          const fieldErrors: Record<string, string> = {};
          violations.forEach((v) => {
            fieldErrors[v.propertyPath] = v.message;
          });
          setRowErrors((prev) => new Map(prev).set(key, fieldErrors));
        }
      }
      return false;
    } finally {
      setSavingRows((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  }, []);

  const validateDraft = useCallback((key: unknown, draft: DataRecord, fs: Field[]): boolean => {
    const errors: Record<string, string> = {};
    fs.forEach((field) => {
      if (!canEditFieldInline(field)) return;
      if (field.required && (draft[field.name] == null || draft[field.name] === '')) {
        errors[field.name] = 'required';
      }
    });
    if (Object.keys(errors).length === 0) return true;
    setRowErrors((prev) => new Map(prev).set(key, errors));
    return false;
  }, []);

  const doSaveBatch = useCallback(async (): Promise<boolean> => {
    const { fields: fs, onBatchSave: saveBatch, onSaveError: onErr } = optsRef.current;
    if (!saveBatch) return false;

    const entries = Array.from(draftRowsRef.current.entries());
    if (entries.length === 0) return false;
    if (!entries.every(([key, draft]) => validateDraft(key, draft, fs))) return false;

    const keys = entries.map(([key]) => key);
    setSavingRows((prev) => new Set([...prev, ...keys]));

    try {
      await saveBatch(entries.map(([, draft]) => ({ ...draft })));
      setDraftRows(new Map());
      setRowErrors(new Map());
      return true;
    } catch (err: unknown) {
      keys.forEach((key) => onErr?.(key, err));
      return false;
    } finally {
      setSavingRows((prev) => {
        const next = new Set(prev);
        keys.forEach((key) => next.delete(key));
        return next;
      });
    }
  }, [validateDraft]);

  const saveRow = useCallback(
    async (key: unknown): Promise<boolean> => {
      if (optsRef.current.onBatchSave) {
        const ok = await doSaveBatch();
        if (ok) optsRef.current.onSaveSuccess?.();
        return ok;
      }
      const ok = await doSaveRow(key);
      if (ok) optsRef.current.onSaveSuccess?.();
      return ok;
    },
    [doSaveBatch, doSaveRow],
  );

  const saveAll = useCallback(async (): Promise<boolean> => {
    if (optsRef.current.onBatchSave) {
      const ok = await doSaveBatch();
      if (ok) optsRef.current.onSaveSuccess?.();
      return ok;
    }
    const keys = Array.from(draftRowsRef.current.keys());
    const results = await Promise.allSettled(keys.map((key) => doSaveRow(key)));
    const anySuccess = results.some(
      (r) => r.status === 'fulfilled' && (r as PromiseFulfilledResult<boolean>).value,
    );
    if (anySuccess) optsRef.current.onSaveSuccess?.();
    return anySuccess;
  }, [doSaveBatch, doSaveRow]);

  return {
    draftRows,
    savingRows,
    rowErrors,
    activeCell,
    isEditing,
    isCellActive,
    isCellDirty,
    hasDraftChanges,
    startEdit,
    startCellEdit,
    stopCellEdit,
    cancelEdit,
    discardAll,
    updateDraft,
    saveRow,
    saveAll,
  };
}
