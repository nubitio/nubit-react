import { useEffect, useState, type ReactNode } from 'react';
import { AppDialog, Button, Spinner } from '@nubitio/ui';
import type { PivotStrings } from './strings';
import type { PivotCellInfo, PivotDrillDownColumn, PivotRow } from './types';

export interface PivotDrillDownProps<Row> {
  cell: PivotCellInfo;
  title: string;
  strings: PivotStrings;
  load: (cell: PivotCellInfo) => Promise<Row[]>;
  columns?: PivotDrillDownColumn<Row>[];
  onClose: () => void;
}

/** Rows drawn at once: a detail list is for checking a number, not for browsing the database. */
const ROW_LIMIT = 300;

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
  const [rows, setRows] = useState<Row[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    load(cell).then(
      (loaded) => {
        if (!cancelled) setRows(loaded);
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
    // Loaded once per opening: the dialog is mounted for one cell.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const shownColumns = columns ?? (rows ? inferColumns(rows) : []);
  const shown = rows?.slice(0, ROW_LIMIT) ?? [];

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
              {strings.detailsCount(shown.length, rows.length)}
            </span>
          ) : null}
          <Button variant="primary" onClick={onClose}>
            {strings.close}
          </Button>
        </>
      }
    >
      {failed ? (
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
        </div>
      )}
    </AppDialog>
  );
}
