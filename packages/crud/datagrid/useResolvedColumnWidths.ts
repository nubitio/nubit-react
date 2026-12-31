import { useLayoutEffect, useMemo, useState, type RefObject } from 'react';
import type { Field } from '../field/Field';
import { CHECKBOX_COL_WIDTH, DETAIL_COL_WIDTH, getColumnWidth } from './gridLayoutUtils';

/** The width of the element the table lives in, tracked as it resizes. */
export function useContainerWidth(wrapRef: RefObject<HTMLElement | null>): number {
  const [containerWidth, setContainerWidth] = useState(0);

  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;

    const observer = new ResizeObserver(([entry]) => {
      if (entry) setContainerWidth(entry.contentRect.width);
    });
    observer.observe(wrap);
    setContainerWidth(wrap.clientWidth);
    return () => observer.disconnect();
  }, [wrapRef]);

  return containerWidth;
}

interface ResolvedColumnWidthsInput {
  visibleFields: Field[];
  /** Widths the user set by dragging a column edge. */
  colWidths: Record<string, number>;
  autoColWidths: Record<string, number>;
  hasCheckbox: boolean;
  hasDetail: boolean;
  hasRowActions: boolean;
  containerWidth: number;
  actionsColWidth: number;
}

// Distribute container space proportionally among data columns only.
// The actions column (fixed UI chrome) is excluded from stretching — it always
// stays at ACTIONS_COL_WIDTH regardless of how wide the container gets.
//
// Deliberately one-directional: columns stretch to fill extra space when
// content is narrower than the container, but never shrink below their
// natural (manual/explicit/auto-measured) width when content is wider.
// Shrinking used to cram every column into the viewport, which fought
// widths that were set (explicitly, via drag-resize, or via content
// auto-width) specifically to fit their content — the frequent result was
// wrapped, uneven-height rows. Letting the row overflow instead is what
// drives the horizontal scrollbar below the grid (DevExtreme-style, see
// .nb-datagrid__hscroll) — that scrollbar already existed but rarely
// triggered because shrinking almost always won the fight to stay within
// the container first.
//
// Always resolves every visible field to a concrete number (manual >
// explicit > auto-measured > minWidth > default, per getColumnWidth) —
// never falls back to returning the raw (usually near-empty) colWidths
// state, which would silently drop the auto-measured width right when it
// matters most (the overflow/scroll case).
export function useResolvedColumnWidths({
  visibleFields,
  colWidths,
  autoColWidths,
  hasCheckbox,
  hasDetail,
  hasRowActions,
  containerWidth,
  actionsColWidth,
}: ResolvedColumnWidthsInput): Record<string, number> {
  return useMemo(() => {
    const bases = visibleFields.map((f) => getColumnWidth(f, colWidths, autoColWidths));

    if (visibleFields.length === 0 || containerWidth <= 0) {
      const result: Record<string, number> = {};
      visibleFields.forEach((f, i) => {
        result[f.name] = bases[i]!;
      });
      return result;
    }

    const dataTotal = bases.reduce((sum, width) => sum + width, 0);
    const fixedTotal =
      (hasCheckbox ? CHECKBOX_COL_WIDTH : 0) +
      (hasDetail ? DETAIL_COL_WIDTH : 0) +
      (hasRowActions ? actionsColWidth : 0);
    const available = Math.max(0, containerWidth - fixedTotal);
    const extra = Math.max(0, available - dataTotal);

    const result: Record<string, number> = {};
    if (extra === 0 || dataTotal === 0) {
      visibleFields.forEach((f, i) => {
        result[f.name] = bases[i]!;
      });
      return result;
    }

    let distributed = 0;
    visibleFields.forEach((f, i) => {
      const base = bases[i]!;
      const share =
        i < visibleFields.length - 1 ? Math.round(extra * (base / dataTotal)) : extra - distributed;
      result[f.name] = base + share;
      distributed += share;
    });
    return result;
  }, [
    visibleFields,
    colWidths,
    autoColWidths,
    hasCheckbox,
    hasDetail,
    hasRowActions,
    containerWidth,
    actionsColWidth,
  ]);
}
