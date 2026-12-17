import { useEffect, useRef, type RefObject } from 'react';
import { Button, IconButton } from '@nubitio/ui';
import { useCoreTranslation } from '@nubitio/core';

interface GridCardsFooterProps {
  loadedCount: number;
  totalCount: number;
  hasMore: boolean;
  isLoadingMore: boolean;
  loadMoreError: boolean;
  onLoadMore: () => void;
  onRetry: () => void;
  /** The refresh button sits here when the grid asks for it in the footer. */
  showRefresh: boolean;
  onRefresh: () => void;
  /** The card list, which is the scroll container when the grid has a bounded height. */
  listRef: RefObject<HTMLUListElement | null>;
}

/** How far ahead of the end of the list the next page is asked for. */
const LOAD_AHEAD = '300px';

/**
 * The end of an infinitely scrolled card list. It says how much of the result is on screen
 * and asks for the next page when it comes into view; the button does the same for keyboard
 * users and wherever the list cannot be observed.
 */
export function GridCardsFooter({
  loadedCount,
  totalCount,
  hasMore,
  isLoadingMore,
  loadMoreError,
  onLoadMore,
  onRetry,
  showRefresh,
  onRefresh,
  listRef,
}: GridCardsFooterProps) {
  const { t } = useCoreTranslation();
  const footerRef = useRef<HTMLLIElement>(null);
  const onLoadMoreRef = useRef(onLoadMore);
  useEffect(() => {
    onLoadMoreRef.current = onLoadMore;
  }, [onLoadMore]);

  const waitsForScroll = hasMore && !isLoadingMore && !loadMoreError;
  useEffect(() => {
    const footer = footerRef.current;
    if (!waitsForScroll || !footer || typeof IntersectionObserver === 'undefined') return;
    const list = listRef.current;
    // A list that scrolls on its own is observed directly, so the next page can be asked
    // for a little early. One that grows with the page must be measured against the
    // viewport: against itself its end is always in view.
    const listScrolls = !!list && list.scrollHeight > list.clientHeight + 1;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) onLoadMoreRef.current();
      },
      listScrolls ? { root: list, rootMargin: `0px 0px ${LOAD_AHEAD} 0px` } : undefined,
    );
    observer.observe(footer);
    return () => observer.disconnect();
    // A new observer per page: one that stayed in view after a short page fires again.
  }, [listRef, loadedCount, waitsForScroll]);

  return (
    <li className="nb-datagrid__cards-footer" ref={footerRef}>
      {loadMoreError ? (
        <span className="nb-datagrid__cards-footer-status" role="alert">
          {t('grid.loadMoreError')}
        </span>
      ) : (
        <span className="nb-datagrid__cards-footer-status" aria-live="polite">
          {isLoadingMore && (
            <span className="nb-datagrid__cards-footer-spinner" aria-hidden="true" />
          )}
          {isLoadingMore
            ? t('grid.loading')
            : hasMore
              ? t('grid.loadedCount', { count: loadedCount, total: totalCount })
              : t('grid.allLoaded', { total: totalCount })}
        </span>
      )}
      {loadMoreError && (
        <Button size="sm" onClick={onRetry}>
          {t('grid.retry')}
        </Button>
      )}
      {waitsForScroll && (
        <Button size="sm" variant="ghost" onClick={onLoadMore}>
          {t('grid.loadMore')}
        </Button>
      )}
      {showRefresh && !isLoadingMore && (
        <IconButton
          icon="ph ph-arrow-clockwise"
          label={t('grid.buttonRefresh')}
          onClick={onRefresh}
        />
      )}
    </li>
  );
}
