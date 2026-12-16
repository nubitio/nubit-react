import React from 'react';
import { useCoreTranslation } from '@nubitio/core';
import { Field } from '../field/Field';
import type { FormControlContext } from '../field/registry/FieldTypeModule';
import { getFieldTypeModule } from '../field/registry/registry';
import type { FormDataRecord } from './FormDataSnapshot';
import type { FormLayoutGroup, FormLayoutModel } from './FormLayoutModel';
import {
  resolveFieldsColSpans,
  type ColSpan,
  type FieldColSpanContext,
} from './resolveFieldColSpan';
import type { useFormState } from './useFormState';

type FormStateResult = ReturnType<typeof useFormState>;

function colSpanStyle(span: ColSpan): React.CSSProperties {
  return { '--nb-form-col': String(span) } as React.CSSProperties;
}

function resolveTabIcon(icon?: string): string | undefined {
  if (!icon) return undefined;
  if (icon.startsWith('ph ')) return icon;
  if (icon.startsWith('ph-')) return `ph ${icon}`;
  return `ph ph-${icon}`;
}

interface FormLayoutViewProps {
  layout: FormLayoutModel;
  formData: FormDataRecord;
  fieldState: FormStateResult['fieldState'];
  errors: FormStateResult['errors'];
  /** False renders every control read-only. */
  editable?: boolean;
  setFieldValue: FormStateResult['setFieldValue'];
  controlContext: FormControlContext;
  baseColSpanContext: FieldColSpanContext;
  activeTab: number;
  onActiveTabChange: (index: number) => void;
}

/** The master fields of a form, laid out as a flat grid, tabs, sections or two columns. */
export function FormLayoutView({
  layout: formLayout,
  formData,
  fieldState,
  errors,
  editable,
  setFieldValue,
  controlContext,
  baseColSpanContext,
  activeTab,
  onActiveTabChange,
}: FormLayoutViewProps) {
  const { t } = useCoreTranslation();

  const renderField = (field: Field, span: ColSpan) => {
    const state = fieldState[field.name] ?? {};
    if (field.isIdentity || !field.visibleOnForm || field.hidden || state.hidden) return null;
    const value = formData[field.name];
    const readOnly = editable === false || (state.readonly ?? field.readonly ?? false);
    const disabled = state.disabled ?? field.disabled;
    const error = errors[field.name];
    const errorClass = error ? ' is-error' : '';
    const actionClass = field.onClick ? ' nb-form__control--action' : '';
    const commonProps = {
      className: `nb-form__control${actionClass}${errorClass}`,
      disabled,
      id: `nb-form-${field.name}`,
      name: field.name,
      onClick: field.onClick,
      readOnly,
      required: field.required,
      'aria-invalid': Boolean(error) || undefined,
      'aria-describedby':
        [
          field.helpText ? `nb-form-${field.name}-hint` : undefined,
          error ? `nb-form-${field.name}-error` : undefined,
        ]
          .filter(Boolean)
          .join(' ') || undefined,
    };

    const typeModule = getFieldTypeModule(field.type);
    let control: React.ReactNode;
    if (field.contentRender && typeof field.contentRender === 'function') {
      control = field.contentRender({ data: formData, value });
    } else {
      control = typeModule.ControlRender({
        field,
        value,
        error,
        errorClass,
        disabled,
        readOnly,
        commonProps,
        setFieldValue,
        ctx: controlContext,
      });
    }

    return (
      <div key={field.name} className="nb-form__field" style={colSpanStyle(span)}>
        {!typeModule.rendersOwnLabel && (
          <label
            className={`nb-form__label${field.required ? ' nb-form__label--required' : ''}`}
            htmlFor={`nb-form-${field.name}`}
          >
            {field.label}
          </label>
        )}
        {control}
        {field.helpText && (
          <span className="nb-form__hint" id={`nb-form-${field.name}-hint`}>
            {field.helpText}
          </span>
        )}
        {error && (
          <span className="nb-form__error" id={`nb-form-${field.name}-error`}>
            <i className="ph ph-warning-circle" aria-hidden="true" />
            {error}
          </span>
        )}
      </div>
    );
  };

  const renderFields = (
    visibleFields: Field[],
    layoutContext?: Partial<FieldColSpanContext>,
    singleColumn = false,
  ) => {
    const spans = resolveFieldsColSpans(visibleFields, {
      ...baseColSpanContext,
      ...layoutContext,
    });
    return (
      <div className="nb-form__grid">
        {visibleFields.map((field) =>
          renderField(field, singleColumn ? 12 : (spans.get(field.name) ?? 12)),
        )}
      </div>
    );
  };

  const renderGroup = (group: FormLayoutGroup, singleColumn = false, sideTitle = false) => {
    if (sideTitle && !group.collapsible) {
      return (
        <section key={group.label} className="nb-form__section nb-form__section--side-title">
          <div className="nb-form__section-head">
            <h3 className="nb-form__section-title">{group.label}</h3>
            {group.description && (
              <p className="nb-form__section-description">{group.description}</p>
            )}
          </div>
          <div className="nb-form__section-content">
            {renderFields(group.fields, { avoidOrphanFields: group.avoidOrphanFields })}
            {group.renderAfter?.(formData)}
          </div>
        </section>
      );
    }
    if (group.collapsible) {
      return (
        <details
          key={group.label}
          className="nb-form__section nb-form__section--collapsible"
          open={!group.defaultCollapsed}
        >
          <summary className="nb-form__section-summary">
            <span className="nb-form__section-title">{group.label}</span>
            <i className="ph ph-caret-down nb-form__section-caret" aria-hidden="true" />
          </summary>
          <div className="nb-form__section-body">
            {group.description && (
              <p className="nb-form__section-description">{group.description}</p>
            )}
            {renderFields(
              group.fields,
              { avoidOrphanFields: group.avoidOrphanFields },
              singleColumn,
            )}
            {group.renderAfter?.(formData)}
          </div>
        </details>
      );
    }
    return (
      <section key={group.label} className="nb-form__section">
        <h3 className="nb-form__section-title">{group.label}</h3>
        {group.description && <p className="nb-form__section-description">{group.description}</p>}
        {renderFields(group.fields, { avoidOrphanFields: group.avoidOrphanFields }, singleColumn)}
        {group.renderAfter?.(formData)}
      </section>
    );
  };

  const renderLayout = (layout: FormLayoutModel) => {
    if (layout.type === 'tabs') {
      const groups = [...layout.tabs, ...(layout.overflow ? [layout.overflow] : [])];
      const current = groups[activeTab] ?? groups[0];
      const tabPanelId = current ? `nb-form-tabpanel-${current.label}` : undefined;

      return (
        <div className="nb-form__tabs">
          <div className="nb-form__tabs-nav" role="tablist" aria-label={t('form.tabsAriaLabel')}>
            {groups.map((group, index) => {
              const tabIcon = resolveTabIcon(group.icon);
              const isActive = index === activeTab;

              return (
                <button
                  key={group.label}
                  type="button"
                  role="tab"
                  id={`nb-form-tab-${group.label}`}
                  aria-selected={isActive}
                  aria-controls={isActive ? tabPanelId : undefined}
                  className={`nb-form__tab-button${isActive ? ' nb-form__tab-button--active' : ''}`}
                  onClick={() => onActiveTabChange(index)}
                >
                  {tabIcon && <i className={tabIcon} aria-hidden="true" />}
                  <span>{group.label}</span>
                </button>
              );
            })}
          </div>
          {current && (
            <div
              className="nb-form__tabs-body"
              role="tabpanel"
              id={tabPanelId}
              aria-labelledby={`nb-form-tab-${current.label}`}
            >
              {renderFields(current.fields)}
            </div>
          )}
        </div>
      );
    }
    if (layout.type === 'sections') {
      return (
        <>
          {layout.sections.map((group) => renderGroup(group))}
          {layout.overflow && renderGroup(layout.overflow)}
        </>
      );
    }
    if (layout.type === 'columns') {
      const sideTitles = layout.sectionTitles === 'side';
      return (
        <>
          {layout.renderHeader && (
            <div className="nb-form__record-header">{layout.renderHeader(formData)}</div>
          )}
          <div className="nb-form__columns">
            <div className={`nb-form__column${sideTitles ? ' nb-form__column--side-titles' : ''}`}>
              {layout.main.map((group) => renderGroup(group, false, sideTitles))}
              {layout.overflow && renderGroup(layout.overflow, false, sideTitles)}
            </div>
            <div className="nb-form__column nb-form__column--aside">
              {layout.aside.map((group) => renderGroup(group, true))}
            </div>
          </div>
        </>
      );
    }
    return renderFields(layout.fields);
  };

  return <>{renderLayout(formLayout)}</>;
}
