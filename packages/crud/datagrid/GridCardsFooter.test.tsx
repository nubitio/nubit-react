import { createRef } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { initCoreI18n } from '@nubitio/core';
import { GridCardsFooter } from './GridCardsFooter';

beforeAll(async () => {
  if (!i18next.isInitialized) {
    await i18next.use(initReactI18next).init({
      lng: 'es',
      fallbackLng: 'es',
      ns: ['core'],
      defaultNS: 'core',
      resources: {},
      interpolation: { escapeValue: false },
    });
  }
  initCoreI18n();
});

type ObserverCallback = (entries: Array<{ isIntersecting: boolean }>) => void;

function stubIntersectionObserver() {
  const observers: Array<{ callback: ObserverCallback; disconnect: ReturnType<typeof vi.fn> }> = [];
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      disconnect = vi.fn();
      constructor(callback: ObserverCallback) {
        observers.push({ callback, disconnect: this.disconnect });
      }
      observe() {}
    },
  );
  return observers;
}

const footer = (overrides: Partial<Parameters<typeof GridCardsFooter>[0]> = {}) => (
  <ul>
    <GridCardsFooter
      loadedCount={20}
      totalCount={45}
      hasMore
      isLoadingMore={false}
      loadMoreError={false}
      onLoadMore={() => {}}
      onRetry={() => {}}
      showRefresh={false}
      onRefresh={() => {}}
      listRef={createRef<HTMLUListElement>()}
      {...overrides}
    />
  </ul>
);

describe('GridCardsFooter', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('asks for the next page when the end of the list comes into view', () => {
    const observers = stubIntersectionObserver();
    const onLoadMore = vi.fn();
    render(footer({ onLoadMore }));

    expect(screen.getByText('20 de 45 registros')).toBeTruthy();
    observers[0]!.callback([{ isIntersecting: false }]);
    expect(onLoadMore).not.toHaveBeenCalled();
    observers[0]!.callback([{ isIntersecting: true }]);
    expect(onLoadMore).toHaveBeenCalledTimes(1);
  });

  it('offers the next page as a button too', () => {
    const onLoadMore = vi.fn();
    render(footer({ onLoadMore }));

    fireEvent.click(screen.getByRole('button', { name: 'Cargar más' }));
    expect(onLoadMore).toHaveBeenCalledTimes(1);
  });

  it('stops watching the list while a page loads and once everything is loaded', () => {
    const observers = stubIntersectionObserver();
    const { rerender } = render(footer());
    expect(observers).toHaveLength(1);

    rerender(footer({ isLoadingMore: true }));
    expect(observers[0]!.disconnect).toHaveBeenCalled();
    expect(screen.getByText('Cargando...')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cargar más' })).toBeNull();

    rerender(footer({ loadedCount: 45, hasMore: false }));
    expect(observers).toHaveLength(1);
    expect(screen.getByText('45 registros')).toBeTruthy();
  });

  it('keeps the page that failed one tap away', () => {
    const onRetry = vi.fn();
    render(footer({ loadMoreError: true, onRetry }));

    expect(screen.getByRole('alert').textContent).toBe('No se pudieron cargar más registros.');
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
