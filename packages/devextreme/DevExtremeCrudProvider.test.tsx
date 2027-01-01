import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useCrudViews } from '@nubitio/crud';

import { DevExtremeCrudProvider } from './DevExtremeCrudProvider';
import { DevExtremeDataGridView } from './DevExtremeDataGridView';
import { DevExtremeFormView } from './DevExtremeFormView';
import { DevExtremeThemeSync } from './DevExtremeThemeSync';

// DevExtreme is a peer dependency and is not installed here; nothing below renders its widgets.
vi.mock('devextreme/data/custom_store', () => ({ default: class CustomStore {} }));
vi.mock('devextreme-react/data-grid', () => ({ default: () => null }));
vi.mock('devextreme-react/form', () => ({ default: () => null, SimpleItem: () => null }));

const themeLink = () =>
  document.getElementById('nb-devextreme-theme-link') as HTMLLinkElement | null;

let systemPrefersDark = false;
const systemListeners = new Set<() => void>();

beforeEach(() => {
  systemPrefersDark = false;
  systemListeners.clear();
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      get matches() {
        return systemPrefersDark;
      },
      addEventListener: (_: string, listener: () => void) => systemListeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => systemListeners.delete(listener),
    })),
  );
});

afterEach(() => {
  cleanup();
  themeLink()?.remove();
  delete document.documentElement.dataset.theme;
  vi.unstubAllGlobals();
});

describe('DevExtremeThemeSync', () => {
  it('loads the stylesheet of the theme the page is in', () => {
    document.documentElement.dataset.theme = 'dark';

    render(<DevExtremeThemeSync />);

    expect(themeLink()?.getAttribute('href')).toBe('/devextreme-themes/dx.dark.css');
    expect(themeLink()?.rel).toBe('stylesheet');
  });

  it('follows the system when the page names no theme', () => {
    systemPrefersDark = true;

    render(<DevExtremeThemeSync basePath="/assets/dx/" />);

    expect(themeLink()?.getAttribute('href')).toBe('/assets/dx/dx.dark.css');
  });

  it('swaps the stylesheet when the page changes theme, without adding a second one', async () => {
    document.documentElement.dataset.theme = 'light';
    render(<DevExtremeThemeSync />);

    await act(async () => {
      document.documentElement.dataset.theme = 'dark';
      await Promise.resolve();
    });

    expect(themeLink()?.getAttribute('href')).toBe('/devextreme-themes/dx.dark.css');
    expect(document.querySelectorAll('#nb-devextreme-theme-link')).toHaveLength(1);
  });

  it('follows a change of the system theme only while the page names none', () => {
    render(<DevExtremeThemeSync />);
    expect(themeLink()?.getAttribute('href')).toBe('/devextreme-themes/dx.light.css');

    systemPrefersDark = true;
    act(() => systemListeners.forEach((listener) => listener()));
    expect(themeLink()?.getAttribute('href')).toBe('/devextreme-themes/dx.dark.css');

    document.documentElement.dataset.theme = 'light';
    systemPrefersDark = false;
    act(() => systemListeners.forEach((listener) => listener()));
    expect(document.querySelectorAll('#nb-devextreme-theme-link')).toHaveLength(1);
  });

  it('stops listening when it is removed', () => {
    const { unmount } = render(<DevExtremeThemeSync />);

    unmount();

    expect(systemListeners.size).toBe(0);
  });
});

describe('DevExtremeCrudProvider', () => {
  const Probe = () => {
    const views = useCrudViews();
    return (
      <p>
        {views.DataGridView === DevExtremeDataGridView ? 'dx grid' : 'other grid'},{' '}
        {views.FormView === DevExtremeFormView ? 'dx form' : 'other form'}
      </p>
    );
  };

  it('gives the screens the DevExtreme grid and form, and loads the theme', () => {
    render(
      <DevExtremeCrudProvider>
        <Probe />
      </DevExtremeCrudProvider>,
    );

    expect(screen.getByText('dx grid, dx form')).toBeTruthy();
    expect(themeLink()).not.toBeNull();
  });

  it('keeps the view the application swaps in', () => {
    const OwnForm = (() => null) as never;

    render(
      <DevExtremeCrudProvider views={{ FormView: OwnForm }}>
        <Probe />
      </DevExtremeCrudProvider>,
    );

    expect(screen.getByText('dx grid, other form')).toBeTruthy();
  });

  it('loads no theme when the application brings its own', () => {
    render(
      <DevExtremeCrudProvider syncTheme={false}>
        <Probe />
      </DevExtremeCrudProvider>,
    );

    expect(themeLink()).toBeNull();
  });
});
