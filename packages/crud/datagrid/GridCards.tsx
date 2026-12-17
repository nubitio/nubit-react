import React, { memo, useEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react';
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
  /** Changes when the rows were replaced rather than added to; see useGridDataLoader. */
  rowsGeneration?: number;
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
  /** Closes the list: the end of an infinitely scrolled one. */
  footer?: ReactNode;
}

interface CardLayout {
  titleField: Field | undefined;
  primaryFields: Field[];
  secondaryFields: Field[];
}

interface CardHandlers {
  selectRow: (row: DataRecord) => void;
  openRow: (row: DataRecord) => void;
  buildRowActions: (row: DataRecord) => ResourceToolbarAction[];
  onToggleExpanded: (key: unknown) => void;
  onToggleCardExpanded: (key: unknown) => void;
  onToggleRowMenu: (key: unknown, rect: DOMRect, actions: ResourceToolbarAction[]) => void;
}

function resolveCardLayout(visibleFields: Field[]): CardLayout {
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
  return {
    titleField: cardTitleField,
    primaryFields: cardPrimaryFields,
    secondaryFields: cardSecondaryFields,
  };
}

interface GridCardProps {
  row: DataRecord;
  rowIndex: number;
  /** Not read: a new value makes the card read its row again. */
  rowsGeneration: number | undefined;
  selected: boolean;
  /** The detail grid is open. */
  expanded: boolean;
  /** The secondary fields are showing. */
  cardExpanded: boolean;
  options: DataGridViewOptions;
  idField: string;
  permissions: string[];
  remoteOptions: Record<string, DataRecord[]>;
  hasCheckbox: boolean;
  layout: CardLayout;
  /** Changes when an option that a card or its actions show does. */
  optionsToken: object;
  buildRowActions: (row: DataRecord) => ResourceToolbarAction[];
  handlers: RefObject<CardHandlers>;
}

/** Props that are new on every render of the grid; `optionsToken` stands in for them. */
const UNCOMPARED = new Set<keyof GridCardProps>(['options', 'buildRowActions']);

/** A card renders again only when what it shows changes. */
function sameCard(previous: GridCardProps, next: GridCardProps): boolean {
  return (Object.keys(next) as Array<keyof GridCardProps>).every(
    (name) => UNCOMPARED.has(name) || Object.is(previous[name], next[name]),
  );
}

/** One row as a card. Memoized: see the note on `handlers` in GridCards. */
const GridCard = memo(function GridCard({
  row,
  rowIndex,
  selected,
  expanded,
  cardExpanded,
  options,
  idField,
  permissions,
  remoteOptions,
  hasCheckbox,
  layout,
  buildRowActions,
  handlers,
}: GridCardProps) {
  const { t } = useCoreTranslation();
  const renderCardContent = options.cardView?.renderContent;
  const renderCardMedia = renderCardContent ? options.cardView?.renderMedia : undefined;
  const cardTitleField = layout.titleField;
  const cardPrimaryFields = layout.primaryFields;
  const cardSecondaryFields = layout.secondaryFields;
  const key = row[idField] ?? rowIndex;
  const splitActions = (actions: ResourceToolbarAction[]) => {
    const visible = actions.filter((a) => isToolbarActionVisible(a, permissions));
    const primary = options.cardView?.primaryActionKey
      ? visible.find((action) => action.key === options.cardView?.primaryActionKey)
      : undefined;
    return { visible, primary, menu: visible.filter((action) => action !== primary) };
  };
  const {
    visible: cardActions,
    primary: primaryCardAction,
    menu: cardMenuActions,
  } = splitActions(buildRowActions(row));
  // What a card shows of its actions is settled when it renders; what they do is asked for
  // again when the reader acts, since a card can outlive the render that built them.
  const currentActions = () => splitActions(handlers.current.buildRowActions(row));
  const detailFields =
    typeof options.detailFields === 'function' ? options.detailFields(row) : options.detailFields;
  const detailUrl = options.detailUrl?.replace('{id}', String(key));
  const cardMetaFields = cardExpanded
    ? [...cardPrimaryFields, ...cardSecondaryFields]
    : cardPrimaryFields;

  return (
    <li
      className={`nb-datagrid__card${selected ? ' nb-datagrid__card--selected' : ''}${renderCardMedia ? ' nb-datagrid__card--media' : ''}`}
    >
      <div
        className="nb-datagrid__card-body"
        role={renderCardContent ? undefined : 'button'}
        tabIndex={renderCardContent ? undefined : 0}
        aria-pressed={renderCardContent ? undefined : selected}
        onClick={renderCardContent ? undefined : () => handlers.current.selectRow(row)}
        onDoubleClick={renderCardContent ? undefined : () => handlers.current.openRow(row)}
        onKeyDown={
          renderCardContent
            ? undefined
            : (event) => {
                if (event.key === 'Enter') handlers.current.openRow(row);
              }
        }
      >
        {hasCheckbox && (
          <input
            type="checkbox"
            className="nb-datagrid__card-check"
            checked={selected}
            onChange={() => handlers.current.selectRow(row)}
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
                handlers.current.selectRow(row);
                handlers.current.openRow(row);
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
                handlers.current.onToggleCardExpanded(key);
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
                onClick={() => currentActions().primary?.onClick?.()}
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
                  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
                  handlers.current.onToggleRowMenu(key, rect, currentActions().menu);
                }}
              />
            )}
            {detailUrl && detailFields && (
              <button
                type="button"
                className={`nb-datagrid__expand-button${expanded ? ' is-expanded' : ''}`}
                aria-label={expanded ? t('grid.collapseDetail') : t('grid.expandDetail')}
                onClick={() => {
                  handlers.current.onToggleExpanded(key);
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
  );
}, sameCard);

/**
 * The card presentation of the grid's rows: the mobile layout, and the optional desktop card
 * view. Filtering and sorting live in the filter sheet.
 */
export function GridCards({
  options,
  rows,
  rowsGeneration,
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
  footer,
}: GridCardsProps) {
  const layout = useMemo(() => resolveCardLayout(visibleFields), [visibleFields]);
  const selectedKeySet = useMemo(() => new Set(selectedKeys), [selectedKeys]);
  const hasEditHandler = Boolean(options.onEdit);
  const hasViewHandler = Boolean(options.onView);
  const hasDeleteHandler = Boolean(options.onDelete);
  // The options object is new whenever the page renders. A card depends on these of its
  // members: how it is drawn, and which actions it offers.
  const optionsToken = useMemo(
    () => ({}),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the values are the point.
    [
      options.cardView,
      options.detailFields,
      options.detailUrl,
      options.rowActions,
      options.canEditRow,
      options.canDeleteRow,
      options.allowEdit,
      options.allowView,
      options.allowDelete,
      options.editDisabled,
      options.deleteDisabled,
      options.editMode,
      options.inlineRowActions,
      options.mode,
      options.events,
      hasEditHandler,
      hasViewHandler,
      hasDeleteHandler,
    ],
  );
  // The callbacks are new on every render of the grid. Cards reach them, when the reader
  // acts, through one ref that never changes, so a card renders again only when what it
  // shows does — adding a page to a long list then renders the new cards, not every card
  // above them.
  const handlers = useRef<CardHandlers>({
    selectRow,
    openRow,
    buildRowActions,
    onToggleExpanded,
    onToggleCardExpanded,
    onToggleRowMenu,
  });
  useEffect(() => {
    handlers.current = {
      selectRow,
      openRow,
      buildRowActions,
      onToggleExpanded,
      onToggleCardExpanded,
      onToggleRowMenu,
    };
  });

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
            const group = options.cardView?.groupBy?.(row);
            const previousGroup =
              rowIndex > 0 ? options.cardView?.groupBy?.(rows[rowIndex - 1]!) : undefined;
            const showGroup = group && group.key !== previousGroup?.key;

            return (
              <React.Fragment key={String(key)}>
                {showGroup && (
                  <li className="nb-datagrid__card-group" role="presentation">
                    <h2 className="nb-datagrid__card-group-title">{group.label}</h2>
                  </li>
                )}
                <GridCard
                  row={row}
                  rowIndex={rowIndex}
                  rowsGeneration={rowsGeneration}
                  selected={selectedKeySet.has(getRowKey(row, rowIndex))}
                  expanded={expandedKeys.has(key)}
                  cardExpanded={expandedCardKeys.has(key)}
                  options={options}
                  idField={idField}
                  permissions={permissions}
                  remoteOptions={remoteOptions}
                  hasCheckbox={hasCheckbox}
                  layout={layout}
                  optionsToken={optionsToken}
                  buildRowActions={buildRowActions}
                  handlers={handlers}
                />
              </React.Fragment>
            );
          })}
      {rows.length > 0 && footer}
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
