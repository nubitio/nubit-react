/**
 * Which tabs (by index, in their order) fit in `room` pixels, given each tab's width. When some do not fit, room
 * is kept for a "Más" trigger of `moreWidth`, and the active tab stays in sight by taking the place of the last ones
 * that fit; any room left goes to the next tabs that fit in it.
 */
export function fitTabs(
  widths: number[],
  room: number,
  moreWidth: number,
  activeIndex: number,
): number[] {
  const all = widths.map((_, index) => index);
  const widthOf = (index: number): number => widths[index] ?? 0;
  const total = widths.reduce((sum, width) => sum + width, 0);
  if (total <= room) return all;

  const fitting: number[] = [];
  let used = moreWidth;
  for (const index of all) {
    if (used + widthOf(index) > room) break;
    fitting.push(index);
    used += widthOf(index);
  }
  // An active index that names no tab is no active tab: making room for it used to add up to NaN, which showed
  // every tab, and handed back an index nothing can be drawn for.
  if (activeIndex < 0 || activeIndex >= widths.length || fitting.includes(activeIndex)) {
    return fitting;
  }

  // Swap tabs out from the end until the active one fits, then fill what is left with the tabs after them.
  while (fitting.length > 0 && used + widthOf(activeIndex) > room) {
    used -= widthOf(fitting.pop()!);
  }
  const shown = [...fitting, activeIndex];
  used += widthOf(activeIndex);
  for (const index of all) {
    if (shown.includes(index) || used + widthOf(index) > room) continue;
    shown.push(index);
    used += widthOf(index);
  }
  return shown.sort((a, b) => a - b);
}
