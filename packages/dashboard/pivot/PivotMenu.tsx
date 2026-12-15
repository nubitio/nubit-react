import { useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { useOverlayContainer } from '@nubitio/ui';

export interface PivotMenuItem {
  key: string;
  label: string;
  /** A non-interactive section title. */
  heading?: boolean;
  /** Draws a line above the item. */
  separator?: boolean;
  checked?: boolean;
  disabled?: boolean;
  onSelect?: () => void;
}

export interface PivotMenuProps {
  /** Viewport point the menu opens at. */
  x: number;
  y: number;
  items: PivotMenuItem[];
  label: string;
  onClose: () => void;
}

const actionable = (menu: HTMLElement) => [
  ...menu.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'),
];

/** A menu opened at a point: the right-click menu of headers and the options of a field. */
export function PivotMenu({ x, y, items, label, onClose }: PivotMenuProps) {
  const container = useOverlayContainer();
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const menu = ref.current;
    if (!menu) return undefined;
    // Keep the menu inside the viewport, then hand it the focus.
    const rect = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - rect.width - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - rect.height - 8))}px`;
    menu.style.visibility = 'visible';
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    (actionable(menu)[0] ?? menu).focus({ preventScroll: true });
    const outside = (event: MouseEvent) => {
      if (!menu.contains(event.target as Node)) onClose();
    };
    document.addEventListener('mousedown', outside, true);
    window.addEventListener('blur', onClose);
    return () => {
      document.removeEventListener('mousedown', outside, true);
      window.removeEventListener('blur', onClose);
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [x, y, onClose]);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const menu = ref.current;
    if (!menu) return;
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    const buttons = actionable(menu);
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    let next = -1;
    if (event.key === 'ArrowDown') next = (current + 1) % buttons.length;
    if (event.key === 'ArrowUp') next = (current - 1 + buttons.length) % buttons.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = buttons.length - 1;
    if (next >= 0) {
      event.preventDefault();
      buttons[next]?.focus();
    }
  };

  return createPortal(
    <div
      ref={ref}
      className="nb-pivot-menu"
      role="menu"
      aria-label={label}
      tabIndex={-1}
      style={{ left: x, top: y, visibility: 'hidden' }}
      onKeyDown={onKeyDown}
      onContextMenu={(event) => event.preventDefault()}
    >
      {items.map((item) =>
        item.heading ? (
          <div
            key={item.key}
            className={`nb-pivot-menu__heading${item.separator ? ' nb-pivot-menu__heading--line' : ''}`}
            role="presentation"
          >
            {item.label}
          </div>
        ) : (
          <button
            key={item.key}
            type="button"
            role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
            aria-checked={item.checked}
            disabled={item.disabled}
            className={`nb-pivot-menu__item${item.separator ? ' nb-pivot-menu__item--line' : ''}`}
            onClick={() => {
              onClose();
              item.onSelect?.();
            }}
          >
            <i
              className={`ph ph-check nb-pivot-menu__check${item.checked ? ' is-on' : ''}`}
              aria-hidden="true"
            />
            {item.label}
          </button>
        ),
      )}
    </div>,
    container ?? document.body,
  );
}
