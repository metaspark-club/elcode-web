import { useEffect, useRef } from 'react';

type FocusTarget = () => HTMLElement | null | undefined;

/**
 * Moves focus once a modal dialog is really gone.
 *
 * While a modal `<dialog>` is open, everything outside it is inert, so `focus()` on an
 * element outside does nothing. Focusing in an animation frame after the state change is
 * not enough: React may commit the unmount after that frame, and the focus is lost to
 * `<body>`. This waits for the render in which `open` is false, after the dialog has been
 * removed from the page.
 */
export function useFocusAfterClose(open: boolean): (target: FocusTarget) => void {
  const pending = useRef<FocusTarget | null>(null);
  const isOpen = useRef(open);
  isOpen.current = open;

  useEffect(() => {
    if (open || !pending.current) return;
    const target = pending.current();
    pending.current = null;
    target?.focus({ preventScroll: true });
  }, [open]);

  return (target) => {
    if (isOpen.current) pending.current = target;
    else target()?.focus({ preventScroll: true });
  };
}
