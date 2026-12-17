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
  const total = widths.reduce((sum, width) => sum + width, 0);
  if (total <= room) return all;

  const fitting: number[] = [];
  let used = moreWidth;
  for (const index of all) {
    if (used + widths[index] > room) break;
    fitting.push(index);
    used += widths[index];
  }
  if (activeIndex < 0 || fitting.includes(activeIndex)) return fitting;

  // Swap tabs out from the end until the active one fits, then fill what is left with the tabs after them.
  while (fitting.length > 0 && used + widths[activeIndex] > room) {
    used -= widths[fitting.pop()!];
  }
  const shown = [...fitting, activeIndex];
  used += widths[activeIndex];
  for (const index of all) {
    if (shown.includes(index) || used + widths[index] > room) continue;
    shown.push(index);
    used += widths[index];
  }
  return shown.sort((a, b) => a - b);
}
