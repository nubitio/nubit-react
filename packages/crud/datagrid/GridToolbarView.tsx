import { useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { ContextMenu, IconButton, SegmentedControl } from '@nubitio/ui';
import { useCoreTranslation } from '@nubitio/core';
import type { DataGridViewOptions } from './DataGridViewOptions';
import { normalizeIcon, type resolveInlineEditToolbar } from './gridFieldUtils';
import {
  buildToolbar,
  isToolbarActionVisible,
  renderToolbarButton,
  SelectionActionsMenu,
} from './gridToolbar';
import type { UseInlineEditResult } from './useInlineEdit';
import { useToolbarOverflow } from './useToolbarOverflow';

interface GridToolbarViewProps {
  options: DataGridViewOptions;
  isMobile: boolean;
  /** The grid is the page: the title is a heading and utility actions carry their text. */
  pageAppearance: boolean;
  /** The app's chrome names the list: the heading stays for screen readers, out of sight. */
  headingForScreenReadersOnly?: boolean;
  recordRangeLabel: string;
  canShowDesktopCards: boolean;
  desktopView: 'table' | 'cards';
  onDesktopViewChange: (view: 'table' | 'cards') => void;
  permissions: string[];
  onAdd: () => void;
  /** False when the add action is a floating button instead. */
  showAddButton: boolean;
  exportAction: { onClick: () => void; canExport: boolean; isExporting: boolean };
  selectedCount: number;
  /** Shows the funnel button that opens the filter sheet. */
  showFilterButton: boolean;
  activeFilterCount: number;
  onOpenFilters: () => void;
  inlineEditToolbar: ReturnType<typeof resolveInlineEditToolbar>;
  hasPendingInlineEdits: boolean;
  inlineEdit: Pick<UseInlineEditResult, 'discardAll' | 'saveAll'>;
  onRefresh: () => void;
}

/** The grid toolbar: title, view switch, primary, selection and utility actions. */
export function GridToolbarView({
  options,
  isMobile,
  pageAppearance,
  headingForScreenReadersOnly = false,
  recordRangeLabel,
  canShowDesktopCards,
  desktopView,
  onDesktopViewChange,
  permissions,
  onAdd,
  showAddButton,
  exportAction,
  selectedCount,
  showFilterButton,
  activeFilterCount,
  onOpenFilters,
  inlineEditToolbar,
  hasPendingInlineEdits,
  inlineEdit,
  onRefresh,
}: GridToolbarViewProps) {
  const { t } = useCoreTranslation();
  const navigate = useNavigate();
  const toolbarRef = useRef<HTMLDivElement>(null);
  const toolbar = buildToolbar(options, t, onAdd, showAddButton, exportAction);
  const utilityActions = (toolbar.utility ?? []).filter((action) =>
    isToolbarActionVisible(action, permissions),
  );
  const overflowCount = useToolbarOverflow(
    toolbarRef,
    utilityActions.length,
    options.toolbar?.maxInlineUtility,
  );
  const inlineUtility = utilityActions.slice(0, utilityActions.length - overflowCount);
  const overflowUtility = utilityActions.slice(utilityActions.length - overflowCount);
  const bulkSelection =
    options.bulkActions?.map((action, index) => ({
      key: action.key,
      text: action.label,
      icon: action.icon,
      group: 'bulk',
      groupLabel: index === 0 ? t('grid.bulkActionsGroup') : undefined,
      onClick: () => options.onBulkAction?.(action),
    })) ?? [];

  const selectionActions = [...bulkSelection, ...(toolbar.selection ?? [])];

  return (
    <div className="nb-datagrid__toolbar" ref={toolbarRef}>
      {options.hasBackButton && (
        <IconButton
          icon="ph ph-arrow-left"
          label={t('grid.back')}
          onClick={() => (options.onBack ? options.onBack() : navigate(-1))}
        />
      )}
      {(options.mode === 'full' || !options.mode) && options.headingVisible !== false ? (
        pageAppearance ? (
          <div
            className={`nb-datagrid__heading${headingForScreenReadersOnly ? ' nb-datagrid__heading--sr-only' : ''}`}
          >
            <h1>{options.title}</h1>
            {/* The pager already says it; the heading only when there is no pager. */}
            {!(options.paging ?? true) && <p>{recordRangeLabel}</p>}
          </div>
        ) : (
          <div
            className={`grid-header${headingForScreenReadersOnly ? ' nb-datagrid__heading--sr-only' : ''}`}
          >
            {options.title}
          </div>
        )
      ) : null}
      {!isMobile && options.beforeToolbar?.()}
      {!isMobile && canShowDesktopCards && (
        <SegmentedControl
          size="sm"
          ariaLabel={t('grid.presentation')}
          value={desktopView}
          onChange={(value) => {
            onDesktopViewChange(value);
          }}
          options={[
            { value: 'table', label: t('grid.tableView') },
            { value: 'cards', label: t('grid.cardsView') },
          ]}
        />
      )}
      <div className="nb-datagrid__toolbar-spacer" />
      {toolbar.primary
        ?.filter((action) => isToolbarActionVisible(action, permissions))
        .map((action, index) => renderToolbarButton(action, index))}
      <SelectionActionsMenu
        actionsLabel={t('grid.buttonActions')}
        selectedCount={selectedCount}
        actions={selectionActions}
        permissions={permissions}
      />
      {inlineUtility.map((action, index) =>
        renderToolbarButton(action, index, action.iconOnly === true || !pageAppearance || isMobile),
      )}
      {overflowUtility.length > 0 && (
        <ContextMenu
          triggerLabel={t('grid.buttonActions')}
          items={overflowUtility.map((action) => {
            const icon = normalizeIcon(action.icon);
            return {
              label: action.text || action.hint || '',
              icon: icon ? `ph ${icon}` : undefined,
              disabled: action.disabled,
              danger: action.type === 'danger',
              onClick: action.onClick,
            };
          })}
        />
      )}
      {showFilterButton && (
        <span className="nb-datagrid__mobile-filter">
          <IconButton icon="ph ph-funnel" label={t('grid.filters')} onClick={onOpenFilters} />
          {activeFilterCount > 0 && (
            <span className="nb-datagrid__mobile-filter-badge" aria-hidden="true">
              {activeFilterCount}
            </span>
          )}
        </span>
      )}
      {inlineEditToolbar?.revert && hasPendingInlineEdits && (
        <IconButton
          className="nb-datagrid__toolbar-icon-action nb-datagrid__toolbar-icon-action--revert"
          icon="ph ph-arrow-counter-clockwise"
          label={t('grid.inlineRevertChanges')}
          onClick={() => inlineEdit.discardAll()}
        />
      )}
      {inlineEditToolbar?.save && hasPendingInlineEdits && (
        <IconButton
          className="nb-datagrid__toolbar-icon-action nb-datagrid__toolbar-icon-action--save"
          icon="ph ph-floppy-disk"
          label={t('grid.inlineSaveChanges')}
          onClick={() => void inlineEdit.saveAll()}
        />
      )}
      {toolbar.showRefresh !== false && (options.refreshPlacement ?? 'toolbar') === 'toolbar' && (
        <IconButton
          icon="ph ph-arrow-clockwise"
          label={t('grid.buttonRefresh')}
          onClick={onRefresh}
        />
      )}
    </div>
  );
}
