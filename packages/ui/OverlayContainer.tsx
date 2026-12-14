import { createContext, useContext, type ReactNode } from 'react';

/** Keeps nested portals within the modal's focus and accessibility boundary. */
export const OverlayContainerContext = createContext<HTMLElement | null>(null);
export const useOverlayContainer = () => useContext(OverlayContainerContext);

/**
 * Renders the popovers of the controls inside it (Combobox, DatePicker, menus) into `container` instead of
 * `document.body`. The library's own dialogs do this already; an application's own modal, such as a native
 * `<dialog>` opened with `showModal()`, needs it too, or the rest of the page is inert and a popover left in the
 * body cannot be clicked.
 */
export function OverlayContainerProvider({
  container,
  children,
}: {
  container: HTMLElement | null;
  children: ReactNode;
}) {
  return (
    <OverlayContainerContext.Provider value={container}>
      {children}
    </OverlayContainerContext.Provider>
  );
}
