import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pivotCsv, pivotSheet } from './export/exportPivot';
import { writeXlsx } from './export/xlsx';
import { PivotGrid } from './PivotGrid';
import { ES_PIVOT_STRINGS } from './strings';
import type { PivotModel } from './engine/model';
import type { PivotDataSource, PivotField, PivotRow, PivotState } from './types';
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
const rowHeaders = () => screen.getAllByRole('rowheader').map((header) => header.textContent);

describe('PivotGrid', () => {
  it('shows headers, numbers and totals', () => {
    render(<PivotGrid title="Sales" fields={FIELDS} dataSource={SALES} />);
    expect(rowHeaders()).toEqual(['North', 'South', 'Grand total']);
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      '2026',
      '2027',
      'Grand total',
    ]);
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
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      'Grand total',
    ]);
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
