import { useState, type DragEvent } from 'react';
import type { PivotMenuItem } from './PivotMenu';
import {
  areaFields,
  canDrop,
  isFiltered,
  moveField,
  rankedBy,
  setDisplayMode,
  setRunningTotal,
  setSortBySummary,
  setSortOrder,
  setSummaryType,
  type ResolvedField,
} from './state';
import type { PivotArea, PivotDisplayMode, PivotRow, PivotSummaryType } from './types';
import type { PivotController } from './usePivot';

export const PIVOT_AREAS: PivotArea[] = ['filter', 'column', 'row', 'data'];

const SUMMARY_TYPES: PivotSummaryType[] = ['sum', 'count', 'avg', 'min', 'max'];
const DISPLAY_MODES: PivotDisplayMode[] = [
  'value',
  'percentOfGrandTotal',
  'percentOfRowGrandTotal',
  'percentOfColumnGrandTotal',
  'percentOfRowTotal',
  'percentOfColumnTotal',
  'absoluteVariation',
  'percentVariation',
];

/** Shared by every drop zone of one grid: which field is being dragged. */
export interface PivotDrag {
  id: string | null;
  set: (id: string | null) => void;
}

export interface PivotFieldActions {
  openFilter: (field: ResolvedField) => void;
  openMenu: (items: PivotMenuItem[], label: string, x: number, y: number) => void;
}

export interface PivotFieldFlags {
  allowSorting: boolean;
  allowFiltering: boolean;
  /** `false` freezes the layout: no dragging, no moving, no removing. */
  allowFieldChanges: boolean;
}

/** The summaries a value offers: the ones it lists, or every one that needs nothing special. */
function summaryTypesOf({ field }: ResolvedField): PivotSummaryType[] {
  if (field.calculate || field.customSummary) return [];
  if (field.summaryTypes) return field.summaryTypes;
  // A measure without a data field has nothing to add up: it can only count rows.
  if (!field.dataField && !field.selector) return ['count'];
  return field.summaryType === 'countDistinct' ? ['countDistinct', 'count'] : SUMMARY_TYPES;
}

/** The options of one field: everything a drag or a click on the chip does, reachable by menu. */
export function fieldMenuItems<Row = PivotRow>(
  controller: PivotController<Row>,
  field: ResolvedField,
  flags: PivotFieldFlags,
): PivotMenuItem[] {
  const { strings, update, fields, resolved } = controller;
  const items: PivotMenuItem[] = [];
  const siblings = field.area ? areaFields(resolved, field.area) : [];
  const position = siblings.findIndex((sibling) => sibling.id === field.id);

  if (field.area === 'data') {
    const types = summaryTypesOf(field);
    if (types.length > 0 && !(field.field.summaryTypes && types.length === 1)) {
      items.push({ key: 'h-summary', label: strings.summary, heading: true });
      for (const type of types) {
        items.push({
          key: `summary-${type}`,
          label: strings.summaryTypes[type],
          checked: field.summaryType === type,
          onSelect: () => update((state) => setSummaryType(state, field.id, type)),
        });
      }
    }
    items.push({
      key: 'h-show',
      label: strings.showAs,
      heading: true,
      separator: items.length > 0,
    });
    for (const mode of DISPLAY_MODES) {
      items.push({
        key: `mode-${mode}`,
        label: strings.displayModes[mode],
        checked: field.summaryDisplayMode === mode,
        onSelect: () => update((state) => setDisplayMode(state, field.id, mode)),
      });
    }
    // Different values do not add up from one header to the next.
    const accumulates = field.summaryType !== 'countDistinct';
    if (accumulates) {
      items.push({ key: 'h-running', label: strings.runningTotal, heading: true, separator: true });
    }
    for (const [value, label] of accumulates
      ? ([
          [null, strings.runningTotalOff],
          ['row', strings.runningTotalRow],
          ['column', strings.runningTotalColumn],
        ] as const)
      : []) {
      items.push({
        key: `running-${value}`,
        label,
        checked: field.runningTotal === value,
        onSelect: () => update((state) => setRunningTotal(state, field.id, value)),
      });
    }
  } else if ((field.area === 'row' || field.area === 'column') && flags.allowSorting) {
    for (const [order, label] of [
      ['asc', strings.sortAscending],
      ['desc', strings.sortDescending],
    ] as const) {
      items.push({
        key: `sort-${order}`,
        label,
        checked: field.sortOrder === order && !field.sortBySummary,
        onSelect: () =>
          update((state) => setSortBySummary(setSortOrder(state, field.id, order), field.id, null)),
      });
    }
  }
  if (field.area !== 'data' && field.area !== null && flags.allowFiltering) {
    items.push({
      key: 'filter',
      label: strings.filter(field.field.caption),
      separator: items.length > 0,
    });
  }
  if (flags.allowFieldChanges) {
    let first = true;
    for (const area of PIVOT_AREAS) {
      if (area === field.area || !canDrop(field.field, area)) continue;
      items.push({
        key: `move-${area}`,
        label: field.area
          ? strings.moveTo(strings.areas[area])
          : strings.addTo(strings.areas[area]),
        separator: first && items.length > 0,
        onSelect: () => update((state) => moveField(state, fields, field.id, area)),
      });
      first = false;
    }
    if (field.area) {
      const area = field.area;
      items.push(
        {
          key: 'before',
          label: strings.moveUp,
          disabled: position <= 0,
          onSelect: () => update((state) => moveField(state, fields, field.id, area, position - 1)),
        },
        {
          key: 'after',
          label: strings.moveDown,
          disabled: position < 0 || position >= siblings.length - 1,
          onSelect: () => update((state) => moveField(state, fields, field.id, area, position + 1)),
        },
        {
          key: 'remove',
          label: strings.removeField,
          separator: true,
          onSelect: () => update((state) => moveField(state, fields, field.id, null)),
        },
      );
    }
  }
  return items;
}

interface ChipProps<Row> {
  controller: PivotController<Row>;
  field: ResolvedField;
  drag: PivotDrag;
  actions: PivotFieldActions;
  flags: PivotFieldFlags;
}

function PivotFieldChip<Row>({ controller, field, drag, actions, flags }: ChipProps<Row>) {
  const { strings, update } = controller;
  const caption = field.field.caption;
  const sortable = (field.area === 'row' || field.area === 'column') && flags.allowSorting;
  const filterable = field.area !== 'data' && flags.allowFiltering;
  const filtered = isFiltered(field) || rankedBy(controller.resolved, field) !== null;
  const descending = field.sortOrder === 'desc';
  const summaryNote =
    field.area === 'data' &&
    !field.field.calculate &&
    field.summaryType !== 'sum' &&
    // Its caption already says what it counts.
    field.field.summaryTypes?.length !== 1
      ? strings.summaryTypes[field.summaryType]
      : null;
  const menu = () => {
    const items = fieldMenuItems(controller, field, flags).map((item) =>
      item.key === 'filter' ? { ...item, onSelect: () => actions.openFilter(field) } : item,
    );
    return items;
  };

  return (
    <div
      className={`nb-pivot-chip${drag.id === field.id ? ' is-dragging' : ''}${
        filtered ? ' is-filtered' : ''
      }`}
      data-pivot-chip={field.id}
      draggable={flags.allowFieldChanges}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', caption);
        drag.set(field.id);
      }}
      onDragEnd={() => drag.set(null)}
      onContextMenu={(event) => {
        event.preventDefault();
        actions.openMenu(menu(), strings.fieldOptions(caption), event.clientX, event.clientY);
      }}
    >
      {sortable ? (
        <button
          type="button"
          className="nb-pivot-chip__main"
          title={descending ? strings.sortedDescending(caption) : strings.sortedAscending(caption)}
          aria-label={
            descending ? strings.sortedDescending(caption) : strings.sortedAscending(caption)
          }
          onClick={() =>
            update((state) => setSortOrder(state, field.id, descending ? 'asc' : 'desc'))
          }
        >
          <span className="nb-pivot-chip__caption">{caption}</span>
          <i
            className={`ph ${field.sortBySummary ? 'ph-sort-ascending' : descending ? 'ph-arrow-down' : 'ph-arrow-up'}`}
            aria-hidden="true"
          />
        </button>
      ) : (
        <span className="nb-pivot-chip__main">
          <span className="nb-pivot-chip__caption">{caption}</span>
          {summaryNote ? <span className="nb-pivot-chip__note">{summaryNote}</span> : null}
        </span>
      )}
      {filterable ? (
        <button
          type="button"
          className="nb-pivot-chip__icon"
          aria-label={strings.filter(caption)}
          title={
            filtered
              ? `${strings.filter(caption)} · ${strings.filterActive}`
              : strings.filter(caption)
          }
          aria-pressed={filtered}
          onClick={() => actions.openFilter(field)}
        >
          {/* The filled weight is a font of its own that apps do not load: the color says it is on. */}
          <i className="ph ph-funnel" aria-hidden="true" />
        </button>
      ) : null}
      <button
        type="button"
        className="nb-pivot-chip__icon"
        aria-label={strings.fieldOptions(caption)}
        title={strings.fieldOptions(caption)}
        aria-haspopup="menu"
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          actions.openMenu(menu(), strings.fieldOptions(caption), rect.left, rect.bottom + 4);
        }}
      >
        <i className="ph ph-dots-three-vertical" aria-hidden="true" />
      </button>
    </div>
  );
}

export interface PivotAreaZoneProps<Row> {
  controller: PivotController<Row>;
  area: PivotArea;
  drag: PivotDrag;
  actions: PivotFieldActions;
  flags: PivotFieldFlags;
  className?: string;
}

/** Where the pointer would insert a chip: before the first one it has not passed yet. */
function insertionIndex(zone: HTMLElement, event: DragEvent, draggedId: string | null): number {
  const chips = [...zone.querySelectorAll<HTMLElement>('[data-pivot-chip]')].filter(
    (chip) => chip.dataset.pivotChip !== draggedId,
  );
  for (let index = 0; index < chips.length; index += 1) {
    const rect = chips[index]!.getBoundingClientRect();
    if (event.clientY < rect.top) return index;
    if (event.clientY <= rect.bottom && event.clientX < rect.left + rect.width / 2) return index;
  }
  return chips.length;
}

/** One of the four areas: its fields as chips, and a drop target for more. */
export function PivotAreaZone<Row>({
  controller,
  area,
  drag,
  actions,
  flags,
  className,
}: PivotAreaZoneProps<Row>) {
  const { strings, resolved, update, fields } = controller;
  const chips = areaFields(resolved, area);
  const [over, setOver] = useState(false);
  const dragged = drag.id ? resolved.find((field) => field.id === drag.id) : undefined;
  const accepts = dragged !== undefined && canDrop(dragged.field, area);

  return (
    <div
      className={`nb-pivot-zone nb-pivot-zone--${area}${accepts ? ' is-target' : ''}${
        over && accepts ? ' is-over' : ''
      }${className ? ` ${className}` : ''}`}
      role="group"
      aria-label={strings.areas[area]}
      onDragOver={(event) => {
        if (!accepts) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        if (!over) setOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(event) => {
        setOver(false);
        if (!accepts || !drag.id) return;
        event.preventDefault();
        const id = drag.id;
        const index = insertionIndex(event.currentTarget, event, id);
        drag.set(null);
        update((state) => moveField(state, fields, id, area, index));
      }}
    >
      <span className="nb-pivot-zone__label">{strings.areas[area]}</span>
      {chips.length === 0 ? (
        <span className="nb-pivot-zone__hint">{strings.areaHints[area]}</span>
      ) : (
        chips.map((field) => (
          <PivotFieldChip
            key={field.id}
            controller={controller}
            field={field}
            drag={drag}
            actions={actions}
            flags={flags}
          />
        ))
      )}
    </div>
  );
}
