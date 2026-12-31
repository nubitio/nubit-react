/**
 * Integration "wiring-contract" tests for the CRUD engine against a REST backend.
 *
 * These do not click through the DOM (that would couple the safety net to the
 * 1097-line form's portals / matchMedia / async lookups). Instead they render the
 * real `SmartCrudPage` entry point with:
 *   - explicit fields (so no Hydra schema provider is needed),
 *   - the `RestAdapter`,
 *   - a mock `CoreHttpClient` that captures requests,
 *   - an in-memory `ResourceStore` factory,
 * and drive create / edit / delete through the public imperative `FormHandle`.
 *
 * The assertions verify the engine's data contract — that operations reach the
 * backend with the URL, method and RestAdapter-serialized body the engine promises.
 */
import React, { createRef } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, waitFor, act, cleanup, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import {
  CoreHttpProvider,
  CoreRuntimeProvider,
  initCoreI18n,
  type CoreHttpClient,
  type CoreRuntime,
} from '@nubitio/core';

import { SmartCrudPage } from './SmartCrudPage';
import { defineResource } from './defineResource';
import { RestAdapter } from '../adapter/RestAdapter';
import { ResourceStoreProvider, type ResourceStore } from '../data/ResourceStore';
import { identityField, textField } from '../field/FieldBuilders';
import type { FormHandle } from '../form/FormHandle';
import { GridPreferencesProvider, type GridPreferences } from '../datagrid/GridPreferences';

// ── i18n bootstrap (react-i18next requires an initialized instance) ────────────
beforeAll(() => {
  if (!i18next.isInitialized) {
    void i18next.use(initReactI18next).init({
      lng: 'en',
      fallbackLng: 'en',
      ns: ['core'],
      defaultNS: 'core',
      resources: {},
      interpolation: { escapeValue: false },
    });
  }
  initCoreI18n();
});

// ── Shared resource definition (one config, varied only by the route entry) ────
const API_URL = '/api/products';

const resource = defineResource(API_URL, {
  title: 'Products',
  mercure: false,
  adapter: RestAdapter,
  routing: { routeParam: 'id' },
  fields: [identityField().build(), textField().name('name').label('Name').build()],
});

// Regression fixture for the "Nuevo does nothing in editMode: 'batch'" bug:
// CrudPage used to hide its <CrudFormShell> (the add/edit dialog) for every
// inline edit mode, but only 'row' mode has a real inline replacement for it
// (NativeDataGridView's openRow() short-circuits to inlineEdit.startEdit()
// only when editMode === 'row'). 'cell' and 'batch' modes have no inline
// "add new record" path, so hiding the dialog for them left "Nuevo" — and
// clicking a row to edit — silently doing nothing.
const batchResource = defineResource(API_URL, {
  title: 'Products',
  mercure: false,
  adapter: RestAdapter,
  routing: { routeParam: 'id' },
  editMode: 'batch',
  fields: [identityField().build(), textField().name('name').label('Name').build()],
});

// ── Test doubles ───────────────────────────────────────────────────────────────
const okResponse = <T,>(data: T) => ({
  data,
  status: 200,
  headers: new Headers(),
  response: {} as Response,
});

interface HttpMock {
  client: CoreHttpClient;
  get: ReturnType<typeof vi.fn>;
  post: ReturnType<typeof vi.fn>;
  patch: ReturnType<typeof vi.fn>;
  delete: ReturnType<typeof vi.fn>;
}

function makeHttpMock(): HttpMock {
  const get = vi.fn(async () => okResponse({ items: [], total: 0 }));
  const post = vi.fn(async () => okResponse({ id: 1 }));
  const patch = vi.fn(async () => okResponse({ id: 1 }));
  const del = vi.fn(async () => okResponse({}));
  const client = { get, post, patch, delete: del } as unknown as CoreHttpClient;
  return { client, get, post, patch, delete: del };
}

const SEED = [
  { id: 1, name: 'Laptop' },
  { id: 2, name: 'Mouse' },
];

function makeStore(loadSpy: ReturnType<typeof vi.fn>): ResourceStore {
  return { load: loadSpy as unknown as ResourceStore['load'] };
}

const runtime: CoreRuntime = {
  notify: () => undefined,
  confirm: () => true, // auto-accept delete confirmation
};

function renderPage(
  entry: string,
  formRef: React.RefObject<FormHandle | null>,
  http: HttpMock,
  loadSpy: ReturnType<typeof vi.fn>,
  resourceUnderTest: typeof resource = resource,
  preferences: GridPreferences = {},
) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <CoreHttpProvider client={http.client}>
        <CoreRuntimeProvider runtime={runtime}>
          <ResourceStoreProvider factory={() => makeStore(loadSpy)}>
            <GridPreferencesProvider value={preferences}>
              <MemoryRouter initialEntries={[entry]}>
                <Routes>
                  <Route
                    path="/:id"
                    element={<SmartCrudPage resource={resourceUnderTest} formRef={formRef} />}
                  />
                  <Route
                    path="/"
                    element={<SmartCrudPage resource={resourceUnderTest} formRef={formRef} />}
                  />
                </Routes>
              </MemoryRouter>
            </GridPreferencesProvider>
          </ResourceStoreProvider>
        </CoreRuntimeProvider>
      </CoreHttpProvider>
    </QueryClientProvider>,
  );
}

let http: HttpMock;
let loadSpy: ReturnType<typeof vi.fn>;

beforeEach(() => {
  http = makeHttpMock();
  loadSpy = vi.fn(async () => ({ data: SEED, totalCount: SEED.length }));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('CRUD engine ↔ RestAdapter wiring', () => {
  it('keeps column filters without adding another search box to page-style tables', async () => {
    renderPage('/', createRef<FormHandle>(), http, loadSpy, {
      ...resource,
      gridAppearance: 'page',
      filterRow: true,
    });

    expect(await screen.findByRole('textbox', { name: 'Filter Name' })).not.toBeNull();
    expect(screen.queryByRole('searchbox')).toBeNull();
  });

  it('hides the column filter row when the person prefers, and lets them turn it back on', async () => {
    const onFilterRowChange = vi.fn();
    renderPage('/', createRef<FormHandle>(), http, loadSpy, resource, {
      filterRow: false,
      onFilterRowChange,
    });

    await screen.findByText('Laptop');
    expect(screen.queryByRole('textbox', { name: 'Filter Name' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
    const toggle = await screen.findByLabelText('Filters in the table columns');
    fireEvent.click(toggle);
    expect(onFilterRowChange).toHaveBeenCalledWith(true);
  });

  it('puts filters and toolbar in one row, keeping the heading for screen readers, when the app asks', async () => {
    const { container } = renderPage(
      '/',
      createRef<FormHandle>(),
      http,
      loadSpy,
      { ...resource, gridAppearance: 'page' },
      { controlsInOneRow: true },
    );

    await screen.findByText('Laptop');
    expect(container.querySelector('.nb-datagrid__controls--one-row')).not.toBeNull();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Products' }).parentElement?.className,
    ).toContain('nb-datagrid__heading--sr-only');
  });

  it('puts the resource toolbarStart content in the toolbar', async () => {
    renderPage('/', createRef<FormHandle>(), http, loadSpy, {
      ...resource,
      gridAppearance: 'page',
      toolbarStart: <button type="button">Catalog menu</button>,
    });

    await screen.findByText('Laptop');
    expect(
      screen.getByRole('button', { name: 'Catalog menu' }).closest('.nb-datagrid__toolbar'),
    ).not.toBeNull();
  });

  it('stacks toolbar and filters, with a visible heading, by default', async () => {
    const { container } = renderPage('/', createRef<FormHandle>(), http, loadSpy, {
      ...resource,
      gridAppearance: 'page',
    });

    await screen.findByText('Laptop');
    expect(container.querySelector('.nb-datagrid__controls--one-row')).toBeNull();
    expect(container.querySelector('.nb-datagrid__heading--sr-only')).toBeNull();
  });

  it('says the record range once, in the pager, not again under a page heading', async () => {
    const { container } = renderPage('/', createRef<FormHandle>(), http, loadSpy, {
      ...resource,
      gridAppearance: 'page',
    });

    await screen.findByText('Laptop');
    expect(container.querySelector('.nb-datagrid__heading p')).toBeNull();
    expect(container.querySelector('.nb-datagrid__pager-info')?.textContent).toMatch(/1.2/);
  });

  it('wires configured search and compact density through to the card grid', async () => {
    const { container } = renderPage('/', createRef<FormHandle>(), http, loadSpy, {
      ...resource,
      cardView: { defaultView: 'cards', density: 'compact' },
      filterRow: false,
      quickSearch: { searchExpr: ['name', 'sku'], placeholder: 'Find a product' },
    });

    const input = await screen.findByRole('searchbox', { name: 'Find a product' });
    expect(container.querySelector('.nb-datagrid--cards-compact')).not.toBeNull();
    fireEvent.change(input, { target: { value: 'Laptop' } });
    await waitFor(() =>
      expect(loadSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ searchExpr: ['name', 'sku'], searchValue: 'Laptop', filter: [] }),
      ),
    );
  });

  it('hydrates a page-mode deep link before editing and does not reload on field changes', async () => {
    const formRef = createRef<FormHandle>();
    http.get.mockResolvedValue(okResponse({ id: 7, name: 'Loaded product' }));
    renderPage('/7', formRef, http, loadSpy, { ...resource, viewMode: 'page' });
    await waitFor(() => expect(formRef.current?.getFieldValue('name')).toBe('Loaded product'));
    expect(http.get).toHaveBeenCalledWith(
      `${API_URL}/7`,
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    act(() => formRef.current!.setFieldValue('name', 'Changed locally'));
    await waitFor(() => expect(formRef.current?.getFieldValue('name')).toBe('Changed locally'));
    expect(http.get).toHaveBeenCalledTimes(1);
  });

  it('does not open an empty editable page when record loading fails', async () => {
    const formRef = createRef<FormHandle>();
    http.get.mockRejectedValue({ status: 403 });
    renderPage('/7', formRef, http, loadSpy, { ...resource, viewMode: 'page' });
    await screen.findByText('Access denied');
    expect(formRef.current).toBeNull();
    expect(document.querySelector('.nb-crud-page-shell')).toBeNull();
    expect(http.patch).not.toHaveBeenCalled();
  });

  it('keeps a locked page-mode record read-only after loading', async () => {
    const formRef = createRef<FormHandle>();
    http.get.mockResolvedValue(okResponse({ id: 7, name: 'Issued product' }));
    renderPage('/7', formRef, http, loadSpy, {
      ...resource,
      viewMode: 'page',
      permissions: { canEdit: true, canView: true, canEditRow: () => false },
    });
    await waitFor(() => expect(formRef.current?.getFieldValue('name')).toBe('Issued product'));
    expect((document.querySelector('input[name="name"]') as HTMLInputElement).readOnly).toBe(true);
    expect(document.querySelector('.nb-dialog-save-button')).toBeNull();
  });

  it('aborts fallback HTTP loading and ignores completion after unmount', async () => {
    let complete!: (value: unknown) => void;
    http.get.mockImplementation(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    const formRef = createRef<FormHandle>();
    const result = renderPage('/7', formRef, http, loadSpy, { ...resource, viewMode: 'page' });
    await waitFor(() => expect(http.get).toHaveBeenCalled());
    const signal = http.get.mock.calls[0]![1].signal as AbortSignal;
    result.unmount();
    expect(signal.aborted).toBe(true);
    await act(async () => {
      complete(okResponse({ id: 7, name: 'Late response' }));
    });
    expect(formRef.current).toBeNull();
  });

  it('blocks a create deep link when creation is denied', async () => {
    const formRef = createRef<FormHandle>();
    renderPage('/new', formRef, http, loadSpy, {
      ...resource,
      viewMode: 'page',
      permissions: { canAdd: false, canView: true },
    });
    await screen.findByText('Access denied');
    expect(document.querySelector('.nb-crud-page-shell')).toBeNull();
    expect(http.post).not.toHaveBeenCalled();
  });

  it('retries a failed record link without exposing an empty editable form', async () => {
    http.get
      .mockRejectedValueOnce({ status: 500 })
      .mockResolvedValueOnce(okResponse({ id: 7, name: 'Recovered record' }));
    const formRef = createRef<FormHandle>();
    renderPage('/7', formRef, http, loadSpy, { ...resource, viewMode: 'page' });
    await screen.findByText("Couldn't load data");
    expect(document.querySelector('.nb-crud-page-shell')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(formRef.current?.getFieldValue('name')).toBe('Recovered record'));
  });

  it('shows a missing-record state when the store returns no record', async () => {
    http.get.mockResolvedValueOnce(okResponse(null));
    renderPage('/7', createRef<FormHandle>(), http, loadSpy, { ...resource, viewMode: 'page' });
    await screen.findByText('Record not found');
    expect(document.querySelector('.nb-crud-page-shell')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });
  it('loads grid data through the injected ResourceStore factory', async () => {
    renderPage('/', createRef<FormHandle>(), http, loadSpy);
    await waitFor(() => expect(loadSpy).toHaveBeenCalled());
  });

  it('create → POST to the collection URL with the form body', async () => {
    const formRef = createRef<FormHandle>();
    renderPage('/new', formRef, http, loadSpy);

    await waitFor(() => expect(formRef.current).not.toBeNull());

    act(() => {
      formRef.current!.setValues({ name: 'Keyboard' });
      formRef.current!.save();
    });

    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1));
    expect(http.post).toHaveBeenCalledWith(API_URL, expect.objectContaining({ name: 'Keyboard' }));
    expect(http.patch).not.toHaveBeenCalled();
  });

  it('edit → PATCH to the item URL built by the adapter', async () => {
    const formRef = createRef<FormHandle>();
    renderPage('/7', formRef, http, loadSpy);

    await waitFor(() => expect(formRef.current).not.toBeNull());

    act(() => {
      formRef.current!.setValues({ id: 7, name: 'Edited' });
      formRef.current!.setIsEdit(true);
      formRef.current!.save();
    });

    await waitFor(() => expect(http.patch).toHaveBeenCalledTimes(1));
    expect(http.patch).toHaveBeenCalledWith(
      `${API_URL}/7`,
      expect.objectContaining({ name: 'Edited' }),
    );
    expect(http.post).not.toHaveBeenCalled();
  });

  it('delete → DELETE to the item URL after confirmation', async () => {
    const formRef = createRef<FormHandle>();
    renderPage('/new', formRef, http, loadSpy);

    await waitFor(() => expect(formRef.current).not.toBeNull());

    act(() => {
      formRef.current!.deleteRow({ id: 9, name: 'Doomed' });
    });

    await waitFor(() => expect(http.delete).toHaveBeenCalledTimes(1));
    expect(http.delete).toHaveBeenCalledWith(`${API_URL}/9`);
  });
});

describe("viewMode: 'page' grid delete", () => {
  it('deletes from the list even though the form shell is not mounted', async () => {
    const formRef = createRef<FormHandle>();
    renderPage('/', formRef, http, loadSpy, { ...resource, viewMode: 'page' });

    // List showing: the page shell is closed, so FormView (and formRef) is unmounted.
    const row = (await screen.findByText('Laptop')).closest('tr') as HTMLElement;
    expect(formRef.current).toBeNull();

    fireEvent.keyDown(row, { key: 'Delete' });
    fireEvent.click(await screen.findByRole('button', { name: /buttonDelete|delete/i }));

    await waitFor(() => expect(http.delete).toHaveBeenCalledTimes(1));
    expect(http.delete).toHaveBeenCalledWith(`${API_URL}/1`);
  });
});

describe("editMode: 'batch' still renders the add/edit dialog", () => {
  it('create → POST still fires with editMode "batch" (form actually mounts)', async () => {
    const formRef = createRef<FormHandle>();
    renderPage('/new', formRef, http, loadSpy, batchResource);

    // Before the fix, CrudPage never rendered <CrudFormShell> for any inline
    // edit mode, so <FormView ref={formRef}> never mounted and this ref
    // stayed null forever — "Nuevo" silently did nothing.
    await waitFor(() => expect(formRef.current).not.toBeNull());

    act(() => {
      formRef.current!.setValues({ name: 'Keyboard' });
      formRef.current!.save();
    });

    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1));
    expect(http.post).toHaveBeenCalledWith(API_URL, expect.objectContaining({ name: 'Keyboard' }));
  });

  it('edit → PATCH still fires with editMode "batch" (row-click dialog still mounts)', async () => {
    const formRef = createRef<FormHandle>();
    renderPage('/7', formRef, http, loadSpy, batchResource);

    await waitFor(() => expect(formRef.current).not.toBeNull());

    act(() => {
      formRef.current!.setValues({ id: 7, name: 'Edited' });
      formRef.current!.setIsEdit(true);
      formRef.current!.save();
    });

    await waitFor(() => expect(http.patch).toHaveBeenCalledTimes(1));
    expect(http.patch).toHaveBeenCalledWith(
      `${API_URL}/7`,
      expect.objectContaining({ name: 'Edited' }),
    );
  });
});
