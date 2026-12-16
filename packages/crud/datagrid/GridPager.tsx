import { AppDropdown, IconButton } from '@nubitio/ui';
import { useCoreTranslation } from '@nubitio/core';
import { getPageRange, PAGE_SIZE_OPTIONS } from './gridLayoutUtils';
import type { GridQueryState } from './useGridQueryState';

interface GridPagerProps {
  query: Pick<
    GridQueryState,
    'page' | 'pageSize' | 'setPage' | 'setPageSize' | 'goToPreviousPage' | 'goToNextPage'
  >;
  totalPages: number;
  recordRangeLabel: string;
  selectedCountLabel: string | null;
  pageStatusLabel: string | null;
  /** The refresh button sits in the pager instead of the toolbar. */
  refreshInFooter: boolean;
  onRefresh: () => void;
}

/** The grid footer: record range, page navigation and page size. */
export function GridPager({
  query,
  totalPages,
  recordRangeLabel,
  selectedCountLabel,
  pageStatusLabel,
  refreshInFooter,
  onRefresh,
}: GridPagerProps) {
  const { t } = useCoreTranslation();
  const { page, pageSize, setPage, setPageSize, goToPreviousPage, goToNextPage } = query;
  return (
    <div className="nb-datagrid__pager">
      <div className="nb-datagrid__pager-status" aria-live="polite">
        {refreshInFooter && (
          <IconButton
            className="nb-datagrid__pager-refresh"
            icon="ph ph-arrow-clockwise"
            label={t('grid.buttonRefresh')}
            onClick={onRefresh}
          />
        )}
        <span className="nb-datagrid__pager-info">{recordRangeLabel}</span>
        {selectedCountLabel && (
          <span className="nb-datagrid__pager-selected">{selectedCountLabel}</span>
        )}
        {pageStatusLabel && (
          <span className="nb-datagrid__pager-page-status">{pageStatusLabel}</span>
        )}
      </div>
      <div className="nb-datagrid__pager-nav">
        <button
          type="button"
          className="nb-datagrid__pager-btn"
          onClick={() => setPage(0)}
          disabled={page === 0}
          aria-label={t('grid.firstPage')}
        >
          <i className="ph ph-caret-double-left" aria-hidden="true" />
        </button>
        <button
          type="button"
          className="nb-datagrid__pager-btn"
          onClick={goToPreviousPage}
          disabled={page === 0}
          aria-label={t('grid.previousPage')}
        >
          <i className="ph ph-caret-left" aria-hidden="true" />
        </button>
        {getPageRange(page, totalPages).map((pageNum, i) =>
          pageNum === null ? (
            <span key={`ellipsis-${i}`} className="nb-datagrid__pager-ellipsis">
              …
            </span>
          ) : (
            <button
              key={pageNum}
              type="button"
              className={`nb-datagrid__pager-btn nb-datagrid__pager-btn--page${pageNum === page ? ' is-current' : ''}`}
              onClick={() => setPage(pageNum)}
              aria-current={pageNum === page ? 'page' : undefined}
            >
              {pageNum + 1}
            </button>
          ),
        )}
        <button
          type="button"
          className="nb-datagrid__pager-btn"
          onClick={() => goToNextPage(totalPages)}
          disabled={page + 1 >= totalPages}
          aria-label={t('grid.nextPage')}
        >
          <i className="ph ph-caret-right" aria-hidden="true" />
        </button>
        <button
          type="button"
          className="nb-datagrid__pager-btn"
          onClick={() => setPage(totalPages - 1)}
          disabled={page + 1 >= totalPages}
          aria-label={t('grid.lastPage')}
        >
          <i className="ph ph-caret-double-right" aria-hidden="true" />
        </button>
      </div>
      <div
        className="nb-datagrid__pager-size"
        role="group"
        aria-labelledby="nb-datagrid-page-size-label"
      >
        <span className="nb-datagrid__pager-size-label" id="nb-datagrid-page-size-label">
          {t('grid.rowsPerPage')}
        </span>
        <AppDropdown
          id="nb-datagrid-page-size"
          value={String(pageSize)}
          options={PAGE_SIZE_OPTIONS.map((n) => ({ value: String(n), label: String(n) }))}
          onChange={(value) => {
            setPageSize(Number(value));
            setPage(0);
          }}
          variant="compact"
          showFieldLabel={false}
        />
      </div>
    </div>
  );
}
