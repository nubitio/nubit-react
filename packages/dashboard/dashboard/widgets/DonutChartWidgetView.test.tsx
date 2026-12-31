import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CHART_COLORS } from '../chartPalette';
import type { DonutChartWidgetConfig } from '../types';
import { DonutChartWidgetView } from './DonutChartWidgetView';

const widget: DonutChartWidgetConfig = {
  id: 'sales-by-channel',
  type: 'donut-chart',
  title: 'Sales by channel',
  dataPath: 'channels',
  labelKey: 'channel',
  valueKey: 'total',
};

const data = {
  channels: [
    { channel: 'Shop', total: 60 },
    { channel: 'Web', total: 30 },
    { channel: 'Phone', total: 10 },
  ],
};

const arcColors = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('circle[stroke-dasharray]')).map((arc) =>
    arc.getAttribute('stroke'),
  );

describe('DonutChartWidgetView', () => {
  it('draws one arc per row and a legend with each share', () => {
    const { container } = render(<DonutChartWidgetView widget={widget} data={data} />);

    expect(arcColors(container)).toEqual(DEFAULT_CHART_COLORS.slice(0, 3));
    expect(
      Array.from(container.querySelectorAll('.nb-dashboard-donut__legend-item')).map((item) =>
        item.textContent?.replace(/\s+/g, ' ').trim(),
      ),
    ).toEqual(['Shop60%', 'Web30%', 'Phone10%']);
  });

  it('goes round the palette again when there are more rows than colours', () => {
    const { container } = render(
      <DonutChartWidgetView widget={{ ...widget, colors: ['#111', '#222'] }} data={data} />,
    );

    expect(arcColors(container)).toEqual(['#111', '#222', '#111']);
  });

  // An empty list used to win over the default palette, and every arc was drawn without a colour.
  it('falls back to the default palette when the widget brings an empty one', () => {
    const { container } = render(
      <DonutChartWidgetView widget={{ ...widget, colors: [] }} data={data} />,
    );

    expect(arcColors(container)).toEqual(DEFAULT_CHART_COLORS.slice(0, 3));
  });

  it('says there is no data instead of drawing an empty ring', () => {
    const { container } = render(<DonutChartWidgetView widget={widget} data={{ channels: [] }} />);

    expect(container.querySelector('.nb-dashboard-chart-empty')).not.toBeNull();
    expect(container.querySelector('svg')).toBeNull();
  });
});
