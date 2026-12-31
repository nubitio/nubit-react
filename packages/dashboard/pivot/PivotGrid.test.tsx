import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { filterDetails, pivotCsv, pivotSheet } from './export/exportPivot';
import { writeXlsx } from './export/xlsx';
import { PivotGrid } from './PivotGrid';
import { resolveFields } from './state';
import { ES_PIVOT_STRINGS } from './strings';
import type { PivotModel } from './engine/model';
import type { PivotDataSource, PivotField, PivotGroupRecord, PivotRow, PivotState } from './types';
import { usePivot } from './usePivot';

const SALES: PivotRow[] = [
  { region: 'North', city: 'Lima', year: 2026, product: 'Tea', amount: 100 },
  { region: 'North', city: 'Piura', year: 2026, product: 'Coffee', amount: 50 },
  { region: 'South', city: 'Cusco', year: 2026, product: 'Tea', amount: 300 },
  { region: 'South', city: 'Cusco', year: 2027, product: 'Coffee', amount: 400 },
];

const FIELDS: PivotField[] = [
  { dataField: 'region', caption: 'Region', area: 'row' },
  { dataField: 'city', caption: 'City', area: 'row' },
  { dataField: 'year', caption: 'Year', area: 'column' },
  { dataField: 'product', caption: 'Product' },
  { dataField: 'amount', caption: 'Sales', area: 'data', format: 'integer' },
];

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const cellTexts = () =>
  screen
    .getAllByRole('row')
    .map((row) => within(row).queryAllByRole('gridcell'))
    .filter((cells) => cells.length > 0)
    .map((cells) => cells.map((cell) => cell.textContent));
/** The headers above the numbers; the corner captions label the row header columns instead. */
const columnHeaders = () =>
  screen
    .getAllByRole('columnheader')
    .filter((header) => !header.classList.contains('nb-pivot__corner-label'))
    .map((header) => header.textContent);
const rowHeaders = () => screen.getAllByRole('rowheader').map((header) => header.textContent);

describe('PivotGrid', () => {
  it('shows headers, numbers and totals', () => {
    render(<PivotGrid title="Sales" fields={FIELDS} dataSource={SALES} />);
    expect(rowHeaders()).toEqual(['North', 'South', 'Grand total']);
    expect(columnHeaders()).toEqual(['2026', '2027', 'Grand total']);
    expect(cellTexts()).toEqual([
      ['150', '', '150'],
      ['300', '400', '700'],
      ['450', '400', '850'],
    ]);
  });

  it('expands and collapses a header', () => {
    render(<PivotGrid fields={FIELDS} dataSource={SALES} />);
    fireEvent.click(screen.getByRole('button', { name: 'Expand North' }));
    expect(rowHeaders()).toEqual(['North', 'Lima', 'Piura', 'North total', 'South', 'Grand total']);
    fireEvent.click(screen.getByRole('button', { name: 'Collapse North' }));
    expect(rowHeaders()).toEqual(['North', 'South', 'Grand total']);
  });

  it('expands everything from the toolbar', () => {
    render(<PivotGrid fields={FIELDS} dataSource={SALES} />);
    fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));
    expect(rowHeaders()).toContain('Cusco');
    fireEvent.click(screen.getByRole('button', { name: 'Collapse all' }));
    expect(rowHeaders()).not.toContain('Cusco');
  });

  it('flips the order of a field from its chip', () => {
    render(<PivotGrid fields={FIELDS} dataSource={SALES} />);
    fireEvent.click(screen.getByRole('button', { name: /Region: ascending/ }));
    expect(rowHeaders()).toEqual(['South', 'North', 'Grand total']);
  });

  it('sorts the rows by a column from the header menu', () => {
    render(<PivotGrid fields={FIELDS} dataSource={SALES} />);
    fireEvent.contextMenu(screen.getByRole('columnheader', { name: '2026' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sort Region by this column' }));
    expect(rowHeaders()).toEqual(['South', 'North', 'Grand total']);
  });

  it('changes how a measure is summarized and shown', () => {
    render(<PivotGrid fields={FIELDS} dataSource={SALES} />);
    fireEvent.click(screen.getByRole('button', { name: 'Options of Sales' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Count' }));
    expect(cellTexts()[2]).toEqual(['3', '1', '4']);
    fireEvent.click(screen.getByRole('button', { name: 'Options of Sales' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: '% of grand total' }));
    expect(cellTexts()[2]).toEqual(['75.0%', '25.0%', '100.0%']);
  });

  it('filters by the values picked in the header filter', async () => {
    render(<PivotGrid fields={FIELDS} dataSource={SALES} />);
    fireEvent.click(screen.getByRole('button', { name: 'Filter Region' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(await within(dialog).findByLabelText('North'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(rowHeaders()).toEqual(['South', 'Grand total']));
  });

  it('adds and removes fields from the field chooser', async () => {
    render(<PivotGrid fields={FIELDS} dataSource={SALES} />);
    fireEvent.click(screen.getByRole('button', { name: 'Fields' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Product' }));
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Region' }));
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'City' }));
    expect(within(dialog).getByRole('group', { name: 'Rows' }).textContent).toContain('Product');
    fireEvent.click(within(dialog).getAllByRole('button', { name: 'Close' }).at(-1)!);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(rowHeaders()).toEqual(['Coffee', 'Tea', 'Grand total']);
  });

  it('moves a field to another area from its menu', () => {
    render(<PivotGrid fields={FIELDS} dataSource={SALES} />);
    fireEvent.click(screen.getByRole('button', { name: 'Options of Year' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Move to Rows' }));
    expect(columnHeaders()).toEqual(['Grand total']);
  });

  it('shows the rows behind a cell on double click', async () => {
    render(<PivotGrid fields={FIELDS} dataSource={SALES} />);
    fireEvent.doubleClick(screen.getAllByRole('gridcell')[3]!);
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByText('Cusco');
    expect(within(dialog).getByText('1 records')).toBeTruthy();
  });

  it('moves the active cell with the keyboard and opens its details with Enter', async () => {
    render(<PivotGrid fields={FIELDS} dataSource={SALES} />);
    const grid = screen.getByRole('grid');
    fireEvent.focus(grid);
    fireEvent.keyDown(grid, { key: 'ArrowDown' });
    fireEvent.keyDown(grid, { key: 'ArrowRight' });
    const activeCell = document.getElementById(grid.getAttribute('aria-activedescendant')!)!;
    expect(activeCell.getAttribute('aria-label')).toBe('South, 2027: 400');
    fireEvent.keyDown(grid, { key: 'Enter' });
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByText('Coffee');
  });

  it('remembers the layout between visits', () => {
    const first = render(<PivotGrid fields={FIELDS} dataSource={SALES} stateKey="t.pivot" />);
    fireEvent.click(screen.getByRole('button', { name: 'Expand South' }));
    first.unmount();
    render(<PivotGrid fields={FIELDS} dataSource={SALES} stateKey="t.pivot" />);
    expect(rowHeaders()).toContain('Cusco');
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(rowHeaders()).not.toContain('Cusco');
  });

  it('reports state changes and obeys a controlled state', () => {
    const changes: PivotState[] = [];
    const { rerender } = render(
      <PivotGrid
        fields={FIELDS}
        dataSource={SALES}
        state={{ fields: {}, rowExpansion: {}, columnExpansion: {} }}
        onStateChange={(state) => changes.push(state)}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Expand North' }));
    expect(rowHeaders()).not.toContain('Lima');
    rerender(<PivotGrid fields={FIELDS} dataSource={SALES} state={changes[0]} />);
    expect(rowHeaders()).toContain('Lima');
  });

  it('speaks Spanish with the bundled strings', () => {
    render(<PivotGrid fields={FIELDS} dataSource={SALES} strings={ES_PIVOT_STRINGS} />);
    expect(rowHeaders()).toContain('Total general');
    expect(screen.getByRole('group', { name: 'Filas' })).toBeTruthy();
  });

  it('says so when there is nothing to show', () => {
    render(<PivotGrid fields={FIELDS} dataSource={[]} />);
    expect(screen.getByText('No data for these fields and filters')).toBeTruthy();
  });

  it('loads a remote source, asks again only when the query changes, and can retry', async () => {
    const load = vi
      .fn<PivotDataSource['load']>()
      .mockRejectedValueOnce(new Error('down'))
      .mockImplementation(async (query) =>
        query.groupBy.length === 1
          ? [{ keys: ['North'], values: [] }]
          : [
              { keys: ['North', 'Lima', 2026], values: [{ sum: 100, count: 1 }] },
              { keys: ['South', 'Cusco', 2026], values: [{ sum: 300, count: 1 }] },
            ],
      );
    render(<PivotGrid fields={FIELDS} dataSource={{ load }} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(rowHeaders()).toEqual(['North', 'South', 'Grand total']));
    expect(load).toHaveBeenCalledTimes(2);
    expect(load.mock.calls[1]![0]).toMatchObject({
      groupBy: [{ id: 'region' }, { id: 'city' }, { id: 'year' }],
      measures: [{ id: 'amount', summaryType: 'sum' }],
      filters: [],
    });
    // Expanding and sorting work on what is already loaded.
    fireEvent.click(screen.getByRole('button', { name: 'Expand North' }));
    fireEvent.click(screen.getByRole('button', { name: /Region: ascending/ }));
    expect(load).toHaveBeenCalledTimes(2);
    // No drill-down without a source that can answer it.
    fireEvent.doubleClick(screen.getAllByRole('gridcell')[0]!);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('remote source', () => {
  const REGIONS: PivotField[] = [
    { dataField: 'region', caption: 'Region', area: 'row' },
    { dataField: 'amount', caption: 'Sales', area: 'data' },
  ];
  const answering = (value: number | string, key?: string) => ({
    key,
    load: vi.fn<PivotDataSource['load']>(async () => [{ keys: ['North'], values: [value] }]),
  });

  it('loads again when the source changes, and cancels what it no longer needs', async () => {
    const january = { load: vi.fn<PivotDataSource['load']>(() => new Promise(() => {})) };
    const february = answering(200);
    const { rerender, unmount } = render(<PivotGrid fields={REGIONS} dataSource={january} />);
    const signal = january.load.mock.calls[0]![1]!;
    expect(signal.aborted).toBe(false);
    rerender(<PivotGrid fields={REGIONS} dataSource={february} />);
    expect(signal.aborted).toBe(true);
    await waitFor(() => expect(cellTexts()).toEqual([['200'], ['200']]));
    unmount();
    expect(february.load.mock.calls[0]![1]!.aborted).toBe(true);
  });

  it('ignores a late answer of the previous source', async () => {
    let answer: (groups: PivotGroupRecord[]) => void = () => {};
    const slow = { load: () => new Promise<PivotGroupRecord[]>((resolve) => (answer = resolve)) };
    const { rerender } = render(<PivotGrid fields={REGIONS} dataSource={slow} />);
    rerender(<PivotGrid fields={REGIONS} dataSource={answering(2)} />);
    await waitFor(() => expect(cellTexts()).toEqual([['2'], ['2']]));
    await act(async () => answer([{ keys: ['North'], values: [1] }]));
    expect(cellTexts()).toEqual([['2'], ['2']]);
  });

  it('follows the key of a source written inline', async () => {
    const first = answering(1, 'sales|2026-01');
    const same = answering(2, 'sales|2026-01');
    const next = answering(3, 'sales|2026-02');
    const { rerender } = render(<PivotGrid fields={REGIONS} dataSource={first} />);
    await waitFor(() => expect(cellTexts()).toEqual([['1'], ['1']]));
    rerender(<PivotGrid fields={REGIONS} dataSource={same} />);
    expect(same.load).not.toHaveBeenCalled();
    rerender(<PivotGrid fields={REGIONS} dataSource={next} />);
    await waitFor(() => expect(cellTexts()).toEqual([['3'], ['3']]));
  });

  it('loads once mounted twice in strict mode', async () => {
    render(
      <StrictMode>
        <PivotGrid fields={REGIONS} dataSource={answering('123.45')} />
      </StrictMode>,
    );
    await waitFor(() => expect(cellTexts()).toEqual([['123.45'], ['123.45']]));
  });

  it('searches the values of a filter on the server', async () => {
    const values = vi.fn<NonNullable<PivotDataSource['values']>>(async ({ search }) =>
      search ? { values: ['South'], hasMore: false } : { values: ['East', 'North'], hasMore: true },
    );
    const source = { ...answering(5), values };
    const onStateChange = vi.fn();
    render(<PivotGrid fields={REGIONS} dataSource={source} onStateChange={onStateChange} />);
    fireEvent.click(await screen.findByRole('button', { name: /Filter Region/ }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByRole('checkbox', { name: 'East' });
    expect(within(dialog).getByText(/There are more values/)).toBeTruthy();
    // Nothing at all, then only what the search finds.
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Select all' }));
    expect(within(dialog).getByRole('button', { name: 'Apply' })).toHaveProperty('disabled', true);
    fireEvent.change(within(dialog).getByRole('searchbox'), { target: { value: 'sou' } });
    fireEvent.click(await within(dialog).findByRole('checkbox', { name: 'South' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply' }));
    expect(values.mock.calls.at(-1)![0]).toMatchObject({ field: { id: 'region' }, search: 'sou' });
    expect(onStateChange.mock.calls.at(-1)![0].fields.region).toMatchObject({
      filterType: 'include',
      filterValues: ['South'],
    });
  });

  it('brings the rows behind a cell by pages', async () => {
    const rows = Array.from({ length: 450 }, (_, index) => ({ ticket: `T${index}` }));
    const drillDown = vi.fn<NonNullable<PivotDataSource['drillDown']>>(
      async ({ offset = 0, limit = 0 }) => ({
        rows: rows.slice(offset, offset + limit),
        total: rows.length,
      }),
    );
    render(<PivotGrid fields={REGIONS} dataSource={{ ...answering(5), drillDown }} />);
    await waitFor(() => expect(cellTexts()).toHaveLength(2));
    fireEvent.doubleClick(screen.getAllByRole('gridcell')[0]!);
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByText('Showing 300 of 450 records');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Show more' }));
    await within(dialog).findByText('450 records');
    expect(within(dialog).getByText('T449')).toBeTruthy();
    expect(drillDown.mock.calls.map(([query]) => query.offset)).toEqual([0, 300]);
    expect(within(dialog).queryByRole('button', { name: 'Show more' })).toBeNull();
  });
});

describe('lazy source', () => {
  /** Answers like a server would: GROUP BY the asked fields, WHERE the conditions hold. */
  function lazySource() {
    const load = vi.fn<PivotDataSource['load']>(async (query) => {
      const groups = new Map<string, { keys: (string | number)[]; sum: number }>();
      for (const row of SALES) {
        if (query.conditions?.some((condition) => row[condition.dataField!] !== condition.value)) {
          continue;
        }
        const keys = query.groupBy.map((spec) => row[spec.dataField!] as string | number);
        const key = JSON.stringify(keys);
        const group = groups.get(key) ?? { keys, sum: 0 };
        group.sum += row.amount as number;
        groups.set(key, group);
      }
      return [...groups.values()].map((group) => ({ keys: group.keys, values: [group.sum] }));
    });
    return { load, lazy: true } satisfies PivotDataSource;
  }
  const asked = (source: ReturnType<typeof lazySource>) =>
    source.load.mock.calls.map(([query]) => [
      query.groupBy.map((spec) => spec.id).join(','),
      (query.conditions ?? []).map((condition) => `${condition.id}=${condition.value}`).join(','),
    ]);

  it('asks for the top level first and for the children of a header when it opens', async () => {
    const source = lazySource();
    render(<PivotGrid fields={FIELDS} dataSource={source} />);
    await waitFor(() => expect(rowHeaders()).toEqual(['North', 'South', 'Grand total']));
    expect(asked(source)).toEqual([['region,year', '']]);
    expect(cellTexts()).toEqual([
      ['150', '', '150'],
      ['300', '400', '700'],
      ['450', '400', '850'],
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Expand South' }));
    await waitFor(() => expect(rowHeaders()).toContain('Cusco'));
    expect(asked(source)[1]).toEqual(['region,city,year', 'region=South']);
    expect(rowHeaders()).toEqual(['North', 'South', 'Cusco', 'South total', 'Grand total']);
    expect(cellTexts()[1]).toEqual(['300', '400', '700']);
    // What is already loaded is not asked again.
    fireEvent.click(screen.getByRole('button', { name: 'Collapse South' }));
    fireEvent.click(screen.getByRole('button', { name: 'Expand South' }));
    await waitFor(() => expect(rowHeaders()).toContain('Cusco'));
    expect(source.load).toHaveBeenCalledTimes(2);
  });

  it('loads everything once to expand all', async () => {
    const source = lazySource();
    render(<PivotGrid fields={FIELDS} dataSource={source} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Expand all' }));
    await waitFor(() => expect(rowHeaders()).toContain('Piura'));
    expect(asked(source)).toEqual([
      ['region,year', ''],
      ['region,city,year', ''],
    ]);
    expect(screen.getByRole('button', { name: 'Collapse all' })).toBeTruthy();
    expect(cellTexts().at(-1)).toEqual(['450', '400', '850']);
  });

  it('opens the headers a saved layout had open', async () => {
    const source = lazySource();
    render(
      <PivotGrid
        fields={FIELDS}
        dataSource={source}
        defaultState={{ fields: {}, rowExpansion: { '["North"]': true }, columnExpansion: {} }}
      />,
    );
    await waitFor(() => expect(rowHeaders()).toContain('Piura'));
    expect(asked(source)).toEqual([
      ['region,year', ''],
      ['region,city,year', 'region=North'],
    ]);
  });

  it('stops asking after a failure until the user retries', async () => {
    const source = lazySource();
    source.load.mockRejectedValueOnce(new Error('down'));
    render(<PivotGrid fields={FIELDS} dataSource={source} />);
    const retry = await screen.findByRole('button', { name: 'Retry' });
    expect(source.load).toHaveBeenCalledTimes(1);
    fireEvent.click(retry);
    await waitFor(() => expect(rowHeaders()).toEqual(['North', 'South', 'Grand total']));
  });
});

describe('values that do not add up and filters by a value', () => {
  const TICKETS = [
    { month: 1, city: 'Lima', customer: 'Ana', amount: 100 },
    { month: 1, city: 'Lima', customer: 'Luis', amount: 50 },
    { month: 1, city: 'Cusco', customer: 'Ana', amount: 10 },
    { month: 2, city: 'Lima', customer: 'Ana', amount: 30 },
    { month: 2, city: 'Piura', customer: 'Eva', amount: 70 },
    { month: 2, city: 'Piura', customer: null, amount: 5 },
  ];
  const CITY_FIELDS: PivotField[] = [
    { dataField: 'city', caption: 'City', area: 'row', areaIndex: 0 },
    { dataField: 'customer', id: 'who', caption: 'Who' },
    { dataField: 'month', caption: 'Month', area: 'column' },
    {
      id: 'customers',
      dataField: 'customer',
      caption: 'Customers',
      summaryTypes: ['countDistinct'],
      area: 'data',
    },
    { dataField: 'amount', caption: 'Sales', format: 'number' },
  ];
  /** GROUP BY, WHERE and COUNT(DISTINCT …) as a server does them. */
  const server = (lazy: boolean) => {
    const load = vi.fn<PivotDataSource['load']>(async (query) => {
      const groups = new Map<string, { keys: (string | number)[]; rows: typeof TICKETS }>();
      for (const row of TICKETS) {
        const read = (spec: { dataField?: string }) => row[spec.dataField as keyof typeof row];
        if (query.conditions?.some((condition) => read(condition) !== condition.value)) continue;
        if (query.filters.some((filter) => !filter.values.includes(read(filter)))) continue;
        const keys = query.groupBy.map((spec) => read(spec) as string | number);
        const group = groups.get(JSON.stringify(keys)) ?? { keys, rows: [] };
        group.rows.push(row);
        groups.set(JSON.stringify(keys), group);
      }
      return [...groups.values()].map(({ keys, rows }) => ({
        keys,
        values: query.measures.map(({ dataField, summaryType }) => {
          const values = rows.map((row) => row[dataField as keyof typeof row]);
          return summaryType === 'countDistinct'
            ? { count: new Set(values.filter((value) => value !== null)).size }
            : values.reduce<number>((sum, value) => sum + Number(value), 0);
        }),
      }));
    });
    return { load, lazy } satisfies PivotDataSource;
  };
  // Ana bought in two cities and in both months, and she is one customer.
  const CUSTOMERS = [
    ['1', '', '1'],
    ['2', '1', '2'],
    ['', '1', '1'],
    ['2', '2', '3'],
  ];

  it.each([
    ['local rows', () => TICKETS],
    ['a remote source', () => server(false)],
    ['a lazy source', () => server(true)],
  ])('counts each customer once in every total, from %s', async (_, source) => {
    render(<PivotGrid fields={CITY_FIELDS} dataSource={source()} />);
    await waitFor(() => expect(cellTexts()).toEqual(CUSTOMERS));
  });

  it('asks a lazy source for the totals of a header it opens', async () => {
    const source = server(true);
    const fields = CITY_FIELDS.map((field) =>
      field.id === 'who' ? { ...field, area: 'row' as const, areaIndex: 1 } : field,
    );
    render(<PivotGrid fields={fields} dataSource={source} />);
    await waitFor(() => expect(cellTexts()).toEqual(CUSTOMERS));
    expect(source.load).toHaveBeenCalledTimes(4);
    fireEvent.click(screen.getByRole('button', { name: 'Expand Lima' }));
    await waitFor(() => expect(rowHeaders()).toContain('Luis'));
    // Ana, Luis and the total of Lima, which was already there.
    expect(cellTexts().slice(1, 4)).toEqual([
      ['1', '1', '1'],
      ['1', '', '1'],
      ['2', '1', '2'],
    ]);
    expect(source.load).toHaveBeenCalledTimes(6);
    fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));
    await waitFor(() => expect(rowHeaders()).toContain('Eva'));
    expect(cellTexts().at(-1)).toEqual(['2', '2', '3']);
  });

  it.each([
    ['local rows', () => TICKETS],
    ['a lazy source', () => server(true)],
  ])('keeps the best headers and leaves the rest out of the totals, from %s', async (_, source) => {
    render(
      <PivotGrid
        fields={CITY_FIELDS}
        dataSource={source()}
        defaultState={{
          fields: { city: { filterBySummary: { field: 'amount', type: 'top', count: 2 } } },
          rowExpansion: {},
          columnExpansion: {},
        }}
      />,
    );
    // Lima sold 180 and Piura 75; Cusco, with 10, is out.
    await waitFor(() => expect(rowHeaders()).toEqual(['Lima', 'Piura', 'Grand total']));
    expect(cellTexts().at(-1)).toEqual(['2', '2', '3']);
  });

  it('says so when the ranking cannot be loaded, and tries again', async () => {
    const source = server(true);
    source.load.mockRejectedValueOnce(new Error('down'));
    render(
      <PivotGrid
        fields={CITY_FIELDS}
        dataSource={source}
        defaultState={{
          fields: { city: { filterBySummary: { field: 'amount', type: 'range', to: 20 } } },
          rowExpansion: {},
          columnExpansion: {},
        }}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(rowHeaders()).toEqual(['Cusco', 'Grand total']));
  });

  it('is set and cleared from the filter of a field', async () => {
    render(<PivotGrid fields={CITY_FIELDS} dataSource={TICKETS} />);
    const open = async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Filter City/ }));
      return within(await screen.findByRole('dialog'));
    };
    let dialog = await open();
    fireEvent.click(dialog.getByRole('button', { name: 'By a value' }));
    fireEvent.change(dialog.getByLabelText('By'), { target: { value: 'amount' } });
    fireEvent.change(dialog.getByLabelText('How many'), { target: { value: '0' } });
    expect(dialog.getByRole('button', { name: 'Apply' })).toHaveProperty('disabled', true);
    fireEvent.change(dialog.getByLabelText('How many'), { target: { value: '1' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Apply' }));
    expect(rowHeaders()).toEqual(['Lima', 'Grand total']);
    dialog = await open();
    expect(dialog.getByLabelText('How many')).toHaveProperty('value', '1');
    fireEvent.change(dialog.getByLabelText('Keep'), { target: { value: 'range' } });
    fireEvent.change(dialog.getByLabelText('To'), { target: { value: '100' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Apply' }));
    expect(rowHeaders()).toEqual(['Cusco', 'Piura', 'Grand total']);
    dialog = await open();
    fireEvent.click(dialog.getByRole('button', { name: 'Clear filter' }));
    expect(rowHeaders()).toHaveLength(4);
  });

  it('offers no running total nor other summaries for a count of different values', () => {
    render(<PivotGrid fields={CITY_FIELDS} dataSource={TICKETS} />);
    fireEvent.click(screen.getByRole('button', { name: 'Options of Customers' }));
    const menu = within(screen.getByRole('menu'));
    expect(menu.queryByText('Running total')).toBeNull();
    expect(menu.queryByText('Summarize by')).toBeNull();
    expect(menu.getByRole('menuitemradio', { name: '% of grand total' })).toBeTruthy();
  });
});

describe('column widths', () => {
  const widthOf = (name: string) =>
    (screen.getByRole('columnheader', { name }) as HTMLElement).style.width;

  it('resizes every column of a value with the keyboard and keeps the width', () => {
    const { unmount } = render(<PivotGrid fields={FIELDS} dataSource={SALES} stateKey="widths" />);
    const before = widthOf('2027');
    const grips = screen.getAllByRole('separator', { name: /^Width of/ });
    const grip = grips.find((node) => node.getAttribute('aria-label')?.includes('Grand total'))!;
    const from = Number(grip.getAttribute('aria-valuenow'));
    fireEvent.keyDown(grip, { key: 'ArrowRight' });
    const after = widthOf('2027');
    expect(after).not.toBe(before);
    expect(Number.parseInt(after, 10)).toBe(from + 16);
    // One value, one width: the other years follow.
    expect(widthOf('2026')).toBe(after);

    unmount();
    render(<PivotGrid fields={FIELDS} dataSource={SALES} stateKey="widths" />);
    expect(widthOf('2027')).toBe(after);

    fireEvent.doubleClick(screen.getAllByRole('separator', { name: /^Width of 2027/ })[0]!);
    expect(widthOf('2027')).toBe(before);
  });

  it('follows the pointer while dragging and stores the width on release', () => {
    const onStateChange = vi.fn();
    render(<PivotGrid fields={FIELDS} dataSource={SALES} onStateChange={onStateChange} />);
    const grip = screen.getByRole('separator', { name: /^Width of Region/ });
    const start = Number(grip.getAttribute('aria-valuenow'));
    fireEvent.pointerDown(grip, { button: 0, clientX: 100, pointerId: 1 });
    fireEvent.pointerMove(grip, { clientX: 160, pointerId: 1 });
    expect(onStateChange).not.toHaveBeenCalled();
    expect(
      Number(
        screen.getByRole('separator', { name: /^Width of Region/ }).getAttribute('aria-valuenow'),
      ),
    ).toBe(start + 60);
    fireEvent.pointerUp(grip, { clientX: 160, pointerId: 1 });
    expect(onStateChange).toHaveBeenCalledTimes(1);
    expect(onStateChange.mock.calls[0]![0].columnWidths).toEqual({ 'row:region': start + 60 });
  });

  it('has no grips when resizing is off', () => {
    render(<PivotGrid fields={FIELDS} dataSource={SALES} allowColumnResizing={false} />);
    expect(screen.queryByRole('separator', { name: /^Width of/ })).toBeNull();
  });
});

describe('saved views', () => {
  it('saves the layout under a name, reopens it and deletes it', async () => {
    const { unmount } = render(<PivotGrid fields={FIELDS} dataSource={SALES} stateKey="views" />);
    fireEvent.click(screen.getByRole('button', { name: 'Expand South' }));
    expect(rowHeaders()).toContain('Cusco');

    fireEvent.click(screen.getByRole('button', { name: 'Views' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('No saved views yet')).toBeTruthy();
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Name of the view' }), {
      target: { value: 'South open' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(within(dialog).getByRole('button', { name: 'Open South open' })).toBeTruthy();
    fireEvent.click(within(dialog).getAllByRole('button', { name: 'Close' }).at(-1)!);

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(rowHeaders()).not.toContain('Cusco');

    // The views outlive the page and the reset.
    unmount();
    render(<PivotGrid fields={FIELDS} dataSource={SALES} stateKey="views" />);
    fireEvent.click(screen.getByRole('button', { name: 'Views' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Open South open' }));
    await waitFor(() => expect(rowHeaders()).toContain('Cusco'));

    fireEvent.click(screen.getByRole('button', { name: 'Views' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete South open' }));
    expect(screen.getByText('No saved views yet')).toBeTruthy();
    expect(JSON.parse(localStorage.getItem('views:views')!)).toEqual([]);
  });

  it('replaces a view saved again under the same name and reports the list', async () => {
    const onViewsChange = vi.fn();
    const saved = {
      id: 'a',
      name: 'Mine',
      state: { fields: {}, rowExpansion: {}, columnExpansion: {} },
    };
    render(
      <PivotGrid
        fields={FIELDS}
        dataSource={SALES}
        views={[saved]}
        onViewsChange={onViewsChange}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Expand North' }));
    fireEvent.click(screen.getByRole('button', { name: 'Views' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Name of the view' }), {
      target: { value: ' mine ' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(onViewsChange).toHaveBeenCalledTimes(1);
    const [views] = onViewsChange.mock.calls[0]!;
    expect(views).toHaveLength(1);
    expect(views[0].id).toBe('a');
    expect(views[0].state.rowExpansion).toEqual({ '["North"]': true });
  });

  it('offers no views without somewhere to keep them', () => {
    render(<PivotGrid fields={FIELDS} dataSource={SALES} />);
    expect(screen.queryByRole('button', { name: 'Views' })).toBeNull();
  });
});

describe('export', () => {
  function modelOf(state?: PivotState): PivotModel {
    let model: PivotModel | null = null;
    function Probe() {
      model = usePivot({ fields: FIELDS, dataSource: SALES, state }).model;
      return null;
    }
    render(<Probe />);
    return model!;
  }

  it('writes the grid as it is on screen, with merged headers and raw numbers', () => {
    const sheet = pivotSheet(
      modelOf({ fields: {}, rowExpansion: { '["North"]': true }, columnExpansion: {} }),
      { cornerText: 'Region / City' },
    );
    expect(sheet.rows.map((row) => row.map((cell) => cell?.value ?? null))).toEqual([
      ['Region / City', null, 2026, 2027, 'Grand total'].map((v) =>
        typeof v === 'number' ? String(v) : v,
      ),
      ['North', 'Lima', 100, null, 100],
      [null, 'Piura', 50, null, 50],
      ['North total', null, 150, null, 150],
      ['South', null, 300, 400, 700],
      ['Grand total', null, 450, 400, 850],
    ]);
    expect(sheet.merges).toEqual(
      expect.arrayContaining([
        [0, 0, 0, 1],
        [1, 0, 2, 0],
        [3, 0, 3, 1],
      ]),
    );
    expect([sheet.frozenRows, sheet.frozenColumns]).toEqual([1, 2]);
    expect(sheet.rows[1]![2]?.style?.numberFormat).toBe('#,##0');
  });

  it('says above the table what the numbers cover', () => {
    const resolved = resolveFields(FIELDS, {
      fields: { region: { filterType: 'exclude', filterValues: ['North', null] } },
      rowExpansion: {},
      columnExpansion: {},
    });
    const details = [
      { label: 'Periodo', value: 'Enero 2026' },
      ...filterDetails(resolved, ES_PIVOT_STRINGS),
    ];
    const model = modelOf({ fields: {}, rowExpansion: { '["North"]': true }, columnExpansion: {} });
    const sheet = pivotSheet(model, { details });
    expect(sheet.rows.slice(0, 3).map((row) => row.map((cell) => cell?.value))).toEqual([
      ['Periodo', 'Enero 2026'],
      ['Region', 'Todos menos North, (vacío)'],
      [],
    ]);
    expect(sheet.rows[3]![2]?.value).toBe('2026');
    expect(sheet.merges).toContainEqual([4, 0, 5, 0]);
    expect(sheet.frozenRows).toBe(4);
    expect(pivotCsv(model, { details })).toBe(pivotCsv(model));
  });

  it('produces a zip a spreadsheet can open', () => {
    const bytes = writeXlsx(pivotSheet(modelOf()));
    const text = new TextDecoder().decode(bytes);
    expect([...bytes.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    for (const part of [
      '[Content_Types].xml',
      'xl/workbook.xml',
      'xl/styles.xml',
      'xl/worksheets/sheet1.xml',
    ]) {
      expect(text).toContain(part);
    }
    expect(text).toContain('<c r="B2" s=');
    expect(text).toContain('state="frozen"');
  });

  it('repeats merged headers in CSV and defuses formulas', () => {
    const csv = pivotCsv(modelOf(), { cornerText: '=1+1' });
    expect(csv.split('\r\n')).toEqual([
      "'=1+1,2026,2027,Grand total",
      'North,150,,150',
      'South,300,400,700',
      'Grand total,450,400,850',
    ]);
  });
});
