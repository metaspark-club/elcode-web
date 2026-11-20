import { useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { SidebarContent, SidebarControl } from './Sidebar';
import styles from './MobileDrawer.module.css';

export const mobileDrawerId = 'mobile-navigation';

interface MobileDrawerProps {
  open: boolean;
  activePath: string | undefined;
  onClose: () => void;
}

export function MobileDrawer({ open, activePath, onClose }: MobileDrawerProps) {
  const drawer = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const active = drawer.current?.querySelector<HTMLAnchorElement>('a[aria-current="page"]');
    const first = drawer.current?.querySelector('a');
    (active ?? first)?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== 'Tab') return;

    const controls = event.currentTarget.querySelectorAll<HTMLElement>('a[href], button:enabled');
    const first = controls[0];
    const last = controls[controls.length - 1];
    const origin = event.shiftKey ? first : last;
    if (document.activeElement === origin) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  }

  return (
    <>
      <div className={styles.backdrop} data-open={open} aria-hidden="true" onClick={onClose} />
      <div
        id={mobileDrawerId}
        ref={drawer}
        className={styles.drawer}
        data-open={open}
        role={open ? 'dialog' : undefined}
        aria-modal={open || undefined}
        aria-label={open ? 'Navigation' : undefined}
        inert={!open}
        onKeyDown={handleKeyDown}
      >
        <SidebarContent activePath={activePath}>
          <SidebarControl label="Close navigation" icon="close" onClick={onClose} />
        </SidebarContent>
      </div>
    </>
  );
}
