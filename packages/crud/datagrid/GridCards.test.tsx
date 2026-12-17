import { createRef } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { initCoreI18n, type DataRecord } from '@nubitio/core';
import type { ResourceToolbarAction } from '../crud/ResourceConfig';
import { textField } from '../field/FieldBuilders';
import type { DataGridViewOptions } from './DataGridViewOptions';
import { GridCards } from './GridCards';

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

const fields = [textField().name('name').label('Name').build()];
const cardView = {
  primaryActionKey: 'pay',
  renderContent: vi.fn(({ row }: { row: DataRecord }) => <span>{String(row.name)}</span>),
};
const rowsOf = (count: number): DataRecord[] =>
  Array.from({ length: count }, (_, index) => ({ id: index + 1, name: `Row ${index + 1}` }));
const noKeys: unknown[] = [];
const noExpanded = new Set<unknown>();
const remoteOptions = {};
const permissions: string[] = [];

function cards(rows: DataRecord[], pay: (row: DataRecord) => void, rowsGeneration = 0) {
  // As a page does: a new options object and new callbacks on every render.
  const options = { fields, title: 'Sales', cardView } as unknown as DataGridViewOptions;
  const buildRowActions = (row: DataRecord): ResourceToolbarAction[] => [
    { key: 'pay', text: 'Pay', onClick: () => pay(row) },
  ];
  return (
    <GridCards
      options={options}
      rows={rows}
      rowsGeneration={rowsGeneration}
      isLoading={false}
      idField="id"
      getRowKey={(row) => row.id as number}
      selectedKeys={noKeys}
      selectRow={() => {}}
      openRow={() => {}}
      buildRowActions={buildRowActions}
      permissions={permissions}
      visibleFields={fields}
      remoteOptions={remoteOptions}
      hasCheckbox={false}
      expandedKeys={noExpanded}
      onToggleExpanded={() => {}}
      expandedCardKeys={noExpanded}
      onToggleCardExpanded={() => {}}
      onToggleRowMenu={() => {}}
      cardsRef={createRef<HTMLUListElement>()}
    />
  );
}

describe('GridCards', () => {
  afterEach(() => {
    cleanup();
    cardView.renderContent.mockClear();
  });

  it('renders only the new cards when a page is added to the list', () => {
    const rows = rowsOf(20);
    const { rerender } = render(cards(rows, () => {}));
    expect(cardView.renderContent).toHaveBeenCalledTimes(20);

    const longer = [...rows, { id: 21, name: 'Row 21' }];
    cardView.renderContent.mockClear();
    rerender(cards(longer, () => {}));

    expect(cardView.renderContent).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Row 21')).toBeTruthy();
  });

  it('runs the action of the latest render on a card that did not render again', () => {
    const rows = rowsOf(2);
    const first = vi.fn();
    const latest = vi.fn();
    const { rerender } = render(cards(rows, first));
    rerender(cards(rows, latest));

    fireEvent.click(screen.getAllByRole('button', { name: 'Pay' })[1]!);

    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledWith(rows[1]);
  });

  it('reads a row again after a reload, even when the store changed it in place', () => {
    const rows = rowsOf(2);
    const { rerender } = render(cards(rows, () => {}));

    rows[0]!.name = 'Edited';
    rerender(cards([...rows], () => {}, 1));

    expect(screen.getByText('Edited')).toBeTruthy();
  });
});
