import React, { type RefObject } from 'react';
import { Button, IconButton } from '@nubitio/ui';
import { useCoreTranslation } from '@nubitio/core';
import type { DataRecord } from '@nubitio/core';
import type { Field } from '../field/Field';
import type { ResourceToolbarAction } from '../crud/ResourceConfig';
import { formatSummaryValue, resolveSummaryText } from '../summary';
import type { DataGridSummaryItem, DataGridViewOptions } from './DataGridViewOptions';
import { getCellText, renderCell } from './cellRendering';
import { DetailGridSection } from './DetailGridSection';
import { isDateLikeField } from './gridFieldUtils';
import { isToolbarActionVisible } from './gridToolbar';

interface GridCardsProps {
  options: DataGridViewOptions;
  rows: DataRecord[];
  isLoading: boolean;
  idField: string;
  getRowKey: (row: DataRecord, fallback?: string | number) => string | number;
  selectedKeys: unknown[];
  selectRow: (row: DataRecord) => void;
  openRow: (row: DataRecord) => void;
  buildRowActions: (row: DataRecord) => ResourceToolbarAction[];
  permissions: string[];
  visibleFields: Field[];
  remoteOptions: Record<string, DataRecord[]>;
  hasCheckbox: boolean;
  /** Rows whose detail grid is open. */
  expandedKeys: Set<unknown>;
  onToggleExpanded: (key: unknown) => void;
  /** Cards showing their secondary fields too. */
  expandedCardKeys: Set<unknown>;
  onToggleCardExpanded: (key: unknown) => void;
  onToggleRowMenu: (key: unknown, rect: DOMRect, actions: ResourceToolbarAction[]) => void;
  cardsRef: RefObject<HTMLUListElement | null>;
}

/**
 * The card presentation of the grid's rows: the mobile layout, and the optional desktop card
 * view. Filtering and sorting live in the filter sheet.
 */
export function GridCards({
  options,
  rows,
  isLoading,
  idField,
  getRowKey,
  selectedKeys,
  selectRow,
  openRow,
  buildRowActions,
  permissions,
  visibleFields,
  remoteOptions,
  hasCheckbox,
  expandedKeys,
  onToggleExpanded,
  expandedCardKeys,
  onToggleCardExpanded,
  onToggleRowMenu,
  cardsRef,
}: GridCardsProps) {
  const { t } = useCoreTranslation();
  const renderCardContent = options.cardView?.renderContent;
  const renderCardMedia = renderCardContent ? options.cardView?.renderMedia : undefined;
  // Card field resolution: explicit `cardRole` hints win; otherwise the first
  // non-date column becomes the title and the next four become primary rows.
  const cardFields = visibleFields.filter((field) => field.cardRole !== 'hidden');
  const cardTitleField =
    cardFields.find((field) => field.cardRole === 'title') ??
    cardFields.find((field) => field.cardRole !== 'secondary' && !isDateLikeField(field)) ??
    cardFields[0];
  const cardNonTitleFields = cardFields.filter((field) => field !== cardTitleField);
  const explicitPrimaryFields = cardNonTitleFields.filter((field) => field.cardRole === 'primary');
  const cardPrimaryFields =
    explicitPrimaryFields.length > 0
      ? explicitPrimaryFields
      : cardNonTitleFields.filter((field) => field.cardRole !== 'secondary').slice(0, 4);
  const cardSecondaryFields = cardNonTitleFields.filter(
    (field) => !cardPrimaryFields.includes(field),
  );

  return (
    <ul className="nb-datagrid__cards" aria-label={options.title} ref={cardsRef}>
      {rows.length === 0 && isLoading
        ? Array.from({ length: 6 }, (_, i) => (
            <li
              key={`card-skeleton-${i}`}
              className="nb-datagrid__card nb-datagrid__card--skeleton"
              aria-hidden="true"
            >
              <div className="nb-datagrid__skeleton-cell" style={{ width: '55%' }} />
              <div className="nb-datagrid__skeleton-cell" style={{ width: '85%' }} />
              <div className="nb-datagrid__skeleton-cell" style={{ width: '70%' }} />
            </li>
          ))
        : rows.map((row, rowIndex) => {
            const key = row[idField] ?? rowIndex;
            const selected = selectedKeys.includes(getRowKey(row, rowIndex));
            const cardActions = buildRowActions(row).filter((a) =>
              isToolbarActionVisible(a, permissions),
            );
            const primaryCardAction = options.cardView?.primaryActionKey
              ? cardActions.find((action) => action.key === options.cardView?.primaryActionKey)
              : undefined;
            const cardMenuActions = cardActions.filter((action) => action !== primaryCardAction);
            const group = options.cardView?.groupBy?.(row);
            const previousGroup =
              rowIndex > 0 ? options.cardView?.groupBy?.(rows[rowIndex - 1]!) : undefined;
            const showGroup = group && group.key !== previousGroup?.key;
            const detailFields =
              typeof options.detailFields === 'function'
                ? options.detailFields(row)
                : options.detailFields;
            const detailUrl = options.detailUrl?.replace('{id}', String(key));
            const expanded = expandedKeys.has(key);
            const cardExpanded = expandedCardKeys.has(key);
            const cardMetaFields = cardExpanded
              ? [...cardPrimaryFields, ...cardSecondaryFields]
              : cardPrimaryFields;

            return (
              <React.Fragment key={String(key)}>
                {showGroup && (
                  <li className="nb-datagrid__card-group" role="presentation">
                    <h2 className="nb-datagrid__card-group-title">{group.label}</h2>
                  </li>
                )}
                <li
                  key={String(key)}
                  className={`nb-datagrid__card${selected ? ' nb-datagrid__card--selected' : ''}${renderCardMedia ? ' nb-datagrid__card--media' : ''}`}
                >
                  <div
                    className="nb-datagrid__card-body"
                    role={renderCardContent ? undefined : 'button'}
                    tabIndex={renderCardContent ? undefined : 0}
                    aria-pressed={renderCardContent ? undefined : selected}
                    onClick={renderCardContent ? undefined : () => selectRow(row)}
                    onDoubleClick={renderCardContent ? undefined : () => openRow(row)}
                    onKeyDown={
                      renderCardContent
                        ? undefined
                        : (event) => {
                            if (event.key === 'Enter') openRow(row);
                          }
                    }
                  >
                    {hasCheckbox && (
                      <input
                        type="checkbox"
                        className="nb-datagrid__card-check"
                        checked={selected}
                        onChange={() => selectRow(row)}
                        onClick={(event) => event.stopPropagation()}
                        aria-label={t('grid.selectRow')}
                      />
                    )}
                    <div className="nb-datagrid__card-content">
                      {renderCardContent && (
                        <button
                          type="button"
                          className="nb-datagrid__card-open"
                          aria-label={
                            cardTitleField
                              ? getCellText(
                                  cardTitleField,
                                  row,
                                  remoteOptions[cardTitleField.name],
                                  t('common.yes'),
                                  t('common.no'),
                                )
                              : String(key)
                          }
                          onClick={() => {
                            selectRow(row);
                            openRow(row);
                          }}
                        >
                          {renderCardMedia && (
                            <span className="nb-datagrid__card-media">
                              {renderCardMedia({ row, rowIndex, selected })}
                            </span>
                          )}
                          <span className="nb-datagrid__card-copy">
                            {renderCardContent({ row, rowIndex, selected })}
                          </span>
                        </button>
                      )}
                      {!renderCardContent && cardTitleField && (
                        <div className="nb-datagrid__card-title">
                          {renderCell(
                            cardTitleField,
                            row,
                            rowIndex,
                            0,
                            remoteOptions[cardTitleField.name],
                            t('common.yes'),
                            t('common.no'),
                          )}
                        </div>
                      )}
                      {!renderCardContent && cardMetaFields.length > 0 && (
                        <dl className="nb-datagrid__card-meta">
                          {cardMetaFields.map((field, metaIndex) => (
                            <div key={field.name} className="nb-datagrid__card-meta-row">
                              <dt>{field.label}</dt>
                              <dd>
                                {renderCell(
                                  field,
                                  row,
                                  rowIndex,
                                  metaIndex + 1,
                                  remoteOptions[field.name],
                                  t('common.yes'),
                                  t('common.no'),
                                )}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      )}
                      {!renderCardContent && cardSecondaryFields.length > 0 && (
                        <button
                          type="button"
                          className="nb-datagrid__card-more"
                          aria-expanded={cardExpanded}
                          onClick={(event) => {
                            event.stopPropagation();
                            onToggleCardExpanded(key);
                          }}
                          onDoubleClick={(event) => event.stopPropagation()}
                        >
                          <i
                            className={`ph ${cardExpanded ? 'ph-caret-up' : 'ph-caret-down'}`}
                            aria-hidden="true"
                          />
                          <span>{cardExpanded ? t('grid.showLess') : t('grid.showMore')}</span>
                        </button>
                      )}
                    </div>
                    {(cardActions.length > 0 || Boolean(detailUrl && detailFields)) && (
                      <div
                        className="nb-datagrid__card-side"
                        onClick={(event) => event.stopPropagation()}
                        onDoubleClick={(event) => event.stopPropagation()}
                      >
                        {primaryCardAction && (
                          <Button
                            size="sm"
                            variant={primaryCardAction.type === 'danger' ? 'danger' : 'primary'}
                            disabled={primaryCardAction.disabled || !primaryCardAction.onClick}
                            title={primaryCardAction.hint}
                            onClick={primaryCardAction.onClick}
                          >
                            {primaryCardAction.text}
                          </Button>
                        )}
                        {cardMenuActions.length > 0 && (
                          <IconButton
                            icon="ph ph-dots-three-vertical"
                            label={t('grid.buttonActions')}
                            onClick={(event) => {
                              event.stopPropagation();
                              const rect = (
                                event.currentTarget as HTMLElement
                              ).getBoundingClientRect();
                              onToggleRowMenu(key, rect, cardMenuActions);
                            }}
                          />
                        )}
                        {detailUrl && detailFields && (
                          <button
                            type="button"
                            className={`nb-datagrid__expand-button${expanded ? ' is-expanded' : ''}`}
                            aria-label={
                              expanded ? t('grid.collapseDetail') : t('grid.expandDetail')
                            }
                            onClick={() => {
                              onToggleExpanded(key);
                            }}
                          >
                            <i
                              className={`ph ${expanded ? 'ph-caret-down' : 'ph-caret-right'}`}
                              aria-hidden="true"
                            />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  {expanded && detailUrl && detailFields && (
                    <div className="nb-datagrid__card-detail">
                      <DetailGridSection fields={detailFields} url={detailUrl} />
                    </div>
                  )}
                </li>
              </React.Fragment>
            );
          })}
    </ul>
  );
}

interface GridCardSummaryProps {
  summaryFields: DataGridSummaryItem[];
  gridSummary?: Record<string, unknown> | null;
  rows: DataRecord[];
}

/** Grid totals under the cards, where there is no table footer to carry them. */
export function GridCardSummary({ summaryFields, gridSummary, rows }: GridCardSummaryProps) {
  return (
    <div className="nb-datagrid__card-summary">
      {summaryFields.map((item, index) => (
        <div key={index} className="nb-datagrid__card-summary-item">
          {item.label && <span className="nb-datagrid__summary-label">{item.label}</span>}
          <span className="nb-datagrid__summary-value">
            {item.column && gridSummary && item.column in gridSummary
              ? formatSummaryValue(gridSummary[item.column], item)
              : resolveSummaryText(rows, item)}
          </span>
        </div>
      ))}
    </div>
  );
}
