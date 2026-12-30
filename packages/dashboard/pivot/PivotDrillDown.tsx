import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppDialog, Button, Spinner } from '@nubitio/ui';
import type { PivotStrings } from './strings';
import type { PivotCellInfo, PivotDrillDownColumn, PivotDrillPage, PivotRow } from './types';

export interface PivotDrillDownProps<Row> {
  cell: PivotCellInfo;
  title: string;
  strings: PivotStrings;
  load: (
    cell: PivotCellInfo,
    page: { offset: number; limit: number },
    signal?: AbortSignal,
  ) => Promise<PivotDrillPage<Row>>;
  columns?: PivotDrillDownColumn<Row>[];
  onClose: () => void;
}

/** Rows drawn (and asked for) at a time: a detail list is for checking a number. */
const PAGE_ROWS = 300;

function inferColumns<Row>(rows: Row[]): PivotDrillDownColumn<Row>[] {
  const first = rows[0] as PivotRow | undefined;
  if (!first) return [];
  return Object.keys(first)
    .filter((key) => first[key] === null || typeof first[key] !== 'object')
    .slice(0, 12)
    .map((key) => ({
      key,
      caption: key,
      align: typeof first[key] === 'number' ? 'right' : 'left',
    }));
}

const plain = (value: unknown): ReactNode =>
  value === null || value === undefined
    ? ''
    : typeof value === 'object'
      ? JSON.stringify(value)
      : String(value);

/** The fact rows behind one cell. */
export function PivotDrillDown<Row>({
  cell,
  title,
  strings,
  load,
  columns,
  onClose,
}: PivotDrillDownProps<Row>) {
  const [page, setPage] = useState<PivotDrillPage<Row> | null>(null);
  const [visible, setVisible] = useState(PAGE_ROWS);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const abort = useRef<AbortController | null>(null);

  const fetchFrom = useCallback(
    (offset: number, signal: AbortSignal) => {
      load(cell, { offset, limit: PAGE_ROWS }, signal).then(
        (next) => {
          if (signal.aborted) return;
          setPage((current) =>
            offset > 0 && current
              ? { rows: [...current.rows, ...next.rows], total: next.total }
              : next,
          );
          setLoading(false);
        },
        () => {
          if (signal.aborted) return;
          setFailed(true);
          setLoading(false);
        },
      );
    },
    [load, cell],
  );
  useEffect(() => {
    const controller = new AbortController();
    abort.current = controller;
    fetchFrom(0, controller.signal);
    return () => controller.abort();
    // Loaded once per opening: the dialog is mounted for one cell.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rows = page?.rows ?? null;
  const total = page?.total ?? 0;
  const shown = rows?.slice(0, visible) ?? [];
  const shownColumns = columns ?? (rows ? inferColumns(rows) : []);
  const showMore = () => {
    const next = shown.length + PAGE_ROWS;
    setVisible(next);
    if (!rows || rows.length >= Math.min(next, total) || !abort.current) return;
    setFailed(false);
    setLoading(true);
    fetchFrom(rows.length, abort.current.signal);
  };

  return (
    <AppDialog
      open
      title={title}
      onClose={onClose}
      width={920}
      className="nb-pivot-drill"
      footer={
        <>
          {rows ? (
            <span className="nb-pivot-drill__count">
              {strings.detailsCount(shown.length, total)}
            </span>
          ) : null}
          {rows && shown.length < total ? (
            <Button onClick={showMore} disabled={loading}>
              {strings.showMore}
            </Button>
          ) : null}
          <Button variant="primary" onClick={onClose}>
            {strings.close}
          </Button>
        </>
      }
    >
      {failed && !rows ? (
        <p className="nb-pivot-filter__note">{strings.loadError}</p>
      ) : !rows ? (
        <div className="nb-pivot-filter__loading">
          <Spinner />
        </div>
      ) : rows.length === 0 ? (
        <p className="nb-pivot-filter__note">{strings.noData}</p>
      ) : (
        <div className="nb-pivot-drill__scroll" role="region" aria-label={title} tabIndex={0}>
          <table className="nb-pivot-drill__table">
            <thead>
              <tr>
                {shownColumns.map((column) => (
                  <th
                    key={column.key}
                    scope="col"
                    className={column.align === 'right' ? 'is-right' : ''}
                  >
                    {column.caption}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((row, index) => (
                <tr key={index}>
                  {shownColumns.map((column) => (
                    <td key={column.key} className={column.align === 'right' ? 'is-right' : ''}>
                      {column.render ? column.render(row) : plain((row as PivotRow)[column.key])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {failed ? <p className="nb-pivot-filter__note">{strings.loadError}</p> : null}
        </div>
      )}
    </AppDialog>
  );
}
