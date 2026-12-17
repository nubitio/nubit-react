import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// Mock useScreenSize before importing AdminShell so module-level MediaQueryList
// initialization doesn't run against a real (missing) matchMedia.
vi.mock('./useScreenSize', () => ({
  useScreenSize: vi.fn(),
  useScreenSizeClass: vi.fn(() => 'screen-large'),
}));

import { AdminShell, type AdminMenuItem } from './AdminShell';
import * as screenSizeModule from './useScreenSize';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// ── helpers ───────────────────────────────────────────────────────────────────

const items: AdminMenuItem[] = [
  { text: 'Dashboard', path: '/dashboard', icon: 'house' },
  { text: 'Products', path: '/products', icon: 'package' },
];

function Shell({ children }: { children?: React.ReactNode }) {
  return (
    <MemoryRouter>
      <AdminShell title="Test App" menuItems={items}>
        {children ?? <div>main content</div>}
      </AdminShell>
    </MemoryRouter>
  );
}

function setLargeScreen() {
  vi.mocked(screenSizeModule.useScreenSize).mockReturnValue({
    isXSmall: false,
    isSmall: false,
    isMedium: false,
    isLarge: true,
  });
}

function setSmallScreen() {
  vi.mocked(screenSizeModule.useScreenSize).mockReturnValue({
    isXSmall: true,
    isSmall: false,
    isMedium: false,
    isLarge: false,
  });
}

// ── rendering ─────────────────────────────────────────────────────────────────

describe('AdminShell rendering', () => {
  beforeEach(setLargeScreen);

  it('renders children', () => {
    render(
      <Shell>
        <span>hello world</span>
      </Shell>,
    );
    expect(screen.getByText('hello world')).toBeDefined();
  });

  it('renders the title in the header', () => {
    render(<Shell />);
    expect(screen.getByText('Test App')).toBeDefined();
  });

  it('renders menu items in the sidebar', () => {
    render(<Shell />);
    expect(screen.getByText('Dashboard')).toBeDefined();
    expect(screen.getByText('Products')).toBeDefined();
  });

  it('makes the scrollable content region keyboard focusable with an accessible name', () => {
    render(<Shell />);
    const main = screen.getByRole('main');
    expect(main.getAttribute('tabindex')).toBe('0');
    expect(main.getAttribute('aria-label')).toBe('Test App content');
  });
});

// ── menu state on large screen ────────────────────────────────────────────────

describe('AdminShell menu state — large screen', () => {
  beforeEach(setLargeScreen);

  it('starts with menu open on large screens', () => {
    render(<Shell />);
    const body = document.querySelector('.nb-admin-shell__body');
    expect(body?.classList.contains('is-open')).toBe(true);
  });

  it('toggle button closes the menu', () => {
    render(<Shell />);
    const body = document.querySelector('.nb-admin-shell__body');
    expect(body?.classList.contains('is-open')).toBe(true);
    act(() => {
      fireEvent.click(screen.getByLabelText('Toggle menu'));
    });
    expect(body?.classList.contains('is-closed')).toBe(true);
  });

  it('toggle button re-opens a closed menu', () => {
    render(<Shell />);
    const btn = screen.getByLabelText('Toggle menu');
    act(() => fireEvent.click(btn));
    act(() => fireEvent.click(btn));
    const body = document.querySelector('.nb-admin-shell__body');
    expect(body?.classList.contains('is-open')).toBe(true);
  });
});

// ── menu state on small screen ────────────────────────────────────────────────

describe('AdminShell menu state — small screen', () => {
  beforeEach(setSmallScreen);

  it('starts with menu closed on small screens', () => {
    render(<Shell />);
    const body = document.querySelector('.nb-admin-shell__body');
    expect(body?.classList.contains('is-closed')).toBe(true);
  });

  it('scrim overlay is shown when menu is open on small screen', () => {
    render(<Shell />);
    act(() => {
      fireEvent.click(screen.getByLabelText('Toggle menu'));
    });
    expect(document.querySelector('.nb-admin-shell__scrim')).not.toBeNull();
  });

  it('scrim click closes the menu', () => {
    render(<Shell />);
    act(() => fireEvent.click(screen.getByLabelText('Toggle menu')));
    const scrim = document.querySelector('.nb-admin-shell__scrim') as HTMLElement;
    act(() => fireEvent.click(scrim));
    const body = document.querySelector('.nb-admin-shell__body');
    expect(body?.classList.contains('is-closed')).toBe(true);
  });
});

// ── slots ─────────────────────────────────────────────────────────────────────

describe('AdminShell slots', () => {
  beforeEach(setLargeScreen);

  it('supports workspace layout and application-owned slots without changing the default', () => {
    const { rerender } = render(
      <MemoryRouter>
        <AdminShell
          variant="workspace"
          title="Sales"
          menuItems={items}
          brand={<span>Brand</span>}
          headerContent={<input aria-label="Search workspace" />}
          sidebarContext={<button type="button">Select branch</button>}
          bottomNavigation={<nav aria-label="Mobile destinations" />}
        >
          content
        </AdminShell>
      </MemoryRouter>,
    );
    expect(document.querySelector('.is-workspace-desktop')).not.toBeNull();
    expect(screen.getByText('Brand')).toBeDefined();
    expect(screen.getByRole('textbox', { name: 'Search workspace' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Select branch' })).toBeDefined();
    expect(screen.queryByRole('navigation', { name: 'Mobile destinations' })).toBeNull();

    fireEvent.click(screen.getByLabelText('Toggle menu'));
    expect(document.querySelector('.is-workspace-compact')).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Select branch' })).toBeNull();

    setSmallScreen();
    rerender(
      <MemoryRouter>
        <AdminShell menuItems={items} bottomNavigation={<nav aria-label="Mobile destinations" />}>
          content
        </AdminShell>
      </MemoryRouter>,
    );
    expect(screen.getByRole('navigation', { name: 'Mobile destinations' })).toBeDefined();
    expect(document.querySelector('.is-workspace-desktop')).toBeNull();
  });

  it('renders footer slot', () => {
    render(
      <MemoryRouter>
        <AdminShell title="T" menuItems={[]} footer={<span>My Footer</span>}>
          content
        </AdminShell>
      </MemoryRouter>,
    );
    expect(screen.getByText('My Footer')).toBeDefined();
  });

  it('renders theme switcher slot', () => {
    render(
      <MemoryRouter>
        <AdminShell
          title="T"
          menuItems={[]}
          renderThemeSwitcher={() => <button type="button">theme</button>}
        >
          content
        </AdminShell>
      </MemoryRouter>,
    );
    expect(screen.getByText('theme')).toBeDefined();
  });
});

describe('AdminShell section tabs', () => {
  beforeEach(setLargeScreen);

  const tabs = {
    label: 'Ventas',
    items: [
      { text: 'Ventas', path: '/sales' },
      { text: 'Cotizaciones', path: '/quotes' },
    ],
    activePath: '/quotes',
  };

  it('puts the tabs in the top bar and in a row above the page, marking the open one', () => {
    render(
      <MemoryRouter>
        <AdminShell title="Test App" menuItems={items} sectionTabs={tabs}>
          <div>main content</div>
        </AdminShell>
      </MemoryRouter>,
    );

    const header = screen.getByTestId('admin-section-tabs');
    expect(header.closest('.nb-admin-header-toolbar--with-navigation')).not.toBeNull();
    expect(screen.getByTestId('admin-section-tabs-page').closest('main')).not.toBeNull();
    const current = screen.getAllByRole('link', { current: 'page' });
    expect(current.map((link) => link.textContent)).toEqual(['Cotizaciones', 'Cotizaciones']);
  });

  it('shows nothing for a section of one screen', () => {
    render(
      <MemoryRouter>
        <AdminShell
          title="Test App"
          menuItems={items}
          sectionTabs={{ ...tabs, items: tabs.items.slice(0, 1) }}
        >
          <div>main content</div>
        </AdminShell>
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('admin-section-tabs')).toBeNull();
    expect(document.querySelector('.nb-admin-header-toolbar--with-navigation')).toBeNull();
  });
});
