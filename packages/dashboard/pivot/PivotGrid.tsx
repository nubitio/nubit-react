import { useCallback, useMemo, useState, type MouseEvent, type ReactNode } from 'react';
import { Button, Spinner } from '@nubitio/ui';
import { expandableNodes, type AxisHeaderCell } from './engine/layout';
import { isNodeExpanded } from './engine/model';
import {
  exportPivotToCsv,
  exportPivotToXlsx,
  filterDetails,
  type PivotExportDetail,
} from './export/exportPivot';
import { PivotChart } from './PivotChart';
import { PivotDrillDown } from './PivotDrillDown';
import { PivotFieldChooser } from './PivotFieldChooser';
import {
  PIVOT_AREAS,
  PivotAreaZone,
  type PivotDrag,
  type PivotFieldActions,
  type PivotFieldFlags,
} from './PivotFields';
import { PivotHeaderFilter } from './PivotHeaderFilter';
import { PivotMenu, type PivotMenuItem } from './PivotMenu';
import { PivotTable } from './PivotTable';
import { PivotViews } from './PivotViews';
import {
  areaFields,
  readStoredViews,
  setColumnWidth,
  setExpansion,
  isMeasure,
  setFilter,
  setFilterBySummary,
  setSortBySummary,
  writeStoredViews,
  type ResolvedField,
} from './state';
import type {
  PivotCellInfo,
  PivotCellStyle,
  PivotDrillDownColumn,
  PivotRow,
  PivotValue,
  PivotView,
} from './types';
import { usePivot, type UsePivotOptions } from './usePivot';
import './PivotGrid.scss';

export interface PivotChartOptions {
  type?: 'bar' | 'line';
  height?: number;
  /** Whether the chart starts open. */
  defaultVisible?: boolean;
  maxSeries?: number;
  /** Id of the measure charted first. */
  measure?: string;
}

export interface PivotGridProps<Row = PivotRow> extends UsePivotOptions<Row> {
  title?: string;
  /** Height of the table's scroll area. Defaults to a 560px ceiling. */
  height?: number | string;
  rowHeight?: number;
  wordWrap?: boolean;
  /** The four areas with their fields above the table. */
  showFieldPanel?: boolean;
  allowFieldChooser?: boolean;
  /** `false` freezes which fields are where; sorting and filtering stay available. */
  allowFieldChanges?: boolean;
  allowSorting?: boolean;
  allowFiltering?: boolean;
  allowExpandAll?: boolean;
  allowExport?: boolean;
  allowReset?: boolean;
  /** Lets the user drag the edge of a column to resize it. The widths are part of the state. */
  allowColumnResizing?: boolean;
  /**
   * Named layouts the user can save and reopen. On by default when there is a `stateKey` (kept
   * next to it in localStorage) or when `views` / `onViewsChange` are given.
   */
  allowViews?: boolean;
  /** Controlled list of views, to keep them on the server. */
  views?: PivotView[];
  defaultViews?: PivotView[];
  onViewsChange?: (views: PivotView[]) => void;
  /** A chart of the visible rows and columns. Needs `recharts` installed. */
  chart?: boolean | PivotChartOptions;
  /** The rows behind a cell on double click. On by default when the source can return them. */
  drillDown?: boolean | { columns?: PivotDrillDownColumn<Row>[] };
  /** File name of the exports, without extension. */
  exportFileName?: string;
  /**
   * What the numbers cover (the period, the branch), written above the table of the exported
   * workbook together with the filters in force. Pass an empty list for the filters alone.
   */
  exportDetails?: PivotExportDetail[];
  onCellClick?: (cell: PivotCellInfo, event: MouseEvent<HTMLDivElement>) => void;
  /** Per-cell style: conditional formatting. */
  cellStyle?: PivotCellStyle;
  renderCell?: (cell: PivotCellInfo) => ReactNode;
  /** Extra controls at the end of the toolbar. */
  toolbarExtra?: ReactNode;
  className?: string;
}

interface MenuState {
  items: PivotMenuItem[];
  label: string;
  x: number;
  y: number;
}

const samePath = (a: readonly PivotValue[] | undefined, b: readonly PivotValue[]) =>
  JSON.stringify(a ?? []) === JSON.stringify(b);

/**
 * A pivot table: drag fields into rows, columns, values and filters, expand and collapse both
 * axes, sort by any column, filter, drill into the rows behind a number, chart it and export it.
 */
export function PivotGrid<Row = PivotRow>(props: PivotGridProps<Row>) {
  const {
    title,
    height,
    rowHeight,
    wordWrap,
    showFieldPanel = true,
    allowFieldChooser = true,
    allowFieldChanges = true,
    allowSorting = true,
    allowFiltering = true,
    allowExpandAll = true,
    allowExport = true,
    allowReset = true,
    allowColumnResizing = true,
    chart = false,
    drillDown = true,
    exportFileName,
    exportDetails,
    onCellClick,
    cellStyle,
    renderCell,
    toolbarExtra,
    className,
  } = props;
  const controller = usePivot(props);
  const { model, strings, resolved, update, loading, error } = controller;
  const chartOptions = typeof chart === 'object' ? chart : {};

  const [menu, setMenu] = useState<MenuState | null>(null);
  const [filterId, setFilterId] = useState<string | null>(null);
  const [chooserOpen, setChooserOpen] = useState(false);
  const [drillCell, setDrillCell] = useState<PivotCellInfo | null>(null);
  const [chartVisible, setChartVisible] = useState(chartOptions.defaultVisible ?? false);
  const [dragId, setDragId] = useState<string | null>(null);

  const viewsKey = props.stateKey ? `${props.stateKey}:views` : null;
  const [ownViews, setOwnViews] = useState<PivotView[]>(() => {
    const stored = viewsKey ? readStoredViews(viewsKey) : [];
    return stored.length > 0 ? stored : (props.defaultViews ?? []);
  });
  const [viewsOpen, setViewsOpen] = useState(false);
  const views = props.views ?? ownViews;
  const allowViews =
    props.allowViews ??
    (viewsKey !== null || props.views !== undefined || props.onViewsChange !== undefined);
  const changeViews = (next: PivotView[]) => {
    if (props.views === undefined) {
      setOwnViews(next);
      if (viewsKey) writeStoredViews(viewsKey, next);
    }
    props.onViewsChange?.(next);
  };

  const drag = useMemo<PivotDrag>(() => ({ id: dragId, set: setDragId }), [dragId]);
  const closeMenu = useCallback(() => setMenu(null), []);
  const actions = useMemo<PivotFieldActions>(
    () => ({
      openFilter: (field: ResolvedField) => setFilterId(field.id),
      openMenu: (items, label, x, y) => setMenu({ items, label, x, y }),
    }),
    [],
  );
  const flags = useMemo<PivotFieldFlags>(
    () => ({ allowSorting, allowFiltering, allowFieldChanges }),
    [allowSorting, allowFiltering, allowFieldChanges],
  );

  const rowFields = areaFields(resolved, 'row');
  const columnFields = areaFields(resolved, 'column');
  const measures = areaFields(resolved, 'data');
  const cornerText = rowFields.map((field) => field.field.caption).join(' / ');
  const filterField = filterId ? resolved.find((field) => field.id === filterId) : undefined;
  const summaryFilterMeasures = resolved.filter(
    (field) => field.area === 'data' || (field.area === null && !field.hidden && isMeasure(field)),
  );
  const canDrill = drillDown !== false && controller.drillDown !== null;
  const fileName = exportFileName ?? title ?? 'pivot';

  const toggle = (axis: 'row' | 'column', header: AxisHeaderCell) =>
    update((state) => setExpansion(state, axis, { [header.node.key]: !header.expanded }));

  const expandLevel = (axis: 'row' | 'column', level: number | undefined, expanded: boolean) =>
    controller.expandAll([axis], expanded, level);

  const headerMenu = (axis: 'row' | 'column', header: AxisHeaderCell, x: number, y: number) => {
    if (!model) return;
    const items: PivotMenuItem[] = [];
    const axisFields = axis === 'row' ? rowFields : columnFields;
    const otherFields = axis === 'row' ? columnFields : rowFields;
    if (allowExpandAll && axisFields.length > 1) {
      // On a value header the action covers its field; on a total, the whole axis.
      const level =
        header.kind === 'value' && header.node.level < axisFields.length
          ? header.node.level
          : undefined;
      items.push(
        { key: 'expand', label: strings.expandAll, onSelect: () => expandLevel(axis, level, true) },
        {
          key: 'collapse',
          label: strings.collapseAll,
          onSelect: () => expandLevel(axis, level, false),
        },
      );
    }
    const measure = measures[header.measure >= 0 ? header.measure : 0];
    if (allowSorting && measure) {
      otherFields.forEach((field, index) => {
        const current =
          field.sortBySummary?.field === measure.id &&
          samePath(field.sortBySummary.path, header.node.path);
        items.push({
          key: `sort-${field.id}`,
          label:
            axis === 'column'
              ? strings.sortByThisColumn(field.field.caption)
              : strings.sortByThisRow(field.field.caption),
          separator: index === 0 && items.length > 0,
          checked: current ? true : undefined,
          onSelect: () =>
            update((state) =>
              setSortBySummary(
                state,
                field.id,
                { field: measure.id, path: header.node.path },
                // Biggest first is what people ask a ranking for; a second click flips it.
                current && field.sortOrder === 'desc' ? 'asc' : 'desc',
              ),
            ),
        });
      });
      if (otherFields.some((field) => field.sortBySummary)) {
        items.push({
          key: 'unsort',
          label: strings.removeSummarySort,
          onSelect: () =>
            update((state) =>
              otherFields.reduce(
                (next, field) => setSortBySummary(next, field.id, null, 'asc'),
                state,
              ),
            ),
        });
      }
    }
    if (items.length > 0) setMenu({ items, label: header.text, x, y });
  };

  const cellMenu = (cell: PivotCellInfo, x: number, y: number) => {
    if (!canDrill) return;
    setMenu({
      items: [{ key: 'details', label: strings.showDetails, onSelect: () => setDrillCell(cell) }],
      label: cell.text,
      x,
      y,
    });
  };

  const exportMenu = (event: MouseEvent<HTMLButtonElement>) => {
    if (!model) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const options = {
      fileName,
      sheetName: title,
      cornerText,
      details: exportDetails && [...exportDetails, ...filterDetails(resolved, strings)],
    };
    setMenu({
      label: strings.export,
      x: rect.left,
      y: rect.bottom + 4,
      items: [
        {
          key: 'xlsx',
          label: strings.exportExcel,
          onSelect: () => exportPivotToXlsx(model, options),
        },
        { key: 'csv', label: strings.exportCsv, onSelect: () => exportPivotToCsv(model, options) },
      ],
    });
  };

  const drillTitle = (cell: PivotCellInfo) => {
    const parts = [
      ...cell.rowPath.map((value, index) => {
        const node = model?.cube.findRow(cell.rowPath.slice(0, index + 1));
        return node?.text ?? String(value);
      }),
      ...cell.columnPath.map((value, index) => {
        const node = model?.cube.findColumn(cell.columnPath.slice(0, index + 1));
        return node?.text ?? String(value);
      }),
    ];
    return parts.length > 0 ? `${strings.details}: ${parts.join(' · ')}` : strings.details;
  };

  const empty =
    model !== null &&
    model.cube.rowRoot.children.length === 0 &&
    model.cube.columnRoot.children.length === 0 &&
    measures.every(
      (_, index) => model.cube.value(model.cube.rowRoot, model.cube.columnRoot, index) === null,
    );
  const anyExpandable =
    model !== null && (rowFields.length > 1 || columnFields.length > 1) && allowExpandAll;
  const allExpanded =
    anyExpandable &&
    controller.complete &&
    model !== null &&
    expandableNodes(model.cube.rowRoot).every((node) =>
      isNodeExpanded(node, rowFields, controller.state.rowExpansion),
    ) &&
    expandableNodes(model.cube.columnRoot).every((node) =>
      isNodeExpanded(node, columnFields, controller.state.columnExpansion),
    );

  return (
    <section
      className={`nb-pivot${loading ? ' is-loading' : ''}${className ? ` ${className}` : ''}`}
      aria-label={title}
      aria-busy={loading || undefined}
    >
      <header className="nb-pivot__toolbar">
        {title ? <h2 className="nb-pivot__title">{title}</h2> : <span />}
        <div className="nb-pivot__actions">
          {loading && model ? <Spinner size="sm" label={strings.loading} /> : null}
          {anyExpandable ? (
            <Button
              size="sm"
              variant="ghost"
              icon={
                allExpanded ? 'ph ph-arrows-in-line-vertical' : 'ph ph-arrows-out-line-vertical'
              }
              onClick={() => controller.expandAll(['row', 'column'], !allExpanded)}
            >
              {allExpanded ? strings.collapseAll : strings.expandAll}
            </Button>
          ) : null}
          {chart ? (
            <Button
              size="sm"
              variant="ghost"
              icon="ph ph-chart-bar"
              aria-pressed={chartVisible}
              onClick={() => setChartVisible((visible) => !visible)}
            >
              {chartVisible ? strings.hideChart : strings.showChart}
            </Button>
          ) : null}
          {allowViews ? (
            <Button
              size="sm"
              variant="ghost"
              icon="ph ph-bookmark-simple"
              onClick={() => setViewsOpen(true)}
            >
              {strings.views}
            </Button>
          ) : null}
          {allowFieldChooser ? (
            <Button
              size="sm"
              variant="ghost"
              icon="ph ph-sliders-horizontal"
              onClick={() => setChooserOpen(true)}
            >
              {strings.fieldChooser}
            </Button>
          ) : null}
          {allowExport ? (
            <Button
              size="sm"
              variant="ghost"
              icon="ph ph-download-simple"
              aria-haspopup="menu"
              disabled={!model}
              onClick={exportMenu}
            >
              {strings.export}
            </Button>
          ) : null}
          {allowReset ? (
            <Button
              size="sm"
              variant="ghost"
              icon="ph ph-arrow-counter-clockwise"
              onClick={controller.reset}
            >
              {strings.reset}
            </Button>
          ) : null}
          {toolbarExtra}
        </div>
      </header>

      {showFieldPanel ? (
        <div className="nb-pivot__panel">
          {PIVOT_AREAS.map((area) => (
            <PivotAreaZone
              key={area}
              controller={controller}
              area={area}
              drag={drag}
              actions={actions}
              flags={flags}
            />
          ))}
        </div>
      ) : null}

      {chart && chartVisible && model && !empty ? (
        <PivotChart
          model={model}
          strings={strings}
          type={chartOptions.type}
          height={chartOptions.height}
          maxSeries={chartOptions.maxSeries}
          measure={chartOptions.measure}
        />
      ) : null}

      <div className="nb-pivot__body">
        {error ? (
          <div className="nb-pivot__message" role="alert">
            <p>{strings.loadError}</p>
            <Button size="sm" onClick={controller.reload}>
              {strings.retry}
            </Button>
          </div>
        ) : !model ? (
          <div className="nb-pivot__message">
            <Spinner label={strings.loading} />
          </div>
        ) : empty ? (
          <div className="nb-pivot__message">
            <p>{measures.length === 0 ? strings.noMeasures : strings.noData}</p>
          </div>
        ) : (
          <>
            <PivotTable
              model={model}
              strings={strings}
              label={title}
              cornerCaptions={rowFields.map((field) => field.field.caption)}
              rowHeight={rowHeight}
              height={height}
              wordWrap={wordWrap}
              onToggle={toggle}
              onHeaderMenu={headerMenu}
              onCellClick={onCellClick}
              onCellActivate={canDrill ? setDrillCell : undefined}
              onCellMenu={canDrill ? cellMenu : undefined}
              cellStyle={cellStyle}
              renderCell={renderCell}
              widths={controller.state.columnWidths}
              onResize={
                allowColumnResizing
                  ? (key, width) => update((state) => setColumnWidth(state, key, width))
                  : undefined
              }
            />
            {measures.length === 0 ? <p className="nb-pivot__note">{strings.noMeasures}</p> : null}
          </>
        )}
      </div>

      {menu ? (
        <PivotMenu
          x={menu.x}
          y={menu.y}
          items={menu.items}
          label={menu.label}
          onClose={closeMenu}
        />
      ) : null}
      {filterField ? (
        <PivotHeaderFilter
          key={filterField.id}
          field={filterField}
          measures={summaryFilterMeasures}
          strings={strings}
          loadOptions={controller.filterOptions}
          searchOptions={controller.searchFilterOptions}
          onApply={(type, values, bySummary) =>
            update((state) =>
              setFilterBySummary(
                setFilter(state, filterField.id, type, values),
                filterField.id,
                bySummary,
              ),
            )
          }
          onClose={() => setFilterId(null)}
        />
      ) : null}
      {chooserOpen ? (
        <PivotFieldChooser
          controller={controller}
          drag={drag}
          actions={actions}
          flags={flags}
          onClose={() => setChooserOpen(false)}
        />
      ) : null}
      {viewsOpen ? (
        <PivotViews
          views={views}
          state={controller.state}
          strings={strings}
          onChange={changeViews}
          onApply={(view) => update(() => view.state)}
          onClose={() => setViewsOpen(false)}
        />
      ) : null}
      {drillCell && controller.drillDownPage ? (
        <PivotDrillDown
          cell={drillCell}
          title={drillTitle(drillCell)}
          strings={strings}
          load={controller.drillDownPage}
          columns={typeof drillDown === 'object' ? drillDown.columns : undefined}
          onClose={() => setDrillCell(null)}
        />
      ) : null}
    </section>
  );
}
