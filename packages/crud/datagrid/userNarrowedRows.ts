/**
 * Whether the person narrowed the rows themselves: a filter they typed or picked, or a search.
 *
 * The resource's fixed filter does not count. A screen that lists only transfers, or only one
 * supplier's returns, filters every request; with no rows yet it must say there is nothing (and
 * offer to create the first one), not "no results for these filters" with no filter in sight and
 * nothing to clear.
 */
export function userNarrowedRows(
  activeFilterCount: number,
  searchValue: string | undefined,
): boolean {
  return activeFilterCount > 0 || (searchValue ?? '').trim() !== '';
}
