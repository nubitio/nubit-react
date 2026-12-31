# Pivot grid

`PivotGrid` (`@nubitio/dashboard`, re-exported by `@nubitio/react-admin`) is a pivot table for
analysis screens: the user drags fields into rows, columns, values and filters and reads the
totals. It has no dependency of its own; the chart needs the optional `recharts` peer.

```tsx
import { PivotGrid, ES_PIVOT_STRINGS, type PivotField } from '@nubitio/react-admin';

const fields: PivotField[] = [
  { dataField: 'branch', caption: 'Sucursal', area: 'row' },
  { dataField: 'cashier', caption: 'Cajero', area: 'row' },
  { dataField: 'date', caption: 'Año', dataType: 'date', groupInterval: 'year', area: 'column' },
  { dataField: 'date', caption: 'Mes', dataType: 'date', groupInterval: 'month', area: 'column' },
  { dataField: 'method', caption: 'Método de pago', area: 'filter' },
  { dataField: 'total', caption: 'Ventas', area: 'data', format: 'currency' },
  { dataField: 'cost', caption: 'Costo', format: 'currency' },
  { id: 'tickets', caption: 'N.º de ventas', summaryType: 'count', format: 'integer' },
  {
    id: 'margin',
    caption: 'Margen %',
    format: 'percent',
    calculate: ({ value }) => {
      const sales = value('total');
      const cost = value('cost');
      return sales === null || cost === null || sales === 0 ? null : (sales - cost) / sales;
    },
  },
];

<PivotGrid
  title="Ventas"
  fields={fields}
  dataSource={rows}
  strings={ES_PIVOT_STRINGS}
  stateKey="sales.pivot"
  chart
/>;
```

## What the user can do

| Action                        | How                                                                         |
| ----------------------------- | --------------------------------------------------------------------------- |
| Arrange fields                | Drag a chip between areas, the chip's menu, or the **Fields** dialog        |
| Expand / collapse             | Click a header; **Expand all** in the toolbar or the header's context menu  |
| Sort headers                  | Click the chip (asc / desc)                                                 |
| Sort by a number              | Right-click a column (or row) header → _Sort X by this column_              |
| Filter                        | Funnel on a chip: tick the values that take part                            |
| Keep the best or the worst    | Funnel on a chip → _By a value_: the 10 highest, the lowest, or a range     |
| Summarize a value differently | Chip menu → sum, count, average, minimum, maximum                           |
| Show a value differently      | Chip menu → % of totals, difference from previous, running total            |
| See the rows behind a number  | Double click a cell, <kbd>Enter</kbd> on it, or its context menu            |
| Export                        | **Export** → `.xlsx` (merged headers, frozen panes, real numbers) or `.csv` |
| Chart                         | `chart` prop: rows are categories, columns are series, one value at a time  |
| Resize a column               | Drag the right edge of its header; double click hands the width back        |
| Save a layout                 | **Views** → name it; open it again from the same dialog                     |

The arrow keys, <kbd>Home</kbd>, <kbd>End</kbd> and <kbd>Page Up</kbd>/<kbd>Down</kbd> move the active
cell. The layout (fields, order, filters, expansion, column widths) is a serializable `PivotState`:
keep it with `stateKey` (localStorage), or control it with `state` / `onStateChange` to store it per
user on the server.

**Column widths.** A width set by hand applies to every column of that value (all the _Sales_
columns), or to one row header column; the grip is also a keyboard control (arrow keys).
`allowColumnResizing={false}` removes the grips.

**Views** are named `PivotState`s. With a `stateKey` they are kept next to it in localStorage; pass
`views` and `onViewsChange` to keep them on the server (and share them), or `defaultViews` to ship
a few ready-made ones. Saving under a name that exists replaces that view.

## Fields

A field is a row or column header, a filter or a value, depending on the area it is in.

- **Grouping.** `dataType: 'date'` with `groupInterval` `year`, `quarter`, `month`, `yearMonth`,
  `day`, `date` or `dayOfWeek`; a numeric `groupInterval` buckets a number (`100` → 0-99, 100-199).
  Declare one field per level (Year, Quarter, Month) and give them the same `group` so the field
  chooser lists them together. An ISO date string keeps the day it spells in every time zone.
- **Values.** `summaryType` (`sum` by default, `count` without a `dataField`), `customSummary` for a
  mergeable aggregate of your own, or `calculate` for a formula over other values. A formula is
  evaluated at every level, so a margin percentage is right on subtotals too, and it may read a
  value that is not on screen (even one declared `visible: false`). Ask for the inputs before
  branching on them: the grid finds what a formula reads by running it once.
- **Different values.** `summaryType: 'countDistinct'` counts customers or tickets once however many
  rows they have, on every total. List it in `summaryTypes` to offer it in the menu, or list it alone
  to fix it: `{ id: 'customers', dataField: 'customer', summaryTypes: ['countDistinct'] }`.
- **Filters by a value.** `filterBySummary: { field: 'sales', type: 'top', count: 10 }` (`top`,
  `bottom` or `range` with `from` / `to`) keeps the headers of a field by their total of a value, on
  screen or not, calculated or not. It looks at the whole grid, not at each parent, after the other
  filters by list; what is left out does not count in any total.
- **Variations.** "Difference from previous" on a date field compares with the period right before in
  the calendar, whatever the sort order, and is empty when that period has no data: April is never
  compared with January because February and March are missing. `allowCrossGroupCalculation` lets
  January look at December of the previous year. Other fields compare with the column before.
- **Presentation.** `format`, `summaryDisplayMode`, `runningTotal`, `sortOrder`, `sortBySummary`,
  `expanded`, `showTotals`, `customizeText`, `width`.

Grid-level layout: `rowHeaderLayout` (`standard` or `tree`), `dataFieldArea` (`column` or `row`),
`showTotalsPrior`, and the four `show…Totals` switches. `cellStyle` and `renderCell` give
conditional formatting; `allowFieldChanges={false}` freezes the layout for a fixed report.

`exportDetails={[{ label: 'Periodo', value: 'Enero 2026' }]}` writes what the numbers cover above the
table of the exported workbook, followed by the filters in force. The CSV stays a plain table.

## Remote data

Pass a `PivotDataSource` instead of an array to aggregate on the server:

```ts
const source: PivotDataSource = {
  load: (query, signal) => http.post('/api/pivot/sales', query, { signal }).then((r) => r.data),
  drillDown: (query) => http.post('/api/pivot/sales/rows', query).then((r) => r.data),
};
```

Keep the source in a `useMemo` that depends on what it closes over: a new source object is new data
and the grid loads again (that is how a date range outside the grid takes effect). A source written
inline needs a `key` that names its data instead:

```tsx
<PivotGrid
  fields={fields}
  dataSource={{
    key: `sales:${from}:${to}`,
    load: (query, signal) => load(from, to, query, signal),
  }}
/>
```

The `signal` is aborted when the fields, the filters or the source change and when the grid leaves
the page. Pass it on, so the server stops working on a table nobody will see.

`load` receives a `PivotQuery` and answers with the finest groups, one per combination of the
fields in the row and column areas: in SQL terms, `GROUP BY query.groupBy` with `query.measures`,
`WHERE query.filters`.

```jsonc
// query
{
  "groupBy": [
    { "id": "branch", "dataField": "branch" },
    { "id": "date:year", "dataField": "date", "dataType": "date", "groupInterval": "year" }
  ],
  "measures": [
    { "id": "total", "dataField": "total", "summaryType": "sum" },
    { "id": "ticket", "dataField": "total", "summaryType": "avg" }
  ],
  "filters": [{ "id": "method", "dataField": "method", "type": "include", "values": ["Yape"] }]
}
// answer: keys in groupBy order, values in measures order
[{ "keys": ["Centro", 2026], "values": [15230.5, { "sum": 15230.5, "count": 412 }] }]
```

Rules for the server:

- The grid builds every subtotal and grand total by merging these groups, so an `avg` must come
  back as `{ sum, count }`, never as a finished average; `min` / `max` as `{ min, max }` or a
  number; `sum` and `count` as a number. Decimal text (`"123.45"`, what databases return for money)
  is read as a number.
- `countDistinct` comes back as a number or `{ count }`. It cannot be merged, so besides the finest
  groups the grid asks for each level of totals with a shorter `groupBy` (empty for the grand total)
  and only those measures. A source without a `countDistinct` measure never sees those calls.
- A filter by a value asks first for the totals of its field (one `groupBy` entry) and then sends the
  headers it keeps as one more `include` filter, which may be empty and may carry thousands of
  values.
- Group values must match what the grid computes for the same interval: `year` → `2026`,
  `quarter` → `1`-`4`, `month` → `1`-`12`, `yearMonth` → `"2026-03"`, `date` → `"2026-03-01"`,
  `day` → `1`-`31`, `dayOfWeek` → `0` (Sunday) - `6`, a numeric interval → the bucket's lower bound.
  A missing value is `null`.
- The values of a header filter are asked with the same call: one `groupBy` entry, no measures. A
  field with thousands of values deserves `values` instead (below).
- Expanding, collapsing and sorting never call the server again; only a change of fields, values
  or filters does.
- Treat `dataField` as an identifier to look up in an allow-list of the dataset, never as SQL.

Because the finest groups travel to the browser, keep high-cardinality fields (a document number,
a customer with tens of thousands of values) out of a pivot dataset or behind a filter: a pivot
with 200,000 local rows opens in about half a second, but the number of groups is what the browser
holds.

### Searching filter values and paging the detail

```ts
const source: PivotDataSource = {
  load,
  // { field, filters, search, limit } → { values, hasMore }
  values: (query, signal) =>
    http.post('/api/pivot/sales/values', query, { signal }).then((r) => r.data),
  // { conditions, filters, measure, offset, limit } → { rows, total }
  drillDown: (query, signal) =>
    http.post('/api/pivot/sales/rows', query, { signal }).then((r) => r.data),
};
```

With `values` the header filter searches on the server as the user types. `drillDown` may answer with
every row, or with the page `offset` / `limit` ask for and the `total`; then the dialog brings the
rest with **Show more**.

### Level by level

With thousands of customers or products in the rows, loading every group at once is the wrong
trade. Set `lazy: true` on the source and the grid asks only for what is open:

```ts
const source: PivotDataSource = { lazy: true, load, drillDown };
```

- The first call groups by the first row field and the first column field only.
- Opening a header asks for its children: `groupBy` goes one level deeper on that axis and
  `query.conditions` pins the header (`[{ id: 'region', dataField: 'region', value: 'Lima' }]`).
  The server must apply them as equality filters, with the same group values as above (`null`
  means "is null").
- With headers open on both axes there is one call per open row header and open column header
  pair. Past 24 calls at once, and for **Expand all**, the grid asks once for everything instead
  (a query without `conditions`, as a source that is not lazy would get).
- What has been loaded is kept until the fields, values or filters change.

Sorting by a number and the "difference from previous" modes work on what is loaded, which is
always every header that is on screen.

## Building your own view

`usePivot(options)` returns the controller (state, `update`, the `PivotModel`, loading and error);
`PivotTable` and `PivotChart` draw a model. `pivotSheet(model)` / `pivotCsv(model)` give the export
as data.
