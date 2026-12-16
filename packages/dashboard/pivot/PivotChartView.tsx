// Namespace import: recharts is an optional peer, and bundlers that stub a missing peer fail on
// named imports. Reading from the namespace defers the lookup to the moment a chart is drawn.
import * as recharts from 'recharts';
import { useState } from 'react';
import { getCoreLocale } from '@nubitio/core';
import { SelectField } from '@nubitio/ui';
import { DEFAULT_CHART_COLORS } from '../dashboard/chartPalette';
import { isPercentMode, type HeaderNode } from './engine/cube';
import { formatPivotNumber } from './engine/format';
import type { AxisLeaf } from './engine/layout';
import type { PivotModel } from './engine/model';
import type { PivotStrings } from './strings';

export interface PivotChartProps {
  model: PivotModel;
  strings: PivotStrings;
  type?: 'bar' | 'line';
  height?: number;
  /** Id of the measure charted first. The user can switch when the grid shows several. */
  measure?: string;
  /** Most series drawn; the rest are left out and the chart says so. */
  maxSeries?: number;
  maxCategories?: number;
}

function label(node: HeaderNode, grandTotal: string): string {
  if (node.level === 0) return grandTotal;
  const parts: string[] = [];
  for (
    let current: HeaderNode | null = node;
    current && current.level > 0;
    current = current.parent
  ) {
    parts.unshift(current.text);
  }
  return parts.join(' / ');
}

/** The detail lines of an axis; an axis with nothing but totals charts its grand total. */
function chartLeaves(
  leaves: AxisLeaf[],
  measure: number,
): Array<{ leaf: AxisLeaf; index: number }> {
  const indexed = leaves
    .map((leaf, index) => ({ leaf, index }))
    .filter(({ leaf }) => leaf.measure === -1 || leaf.measure === measure);
  const values = indexed.filter(({ leaf }) => leaf.kind === 'value');
  return values.length > 0 ? values : indexed.filter(({ leaf }) => leaf.kind === 'grandTotal');
}

/**
 * A chart of what the grid shows right now: rows as categories, columns as series, one measure at
 * a time so sales and percentages never share an axis.
 */
export function PivotChartView({
  model,
  strings,
  type = 'bar',
  height = 280,
  measure,
  maxSeries = 8,
  maxCategories = 40,
}: PivotChartProps) {
  const [picked, setPicked] = useState<string | null>(null);
  const chosen = Math.max(
    0,
    model.measures.findIndex((candidate) => candidate.id === (picked ?? measure)),
  );
  const charted = model.measures[chosen];
  if (!charted) return null;

  const allSeries = chartLeaves(model.columns.leaves, chosen);
  const series = allSeries.slice(0, maxSeries).map(({ leaf, index }) => ({
    index,
    key: `s${index}`,
    name: leaf.node.level === 0 ? charted.field.caption : label(leaf.node, strings.grandTotal),
  }));
  const data = chartLeaves(model.rows.leaves, chosen)
    .slice(0, maxCategories)
    .map(({ leaf, index }) => {
      const point: Record<string, string | number | null> = {
        category: label(leaf.node, strings.grandTotal),
      };
      for (const item of series) point[item.key] = model.cell(index, item.index)?.value ?? null;
      return point;
    });
  if (data.length === 0 || series.length === 0) return null;

  const percent = isPercentMode(charted.summaryDisplayMode);
  const text = (value: unknown) =>
    typeof value === 'number'
      ? formatPivotNumber(value, charted.field.format, percent)
      : String(value ?? '');
  const tick = (value: unknown) =>
    typeof value !== 'number'
      ? String(value ?? '')
      : percent || charted.field.format === 'percent'
        ? text(value)
        : new Intl.NumberFormat(getCoreLocale(), { notation: 'compact' }).format(value);
  const Chart = type === 'line' ? recharts.LineChart : recharts.BarChart;

  return (
    <figure className="nb-pivot__chart">
      <figcaption className="nb-pivot__chart-head">
        {model.measures.length > 1 ? (
          <SelectField
            className="nb-pivot__chart-measure"
            aria-label={strings.areas.data}
            value={charted.id}
            onChange={(event) => setPicked(event.target.value)}
          >
            {model.measures.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {candidate.field.caption}
              </option>
            ))}
          </SelectField>
        ) : (
          <span className="nb-pivot__chart-title">{charted.field.caption}</span>
        )}
        {allSeries.length > series.length ? (
          <span className="nb-pivot__chart-note">
            {strings.chartTooManySeries(series.length, allSeries.length)}
          </span>
        ) : null}
      </figcaption>
      <recharts.ResponsiveContainer width="100%" height={height}>
        <Chart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
          <recharts.CartesianGrid
            strokeDasharray="3 3"
            stroke="var(--border-subtle)"
            vertical={false}
          />
          <recharts.XAxis
            dataKey="category"
            tick={{ fontSize: 12 }}
            stroke="var(--text-tertiary)"
          />
          <recharts.YAxis
            tick={{ fontSize: 12 }}
            stroke="var(--text-tertiary)"
            tickFormatter={tick}
            width={64}
          />
          <recharts.Tooltip formatter={(value: unknown) => text(value)} />
          {series.length > 1 ? <recharts.Legend itemSorter={null} /> : null}
          {series.map((item, order) =>
            type === 'line' ? (
              <recharts.Line
                key={item.key}
                type="monotone"
                dataKey={item.key}
                name={item.name}
                stroke={DEFAULT_CHART_COLORS[order % DEFAULT_CHART_COLORS.length]}
                strokeWidth={2}
                dot={false}
                connectNulls
                isAnimationActive={false}
              />
            ) : (
              <recharts.Bar
                key={item.key}
                dataKey={item.key}
                name={item.name}
                fill={DEFAULT_CHART_COLORS[order % DEFAULT_CHART_COLORS.length]}
                radius={[3, 3, 0, 0]}
                maxBarSize={48}
                isAnimationActive={false}
              />
            ),
          )}
        </Chart>
      </recharts.ResponsiveContainer>
    </figure>
  );
}
