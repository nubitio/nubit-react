import { useMemo, useState } from 'react';
import {
  ES_PIVOT_STRINGS,
  PivotGrid,
  Button,
  type PivotDataSource,
  type PivotField,
  type PivotGroupRecord,
  type PivotRow,
} from '@nubitio/react-admin';

interface Sale extends PivotRow {
  date: string;
  region: string;
  city: string;
  category: string;
  product: string;
  channel: string;
  seller: string;
  quantity: number;
  amount: number;
  cost: number;
}

const GEOGRAPHY: Array<[string, string[]]> = [
  ['Lima', ['Miraflores', 'Surco', 'San Isidro', 'Los Olivos']],
  ['Norte', ['Trujillo', 'Piura', 'Chiclayo']],
  ['Sur', ['Arequipa', 'Cusco', 'Tacna']],
  ['Oriente', ['Iquitos', 'Pucallpa']],
];
const CATALOGUE: Array<[string, Array<[string, number]>]> = [
  [
    'Bebidas',
    [
      ['Café', 12],
      ['Té', 9],
      ['Jugo', 14],
    ],
  ],
  [
    'Panadería',
    [
      ['Pan', 4],
      ['Croissant', 8],
      ['Empanada', 7],
    ],
  ],
  [
    'Postres',
    [
      ['Torta', 18],
      ['Helado', 11],
    ],
  ],
];
const CHANNELS = ['Tienda', 'Delivery', 'Web'];
const SELLERS = ['Ana', 'Bruno', 'Carla', 'Diego', 'Elena'];

/** Deterministic pseudo-random data, so the demo and its screenshots never change. */
function makeSales(count: number): Sale[] {
  let seed = 42;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  const pick = <T,>(items: T[]) => items[Math.floor(random() * items.length)]!;
  const sales: Sale[] = [];
  for (let index = 0; index < count; index += 1) {
    const [region, cities] = pick(GEOGRAPHY);
    const [category, products] = pick(CATALOGUE);
    const [product, price] = pick(products);
    const quantity = 1 + Math.floor(random() * 6);
    const year = 2025 + Math.floor(random() * 2);
    const month = 1 + Math.floor(random() * 12);
    const day = 1 + Math.floor(random() * 28);
    const amount = Math.round(quantity * price * (0.9 + random() * 0.3) * 100) / 100;
    sales.push({
      date: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      region,
      city: pick(cities),
      category,
      product,
      channel: pick(CHANNELS),
      seller: pick(SELLERS),
      quantity,
      amount,
      cost: Math.round(amount * (0.45 + random() * 0.2) * 100) / 100,
    });
  }
  return sales;
}

const FIELDS: PivotField<Sale>[] = [
  { dataField: 'region', caption: 'Región', group: 'Lugar', area: 'row' },
  { dataField: 'city', caption: 'Ciudad', group: 'Lugar', area: 'row' },
  { dataField: 'category', caption: 'Categoría', group: 'Producto' },
  { dataField: 'product', caption: 'Producto', group: 'Producto' },
  { dataField: 'channel', caption: 'Canal', group: 'Venta', area: 'filter' },
  { dataField: 'seller', caption: 'Vendedor', group: 'Venta' },
  {
    dataField: 'date',
    caption: 'Año',
    group: 'Fecha',
    dataType: 'date',
    groupInterval: 'year',
    area: 'column',
    expanded: true,
  },
  {
    dataField: 'date',
    caption: 'Trimestre',
    group: 'Fecha',
    dataType: 'date',
    groupInterval: 'quarter',
    area: 'column',
    customizeText: (value) => `T${value}`,
  },
  { dataField: 'date', caption: 'Mes', group: 'Fecha', dataType: 'date', groupInterval: 'month' },
  {
    dataField: 'date',
    caption: 'Día de la semana',
    group: 'Fecha',
    dataType: 'date',
    groupInterval: 'dayOfWeek',
  },
  { dataField: 'amount', caption: 'Ventas', group: 'Cifras', area: 'data', format: 'currency' },
  { dataField: 'cost', caption: 'Costo', group: 'Cifras', dataType: 'number', format: 'currency' },
  { dataField: 'quantity', caption: 'Unidades', group: 'Cifras', format: 'integer' },
  {
    id: 'tickets',
    caption: 'N.º de ventas',
    group: 'Cifras',
    summaryType: 'count',
    format: 'integer',
  },
  {
    id: 'margin',
    caption: 'Margen %',
    group: 'Cifras',
    format: 'percent',
    calculate: ({ value }) => {
      const sales = value('amount');
      const cost = value('cost');
      return sales === null || cost === null || sales === 0 ? null : (sales - cost) / sales;
    },
  },
];

/**
 * A stand-in for a server: it answers the grid's query with one group per combination of the
 * fields in use, the way a `GROUP BY` endpoint would, after a short delay.
 */
function fakeRemote(rows: Sale[], lazy = false): PivotDataSource<Sale> {
  const part = (row: Sale, spec: { dataField?: string; groupInterval?: unknown }) => {
    const raw = spec.dataField ? row[spec.dataField] : null;
    if (spec.groupInterval === 'year') return Number(String(raw).slice(0, 4));
    if (spec.groupInterval === 'quarter') return Math.ceil(Number(String(raw).slice(5, 7)) / 3);
    if (spec.groupInterval === 'month') return Number(String(raw).slice(5, 7));
    if (spec.groupInterval === 'dayOfWeek') return new Date(`${String(raw)}T00:00:00Z`).getUTCDay();
    return raw as string | number;
  };
  const passes = (row: Sale, filters: Parameters<PivotDataSource['load']>[0]['filters']) =>
    filters.every(
      (filter) => filter.values.includes(part(row, filter)) === (filter.type === 'include'),
    );
  return {
    lazy,
    load: (query) =>
      new Promise((resolve) => {
        const groups = new Map<string, PivotGroupRecord & { sums: number[]; counts: number[] }>();
        for (const row of rows) {
          if (!passes(row, query.filters)) continue;
          // A lazy grid asks for the children of one header: `WHERE region = 'Lima'`.
          if (query.conditions?.some((condition) => part(row, condition) !== condition.value)) {
            continue;
          }
          const keys = query.groupBy.map((spec) => part(row, spec));
          const key = JSON.stringify(keys);
          let group = groups.get(key);
          if (!group) {
            group = {
              keys,
              values: [],
              sums: query.measures.map(() => 0),
              counts: query.measures.map(() => 0),
            };
            groups.set(key, group);
          }
          query.measures.forEach((measure, index) => {
            group.counts[index]! += 1;
            if (measure.dataField) group.sums[index]! += Number(row[measure.dataField]);
          });
        }
        const result = [...groups.values()].map((group) => ({
          keys: group.keys,
          values: query.measures.map((measure, index) =>
            measure.summaryType === 'count'
              ? group.counts[index]!
              : { sum: group.sums[index]!, count: group.counts[index]! },
          ),
        }));
        setTimeout(() => resolve(result), 500);
      }),
    values: ({ field, filters, search, limit }) => {
      const found = new Set<string | number>();
      for (const row of rows) if (passes(row, filters)) found.add(part(row, field));
      const needle = search.toLowerCase();
      const values = [...found]
        .filter((value) => String(value).toLowerCase().includes(needle))
        .sort((a, b) => (a < b ? -1 : 1));
      return Promise.resolve({
        values: values.slice(0, limit),
        hasMore: values.length > limit,
      });
    },
    drillDown: ({ filters, conditions, offset = 0, limit = 300 }) => {
      const found = rows.filter(
        (row) =>
          passes(row, filters) &&
          conditions.every((condition) => part(row, condition) === condition.value),
      );
      return Promise.resolve({ rows: found.slice(offset, offset + limit), total: found.length });
    },
  };
}

type Mode = 'local' | 'remote' | 'lazy' | 'tree' | 'big';

const MODES: Array<[Mode, string]> = [
  ['local', 'Local data'],
  ['remote', 'Remote source'],
  ['lazy', 'Remote, level by level'],
  ['tree', 'Tree rows + values on rows'],
  ['big', '200,000 rows'],
];

export function PivotDemoPage() {
  const [mode, setMode] = useState<Mode>('local');
  const sales = useMemo(() => makeSales(mode === 'big' ? 200000 : 6000), [mode]);
  const remote = useMemo(() => fakeRemote(sales, mode === 'lazy'), [sales, mode]);
  const bigFields = useMemo<PivotField<Sale>[]>(
    () =>
      FIELDS.map((field) =>
        field.caption === 'Ciudad' || field.caption === 'Trimestre'
          ? { ...field, expanded: true }
          : field.caption === 'Producto'
            ? { ...field, area: 'row' as const, areaIndex: 2000 }
            : field.caption === 'Mes'
              ? { ...field, area: 'column' as const, areaIndex: 3000 }
              : field.caption === 'Región'
                ? { ...field, expanded: true }
                : field,
      ),
    [],
  );

  return (
    <div
      className="view-wrapper"
      style={{ padding: 'var(--page-padding)', display: 'grid', gap: 16, alignContent: 'start' }}
    >
      <div role="group" aria-label="Demo" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {MODES.map(([value, text]) => (
          <Button
            key={value}
            size="sm"
            variant={mode === value ? 'primary' : 'secondary'}
            aria-pressed={mode === value}
            onClick={() => setMode(value)}
          >
            {text}
          </Button>
        ))}
      </div>
      <PivotGrid<Sale>
        key={mode}
        title="Ventas"
        fields={mode === 'big' ? bigFields : FIELDS}
        dataSource={mode === 'remote' || mode === 'lazy' ? remote : sales}
        strings={ES_PIVOT_STRINGS}
        stateKey={mode === 'local' ? 'admin-demo.pivot' : undefined}
        rowHeaderLayout={mode === 'tree' ? 'tree' : 'standard'}
        dataFieldArea={mode === 'tree' ? 'row' : 'column'}
        chart={{ defaultVisible: mode === 'local' }}
        exportFileName="ventas"
        exportDetails={[{ label: 'Periodo', value: '2025 - 2026' }]}
        cellStyle={(cell) =>
          cell.measure === 'margin' && cell.value !== null && cell.value < 0.38
            ? { color: 'var(--error-color)' }
            : undefined
        }
      />
    </div>
  );
}
