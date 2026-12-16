import { useEffect, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useOverlayContainer } from '@nubitio/ui';
import { useCoreTranslation } from '@nubitio/core';
import type { ResourceToolbarAction } from '../crud/ResourceConfig';
import { renderRowMenuActions } from './gridToolbar';

/** The row whose actions menu is open, with the trigger position it anchors to. */
export interface OpenRowMenu {
  key: unknown;
  rect: DOMRect;
  actions: ResourceToolbarAction[];
}

interface GridRowMenuProps {
  menu: OpenRowMenu;
  isMobile: boolean;
  permissions: string[];
  onClose: () => void;
  /** Scrolling this element closes the menu, since its anchor moves away. */
  scrollContainerRef: RefObject<HTMLElement | null>;
}

/**
 * The open row-actions menu: a popover anchored to the trigger on desktop, a bottom sheet on
 * mobile. Mounted only while a menu is open, so its listeners live exactly that long.
 */
export function GridRowMenu({
  menu,
  isMobile,
  permissions,
  onClose,
  scrollContainerRef,
}: GridRowMenuProps) {
  const { t } = useCoreTranslation();
  const overlayContainer = useOverlayContainer();

  // Close on outside click, Escape, or when the rows scroll.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('.nb-datagrid__row-actions-popover')) {
        onClose();
      }
    };
    const onScroll = () => {
      onClose();
    };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);

    const scrollContainer = scrollContainerRef.current;
    scrollContainer?.addEventListener('scroll', onScroll, { passive: true });

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
      scrollContainer?.removeEventListener('scroll', onScroll);
    };
  }, [menu, onClose, scrollContainerRef]);

  // Lock background scroll while the mobile bottom sheet is open.
  useEffect(() => {
    if (!isMobile) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isMobile, menu]);

  const content = renderRowMenuActions(menu.actions, permissions, onClose);

  return createPortal(
    isMobile ? (
      <div className="nb-datagrid__sheet-root">
        <button
          type="button"
          className="nb-datagrid__sheet-scrim"
          aria-label={t('dialog.buttonCancel')}
          onClick={onClose}
        />
        <div
          className="nb-datagrid__row-actions-popover nb-datagrid__row-actions-popover--sheet"
          role="menu"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              onClose();
            }
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {content}
        </div>
      </div>
    ) : (
      <div
        className="nb-datagrid__row-actions-popover"
        role="menu"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            onClose();
          }
        }}
        style={{
          position: 'fixed',
          // Anchor the right edge of the menu to the right edge of the ⋮ button.
          // This makes the menu open to the left, which is what we want when the
          // actions column is the last column on the right of a wide table.
          right: `${Math.max(0, window.innerWidth - menu.rect.right + 4)}px`,
          top: (() => {
            const menuHeightEstimate = 180;
            const wouldOverflowBottom = menu.rect.bottom + menuHeightEstimate > window.innerHeight;
            if (wouldOverflowBottom) {
              return `${menu.rect.top - menuHeightEstimate - 8}px`;
            }
            return `${menu.rect.bottom + 4}px`;
          })(),
          zIndex: 'var(--z-popover)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {content}
      </div>
    ),
    overlayContainer ?? document.body,
  );
}
