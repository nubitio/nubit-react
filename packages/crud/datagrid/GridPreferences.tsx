import { createContext, useContext, type ReactNode } from 'react';

/**
 * How a person likes their tables, kept by the app (for example in their account): grids read it, and the
 * filter sheet lets them change it. Without a provider grids behave as their resource says.
 */
export interface GridPreferences {
  /**
   * Show the filter row under the column headers. `undefined` follows the resource. A resource that turns the
   * row off (`filterRow: false`) keeps it off whatever the person prefers.
   */
  filterRow?: boolean;
  /** Called when the person switches the filter row from the filter sheet. Omit it to hide the switch. */
  onFilterRowChange?: (filterRow: boolean) => void;
  /**
   * For apps whose chrome already names the list (a top bar with the section and its tabs): on a computer the
   * search, the quick filters and the toolbar share one row, and the list's heading is kept for screen readers
   * only. On a laptop that leaves the rows about 90px more.
   */
  controlsInOneRow?: boolean;
}

const GridPreferencesContext = createContext<GridPreferences>({});

export function GridPreferencesProvider({
  value,
  children,
}: {
  value: GridPreferences;
  children: ReactNode;
}) {
  return (
    <GridPreferencesContext.Provider value={value}>{children}</GridPreferencesContext.Provider>
  );
}

export function useGridPreferences(): GridPreferences {
  return useContext(GridPreferencesContext);
}

/** Whether a table shows its header filter row: the resource allows it, then the person decides. */
export function resolveHeaderFilterRow(
  resourceFilterRow: boolean | undefined,
  preferences: GridPreferences,
): boolean {
  if (resourceFilterRow === false) return false;
  return preferences.filterRow ?? resourceFilterRow ?? true;
}
