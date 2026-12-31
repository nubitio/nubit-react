import { Button, Chip, TextField } from '@nubitio/ui';
import { useCoreTranslation } from '@nubitio/core';
import type { DataRecord } from '@nubitio/core';
import type { Field } from '../field/Field';
import { yesNoFilterLabel } from './yesNoFilterLabel';
import { getFilterOperatorLabel } from '../field/registry/filterHelpers';
import { splitBetweenValue } from '../field/registry/shared';
import { fieldKeyValue, fieldTextValue } from '../form/fieldOptionSource';
import type { DataGridViewOptions } from './DataGridViewOptions';
import { GridQuickFilters } from './GridQuickFilters';
import type { resolveQuickSearch } from './GridQuickSearch';
import type { GridQueryState } from './useGridQueryState';

interface GridFilterBarProps {
  options: DataGridViewOptions;
  query: Pick<
    GridQueryState,
    | 'filterInputs'
    | 'filterOperators'
    | 'searchInput'
    | 'setSearchInput'
    | 'clearFilter'
    | 'applyFilterInputDebounced'
    | 'replaceFilters'
  >;
  remoteOptions: Record<string, DataRecord[]>;
  /** The configured multi-field search, when the resource has one. */
  quickSearch: ReturnType<typeof resolveQuickSearch>;
  /** The single column the card view searches when no quick search is configured. */
  automaticSearchField: Field | undefined;
  quickFilterColumns: Field[];
  /** Shows the row with preset chips, the filters button and the active filters. */
  showShortcutBar: boolean;
  showFiltersButton: boolean;
  /** Show the bar with the Filters button even when the resource configured no shortcut fields. */
  filtersButtonOnItsOwn?: boolean;
  activeFilterCount: number;
  onOpenFilters: () => void;
  onClearFilters: () => void;
}

/** What sits between the toolbar and the rows: quick search, quick filters and filter shortcuts. */
export function GridFilterBar({
  options,
  query,
  remoteOptions,
  quickSearch,
  automaticSearchField,
  quickFilterColumns,
  showShortcutBar,
  showFiltersButton,
  filtersButtonOnItsOwn = false,
  activeFilterCount,
  onOpenFilters,
  onClearFilters,
}: GridFilterBarProps) {
  const { t } = useCoreTranslation();
  const {
    filterInputs,
    filterOperators,
    searchInput,
    setSearchInput,
    clearFilter,
    applyFilterInputDebounced,
    replaceFilters,
  } = query;
  const quickSearchValue = automaticSearchField
    ? (filterInputs[automaticSearchField.name] ?? '')
    : searchInput;
  const updateQuickSearch = (value: string) => {
    if (automaticSearchField) {
      if (value === '') clearFilter(automaticSearchField);
      else applyFilterInputDebounced(automaticSearchField, value);
    } else {
      setSearchInput(value);
    }
  };

  return (
    <>
      {(quickSearch || automaticSearchField || quickFilterColumns.length > 0) && (
        <div className="nb-datagrid__filter-bar">
          {(quickSearch || automaticSearchField) && (
            <div className="nb-datagrid__quick-search">
              <i
                className="ph ph-magnifying-glass nb-datagrid__quick-search-icon"
                aria-hidden="true"
              />
              <TextField
                type="search"
                className="nb-datagrid__quick-search-input"
                placeholder={
                  quickSearch?.placeholder ??
                  (automaticSearchField
                    ? t('grid.searchPlaceholder', { column: automaticSearchField.label })
                    : t('grid.quickSearch'))
                }
                aria-label={
                  automaticSearchField
                    ? t('grid.filterColumn', { column: automaticSearchField.label })
                    : (quickSearch?.placeholder ?? t('grid.quickSearch'))
                }
                value={quickSearchValue}
                onChange={(event) => updateQuickSearch(event.target.value)}
              />
              {quickSearchValue !== '' && (
                <button
                  type="button"
                  className="nb-datagrid__quick-search-clear"
                  aria-label={t('grid.clearFilter')}
                  onClick={() => updateQuickSearch('')}
                >
                  <i className="ph ph-x" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
          <GridQuickFilters
            fields={quickFilterColumns}
            values={filterInputs}
            operators={filterOperators}
            remoteOptions={remoteOptions}
            onChange={(field, next) =>
              replaceFilters(next, { ...filterOperators, [field.name]: '=' })
            }
          />
        </div>
      )}
      {(options.filterToolbarFields || filtersButtonOnItsOwn) && showShortcutBar && (
        <div className="nb-datagrid__filter-tools">
          <div
            className="nb-datagrid__filter-shortcuts"
            role="group"
            aria-label={t('grid.filters')}
          >
            {options.filterPresets?.map((preset) => (
              <Chip
                key={preset.key}
                label={preset.label}
                active={
                  filterInputs[preset.field] === preset.value &&
                  filterOperators[preset.field] === preset.operator
                }
                onClick={() => {
                  const next = { ...filterInputs };
                  if (
                    next[preset.field] === preset.value &&
                    filterOperators[preset.field] === preset.operator
                  )
                    delete next[preset.field];
                  else next[preset.field] = preset.value;
                  replaceFilters(next, { ...filterOperators, [preset.field]: preset.operator });
                }}
              />
            ))}
            {showFiltersButton && (
              <Button size="sm" onClick={onOpenFilters}>
                {t('grid.filters')}
                {activeFilterCount ? ` (${activeFilterCount})` : ''}
              </Button>
            )}
            {activeFilterCount > 0 && (
              <Button size="sm" variant="ghost" onClick={onClearFilters}>
                {t('grid.clearFilters')}
              </Button>
            )}
          </div>
          {activeFilterCount > 0 && (
            <div
              className="nb-datagrid__active-filters"
              role="group"
              aria-label={t('grid.activeFilters')}
            >
              {Object.entries(filterInputs)
                .filter(([, value]) => value.trim())
                .map(([name, value]) => {
                  const field = options.fields.find((item) => item.name === name);
                  if (!field) return null;
                  const choice = field.data?.find((item) => String(item.value) === value);
                  const remote = remoteOptions[name]?.find(
                    (item) => String(fieldKeyValue(field, item)) === value,
                  );
                  const operator = filterOperators[name];
                  const yesNo = yesNoFilterLabel(field, value, t);
                  const label =
                    choice?.text ??
                    yesNo ??
                    (remote && fieldTextValue(field, remote)) ??
                    (operator === 'between' ? splitBetweenValue(value).join(' – ') : value);
                  return (
                    <Button key={name} size="sm" variant="ghost" onClick={() => clearFilter(field)}>
                      {field.label}:{' '}
                      {operator !== undefined && operator !== '='
                        ? `${getFilterOperatorLabel(operator, t)} `
                        : ''}
                      {String(label)} <i className="ph ph-x" aria-hidden="true" />
                    </Button>
                  );
                })}
            </div>
          )}
        </div>
      )}
    </>
  );
}
