import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import type { AxisHeaderCell } from './engine/layout';
import type { PivotModel } from './engine/model';
import type { PivotStrings } from './strings';
import type { PivotCellInfo, PivotCellStyle } from './types';

export interface PivotTableProps {
  model: PivotModel;
  strings: PivotStrings;
  /** Accessible name of the grid. */
  label?: string;
  /** Captions of the row fields, shown in the top-left corner above their columns. */
  cornerCaptions: string[];
  rowHeight?: number;
  /** Height of the scroll area. A number is px. Defaults to a 560px ceiling. */
  height?: number | string;
  wordWrap?: boolean;
  onToggle: (axis: 'row' | 'column', header: AxisHeaderCell) => void;
  onHeaderMenu?: (axis: 'row' | 'column', header: AxisHeaderCell, x: number, y: number) => void;
  onCellClick?: (cell: PivotCellInfo, event: MouseEvent<HTMLDivElement>) => void;
  /** Double click or Enter on a cell. */
  onCellActivate?: (cell: PivotCellInfo) => void;
  onCellMenu?: (cell: PivotCellInfo, x: number, y: number) => void;
  cellStyle?: PivotCellStyle;
  renderCell?: (cell: PivotCellInfo) => ReactNode;
  /** Widths set by hand, by column key (see `PivotState.columnWidths`). */
  widths?: Record<string, number>;
  /** Makes the columns resizable. `null` hands the width back to the grid. */
  onResize?: (key: string, width: number | null) => void;
}

interface Viewport {
  top: number;
  left: number;
  width: number;
  height: number;
}

const OVERSCAN_ROWS = 6;
const OVERSCAN_COLUMNS = 2;
const CHARACTER = 7.8;
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/** First index whose end offset is past `position`. `offsets` has one more entry than items. */
function indexAt(offsets: number[], position: number): number {
  let low = 0;
  let high = offsets.length - 2;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((offsets[middle + 1] ?? 0) <= position) low = middle + 1;
    else high = middle;
  }
  return Math.max(0, low);
}

function prefix(widths: number[]): number[] {
  const offsets = [0];
  for (const width of widths) offsets.push((offsets[offsets.length - 1] ?? 0) + width);
  return offsets;
}

const MIN_WIDTH = 56;
const MAX_WIDTH = 640;

/** Key a hand-set width is stored under for a row header column. */
function headerKey(model: PivotModel, level: number): string {
  if (model.options.rowHeaderLayout === 'tree' && level === 0) return 'row:tree';
  const field = model.options.rowHeaderLayout === 'tree' ? undefined : model.cube.rowFields[level];
  return field ? `row:${field.id}` : 'row:measures';
}

/** Every column of a value shares one width, so resizing one resizes them all. */
function columnKey(model: PivotModel, column: number): string {
  const measure = model.measures[model.columns.leaves[column]?.measure ?? -1];
  return measure ? `data:${measure.id}` : 'data';
}

/**
 * Column widths: the ones set by hand, and for the rest the text they will hold, sampled so a
 * huge grid stays cheap to measure.
 */
function measure(model: PivotModel, widths: Record<string, number>) {
  const headerLengths = new Array<number>(model.rows.depth).fill(6);
  const rowHeaders = model.rows.headers;
  const step = Math.max(1, Math.floor(rowHeaders.length / 3000));
  for (let index = 0; index < rowHeaders.length; index += step) {
    const header = rowHeaders[index]!;
    if (header.depthSpan !== 1) continue;
    const length = header.text.length + header.indent * 2.5 + (header.expandable ? 3 : 0);
    headerLengths[header.level] = Math.max(headerLengths[header.level] ?? 0, length);
  }
  const headerWidths = headerLengths.map((length, level) => {
    const declared =
      model.options.rowHeaderLayout === 'standard'
        ? model.cube.rowFields[level]?.field.width
        : undefined;
    return (
      widths[headerKey(model, level)] ??
      declared ??
      clamp(Math.round(length * CHARACTER + 30), 110, 340)
    );
  });

  const columnCount = model.columns.leaves.length;
  const lengths = new Array<number>(columnCount).fill(6);
  for (const header of model.columns.headers) {
    if (header.span === 1) {
      lengths[header.start] = Math.max(
        lengths[header.start] ?? 0,
        header.text.length + (header.expandable ? 3 : 0),
      );
    }
  }
  const rowCount = model.rows.leaves.length;
  const samples = columnCount > 400 ? 6 : 40;
  const sampled = new Set<number>();
  for (let index = 0; index < Math.min(rowCount, samples); index += 1) {
    sampled.add(index);
    sampled.add(rowCount - 1 - index);
  }
  for (const row of sampled) {
    for (let column = 0; column < columnCount; column += 1) {
      const text = model.cell(row, column)?.text;
      if (text && text.length > (lengths[column] ?? 0)) lengths[column] = text.length;
    }
  }
  const columnWidths = lengths.map(
    (length, column) =>
      widths[columnKey(model, column)] ?? clamp(Math.round(length * CHARACTER + 30), 92, 260),
  );
  return { headerWidths, columnWidths };
}

interface ResizerProps {
  label: string;
  width: number;
  /** Whether the grip is a tab stop. Columns that share a width need only one. */
  keyboard: boolean;
  onDraft: (width: number | null) => void;
  onCommit: (width: number | null) => void;
}

/** The grip on a column's right edge: drag it, nudge it with the arrows, double click to reset. */
function Resizer({ label, width, keyboard, onDraft, onCommit }: ResizerProps) {
  const drag = useRef<{ x: number; width: number; last: number } | null>(null);
  return (
    <span
      className="nb-pivot__resizer"
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={Math.round(width)}
      aria-valuemin={MIN_WIDTH}
      aria-valuemax={MAX_WIDTH}
      tabIndex={keyboard ? 0 : -1}
      title={label}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => {
        event.stopPropagation();
        onCommit(null);
      }}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        event.currentTarget.setPointerCapture?.(event.pointerId);
        drag.current = { x: event.clientX, width, last: width };
      }}
      onPointerMove={(event) => {
        const start = drag.current;
        if (!start) return;
        start.last = clamp(start.width + event.clientX - start.x, MIN_WIDTH, MAX_WIDTH);
        onDraft(start.last);
      }}
      onPointerUp={() => {
        const start = drag.current;
        drag.current = null;
        if (!start) return;
        onDraft(null);
        if (start.last !== start.width) onCommit(start.last);
      }}
      onPointerCancel={() => {
        drag.current = null;
        onDraft(null);
      }}
      onKeyDown={(event) => {
        const step = event.key === 'ArrowRight' ? 16 : event.key === 'ArrowLeft' ? -16 : 0;
        if (step === 0) return;
        event.preventDefault();
        event.stopPropagation();
        onCommit(clamp(width + step, MIN_WIDTH, MAX_WIDTH));
      }}
    />
  );
}

const pathText = (header: AxisHeaderCell, grandTotal: string) =>
  header.kind === 'grandTotal' ? grandTotal : header.text;

/**
 * The table itself: sticky headers on both axes and only the cells in view in the DOM, so a grid
 * with hundreds of thousands of cells scrolls like a small one.
 */
export function PivotTable({
  model,
  strings,
  label,
  cornerCaptions,
  rowHeight = 34,
  height,
  wordWrap = false,
  onToggle,
  onHeaderMenu,
  onCellClick,
  onCellActivate,
  onCellMenu,
  cellStyle,
  renderCell,
  widths,
  onResize,
}: PivotTableProps) {
  const id = useId();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const frame = useRef(0);
  const [viewport, setViewport] = useState<Viewport>({ top: 0, left: 0, width: 1280, height: 640 });
  const [active, setActive] = useState<{ row: number; column: number } | null>(null);

  // The width under the pointer while a column is being dragged; stored only on release.
  const [draft, setDraft] = useState<{ key: string; width: number } | null>(null);
  const { headerWidths, columnWidths } = useMemo(
    () => measure(model, draft ? { ...widths, [draft.key]: draft.width } : (widths ?? {})),
    [model, widths, draft],
  );
  const resizer = (key: string, name: string, width: number, keyboard = true) =>
    onResize ? (
      <Resizer
        label={strings.resizeColumn(name)}
        width={width}
        keyboard={keyboard}
        onDraft={(next) => setDraft(next === null ? null : { key, width: next })}
        onCommit={(next) => onResize(key, next)}
      />
    ) : null;
  const headerOffsets = useMemo(() => prefix(headerWidths), [headerWidths]);
  const columnOffsets = useMemo(() => prefix(columnWidths), [columnWidths]);
  const headerWidth = headerOffsets[headerOffsets.length - 1] ?? 0;
  const dataWidth = columnOffsets[columnOffsets.length - 1] ?? 0;
  const headerHeight = model.columns.depth * rowHeight;
  const rowCount = model.rows.leaves.length;
  const columnCount = model.columns.leaves.length;
  const dataHeight = rowCount * rowHeight;

  useEffect(() => {
    const node = scrollRef.current;
    if (!node || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => {
      if (node.clientWidth === 0 && node.clientHeight === 0) return;
      setViewport((current) =>
        current.width === node.clientWidth && current.height === node.clientHeight
          ? current
          : { ...current, width: node.clientWidth, height: node.clientHeight },
      );
    });
    observer.observe(node);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame.current);
    };
  }, []);

  const onScroll = () => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const node = scrollRef.current;
      if (!node) return;
      setViewport((current) =>
        current.top === node.scrollTop && current.left === node.scrollLeft
          ? current
          : { ...current, top: node.scrollTop, left: node.scrollLeft },
      );
    });
  };

  const firstRow = clamp(Math.floor(viewport.top / rowHeight) - OVERSCAN_ROWS, 0, rowCount);
  const lastRow = clamp(
    Math.ceil((viewport.top + viewport.height) / rowHeight) + OVERSCAN_ROWS,
    0,
    rowCount,
  );
  const firstColumn = clamp(
    indexAt(columnOffsets, viewport.left) - OVERSCAN_COLUMNS,
    0,
    columnCount,
  );
  const lastColumn = clamp(
    indexAt(columnOffsets, viewport.left + Math.max(0, viewport.width - headerWidth)) +
      1 +
      OVERSCAN_COLUMNS,
    0,
    columnCount,
  );

  const columnHeaders = model.columns.headers.filter(
    (header) => header.start < lastColumn && header.start + header.span > firstColumn,
  );
  const rowHeaders = model.rows.headers.filter(
    (header) => header.start < lastRow && header.start + header.span > firstRow,
  );

  // Columns of one value share a width: one tab stop per value is enough to resize by keyboard.
  const keyboardResizers = new Set([
    ...new Map(
      columnHeaders
        .filter((cell) => cell.span === 1)
        .reverse()
        .map((cell) => [columnKey(model, cell.start), cell.key]),
    ).values(),
  ]);

  const reveal = (row: number, column: number) => {
    const node = scrollRef.current;
    if (!node) return;
    const top = row * rowHeight;
    const visibleHeight = node.clientHeight - headerHeight;
    if (top < node.scrollTop) node.scrollTop = top;
    else if (top + rowHeight > node.scrollTop + visibleHeight) {
      node.scrollTop = top + rowHeight - visibleHeight;
    }
    const left = columnOffsets[column] ?? 0;
    const right = columnOffsets[column + 1] ?? left;
    const visibleWidth = node.clientWidth - headerWidth;
    if (left < node.scrollLeft) node.scrollLeft = left;
    else if (right > node.scrollLeft + visibleWidth) node.scrollLeft = right - visibleWidth;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // Keys pressed on a header's own button belong to that button.
    if (event.target !== event.currentTarget) return;
    if (rowCount === 0 || columnCount === 0) return;
    const current = active ?? { row: 0, column: 0 };
    const page = Math.max(1, Math.floor((viewport.height - headerHeight) / rowHeight) - 1);
    let { row, column } = current;
    switch (event.key) {
      case 'ArrowDown':
        row += 1;
        break;
      case 'ArrowUp':
        row -= 1;
        break;
      case 'ArrowRight':
        column += 1;
        break;
      case 'ArrowLeft':
        column -= 1;
        break;
      case 'PageDown':
        row += page;
        break;
      case 'PageUp':
        row -= page;
        break;
      case 'Home':
        column = 0;
        if (event.ctrlKey || event.metaKey) row = 0;
        break;
      case 'End':
        column = columnCount - 1;
        if (event.ctrlKey || event.metaKey) row = rowCount - 1;
        break;
      case 'Enter':
      case ' ': {
        const cell = active ? model.cell(active.row, active.column) : null;
        if (cell && onCellActivate) {
          event.preventDefault();
          onCellActivate(cell);
        }
        return;
      }
      default:
        return;
    }
    event.preventDefault();
    row = clamp(row, 0, rowCount - 1);
    column = clamp(column, 0, columnCount - 1);
    setActive({ row, column });
    reveal(row, column);
  };

  const cellId = (row: number, column: number) => `${id}-c-${row}-${column}`;
  const activeInRange =
    active !== null && active.row < rowCount && active.column < columnCount ? active : null;

  const header = (axis: 'row' | 'column', cell: AxisHeaderCell, style: CSSProperties) => {
    const total = cell.kind === 'total' || cell.kind === 'grandTotal';
    const content = (
      <>
        {cell.expandable ? (
          <i
            className={`ph ${cell.expanded ? 'ph-caret-down' : 'ph-caret-right'} nb-pivot__caret`}
            aria-hidden="true"
          />
        ) : axis === 'row' && model.options.rowHeaderLayout === 'tree' && cell.kind === 'value' ? (
          <span className="nb-pivot__caret" aria-hidden="true" />
        ) : null}
        <span className="nb-pivot__text">{cell.text}</span>
      </>
    );
    const indent = cell.indent ? { paddingInlineStart: 12 + cell.indent * 18 } : undefined;
    // A header that covers one line of numbers lines up with them; a group header reads from
    // its start.
    const leaf = axis === 'column' && cell.span === 1 && !cell.expandable;
    return (
      <div
        key={cell.key}
        role={axis === 'row' ? 'rowheader' : 'columnheader'}
        aria-colindex={axis === 'column' ? headerWidths.length + cell.start + 1 : cell.level + 1}
        // The grip inside a column header has a label of its own, which must not leak into the
        // header's name.
        aria-label={axis === 'column' && cell.span === 1 && onResize ? cell.text : undefined}
        aria-colspan={axis === 'column' ? cell.span : cell.depthSpan}
        aria-rowspan={axis === 'column' ? cell.depthSpan : cell.span}
        className={`nb-pivot__header nb-pivot__header--${axis}${total ? ' is-total' : ''}${
          cell.kind === 'measure' ? ' is-measure' : ''
        }${leaf ? ' is-leaf' : ''}`}
        style={style}
        title={cell.text}
        onContextMenu={
          onHeaderMenu
            ? (event) => {
                event.preventDefault();
                onHeaderMenu(axis, cell, event.clientX, event.clientY);
              }
            : undefined
        }
      >
        {cell.expandable ? (
          <button
            type="button"
            className="nb-pivot__label nb-pivot__toggle"
            style={indent}
            aria-expanded={cell.expanded}
            aria-label={cell.expanded ? strings.collapse(cell.text) : strings.expand(cell.text)}
            onClick={() => onToggle(axis, cell)}
          >
            {content}
          </button>
        ) : (
          <span className="nb-pivot__label" style={indent}>
            {content}
          </span>
        )}
        {axis === 'column' && cell.span === 1
          ? resizer(
              columnKey(model, cell.start),
              cell.text,
              columnWidths[cell.start] ?? 0,
              keyboardResizers.has(cell.key),
            )
          : null}
      </div>
    );
  };

  const activePath = activeInRange
    ? [
        ...model.rows.headers.filter(
          (h) => h.start <= activeInRange.row && h.start + h.span > activeInRange.row,
        ),
        ...model.columns.headers.filter(
          (h) => h.start <= activeInRange.column && h.start + h.span > activeInRange.column,
        ),
      ]
        .map((h) => pathText(h, strings.grandTotal))
        .join(', ')
    : '';

  const range = (from: number, to: number) =>
    Array.from({ length: Math.max(0, to - from) }, (_, index) => from + index);
  const visibleColumns = range(firstColumn, lastColumn);
  const rows = range(firstRow, lastRow).map((row) => {
    const rowLeaf = model.rows.leaves[row]!;
    const cells = visibleColumns.map((column) => {
      const columnLeaf = model.columns.leaves[column]!;
      const cell = model.cell(row, column);
      const total = rowLeaf.kind !== 'value' || columnLeaf.kind !== 'value';
      const isActive = activeInRange?.row === row && activeInRange.column === column;
      return (
        <div
          key={column}
          id={cellId(row, column)}
          role="gridcell"
          aria-colindex={headerWidths.length + column + 1}
          aria-selected={isActive || undefined}
          aria-label={isActive && cell ? `${activePath}: ${cell.text}` : undefined}
          className={`nb-pivot__cell${total ? ' is-total' : ''}${
            rowLeaf.kind === 'grandTotal' || columnLeaf.kind === 'grandTotal' ? ' is-grand' : ''
          }${cell && cell.value !== null && cell.value < 0 ? ' is-negative' : ''}${
            isActive ? ' is-active' : ''
          }`}
          style={{
            left: columnOffsets[column],
            width: columnWidths[column],
            ...(cell && cellStyle ? cellStyle(cell) : undefined),
          }}
          onClick={(event) => {
            setActive({ row, column });
            if (cell) onCellClick?.(cell, event);
          }}
          onDoubleClick={cell && onCellActivate ? () => onCellActivate(cell) : undefined}
          onContextMenu={
            cell && onCellMenu
              ? (event) => {
                  event.preventDefault();
                  setActive({ row, column });
                  onCellMenu(cell, event.clientX, event.clientY);
                }
              : undefined
          }
        >
          {cell ? (renderCell ? renderCell(cell) : cell.text) : null}
        </div>
      );
    });
    return (
      <div
        key={row}
        role="row"
        aria-rowindex={model.columns.depth + row + 1}
        className={`nb-pivot__row${rowLeaf.kind !== 'value' ? ' is-total' : ''}`}
        style={{ top: row * rowHeight, height: rowHeight, width: dataWidth }}
      >
        {cells}
      </div>
    );
  });

  // One caption per row-field column; the tree layout has a single column for all of them.
  const cornerLabels =
    model.options.rowHeaderLayout === 'tree' || cornerCaptions.length > headerWidths.length
      ? [
          {
            key: headerKey(model, 0),
            text: cornerCaptions.join(' / '),
            left: 0,
            width: headerOffsets[1] ?? headerWidth,
          },
        ]
      : cornerCaptions.map((text, index) => ({
          key: headerKey(model, index),
          text,
          left: headerOffsets[index] ?? 0,
          width: headerWidths[index] ?? 0,
        }));

  const scrollStyle: CSSProperties = {
    ['--nb-pivot-row-height' as string]: `${rowHeight}px`,
    ['--nb-pivot-header-width' as string]: `${headerWidth}px`,
    ['--nb-pivot-header-height' as string]: `${headerHeight}px`,
    ...(height === undefined
      ? undefined
      : { maxHeight: 'none', height: typeof height === 'number' ? `${height}px` : height }),
  };

  const headerLevels = range(0, model.columns.depth);

  return (
    <div
      ref={scrollRef}
      className={`nb-pivot__scroll${wordWrap ? ' nb-pivot__scroll--wrap' : ''}`}
      style={scrollStyle}
      onScroll={onScroll}
    >
      <div
        className="nb-pivot__sizer"
        role="grid"
        tabIndex={0}
        aria-label={label ?? (cornerCaptions.join(' / ') || strings.areas.data)}
        aria-rowcount={model.columns.depth + rowCount}
        aria-colcount={headerWidths.length + columnCount}
        aria-activedescendant={
          activeInRange ? cellId(activeInRange.row, activeInRange.column) : undefined
        }
        style={{ width: headerWidth + dataWidth, height: headerHeight + dataHeight }}
        onKeyDown={onKeyDown}
        onFocus={(event) => {
          if (event.target !== event.currentTarget) return;
          if (!active && rowCount > 0 && columnCount > 0) setActive({ row: 0, column: 0 });
        }}
      >
        <div className="nb-pivot__column-strip" role="rowgroup" style={{ height: headerHeight }}>
          <div
            className="nb-pivot__corner"
            role="row"
            style={{ width: headerWidth, height: headerHeight }}
          >
            {cornerLabels.map((corner, index) => (
              <span
                key={index}
                role="columnheader"
                aria-label={corner.text || strings.areas.row}
                className="nb-pivot__corner-label"
                style={{ left: corner.left, width: corner.width }}
                title={corner.text}
              >
                <span className="nb-pivot__text">{corner.text}</span>
                {resizer(corner.key, corner.text || strings.areas.row, corner.width)}
              </span>
            ))}
          </div>
          {headerLevels.map((level) => (
            <div key={level} role="row" aria-rowindex={level + 1} className="nb-pivot__group">
              {columnHeaders
                .filter((cell) => cell.level === level)
                .map((cell) =>
                  header('column', cell, {
                    left: headerWidth + (columnOffsets[cell.start] ?? 0),
                    width:
                      (columnOffsets[cell.start + cell.span] ?? 0) -
                      (columnOffsets[cell.start] ?? 0),
                    top: cell.level * rowHeight,
                    height: cell.depthSpan * rowHeight,
                  }),
                )}
            </div>
          ))}
        </div>
        <div
          className="nb-pivot__row-strip"
          role="rowgroup"
          style={{ width: headerWidth, height: dataHeight }}
        >
          {rowHeaders.map((cell) => (
            <div
              key={cell.key}
              role="row"
              aria-rowindex={model.columns.depth + cell.start + 1}
              className="nb-pivot__group"
            >
              {header('row', cell, {
                top: cell.start * rowHeight,
                height: cell.span * rowHeight,
                left: headerOffsets[cell.level] ?? 0,
                width:
                  (headerOffsets[cell.level + cell.depthSpan] ?? headerWidth) -
                  (headerOffsets[cell.level] ?? 0),
              })}
            </div>
          ))}
        </div>
        <div
          className="nb-pivot__data"
          role="rowgroup"
          style={{ top: headerHeight, left: headerWidth, width: dataWidth, height: dataHeight }}
        >
          {rows}
        </div>
      </div>
    </div>
  );
}
