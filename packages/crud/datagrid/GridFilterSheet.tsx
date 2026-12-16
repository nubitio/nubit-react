import type { ReactNode } from 'react';
import { AppDialog, AppDropdown, Button, IconButton, Toggle } from '@nubitio/ui';
import { useCoreTranslation } from '@nubitio/core';
import type { DataRecord } from '@nubitio/core';
import type { Field } from '../field/Field';
import { GridFilterCell, type GridFilterCellQuery } from './GridFilterCell';
import type { GridQueryState } from './useGridQueryState';

interface GridFilterSheetProps {
  open: boolean;
  onClose: () => void;
  query: GridFilterCellQuery & Pick<GridQueryState, 'sort' | 'sortBy' | 'toggleSortDirection'>;
  /** Filterable fields, in the order the sheet lists them. */
  fields: Field[];
  sortableFields: Field[];
  remoteOptions: Record<string, DataRecord[]>;
  activeFilterCount: number;
  onClearFilters: () => void;
  beforeToolbar?: () => ReactNode;
  /** The switch for the filter row under the column headers, when the person may change it. */
  filterRow?: { checked: boolean; onChange: (checked: boolean) => void };
}

/** Filters and sorting in a dialog: the only filter surface on mobile and in card view. */
export function GridFilterSheet({
  open,
  onClose,
  query,
  fields,
  sortableFields,
  remoteOptions,
  activeFilterCount,
  onClearFilters,
  beforeToolbar,
  filterRow,
}: GridFilterSheetProps) {
  const { t } = useCoreTranslation();
  const { sort, sortBy, toggleSortDirection } = query;
  return (
    <AppDialog
      open={open}
      title={t('grid.filters')}
      onClose={onClose}
      width={640}
      rootClassName="nb-datagrid-filter-dialog-root"
      className="nb-datagrid-filter-dialog"
      bodyClassName="nb-datagrid__sheet-body"
      footerClassName="nb-datagrid__sheet-footer"
      footer={
        <>
          <Button variant="secondary" onClick={onClearFilters} disabled={activeFilterCount === 0}>
            {t('grid.clearFilters')}
          </Button>
          <Button variant="primary" onClick={onClose}>
            {t('grid.done')}
          </Button>
        </>
      }
    >
      {beforeToolbar && (
        <div className="nb-datagrid__sheet-field nb-datagrid__sheet-presets">{beforeToolbar()}</div>
      )}
      {sortableFields.length > 0 && (
        <div className="nb-datagrid__sheet-field">
          <span className="nb-datagrid__sheet-label">{t('grid.sortBy')}</span>
          <div className="nb-datagrid__sheet-sort">
            <AppDropdown
              id="nb-datagrid-mobile-sort"
              value={sort[0]?.selector ?? ''}
              options={[
                { value: '', label: t('grid.sortNone') },
                ...sortableFields.map((field) => ({
                  value: field.name,
                  label: field.label,
                })),
              ]}
              onChange={(value) => sortBy(value || null)}
              showFieldLabel={false}
            />
            <IconButton
              icon={`ph ${sort[0]?.desc ? 'ph-sort-descending' : 'ph-sort-ascending'}`}
              label={sort[0]?.desc ? t('grid.sortDescending') : t('grid.sortAscending')}
              disabled={!sort[0]}
              onClick={toggleSortDirection}
            />
          </div>
        </div>
      )}
      {fields.map((field) => (
        <div key={field.name} className="nb-datagrid__sheet-field">
          <span className="nb-datagrid__sheet-label">{field.label}</span>
          <GridFilterCell field={field} query={query} remoteOptions={remoteOptions[field.name]} />
        </div>
      ))}
      {filterRow && (
        <div className="nb-datagrid__sheet-field nb-datagrid__sheet-filter-row">
          <Toggle
            checked={filterRow.checked}
            onChange={filterRow.onChange}
            label={t('grid.showFilterRow')}
            size="sm"
          />
        </div>
      )}
    </AppDialog>
  );
}
