import './NativeFormView.scss';

import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';

import { useCoreHttpClient, useCoreRuntime, useEvents, useCoreTranslation } from '@nubitio/core';
import { FieldType } from '../field/FieldType';
import type { DataRecord } from '@nubitio/core';
import { useResourceStoreFactory } from '../data/ResourceStore';
import { FORM_ERRORS_EVENT, FORM_EVENTS } from './FormEvents';
import { buildEmptyRow, normalizeFormData } from './FormDataTransform';
import { loadDetailRows } from './loadDetailRows';
import { buildFormLayoutModel } from './FormLayoutModel';
import { buildFieldColSpanContext, type FieldColSpanContext } from './resolveFieldColSpan';
import type { FormDataRecord } from './FormDataSnapshot';
import type { FormHandle } from './FormHandle';
import type { FormViewOptions } from './FormViewOptions';
import { useFormSubmit } from './useFormSubmit';
import { useFormValidation } from './useFormValidation';
import { mapApiViolations } from './FormApiViolations';
import { createRemoteSource, fieldKeyValue, optionSourceKey } from './fieldOptionSource';
import type { FormControlContext } from '../field/registry/FieldTypeModule';
import { useFormState } from './useFormState';
import { hasVisibleFormFields } from './formFieldVisibility';
import { isEmptyValue, useViewportWidth, validateField } from './formViewHelpers';
import { FormLayoutView } from './FormLayoutView';
import { NativeDetailGrid } from './NativeDetailGrid';

type EventRowPayload = FormDataRecord & { row?: FormDataRecord };

export const NativeFormView = forwardRef<FormHandle, FormViewOptions>((options, ref) => {
  const { t } = useCoreTranslation();
  const { notify } = useCoreRuntime();
  const httpClient = useCoreHttpClient();
  const resourceStoreFactory = useResourceStoreFactory();
  const [on, emit] = useEvents();
  const instanceId = useId();
  const scopedFormErrorsEvent = `${FORM_ERRORS_EVENT}:${instanceId}`;
  const {
    accessors,
    upsertUploadedFile,
    formData,
    detailRows,
    fieldState,
    setFieldState,
    errors,
    setErrors,
    detailErrors,
    setDetailErrors,
    setNextFormData,
    setNextDetailRows,
    setFieldValue,
    clearDetailCellError,
    setEditMode,
    resetUploadSession,
    setExistingMedia,
    clearExistingMedia,
    resetPrependData,
  } = useFormState({ fields: options.fields, onFieldDataChanged: options.onFieldDataChanged });

  const [remoteOptions, setRemoteOptions] = useState<Record<string, DataRecord[]>>({});
  const [activeTab, setActiveTab] = useState(0);
  const [actionSession, setActionSession] = useState(0);
  const appliedOperationRef = useRef<string | null>(null);

  const formElement = useRef<HTMLDivElement>(null);
  const [focusRequest, setFocusRequest] = useState<{ name: string } | null>(null);
  useLayoutEffect(() => {
    if (!focusRequest) return;
    const control = Array.from(
      formElement.current?.querySelectorAll<HTMLElement>('[id]') ?? [],
    ).find((element) => element.id === `nb-form-${focusRequest.name}`);
    if (!control) return;
    let section = control.closest('details');
    while (section) {
      section.open = true;
      section = section.parentElement?.closest('details') ?? null;
    }
    control.focus();
    control.scrollIntoView?.({ block: 'nearest' });
  }, [focusRequest]);

  const fields = options.fields;
  const detailPropertyName = options.detailPropertyName ?? 'items';
  const computedFieldNames = useMemo(
    () => fields.filter((field) => field.computed !== undefined).map((field) => field.name),
    [fields],
  );
  const viewportWidth = useViewportWidth();
  const formLayoutModel = useMemo(
    () => buildFormLayoutModel(fields, options.formLayout, t('form.groupOther')),
    [fields, options.formLayout, t],
  );
  /** Whether the form shows this field's control, so an error on it can be marked there. */
  const isFieldOnForm = useCallback(
    (name: string) =>
      fields.some(
        (field) =>
          field.name === name &&
          !field.isIdentity &&
          field.visibleOnForm !== false &&
          !field.hidden &&
          !fieldState[name]?.hidden,
      ),
    [fields, fieldState],
  );

  const focusError = useCallback(
    (fieldErrors: Record<string, string>) => {
      const name = Object.keys(fieldErrors).find(
        (name) =>
          isFieldOnForm(name) &&
          !fields.some((field) => field.name === name && field.disabled) &&
          !fieldState[name]?.disabled,
      );
      if (!name) return false;
      if (formLayoutModel.type === 'tabs') {
        const groups = [
          ...formLayoutModel.tabs,
          ...(formLayoutModel.overflow ? [formLayoutModel.overflow] : []),
        ];
        const index = groups.findIndex((group) =>
          group.fields.some((field) => field.name === name),
        );
        if (index >= 0) setActiveTab(index);
      }
      setFocusRequest({ name });
      return true;
    },
    [fields, fieldState, formLayoutModel, isFieldOnForm],
  );

  const focusErrorRef = useRef(focusError);
  focusErrorRef.current = focusError;

  // A server violation on a field the form does not show (hidden on this operation, or not a
  // form field at all) has nowhere to be marked; name it in the toast instead of leaving the
  // person with "some field is invalid" and nothing highlighted.
  const describeOffFormErrors = useCallback(
    (fieldErrors: Record<string, string>) =>
      Object.entries(fieldErrors)
        .filter(([name]) => !isFieldOnForm(name))
        .map(([name, message]) => {
          const label = fields.find((field) => field.name === name)?.label || name;
          return `${label}: ${message}`;
        }),
    [fields, isFieldOnForm],
  );
  const describeOffFormErrorsRef = useRef(describeOffFormErrors);
  describeOffFormErrorsRef.current = describeOffFormErrors;
  const optionFields = useMemo(
    () => [...fields, ...(options.detailFields ?? [])],
    [fields, options.detailFields],
  );
  const baseColSpanContext = useMemo<FieldColSpanContext>(
    () =>
      buildFieldColSpanContext({
        presentationMode: options.presentationContext?.presentationMode ?? 'dialog',
        drawerWidth: options.presentationContext?.drawerWidth,
        dialogWidth: options.presentationContext?.dialogWidth,
        viewportWidth: options.presentationContext?.viewportWidth ?? viewportWidth,
        containerWidth: options.presentationContext?.containerWidth,
        hasTabs: options.presentationContext?.hasTabs ?? formLayoutModel.type === 'tabs',
        hasMasterDetail: options.presentationContext?.hasMasterDetail ?? !!options.detailFields,
      }),
    [formLayoutModel.type, options.detailFields, options.presentationContext, viewportWidth],
  );

  const notifyDetailRowsMutated = useCallback(() => {
    emit(FORM_EVENTS.ROW_UPDATED, accessors.getDetailRows());
  }, [accessors, emit]);

  // A CRUD page mounts its form closed (operation null) next to the grid. Its option lists
  // load when the form is first put to use, not with the page, and each list is asked for
  // once: a re-render that rebuilds the fields with the same source does not repeat it.
  const optionsIdle = options.operation === null;
  const loadedOptionSources = useRef(new Map<string, string>());
  useEffect(() => {
    if (optionsIdle) return;
    optionFields.forEach((field) => {
      if (field.type !== FieldType.ENTITY && field.type !== FieldType.TAGS) return;
      if (!field.url) {
        setRemoteOptions((current) => ({ ...current, [field.name]: field.data ?? [] }));
        return;
      }
      const prependData = accessors.getPrependData(field.name);
      const sourceKey = optionSourceKey(field, prependData);
      if (sourceKey !== null && loadedOptionSources.current.get(field.name) === sourceKey) return;
      if (sourceKey === null) loadedOptionSources.current.delete(field.name);
      else loadedOptionSources.current.set(field.name, sourceKey);
      const source = createRemoteSource(field, httpClient, resourceStoreFactory, prependData);
      source
        .load({ take: 50 })
        .then((result) => {
          setRemoteOptions((current) => ({ ...current, [field.name]: result.data }));
          const only = result.data[0];
          if (
            field.autoSelectIfSingle &&
            result.data.length === 1 &&
            only !== undefined &&
            isEmptyValue(accessors.getFieldValue(field.name))
          ) {
            setFieldValue(field.name, fieldKeyValue(field, only));
          }
        })
        .catch(() => {
          // A failed list is asked for again the next time the form is used.
          if (loadedOptionSources.current.get(field.name) === sourceKey) {
            loadedOptionSources.current.delete(field.name);
          }
          setRemoteOptions((current) => ({ ...current, [field.name]: field.data ?? [] }));
        });
    });
  }, [
    accessors,
    httpClient,
    optionFields,
    optionsIdle,
    options.operationVersion,
    resourceStoreFactory,
    setFieldValue,
  ]);

  useEffect(() => {
    fields.forEach((field) => {
      const optionsForField = remoteOptions[field.name];
      const only = optionsForField?.[0];
      if (
        !field.autoSelectIfSingle ||
        optionsForField?.length !== 1 ||
        only === undefined ||
        !isEmptyValue(accessors.getFieldValue(field.name))
      )
        return;
      setFieldValue(field.name, fieldKeyValue(field, only));
    });
  }, [accessors, fields, formData, remoteOptions, setFieldValue]);

  const validateForm = useCallback(() => {
    const nextErrors: Record<string, string> = {};
    options.fields.forEach((field) => {
      const state = fieldState[field.name];
      if (
        field.isIdentity ||
        state?.validationEnabled === false ||
        state?.hidden === true ||
        field.hidden ||
        field.visibleOnForm === false
      )
        return;

      let value = accessors.getFieldValue(field.name);
      if (field.type === FieldType.FILE) {
        const uploaded = accessors.getUploadedFile(field.name);
        const hasExisting = accessors.getExistingMedia(field.name) !== null;
        value = uploaded?.iri != null || (hasExisting && uploaded === undefined) ? 'present' : null;
      }

      const error = validateField(field, value, accessors.getFormData(), t);
      if (error) nextErrors[field.name] = error;
    });
    setErrors(nextErrors);
    focusError(nextErrors);
    setDetailErrors({});
    return Object.keys(nextErrors).length === 0;
  }, [accessors, fieldState, focusError, options.fields, setDetailErrors, setErrors, t]);

  const validate = useFormValidation({
    accessors: {
      getDetailRowCount: () => accessors.getDetailRows().length,
      getDetailRows: accessors.getDetailRows,
      hasPendingDetailEdits: () => false,
      validateForm,
    },
    detailFields: options.detailFields,
    detailNoDataText: options.requiredDetail ? t('form.detailRequired') : t('form.detailEmpty'),
    requiredDetail: options.requiredDetail,
    validationErrorText: t('form.validationError'),
    notifyFormErrors: false,
  });

  const { handleSave, handleDelete } = useFormSubmit(
    {
      url: options.url,
      detailUrl: options.detailUrl,
      fields: options.fields,
      detailFields: options.detailFields,
      detailPropertyName,
      format: options.format,
      events: options.events,
      formErrorsEvent: scopedFormErrorsEvent,
      httpClient,
      adapter: options.adapter,
      onSaveSuccess: options.onSaveSuccess,
      onSaveError: options.onSaveError,
      onDeleteSuccess: options.onDeleteSuccess,
      onDeleteError: options.onDeleteError,
      onLoadingChange: options.onLoadingChange,
    },
    accessors,
    emit,
    validate,
  );

  const handleSaveRef = useRef(handleSave);
  handleSaveRef.current = handleSave;
  const handleDeleteRef = useRef(handleDelete);
  handleDeleteRef.current = handleDelete;

  const captureExistingMedia = useCallback(
    (row: FormDataRecord) => {
      const nextMedia: Record<string, FormDataRecord> = {};
      options.fields.forEach((field) => {
        if (field.type !== FieldType.FILE) return;
        const raw = row[field.name];
        if (raw && typeof raw === 'object') {
          nextMedia[field.name] = raw as FormDataRecord;
        }
      });
      setExistingMedia(nextMedia);
    },
    [options.fields, setExistingMedia],
  );

  const applyAddPayload = useCallback(
    (payload: EventRowPayload | undefined) => {
      resetUploadSession();
      setExistingMedia({});
      setErrors({});
      setDetailErrors({});
      setNextDetailRows([]);
      resetPrependData();
      const row = payload
        ? normalizeFormData(payload, options.fields, options.adapter, accessors.getPrependDataMap())
        : buildEmptyRow(options.fields);
      setNextFormData(row);
      options.fields.forEach((field) => {
        const value = row[field.name];
        if (value !== undefined) {
          void (field.onChange as ((value: unknown) => void | Promise<void>) | undefined)?.(value);
        }
      });
      if (payload && Array.isArray(payload[detailPropertyName])) {
        setNextDetailRows(payload[detailPropertyName] as FormDataRecord[]);
      }
      setEditMode(false);
    },
    [
      accessors,
      detailPropertyName,
      options.adapter,
      options.fields,
      resetPrependData,
      resetUploadSession,
      setEditMode,
      setErrors,
      setExistingMedia,
      setDetailErrors,
      setNextDetailRows,
      setNextFormData,
    ],
  );

  const applyEditPayload = useCallback(
    (payload: { row: FormDataRecord }) => {
      resetPrependData();
      captureExistingMedia(payload.row);
      const row = normalizeFormData(
        payload.row,
        options.fields,
        options.adapter,
        accessors.getPrependDataMap(),
      );
      resetUploadSession();
      setErrors({});
      setDetailErrors({});
      setNextFormData(row);
      setEditMode(true);

      const idField = options.fields.find((field) => field.isIdentity)?.name ?? '';
      const detailId = row[idField];
      const detailUrl =
        typeof detailId === 'string' || typeof detailId === 'number'
          ? options.detailUrl?.replace('{id}', String(detailId))
          : undefined;
      if (!detailUrl) return;

      emit(FORM_EVENTS.LOADING, true);
      loadDetailRows(httpClient, detailUrl, options.adapter)
        .then((rows) => setNextDetailRows(rows))
        .finally(() => emit(FORM_EVENTS.LOADING, false));
    },
    [
      accessors,
      captureExistingMedia,
      emit,
      httpClient,
      options.adapter,
      options.detailUrl,
      options.fields,
      resetPrependData,
      resetUploadSession,
      setDetailErrors,
      setEditMode,
      setErrors,
      setNextDetailRows,
      setNextFormData,
    ],
  );

  useEffect(() => {
    if (!options.operation) {
      appliedOperationRef.current = null;
      return;
    }
    const operationKey = `${options.operation}:${options.operationVersion ?? 0}`;
    if (appliedOperationRef.current === operationKey) return;
    appliedOperationRef.current = operationKey;

    if (options.operation === 'add') {
      applyAddPayload(options.rowData ?? undefined);
      return;
    }
    if (options.operation === 'edit' && options.rowData) {
      applyEditPayload({ row: options.rowData });
    }
  }, [
    applyAddPayload,
    applyEditPayload,
    options.operation,
    options.operationVersion,
    options.rowData,
  ]);

  useEffect(() => {
    const subs = [
      on<unknown>(scopedFormErrorsEvent, (formErrors) => {
        const mapped = mapApiViolations(
          formErrors,
          detailPropertyName,
          t('validation.defaultError'),
        );
        // Violations without a propertyPath (a general/root-level error — e.g. a domain
        // exception synthesized by useFormSubmit as a single unassigned message) carry the
        // only description of what went wrong; show it verbatim instead of the generic
        // "some field is invalid" copy, which would otherwise be actively misleading.
        const focused = focusErrorRef.current(mapped.fieldErrors);
        const messages = [
          ...mapped.unassigned,
          ...describeOffFormErrorsRef.current(mapped.fieldErrors),
        ];
        if (!focused || messages.length > 0 || Object.keys(mapped.detailErrors).length > 0) {
          notify(messages.length > 0 ? messages.join(' ') : t('form.validationError'), 'error');
        }
        setErrors((current) => {
          return { ...current, ...mapped.fieldErrors };
        });
        setDetailErrors(mapped.detailErrors);
      }),
    ];

    if (options.events?.ADD)
      subs.push(
        on(options.events.ADD, (payload: EventRowPayload | undefined) => {
          setActionSession((session) => session + 1);
          applyAddPayload(payload);
        }),
      );
    if (options.events?.EDIT) {
      subs.push(
        on(options.events.EDIT, (payload: { row: FormDataRecord }) => {
          setActionSession((session) => session + 1);
          applyEditPayload(payload);
        }),
      );
    }
    if (options.events?.DELETE)
      subs.push(
        on(options.events.DELETE, (payload: { row: FormDataRecord }) =>
          handleDeleteRef.current(payload),
        ),
      );
    if (options.events?.SAVE) subs.push(on(options.events.SAVE, () => handleSaveRef.current()));

    return () => subs.forEach((sub) => sub.unsubscribe());
    // scopedFormErrorsEvent is stable (from useId); all other values here are either stable
    // or accessed through refs, so a single mount subscription is correct.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopedFormErrorsEvent]);

  useEffect(() => {
    if (computedFieldNames.length === 0 || !options.computedValues) return;
    let changed = false;
    const nextData = { ...accessors.getFormData() };
    computedFieldNames.forEach((name) => {
      if (
        Object.prototype.hasOwnProperty.call(options.computedValues, name) &&
        nextData[name] !== options.computedValues?.[name]
      ) {
        nextData[name] = options.computedValues?.[name];
        changed = true;
      }
    });
    if (changed) setNextFormData(nextData);
  }, [accessors, computedFieldNames, options.computedValues, setNextFormData]);

  useImperativeHandle(
    ref,
    () => ({
      getFormData: accessors.getFormData,
      getFieldValue: accessors.getFieldValue,
      setFieldValue,
      getDetailData: accessors.getDetailRows,
      setDetailData: setNextDetailRows,
      saveDetailData: () => undefined,
      reloadDetailData: () => undefined,
      setValues: (data) => {
        resetPrependData();
        setNextFormData(
          normalizeFormData(data, options.fields, undefined, accessors.getPrependDataMap()),
        );
      },
      save: () => handleSaveRef.current(),
      deleteRow: (row) => handleDeleteRef.current({ row }),
      setReadonly: (field, value) =>
        setFieldState((current) => ({
          ...current,
          [field]: { ...current[field], readonly: value },
        })),
      setDisabled: (field, value) =>
        setFieldState((current) => ({
          ...current,
          [field]: { ...current[field], disabled: value },
        })),
      enableValidation: (field) =>
        setFieldState((current) => ({
          ...current,
          [field]: { ...current[field], validationEnabled: true },
        })),
      disableValidation: (field) =>
        setFieldState((current) => ({
          ...current,
          [field]: { ...current[field], validationEnabled: false },
        })),
      setError: (field, message) => setErrors((current) => ({ ...current, [field]: message })),
      showField: (field) =>
        setFieldState((current) => ({ ...current, [field]: { ...current[field], hidden: false } })),
      hideField: (field) =>
        setFieldState((current) => ({ ...current, [field]: { ...current[field], hidden: true } })),
      validate,
      setIsEdit: (value) => setEditMode(value),
    }),
    [
      accessors,
      options.fields,
      resetPrependData,
      setEditMode,
      setErrors,
      setFieldState,
      setFieldValue,
      setNextDetailRows,
      setNextFormData,
      validate,
    ],
  );

  const controlContext: FormControlContext = {
    actionScopeKey: `${actionSession}:${options.operation ?? 'idle'}:${options.operationVersion ?? 0}`,
    httpClient,
    t,
    remoteOptions,
    getPrependData: accessors.getPrependData,
    getFieldValue: accessors.getFieldValue,
    getExistingMedia: accessors.getExistingMedia,
    clearExistingMedia,
    upsertUploadedFile,
  };

  const detailGrid = options.detailFields ? (
    <NativeDetailGrid
      allowAdding={options.allowAdding}
      allowDeleting={options.allowDeleting}
      allowUpdating={options.allowUpdating}
      detailFields={options.detailFields}
      detailErrors={detailErrors}
      httpClient={httpClient}
      onClearCellError={clearDetailCellError}
      onRowsMutated={notifyDetailRowsMutated}
      prependData={accessors.getPrependDataMap()}
      remoteOptions={remoteOptions}
      rows={detailRows}
      summary={options.detailSummary}
      onRowsChange={setNextDetailRows}
    />
  ) : null;

  const layoutView = (
    <FormLayoutView
      layout={formLayoutModel}
      formData={formData}
      fieldState={fieldState}
      errors={errors}
      editable={options.editable}
      setFieldValue={setFieldValue}
      controlContext={controlContext}
      baseColSpanContext={baseColSpanContext}
      activeTab={activeTab}
      onActiveTabChange={setActiveTab}
    />
  );

  const presentationMode = options.presentationContext?.presentationMode ?? 'dialog';
  const hasMasterFields = hasVisibleFormFields(fields, fieldState);
  const isDetailOnly = Boolean(options.detailFields) && !hasMasterFields;
  const formClassName = [
    'nb-form',
    options.detailFields ? 'nb-form--with-detail' : '',
    isDetailOnly ? 'nb-form--detail-only' : '',
    `nb-form--${presentationMode}`,
    formLayoutModel.type === 'columns' ? 'nb-form--columns' : '',
    options.className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div ref={formElement} className={formClassName}>
      {options.detailFields ? (
        <div className="nb-form__master-detail">
          {hasMasterFields && <div className="nb-form__master-panel">{layoutView}</div>}
          <div className="nb-form__detail-panel">{detailGrid}</div>
        </div>
      ) : (
        layoutView
      )}
    </div>
  );
});

NativeFormView.displayName = 'NativeFormView';
