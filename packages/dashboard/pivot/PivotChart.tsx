import { lazy, Suspense } from 'react';
import type { PivotChartProps } from './PivotChartView';

export type { PivotChartProps } from './PivotChartView';

// The chart is the only part of the pivot grid that needs `recharts`, an optional peer. Loading
// it on demand keeps the grid usable, and importable, in an app that never installed it.
const LazyChart = lazy(() =>
  import('./PivotChartView').then((module) => ({ default: module.PivotChartView })),
);

/** A chart of what a pivot grid shows right now. Needs the `recharts` peer. */
export function PivotChart(props: PivotChartProps) {
  return (
    <Suspense
      fallback={<div className="nb-pivot__chart" style={{ height: (props.height ?? 280) + 56 }} />}
    >
      <LazyChart {...props} />
    </Suspense>
  );
}
