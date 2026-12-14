import { useState } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Combobox } from './Combobox';
import { OverlayContainerProvider } from './OverlayContainer';

afterEach(cleanup);

const options = [
  { value: 'pe', label: 'Peru' },
  { value: 'cl', label: 'Chile' },
];

/** An application's own modal: its popovers have to open inside it. */
function OwnModal() {
  const [root, setRoot] = useState<HTMLElement | null>(null);
  return (
    <div ref={setRoot} data-testid="own-modal">
      <OverlayContainerProvider container={root}>
        <Combobox label="Country" options={options} value={null} onChange={vi.fn()} />
      </OverlayContainerProvider>
    </div>
  );
}

describe('OverlayContainerProvider', () => {
  it('opens the popovers of the controls inside it in its container, not in the body', async () => {
    render(<OwnModal />);
    await userEvent.setup().click(screen.getByRole('combobox', { name: 'Country' }));

    const listbox = await screen.findByRole('listbox');
    expect(screen.getByTestId('own-modal').contains(listbox)).toBe(true);
  });
});
